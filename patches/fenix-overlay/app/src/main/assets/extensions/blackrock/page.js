"use strict";

// CSS handles dynamically inserted elements without a document-wide observer.
function stopVideo(event) {
  const video = event.target;
  if (!(video instanceof HTMLVideoElement)) return;
  video.pause();
  if (video.srcObject) video.srcObject = null;
  const sources = video.querySelectorAll("source[src]");
  if (video.hasAttribute("src") || sources.length) {
    video.removeAttribute("src");
    sources.forEach(source => source.removeAttribute("src"));
    video.load();
  }
}

for (const type of ["loadstart", "play"]) {
  document.addEventListener(type, stopVideo, true);
}

async function applyImageRestore() {
  const end = await browser.runtime.sendMessage("imageRestoreUntil");
  const remaining = end - Date.now();
  if (remaining <= 0 || !document.documentElement) return;

  const root = document.documentElement;
  root.setAttribute("data-blackrock-restore-images", "");
  setTimeout(() => root.removeAttribute("data-blackrock-restore-images"), remaining);
}

applyImageRestore().catch(error => console.error("Blackrock image restoration:", error));
