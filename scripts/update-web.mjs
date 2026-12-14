import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, readlink, rename, rm, symlink } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const repository = "https://github.com/jamesfrancisthompson/espn-fantasy-basketball.git";
const revisionPattern = /^[a-f0-9]{40}$/;

async function pointTo(link, target) {
  const temporary = link + ".next";
  await rm(temporary, { force: true });
  await symlink(target, temporary);
  await rename(temporary, link);
}

// launchd runs one updater instance at a time. Save the fallback before switching
// so the next run can also recover if the Mac restarts during activation.
export async function activate(host, target, restart, check) {
  const link = join(host, "web-current");
  const fallback = join(host, "web-previous");
  const previous = await readlink(link);
  if (await check(previous)) {
    if (target === previous) return;
    await pointTo(fallback, previous);
  }
  const rollback = await readlink(fallback);
  await pointTo(link, target);
  try {
    restart();
    if (!await check(target)) throw Error("The new web release failed its health check.");
  } catch (error) {
    await pointTo(link, rollback);
    restart();
    if (!await check(rollback)) throw Error("The restored web release failed its health check.", { cause: error });
    throw error;
  }
}

async function update() {
  const host = process.cwd();
  const releases = join(host, "web-releases");
  const config = JSON.parse(await readFile("tailnet-site.json", "utf8"));
  const git = (args, cwd = host) => execFileSync("git", args, {
    cwd, encoding: "utf8", timeout: 120_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  }).trim();
  const revision = git(["ls-remote", "--exit-code", repository, "refs/heads/main"]).split(/\s/)[0];
  if (!revisionPattern.test(revision)) throw Error("Unexpected main revision.");
  await mkdir(releases, { recursive: true });
  const target = join(releases, revision);
  if (!(await readdir(releases)).includes(revision)) {
    const staging = await mkdtemp(join(releases, ".stage-"));
    try {
      git(["clone", "--quiet", "--depth=1", "--single-branch", "--branch", "main", repository, staging]);
      if (git(["rev-parse", "HEAD"], staging) !== revision) throw Error("main changed during download. Retrying next run.");
      execFileSync(process.execPath, ["--test"], { cwd: staging, stdio: "inherit", timeout: 180_000 });
      await rm(join(staging, ".git"), { recursive: true });
      await rename(staging, target);
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  }
  const restart = () => execFileSync("launchctl", ["kickstart", "-k", `gui/${process.getuid()}/com.courtview.tailnet`], { timeout: 30_000 });
  async function check(dir) {
    const expected = basename(dir);
    for (let i = 0; i < 60; i++) {
      try {
        const response = await fetch("http://127.0.0.1:19880/", {
          method: "HEAD", headers: { "Tailscale-User-Login": config.login }, signal: AbortSignal.timeout(1000),
        });
        if (response.ok && (!revisionPattern.test(expected) || response.headers.get("X-Courtview-Revision") === expected)) return true;
      } catch { /* LaunchAgent may still be starting. */ }
      await delay(500);
    }
    return false;
  }
  const previous = await readlink("web-current");
  await activate(host, target, restart, check);
  if (previous !== target) console.log(new Date().toISOString(), "Serving", revision);
  const keep = new Set([target, await readlink("web-previous")]);
  for (const name of await readdir(releases)) {
    const dir = join(releases, name);
    if ((revisionPattern.test(name) || name.startsWith(".stage-")) && !keep.has(dir)) await rm(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await update();
}
