# Blackrock build, security, and testing

## Build an ARM64 APK

The base release and mirror commit are recorded in `blackrock/upstream.env`. The vendored IronFox recipes pin Mozilla and other dependencies by revision and checksum. Start with at least 60 GB of free working disk on a Linux x86-64 builder with Docker or Podman. Gecko builds may take hours.

A release needs a valid Google Safe Browsing API key for this distribution. IronFox's proxy forwards requests using the browser's configured key. Keep the key file outside the checkout. The browser embeds a client key at build time, so use one intended for client distribution. [IronFox Safe Browsing proxy source](https://gitlab.com/ironfox-oss/safebrowsing-proxy)

In a fresh checkout, set `BLACKROCK_SB_KEY_FILE` to the absolute path of that file and run the following with Podman. For Docker, omit `--userns=keep-id` and use the corresponding Docker command.

```sh
test -s "$BLACKROCK_SB_KEY_FILE"
podman build -t localhost/blackrock-builder .
podman run --rm --userns=keep-id \
  -v "$BLACKROCK_SB_KEY_FILE:/safebrowsing-key:ro,Z" \
  -e IRONFOX_SB_GAPI_KEY_FILE=/safebrowsing-key \
  -e IRONFOX_RELEASE=1 -e IRONFOX_SIGN_SKIP_ADB=1 \
  -e IRONFOX_BUILD_DATE_OVERRIDE=2026-11-29T00:00:00Z \
  -v "$PWD:/app:Z" localhost/blackrock-builder \
  bash -c './scripts/get_sources.sh && ./scripts/prebuild.sh && ./scripts/build.sh arm64'
./blackrock/sign-local.sh
```

The build can compile a local QA candidate without a key if you accept upstream's warning. That candidate lacks the inherited Google Safe Browsing service and is unsuitable for distribution. Keep it in a separate output directory, such as `IRONFOX_OUTPUTS=/app/outputs/preview`.

Use a later UTC build timestamp for an update and record it with the source revision and the builder image digest. Keep the application ID and key stable. Source preparation patches the downloaded tree in place and should run on unmodified inputs. Time and image digest pinning help compare build outputs. Bit-for-bit build reproducibility is unverified.

The local signing script re-signs the development build using a persistent PKCS#12 identity in `${XDG_DATA_HOME:-$HOME/.local/share}/blackrock/signing/`. Protect and back up both files in that directory. The script verifies app ID, ARM64 ABI, signature, and bundled manifest before producing the named APK and a SHA-256 file. Preserve the signing certificate fingerprint alongside distributed checksums.

The [GitHub workflow](../.github/workflows/blackrock.yml) runs the rule tests on pushes and pull requests. A manual run on the default branch uses a dedicated x64 Linux runner labeled `blackrock-build` with Docker and the Android release environment secrets `BLACKROCK_KEYSTORE_B64` and `BLACKROCK_KEYSTORE_PASSWORD`. The build job receives the Safe Browsing client key from the `android-build` environment secret `BLACKROCK_SAFE_BROWSING_API_KEY`. APK signing credentials are confined to the signing job. A separate GitHub-hosted job in the release environment signs the candidate and checks the expected 64-character certificate fingerprint in `BLACKROCK_SIGNER_SHA256`. The PKCS#12 key alias is `blackrock`. Use the same signing identity across local and CI releases if they should update each other. The workflow uploads the verified signed APK and checksum as a GitHub Actions artifact. Public release publication can follow device verification.

## Media blocking

- IronFox initializes its customized uBlock Origin during onboarding with a downloaded extension. A uBlock filter would depend on that installation and its settings, and the generic media type also covers audio.
- Blackrock uses a separate WebExtension installed from APK assets through GeckoView's built-in extension controller. Gecko reserves the blocker ID for its built-in APK origin. The main runtime checks built-in provenance before granting private browsing access. The dedicated extension leaves IronFox's tracker filtering in place.
- Early URL rules block known raster requests and selected player frames. Response MIME rules cancel extensionless raster and video responses when Firefox exposes the headers. Native presentation rules hide video, known player frames and selected embedded images. Explicit attachment responses survive MIME filtering. The content script stops attached HTML video when it can identify it. Inline SVG and external SVG MIME are preserved for site interfaces. Gecko can render available alt text for failed external images and the stylesheet constrains the space they occupy.
- Request classification cannot fully distinguish visual media from files or data used by site features. CSS data URLs, blob-backed CSS backgrounds, ambiguous streams, service-worker caches, canvases, shadow DOM, inline SVG art, top-level image navigation, and direct uploads/downloads can fall outside some rules. Known autoplay restrictions are still inherited from IronFox. CAPTCHA, camera previews, visual editors, video calls and image-based authentication can be affected. From the browser menu, open Extensions → Emergency image restore. The button reloads the current web tab and allows new image requests for two minutes in that tab. Image filtering then resumes automatically, and already loaded remote images remain visible until navigation or reload. Video filtering stays active. A browser-wide 15-minute cooldown starts when the two-minute window ends and persists across browser restarts.
- Registration uses an asynchronous GeckoView startup API. First-launch deep-link races, update behavior and private-mode timing still need Android verification. The extension is presented as a built-in add-on and may be exposed in the inherited add-ons manager.

## Privacy and device safety

Blackrock inherits IronFox's Gecko baseline, telemetry removal, network policy, and hardened preferences. The extension processes request URLs and response types locally and introduces no filtering backend, Android permission, or account requirement. The fork disables the upstream app updater and has no separate background updater. It defaults to keeping tabs, history, cache, and download history when you quit. Android sandboxing separates its package data from other browser apps.

The first-party blocker declares no data collection, has no reporting endpoint, and restricts outgoing requests from its own extension pages through Content Security Policy. IronFox's inherited connections include Quad9 encrypted DNS, Mozilla services and add-on updates, and the IronFox proxy for Google Safe Browsing. Searches go to the selected search provider. Sites, their subresources, and optional add-ons can make their own requests. The source review found no new destinations in Blackrock’s media-blocking code. Runtime traffic and the downstream activities of third parties have not been independently verified. [IronFox network connections](https://ironfoxoss.org/docs/network-connections/)

IronFox documents a memory dynamic code loading mitigation incompatibility on GrapheneOS that can affect Firefox-based browsers at launch. Upstream also reports that its microG FIDO integration can affect GrapheneOS's storage DCL classification, and optional background UnifiedPush can hit a storage DCL limitation. Blackrock inherits these components and cannot attest to behavior on the Pixel 10 until measured. Leave GrapheneOS protections enabled during first verification. [Upstream compatibility details](https://ironfoxoss.org/docs/faq/#why-does-ironfox-crash-on-grapheneos)

## Tests

- `node --test blackrock/tests/*.test.cjs` passed four tests covering early image cancellation, MIME filtering, attachment handling, and player frame request scope.
- `python3 blackrock/tests/firefox_smoke.py` passed using desktop Firefox in a disposable headless profile with geckodriver. The local fixture verified the network cancellation of a raster image, CSS background and dynamically inserted WebP, header filtering for extensionless media, SVG display, audio playback, CSS hiding, and form submission.
- `./blackrock/check-upstream.sh` verified the release tag and commit against GitLab and the mirror.
- A temporary non-runnable APK verified signature, ARM64 package metadata, resources, and the checksum path on Android SDK Build Tools 35 and 37. The verifier rejected an incorrect signer fingerprint. The temporary APK was never installed.
- Public-page probes with desktop Firefox rendered DuckDuckGo results, Wikipedia, GitHub, and the public Gmail and ChatGPT landing pages. Wikipedia retained two visible image elements during the probe. Google presented a challenge, and Reddit, Outlook, the news site, the selected banking URL and Excalidraw produced incomplete or inconclusive results. No account login was attempted.
- A full ARM64 QA build of Blackrock 161.0 succeeded and passed Android release lint. The first package inherited the package-installer permission through the downloads library. Its rebuilt manifest removes that permission while allowing APK files to be downloaded and opened separately through the system installer.
- The rebuilt QA APK passed signature, package ID, launcher label, arm64-v8a, non-debuggable manifest, and byte-for-byte blocker asset checks. Inspection of the packaged Gecko library resources also confirmed the reserved add-on ID and packaged-origin guard. Its local debug signature is for QA only.
- The QA build lacks the Safe Browsing key. It installed and completed a cold launch on a Pixel 10 (frankel) with arm64-v8a, Android 17, GrapheneOS build 2026111801, and security patch 2026-11-05. The protected release, private-mode behavior, update persistence, accessibility, themes, site workflows, and performance remain pending.

On the Pixel, record ABI, OS build, security patch, and exploit protection status first. Then check search and navigation in Google and DuckDuckGo, links and layout on Wikipedia, feeds on Reddit, forms and files on GitHub, sign-in and compose flows in Gmail and Outlook, ChatGPT, a news site, a banking site, and a JavaScript-heavy app. Use a local fixture to measure media request counts and audio, then repeat in private mode. Compare cold startup, scrolling, tab switching, and memory with IronFox under the same network conditions. Verify TalkBack, gesture navigation, tabs, appearance and larger system font sizes. Seed Blackrock bookmarks, history, tabs, and a download before upgrading in place and confirm they persist. Device tests should preserve all existing data.

## Upstream updates

Run `./blackrock/check-upstream.sh` to compare the current pin with the official stable release. Scheduled CI performs the same check. Review release notes, rebase the small Blackrock changes, refresh the pin, and rerun the patch checks, browser fixture, ARM64 build and device test list. Keep stable and nightly package IDs, version codes and signer identities distinct as applicable. Retain upstream source and license notices when distributing.

## Android device administration

In Blackrock preferences under Security, **Request device admin** opens Android's opt-in Device Admin prompt. A device user can deactivate this role in Android settings and then uninstall Blackrock. Device Admin does not grant control of the VPN.

The **Enforce Tailscale VPN** switch requires Blackrock to be the Device Owner. For development, install the updated APK on an eligible test device with ADB enabled, then enroll the supplied receiver:

```sh
adb shell dpm set-device-owner org.blackrock.browser/org.mozilla.fenix.blackrock.BlackrockDeviceAdminReceiver
adb shell dpm list-owners
```

Android can reject enrollment when a device already has accounts, users or profiles, or another device owner. Use a clean test device for ADB enrollment. Install and sign in to Tailscale before enabling the switch. The switch sets Android's always-on lockdown policy and applies Tailscale's Android `ForceEnabled` restriction. Lockdown blocks network traffic while the tunnel is unavailable. The admin passphrase controls changes to VPN enforcement. Disabling the switch releases that VPN policy while Blackrock remains the Device Owner.
