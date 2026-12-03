/** Remove pixels connected to the border that match the dominant background colour. */
export function removeBorderBackground(data: Uint8ClampedArray, width: number, height: number, tolerance: number) {
  const border: number[] = [];
  for (let x = 0; x < width; x++) { border.push(x); if (height > 1) border.push((height - 1) * width + x); }
  for (let y = 1; y < height - 1; y++) { border.push(y * width); if (width > 1) border.push(y * width + width - 1); }
  // An already transparent PNG needs no colour removal.
  if (border.filter(i => data[i * 4 + 3] < 32).length > border.length / 4) return 0;
  const groups = new Map<number, { count: number; r: number; g: number; b: number }>();
  for (const i of border) {
    const p = i * 4;
    if (data[p + 3] < 32) continue;
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const key = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4);
    const group = groups.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    group.count++; group.r += r; group.g += g; group.b += b;
    groups.set(key, group);
  }
  const dominant = [...groups.values()].sort((a, b) => b.count - a.count)[0];
  if (!dominant) return 0;
  const r = dominant.r / dominant.count, g = dominant.g / dominant.count, b = dominant.b / dominant.count;
  const limit = tolerance * tolerance * 3;
  const seen = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0, tail = 0, removed = 0;
  const visit = (i: number) => {
    if (seen[i]) return;
    seen[i] = 1;
    const p = i * 4;
    if (data[p + 3] < 32 || (data[p] - r) ** 2 + (data[p + 1] - g) ** 2 + (data[p + 2] - b) ** 2 <= limit) queue[tail++] = i;
  };
  for (const i of border) visit(i);
  while (head < tail) {
    const i = queue[head++], x = i % width, y = Math.floor(i / width);
    if (data[i * 4 + 3] > 0) { data[i * 4 + 3] = 0; removed++; }
    if (x > 0) visit(i - 1);
    if (x < width - 1) visit(i + 1);
    if (y > 0) visit(i - width);
    if (y < height - 1) visit(i + width);
  }
  return removed;
}

export async function makeTransparentPet(file: File, tolerance: number): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) { bitmap.close(); throw new Error("ไม่สามารถประมวลผลภาพได้"); }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  removeBorderBackground(image.data, image.width, image.height, tolerance);
  let left = image.width, right = -1, top = image.height, bottom = -1;
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
    if (image.data[(y * image.width + x) * 4 + 3] > 16) {
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < left) throw new Error("ไม่พบตัวละคร ลองลดความไว หรือใช้ภาพเดิม");
  ctx.putImageData(image, 0, 0);
  const crop = document.createElement("canvas");
  crop.width = right - left + 1; crop.height = bottom - top + 1;
  crop.getContext("2d")!.drawImage(canvas, left, top, crop.width, crop.height, 0, 0, crop.width, crop.height);
  const blob = await new Promise<Blob>((resolve, reject) => crop.toBlob(value => value ? resolve(value) : reject(new Error("ไม่สามารถสร้างไฟล์ PNG ได้")), "image/png"));
  return new File([blob], file.name.replace(/\.png$/i, "") + "-transparent.png", { type: "image/png" });
}
