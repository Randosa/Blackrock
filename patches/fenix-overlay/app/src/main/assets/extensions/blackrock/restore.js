"use strict";

const button = document.getElementById("restore");
const status = document.getElementById("status");
let windowStatus;
let saving = false;

function formatTime(milliseconds) {
  const seconds = Math.ceil(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function render() {
  if (!windowStatus || saving) return;
  const now = Date.now();
  const active = windowStatus.restoreUntil - now;
  const cooldown = windowStatus.cooldownUntil - now;
  button.disabled = cooldown > 0;
  if (active > 0) {
    status.textContent = `Images allowed for ${formatTime(active)}.`;
  } else if (cooldown > 0) {
    status.textContent = `Available in ${formatTime(cooldown)}.`;
  } else {
    status.textContent = "";
  }
}

button.addEventListener("click", async () => {
  button.disabled = true;
  saving = true;
  try {
    windowStatus = await browser.runtime.sendMessage("startImageRestore");
  } catch (error) {
    status.textContent = error.message;
    button.disabled = false;
    windowStatus = undefined;
  } finally {
    saving = false;
    render();
  }
});

browser.runtime.sendMessage("imageRestoreStatus").then(result => {
  windowStatus = result;
  render();
}, error => {
  status.textContent = error.message;
});

setInterval(render, 1000);
