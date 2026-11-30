# Blackrock
<p align="center"><img src="patches/fenix-overlay/app/src/release/ic_launcher-web.webp" alt="Blackrock faceted obsidian logo" width="128"></p>

**A text-first Android browser for a quieter web.**

Blackrock is an Android browser based on [IronFox v161.0](https://gitlab.com/ironfox-oss/IronFox/-/releases/v161.0). It keeps ordinary web pages and a native browser toolbar while suppressing visual media. Its Android package is `org.blackrock.browser`.

## Project status

Blackrock is in development. The ARM64 QA build has been built, checked, and launched on a Pixel 10 running GrapheneOS. The QA build does not include Google Safe Browsing. Full Android compatibility, private-tab filtering, and performance testing are still pending.

## Browsing

The default layout puts the address field and navigation at the bottom. The phone toolbar includes Back, Forward, a customizable shortcut, the tab switcher, and the menu. Site information remains beside the address. The homepage includes search, bookmarks, and optional shortcuts or recent history. Blackrock follows Android appearance, adds a Forest dark palette, and inherits IronFox’s OLED theme option and accessibility settings.

Blackrock packages media blocking locally. The extension is intended to run in regular and private tabs, and its status is documented in the existing settings. IronFox's uBlock Origin configuration and onboarding remain available for ad and tracker blocking.

## Install and update on GrapheneOS

Only use an APK accompanied by its SHA-256 checksum and a signing certificate you trust. If you built it locally, the package and checksum appear in `outputs/blackrock/` after signing and verification.

1. Run `sha256sum -c blackrock-161.0-arm64-v8a.apk.sha256` next to the APK and verify its signing certificate with Android SDK `apksigner verify --print-certs`.
2. Open the APK in GrapheneOS's package installer, or install with `adb install -r blackrock-161.0-arm64-v8a.apk` on an authorized device.
3. For updates, use the same package ID and signing key with a newer Android version code. Stop if Android rejects the signature or version. An uninstall would remove Blackrock's local data.

`blackrock/device-info.sh` reads device model, ABI, build, and security patch from an authorized ADB device. Blackrock defaults to retaining normal browsing data when you quit. Private browsing follows Gecko's private-session lifecycle. The build and signing scripts never run a device wipe or app data clear.

Start with GrapheneOS's normal exploit protection settings. Upstream documents a potential launch crash when memory-based dynamic code loading is blocked, even with its standard hardening. Blackrock has no mitigation workaround and makes no changes to GrapheneOS settings. See [Security, privacy, and limitations](docs/BLACKROCK.md) and the [IronFox GrapheneOS FAQ](https://ironfoxoss.org/docs/faq/#why-does-ironfox-crash-on-grapheneos).

## Build and maintain

See [build, signing, verification, and testing](docs/BLACKROCK.md). The IronFox patch queue and overlays are included with pinned Mozilla sources fetched by the upstream build. The preserved [IronFox project documentation](IRONFOX-UPSTREAM.md), [license notices](LICENSES.md), and [source license](COPYING.txt) describe the upstream distribution and attribution. Blackrock is an independent fork of IronFox and Mozilla Firefox.
