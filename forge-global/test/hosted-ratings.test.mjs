import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { buildPayload, deleteFromSite, publicSettings, pushRatings, readSettings, settingsFile, siteUrl, turnOff, turnOn } from "../console/lib/hosted-ratings.mjs";

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "forge-hr-"));
  const root = path.join(dir, "proj");
  fs.mkdirSync(path.join(root, ".forge", "security"), { recursive: true });
  fs.writeFileSync(path.join(root, ".forge", "security", "ratings.json"), JSON.stringify({ version: 1, ratings: { "llm01": { status: "high", roadmapDone: [] } } }));
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, ...init }); return { ok: true, status: 200, json: async () => ({}) }; };
  return { file: path.join(dir, "settings", "hosted-ratings.json"), projects: [{ id: "p", name: "Proj", path: root, linear: { projectUuid: "0f3d8210-f1c8-4b3e-845c-853049d9bffd" } }], library: { syncedAt: "2026-12-16T00:00:00Z", entries: [{ id: "llm01", name: "Prompt injection" }] }, calls, fetchImpl };
}

test("off by default: a fresh install sends nothing", async () => {
  const t = setup();
  assert.equal(readSettings(t.file).enabled, false);
  const r = await pushRatings({ ...t });
  assert.deepEqual(r, { sent: false, reason: "off" });
  assert.equal(t.calls.length, 0);
  assert.equal(fs.existsSync(t.file), false);
});

test("when on, it sends ratings to the user's site with the secret", async () => {
  const t = setup();
  const s = turnOn("https://example.com/console", t.file);
  assert.equal(s.url, "https://example.com");
  assert.match(s.secret, /^[0-9a-f]{64}$/);
  assert.equal("secret" in publicSettings(s), false);
  const r = await pushRatings({ ...t });
  assert.equal(r.sent, true);
  assert.equal(t.calls.length, 1);
  assert.equal(t.calls[0].url, "https://example.com/api/console/ratings");
  assert.equal(t.calls[0].headers.Authorization, "Bearer " + s.secret);
  const body = JSON.parse(t.calls[0].body);
  assert.equal(body.projects[0].linearId, "0f3d8210-f1c8-4b3e-845c-853049d9bffd");
  assert.equal(body.projects[0].ratings.llm01.status, "high");
  assert.equal(body.projects[0].path, undefined);
  turnOff(t.file);
  await pushRatings({ ...t });
  assert.equal(t.calls.length, 1);
});

test("delete asks the site to forget, then turns off", async () => {
  const t = setup();
  turnOn("https://example.com", t.file);
  await deleteFromSite({ file: t.file, fetchImpl: t.fetchImpl });
  assert.equal(t.calls[0].method, "DELETE");
  assert.equal(readSettings(t.file).enabled, false);
});

test("only HTTPS addresses, and the setting lives outside any repo", () => {
  assert.throws(() => siteUrl("http://example.com"), /https/);
  assert.equal(siteUrl("http://localhost:3000/x"), "http://localhost:3000");
  assert.match(settingsFile({ APPDATA: "C:\\Users\\a\\AppData\\Roaming" }, "win32", "C:\\Users\\a"), /AppData.Roaming.Forge.hosted-ratings\.json$/);
  assert.equal(settingsFile({}, "linux", "/home/a"), "/home/a/.config/forge/hosted-ratings.json");
  assert.doesNotMatch(settingsFile({}, "darwin", "/Users/a"), /\.forge/);
});

test("a failed send is reported, not thrown", async () => {
  const t = setup();
  turnOn("https://example.com", t.file);
  const r = await pushRatings({ ...t, fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }) });
  assert.equal(r.sent, false);
  assert.match(r.error, /FORGE_RATINGS_SECRET/);
  assert.match(readSettings(t.file).error, /secret/);
});
