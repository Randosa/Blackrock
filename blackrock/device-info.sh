#!/usr/bin/env bash
set -euo pipefail
adb get-state >/dev/null
for property in ro.product.model ro.product.device ro.product.cpu.abilist \
  ro.build.display.id ro.build.fingerprint ro.build.version.release ro.build.version.security_patch; do
  printf '%s: ' "$property"
  adb shell getprop "$property"
done
