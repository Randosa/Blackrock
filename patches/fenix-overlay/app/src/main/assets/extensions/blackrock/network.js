"use strict";

const raster = /\.(?:apng|avif|bmp|gif|heic|heif|ico|jpe?g|jfif|jxl|png|tiff?|webp)$/i;
const players = [
  "*://www.youtube.com/embed/*",
  "*://www.youtube-nocookie.com/embed/*",
  "*://player.vimeo.com/video/*",
  "*://player.twitch.tv/*",
  "*://www.dailymotion.com/embed/video/*",
];

function blockKnownRequest({ type, url }) {
  const path = new URL(url).pathname;
  if (type === "image" && raster.test(path)) return { cancel: true };
  return {};
}

function blockMediaResponse({ responseHeaders = [] }) {
  const mime = responseHeaders
    .find(header => header.name.toLowerCase() === "content-type")
    ?.value?.split(";")[0].trim().toLowerCase() || "";
  const disposition = responseHeaders
    .find(header => header.name.toLowerCase() === "content-disposition")
    ?.value?.split(";")[0].trim().toLowerCase();
  if (disposition === "attachment") return {};
  if (mime.startsWith("video/") ||
      (mime.startsWith("image/") && mime !== "image/svg+xml" &&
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
