import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Commit } from "./types";

function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile("git", ["-C", cwd, ...args], { maxBuffer: 20 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr?.trim() || err.message));
      else resolve(stdout);
    });
  });
}

export function isRepo(dir: string) {
  try {
    return fs.existsSync(path.join(dir, ".git"));
  } catch {
    return false;
  }
}

/** Folders next to this app (and one level below) that are git repositories. */
export function scanRepos(): string[] {
  const projectRoot = path.resolve(process.env.TRACK_TASK_REPO_ROOT || process.cwd());
  const root = path.dirname(projectRoot);
  const out: string[] = [];
  const look = (dir: string, depth: number) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith(".") || e.name === "node_modules") continue;
      const full = path.join(dir, e.name);
        if (full === projectRoot) continue;
      if (isRepo(full)) out.push(full);
      else if (depth > 0) look(full, depth - 1);
    }
  };
  look(root, 1);
  return out.sort();
}

const SKIP = new Set(["src", "app", "pages", "components", "lib", "frontend", "backend", "apps", "packages", "client", "server"]);

/** Guess the part of the site a commit touched from its changed files. */
export function guessArea(files: string[]): string {
  const counts = new Map<string, number>();
  for (const f of files) {
    const segs = f.split("/").slice(0, -1);
    while (segs.length > 1 && SKIP.has(segs[0].toLowerCase())) segs.shift();
    const key = segs.length ? segs.slice(0, 2).join("/") : f.split("/").pop() || f;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  let best = "";
  let n = 0;
  counts.forEach((v, k) => {
    if (v > n) {
      best = k;
      n = v;
    }
  });
  return best;
}

export async function listCommits(repo: string, from: string, to: string, mineOnly: boolean): Promise<Commit[]> {
  if (!isRepo(repo)) throw new Error("ไม่พบ git repo ที่ " + repo);
  const args = [
    "log", "--all", "--no-merges", "--date=short",
    `--since=${from} 00:00:00`, `--until=${to} 23:59:59`,
    "--name-only", "--format=%x1e%H%x1f%h%x1f%ad%x1f%an%x1f%s%x1f%b%x1f",
  ];
  if (mineOnly) {
    // Several --author flags are ORed: match the repo's configured email or name.
    for (const key of ["user.email", "user.name"]) {
      const v = (await git(repo, ["config", key]).catch(() => "")).trim();
      if (v) args.push(`--author=${v}`);
    }
  }
  const raw = await git(repo, args);
  return raw
    .split("\x1e")
    .filter((c) => c.trim())
    .map((chunk) => {
      const [hash, short, date, author, subject, body, rest] = chunk.split("\x1f");
      const files = (rest || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      return {
        hash, short, date, author, subject: subject.trim(), body: (body || "").trim(),
        files, area: guessArea(files), alreadyLogged: false,
      };
    });
}
