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
