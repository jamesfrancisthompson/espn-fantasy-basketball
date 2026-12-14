import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, readlink, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { courtviewServer } from "../scripts/serve-tailnet.mjs";
import { activate } from "../scripts/update-web.mjs";

test("a release serves versioned HTML and its assets only behind the private site login", async t => {
  const config = { login: "owner", leagueId: "1", teamId: "1" };
  const revision = "a".repeat(40);
  const server = courtviewServer(config, "", undefined, revision).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const headers = { "Tailscale-User-Login": config.login };
  const denied = await fetch(base);
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("X-Courtview-Revision"), null);
  const page = await fetch(base, { headers });
  assert.equal(page.headers.get("X-Courtview-Revision"), revision);
  const html = await page.text();
  assert.ok(html.includes(`data-revision="${revision}"`));
  for (const [, asset] of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    assert.equal((await fetch(new URL(asset, base), { headers })).status, 200, asset);
  }
});

test("activation skips a healthy revision and restores the serving target after failure", async t => {
  const host = await mkdtemp(join(tmpdir(), "courtview-release-"));
  t.after(() => rm(host, { recursive: true, force: true }));
  const link = join(host, "web-current");
  await symlink("legacy", link);
  await symlink("legacy", join(host, "web-previous"));
  let restarts = 0;
  const restart = () => { restarts++; };
  const healthy = async dir => dir === await readlink(link) && dir !== "broken";
  await activate(host, "new", restart, healthy);
  await activate(host, "new", restart, healthy);
  assert.equal(restarts, 1);
  await assert.rejects(activate(host, "broken", restart, healthy), /failed its health check/);
  assert.equal(await readlink(link), "new");
  assert.equal(restarts, 3);
  // Simulate an interrupted activation whose symlink already points to the failed build.
  await rm(link);
  await symlink("broken", link);
  await assert.rejects(activate(host, "broken", restart, healthy), /failed its health check/);
  assert.equal(await readlink(link), "new");
});

test("the visible browser refreshes only when the server reports a new release", async () => {
  const events = {};
  const listen = (event, handler) => { events[event] = handler; };
  const document = { addEventListener: listen, querySelector: () => ({ dataset: { revision: "old" } }) };
  let served = "old", reloads = 0;
  const fetch = async () => ({ ok: true, headers: { get: () => served } });
  runInNewContext(await readFile(new URL("../dist/web-release.js", import.meta.url), "utf8"), {
    document, window: { addEventListener: listen }, fetch, location: { reload: () => reloads++ },
    setInterval(handler, interval) { assert.equal(interval, 300_000); events.timer = handler; },
  });
  await events.pageshow();
  served = "new";
  document.hidden = true;
  await events.timer();
  assert.equal(reloads, 0);
  document.hidden = false;
  await events.visibilitychange();
  assert.equal(reloads, 1);
});
