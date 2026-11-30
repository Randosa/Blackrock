#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
source blackrock/upstream.env

version=${BLACKROCK_IRONFOX_TAG#v}
tool_dir=${IRONFOX_ANDROID_SDK_BUILD_TOOLS:-external/android-sdk-build-tools}
apk="outputs/apk/ironfox-$version-arm64-v8a-debug-signed.apk"
[[ -f "$apk" ]] || { echo "Build the ARM64 APK first." >&2; exit 1; }

# Keep one signing identity across local updates, outside the checkout.
umask 077
key_dir="${XDG_DATA_HOME:-$HOME/.local/share}/blackrock/signing"
install -d -m 700 "$key_dir"
exec 9>"$key_dir/lock"
flock 9
key="$key_dir/keystore.p12"
password="$key_dir/password"
if [[ ! -e "$key" && ! -e "$password" ]]; then
  openssl rand -hex 32 > "$password"
  keytool -genkeypair -storetype PKCS12 -keystore "$key" -storepass:file "$password" \
    -alias blackrock -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Blackrock Android Signing'
fi
[[ -s "$key" && -s "$password" ]] || { echo "Signing identity is incomplete at $key_dir" >&2; exit 1; }

mkdir -p outputs/apk
"$tool_dir/apksigner" sign --ks "$key" --ks-pass "file:$password" --ks-key-alias blackrock \
  --out "outputs/apk/ironfox-$version-arm64-v8a.apk" "$apk"
BLACKROCK_SIGNER_SHA256=$(keytool -exportcert -keystore "$key" -storepass:file "$password" \
  -alias blackrock | sha256sum | cut -d' ' -f1)
export BLACKROCK_SIGNER_SHA256
./blackrock/package-release.sh
