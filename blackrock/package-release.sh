#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source blackrock/upstream.env

version=${BLACKROCK_IRONFOX_TAG#v}
apk="outputs/apk/ironfox-$version-arm64-v8a.apk"
tools_dir="${IRONFOX_ANDROID_SDK_BUILD_TOOLS:-external/android-sdk-build-tools}"
signature=$("$tools_dir/apksigner" verify --verbose --print-certs "$apk")
printf '%s\n' "$signature"
expected="${BLACKROCK_SIGNER_SHA256:?Supply the expected SHA-256 signing certificate fingerprint.}"
[[ "$expected" =~ ^[[:xdigit:]]{64}$ ]]
grep -qx 'Number of signers: 1' <<< "$signature"
actual=$(awk '/^(V[0-9.]+ Signer:|Signer #[0-9]+) certificate SHA-256 digest:/ { print $NF }' \
  <<< "$signature" | sort -u)
[[ "${actual,,}" == "${expected,,}" ]] || { echo "Incorrect APK signer." >&2; exit 1; }

badging=$("$tools_dir/aapt2" dump badging "$apk")
grep -q "^package: name='org.blackrock.browser'" <<< "$badging"
grep -q "^native-code: 'arm64-v8a'[[:space:]]*$" <<< "$badging"
if grep -Eq "^application-debuggable|^uses-permission[^:]*: name='android.permission.REQUEST_INSTALL_PACKAGES'" <<< "$badging"; then
  echo "The APK is debuggable or requests package installation permission." >&2
  exit 1
fi
assets="assets/extensions/blackrock"
sources="patches/fenix-overlay/app/src/main/$assets"
for asset in manifest.json network.js page.js page.css restore.html restore.js; do
  unzip -p "$apk" "$assets/$asset" | cmp - "$sources/$asset"
done
unzip -p "$apk" "$assets/manifest.json" | jq -e '
  .name == "Blackrock media blocking" and
  .browser_specific_settings.gecko.id == "media@blackrock.invalid" and
  .browser_specific_settings.gecko.data_collection_permissions == {"required": ["none"]} and
  (.content_security_policy | contains("connect-src \u0027none\u0027")) and
  .permissions == ["http://*/*", "https://*/*", "webRequest", "webRequestBlocking", "storage"]'
mkdir -p outputs/blackrock
output="blackrock-$version-arm64-v8a.apk"
cp "$apk" "outputs/blackrock/$output"
(cd outputs/blackrock && sha256sum "$output" > "$output.sha256")
