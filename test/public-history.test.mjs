import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";

test("pre-push rejects private history before Git updates a remote ref", {
  skip: spawnSync("gitleaks", ["version"]).status === 0 ? false : "Install Gitleaks v8 for the privacy integration test",
}, t => {
  const sandbox = mkdtempSync(join(tmpdir(), "courtview-push-"));
  t.after(() => rmSync(sandbox, { recursive: true, force: true }));
  const remote = join(sandbox, "remote.git");
  const cwd = join(sandbox, "work");
  execFileSync("git", ["init", "-q", "--bare", remote]);
  execFileSync("git", ["init", "-q", "-b", "main", cwd]);
  const command = (args, env = {}) => execFileSync("git", args, {
    cwd, encoding: "utf8", env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"],
  });
  command(["config", "user.name", "Test"]);
  command(["config", "user.email", "test@users.noreply.github.com"]);
  command(["config", "core.hooksPath", resolve(import.meta.dirname, "../.githooks")]);
  command(["remote", "add", "origin", remote]);
  const commit = (env = {}) => command(["commit", "-qm", "Fixture", "--allow-empty"], env);
  commit();
  command(["push", "-q", "origin", "main"]);
  const badMail = "tester@example.invalid";
  function blocked(ref, diagnostic) {
    assert.throws(() => command(["push", "origin", ref]), err => diagnostic.test(err.stderr));
    assert.equal(command(["ls-remote", "origin", ref]).trim(), "");
  }
  for (const field of ["AUTHOR", "COMMITTER"]) {
    const branch = field.toLowerCase();
    command(["switch", "-qc", branch, "main"]);
    commit({ ["GIT_" + field + "_EMAIL"]: badMail });
    commit();
    blocked(branch, /no-reply author and committer/);
  }
  command(["switch", "-qc", "file", "main"]);
  writeFileSync(join(cwd, ".env.local"), "test=true\n");
  command(["add", "-f", ".env.local"]);
  commit();
  command(["rm", "-q", ".env.local"]);
  commit();
  blocked("file", /private runtime/);

  command(["switch", "-qc", "secret", "main"]);
  writeFileSync(join(cwd, "notes.txt"), "ESPN_SWID={" + randomUUID() + "}\n");
  command(["add", "notes.txt"]);
  commit();
  command(["rm", "-q", "notes.txt"]);
  commit();
  blocked("secret", /Gitleaks blocked/);

  command(["switch", "-qc", "feed", "main"]);
  writeFileSync(join(cwd, "renamed.json"), JSON.stringify({ scheduledLeague: { fixture: true } }));
  command(["add", "renamed.json"]);
  commit();
  blocked("feed", /Gitleaks blocked/);

  command(["tag", "-a", "private-tagger", "-m", "Fixture", "main"], { GIT_COMMITTER_EMAIL: badMail });
  blocked("refs/tags/private-tagger", /no-reply tagger/);
  command(["tag", "-a", "safe", "-m", "Fixture", "main"]);
  command(["push", "-q", "origin", "refs/tags/safe"]);
  command(["push", "-q", "origin", ":refs/tags/safe"]);
});
