"use strict";

const raster = /\.(?:apng|avif|bmp|gif|heic|heif|ico|jpe?g|jfif|jxl|png|tiff?|webp)$/i;
const players = [
  "*://www.youtube.com/embed/*",
  "*://www.youtube-nocookie.com/embed/*",
  "*://player.vimeo.com/video/*",
  "*://player.twitch.tv/*",
  "*://www.dailymotion.com/embed/video/*",
];

function blockKnownRequest({ type, url, tabId }) {
  if (imagesRestored(tabId)) return {};
  const path = new URL(url).pathname;
  if (type === "image" && raster.test(path)) return { cancel: true };
  return {};
}

function blockMediaResponse({ responseHeaders = [], tabId }) {
  const mime = responseHeaders
    .find(header => header.name.toLowerCase() === "content-type")
    ?.value?.split(";")[0].trim().toLowerCase() || "";
  const disposition = responseHeaders
    .find(header => header.name.toLowerCase() === "content-disposition")
    ?.value?.split(";")[0].trim().toLowerCase();
  if (disposition === "attachment") return {};
  if (mime.startsWith("video/") ||
      (!imagesRestored(tabId) && mime.startsWith("image/") && mime !== "image/svg+xml" &&
       mime !== "image/x-icon" && mime !== "image/vnd.microsoft.icon")) {
    return { cancel: true };
  }
  return {};
}

const urls = ["http://*/*", "https://*/*"];
browser.webRequest.onBeforeRequest.addListener(
  blockKnownRequest, { urls, types: ["image"] }, ["blocking"],
);
browser.webRequest.onBeforeRequest.addListener(
  () => ({ cancel: true }), { urls: players, types: ["sub_frame"] }, ["blocking"],
);
browser.webRequest.onHeadersReceived.addListener(
  blockMediaResponse,
  { urls, types: ["image", "media", "xmlhttprequest", "object"] },
  ["blocking", "responseHeaders"],
);

const restoreDuration = 2 * 60_000;
const cooldownDuration = 15 * 60_000;
let restoreTabId;
let restoreUntil = 0;
let cooldownUntil = 0;
let startingRestore = false;
const cooldownReady = browser.storage.local.get("cooldownUntil").then(saved => {
  cooldownUntil = saved.cooldownUntil ?? 0;
});

function imagesRestored(tabId) {
  return restoreTabId === tabId && Date.now() < restoreUntil;
}

function restoreStatus(tabId) {
  return {
    restoreUntil: imagesRestored(tabId) ? restoreUntil : 0,
    cooldownUntil,
  };
}

async function startRestore() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id == null || !/^https?:\/\//i.test(tab.url ?? "")) {
    throw new Error("Open a web page to restore images.");
  }
  if (startingRestore || Date.now() < cooldownUntil) return restoreStatus(tab.id);

  startingRestore = true;
  const end = Date.now() + restoreDuration;
  const nextUse = end + cooldownDuration;
  try {
    await browser.storage.local.set({ cooldownUntil: nextUse });
    cooldownUntil = nextUse;
    restoreTabId = tab.id;
    restoreUntil = end;
    await browser.tabs.reload(tab.id);
    return restoreStatus(tab.id);
  } finally {
    startingRestore = false;
  }
}

browser.tabs.onRemoved.addListener(tabId => {
  if (restoreTabId === tabId) restoreTabId = undefined;
});

browser.runtime.onMessage.addListener((message, sender) => {
  if (message === "imageRestoreUntil" && sender.tab) {
    return Promise.resolve(imagesRestored(sender.tab.id) ? restoreUntil : 0);
  }
  if (sender.url !== browser.runtime.getURL("restore.html")) return undefined;
  if (message === "startImageRestore") return cooldownReady.then(startRestore);
  if (message === "imageRestoreStatus") {
    return cooldownReady.then(async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      return restoreStatus(tab?.id);
    });
  }
  return undefined;
});
