const assert = require("node:assert/strict");
const fs = require("node:fs");
const { test } = require("node:test");
const vm = require("node:vm");

const root = "patches/fenix-overlay/app/src/main/assets/extensions/blackrock/";
const before = [];
const headers = [];
const listener = target => ({
  addListener(callback, filter, options) { target.push({ callback, filter, options }); },
});
vm.runInNewContext(fs.readFileSync(root + "network.js", "utf8"), {
  URL,
  browser: { webRequest: {
    onBeforeRequest: listener(before),
    onHeadersReceived: listener(headers),
  } },
});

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
