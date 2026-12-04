/* Start the production build on a temporary loopback port with disposable accounts. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");
const ts = require("typescript");
const data = fs.mkdtempSync(path.join(os.tmpdir(), "track-task-http-"));
process.env.TRACK_TASK_DATA = data;
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, filename);
const auth = require("../lib/auth.ts");
const model = require("../lib/db.ts");
const user = auth.createUser({ username: "http-test", name: "HTTP Test", password: "ExamplePassword123", isAdmin: true });
const session = auth.createSession(user.id);
model.writeHandle(user.id); auth.closeUserDbs(user.id); globalThis.__ttAuth.close();
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+Xx3sAAAAASUVORK5CYII=", "base64");
const image = () => new File([png], "sample.png", { type: "image/png" });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function run() {
  let child, output = "";
  try {
    assert.ok(fs.existsSync(path.join(process.cwd(), ".next", "BUILD_ID")), "Run npm run build first");
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], { env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", chunk => { output += chunk; }); child.stderr.on("data", chunk => { output += chunk; });
    let ready = false, readinessDetail = "";
    for (let attempt = 0; attempt < 60; attempt++) {
      if (child.exitCode != null) throw new Error("Production server exited before startup");
      try {
        const response = await fetch(`${base}/login`, { signal: AbortSignal.timeout(2000) });
        ready = response.ok; readinessDetail = `HTTP ${response.status}`;
      } catch (error) {
        readinessDetail = error.cause?.code ?? error.message;
        if (["EACCES", "EPERM"].includes(error.cause?.code)) throw new Error("Loopback connection is blocked in this environment; run on the server host before activating the release.");
      }
      if (ready) break;
      await wait(500);
    }
    assert.ok(ready, `Production server did not become ready (${readinessDetail})`);
    const request = (url, options = {}) => fetch(base + url, { ...options, headers: { cookie: `${auth.SESSION_COOKIE}=${session}`, ...options.headers }, signal: AbortSignal.timeout(15000), redirect: "manual" });
    const guest = await fetch(`${base}/api/pets`, { redirect: "manual" }); assert.equal(guest.status, 401);
    for (const route of ["/", "/board", "/board?tab=shared", "/board?tab=progress", "/log", "/projects", "/topics", "/cycles", "/team", "/profile", "/settings"]) {
      const response = await request(route); assert.equal(response.status, 200, `${route} response`);
      const html = await response.text(); assert.ok(html.includes("Track Task"), `${route} missing expected layout`); assert.ok(!html.includes("NEXT_HTTP_ERROR_FALLBACK;500"), `${route} server render failed`);
      console.log(`PASS HTTP ${route}`);
    }
    const note = new FormData(); note.set("note", JSON.stringify({ title: "HTTP note", body: "https://example.com", pinned: false })); note.set("image", image());
    assert.equal((await request("/api/board-notes", { method: "POST", body: note })).status, 200);
    const petForm = new FormData(); petForm.set("name", "HTTP pet"); petForm.set("size", "76"); petForm.set("motion", "walk"); petForm.set("image", image());
    const petResponse = await request("/api/pets", { method: "POST", body: petForm }); assert.equal(petResponse.status, 200); const pet = await petResponse.json();
    const pic = await request(`/api/pets/${pet.id}`); assert.deepEqual(Buffer.from(await pic.arrayBuffer()), png);
    assert.equal((await request(`/api/pets/${pet.id}`, { method: "DELETE" })).status, 200);
    const wall = new FormData(); wall.set("image", image()); wall.set("opacity", "55"); wall.set("blur", "2");
    assert.equal((await request("/api/wallpaper", { method: "POST", body: wall })).status, 200); assert.deepEqual(Buffer.from(await (await request("/api/wallpaper")).arrayBuffer()), png);
    const appearance = { color: "#bfe9d2", glassOpacity: 60, glassBlur: 12 };
    const result = await request("/api/appearance", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(appearance) }); assert.equal(result.status, 200); assert.deepEqual(await result.json(), appearance);
    const html = await (await request("/settings")).text(); assert.ok(html.includes("data-appearance=\"custom\"")); assert.ok(html.includes("data-wallpaper=\"custom\""));
    assert.equal((await request("/api/wallpaper", { method: "DELETE" })).status, 200); assert.equal((await request("/api/appearance", { method: "DELETE" })).status, 200);
    console.log("PASS HTTP API uploads, image retrieval, settings persistence and reset");
  } catch (error) {
    console.error(output.slice(-6000)); throw error;
  } finally {
    if (child && child.exitCode == null) { child.kill(); await Promise.race([new Promise(resolve => child.once("exit", resolve)), wait(4000)]); }
    try { fs.rmSync(data, { recursive: true, force: true }); } catch { /* closed after test process exits */ }
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
