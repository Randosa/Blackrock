const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");
const vm = require("node:vm");

const root = "patches/fenix-overlay/app/src/main/assets/extensions/blackrock/";
function loadExtension(saved = {}) {
  const before = [];
  const headers = [];
  const reloads = [];
  const listeners = [];
  let now = 90_000_000;
  const listener = target => ({
    addListener(callback, filter, options) { target.push({ callback, filter, options }); },
  });
  const popup = { url: "moz-extension://test/restore.html" };
  vm.runInNewContext(fs.readFileSync(root + "network.js", "utf8"), {
    URL,
    Date: { now: () => now },
    browser: {
      storage: { local: {
        get: async key => ({ [key]: saved[key] }),
        set: async values => Object.assign(saved, values),
      } },
      tabs: {
        query: async () => [{ id: 9, url: "https://example.test/" }],
        reload: async id => reloads.push(id),
        onRemoved: listener([]),
      },
      runtime: {
        getURL: page => `moz-extension://test/${page}`,
        onMessage: listener(listeners),
      },
      webRequest: {
        onBeforeRequest: listener(before),
        onHeadersReceived: listener(headers),
      },
    },
  });
  return {
    before, headers, reloads,
    message: (message, sender = popup) => listeners[0].callback(message, sender),
    setTime: value => { now = value; },
  };
}

const { before, headers } = loadExtension();

test("known image requests are canceled before contacting the server", () => {
  for (const suffix of ["jpg", "PNG", "gif", "webp", "avif", "bmp", "jxl"]) {
    assert.equal(before[0].callback({
      type: "image", url: `https://example.test/path/a.${suffix}?width=300`,
    }).cancel, true, suffix);
  }
  for (const suffix of ["svg", "json", "mp3", ""]) {
    assert.equal(before[0].callback({
      type: "image", url: `https://example.test/path/a.${suffix}`,
    }).cancel, undefined, suffix);
  }
});

test("response MIME identifies extensionless images and video without filtering audio", () => {
  const cancel = value => headers[0].callback({
    responseHeaders: [{ name: "Content-Type", value }],
  }).cancel;
  for (const mime of ["Image/AVIF", "image/png", "video/webm; codecs=vp9", "video/mp4"]) {
    assert.equal(cancel(mime), true, mime);
  }
  for (const mime of ["image/svg+xml", "audio/mp4", "audio/webm", "text/css",
                      "application/json", "application/vnd.apple.mpegurl"]) {
    assert.equal(cancel(mime), undefined, mime);
  }
  assert.equal(headers[0].callback({}).cancel, undefined);
});

test("explicit file downloads survive response filtering", () => {
  assert.equal(headers[0].callback({ responseHeaders: [
    { name: "Content-Type", value: "image/png" },
    { name: "Content-Disposition", value: 'Attachment; filename="archive.png"' },
  ] }).cancel, undefined);
});

test("player URL rules only intercept subframes", () => {
  assert.deepEqual(Array.from(before[1].filter.types), ["sub_frame"]);
  assert.equal(before[1].callback().cancel, true);
  assert.ok(before[1].filter.urls.includes("*://www.youtube.com/embed/*"));
});

test("emergency restore is tab-scoped, expires, and persists its cooldown", async () => {
  const saved = {};
  const extension = loadExtension(saved);
  const rasterRequest = tabId => extension.before[0].callback({
    tabId, type: "image", url: "https://example.test/picture.jpg",
  }).cancel;
  const response = mime => extension.headers[0].callback({
    tabId: 9, responseHeaders: [{ name: "Content-Type", value: mime }],
  }).cancel;

  assert.equal(extension.message("startImageRestore", {
    url: "https://example.test/", tab: { id: 9 },
  }), undefined);
  const [active] = await Promise.all([
    extension.message("startImageRestore"),
    extension.message("startImageRestore"),
  ]);
  assert.equal(active.restoreUntil, 90_120_000);
  assert.equal(active.cooldownUntil, 91_020_000);
  assert.deepEqual(extension.reloads, [9]);
  assert.equal(rasterRequest(9), undefined);
  assert.equal(rasterRequest(10), true);
  assert.equal(response("image/png"), undefined);
  assert.equal(response("video/mp4"), true);
  assert.equal(await extension.message("imageRestoreUntil", { tab: { id: 9 } }), active.restoreUntil);

  extension.setTime(active.restoreUntil);
  assert.equal(rasterRequest(9), true);
  assert.equal(response("image/png"), true);
  assert.equal((await extension.message("startImageRestore")).restoreUntil, 0);

  const reopened = loadExtension(saved);
  reopened.setTime(active.cooldownUntil - 1);
  assert.equal((await reopened.message("startImageRestore")).restoreUntil, 0);
  assert.deepEqual(reopened.reloads, []);
  reopened.setTime(active.cooldownUntil);
  assert.equal((await reopened.message("startImageRestore")).restoreUntil, 91_140_000);
  assert.deepEqual(reopened.reloads, [9]);
});
