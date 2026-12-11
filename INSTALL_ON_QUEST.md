# Install SHUSH on a Quest

SHUSH is a Quest Browser game. Phones and desktop computers show a stop screen. Add `?dev=1` only when you are testing on a computer. Do not share that link as the way to play.

The page is a Progressive Web App. Meta’s packager accepts `display: standalone`. That is what `manifest.webmanifest` uses.

## Path 1. Install from the Quest Browser

This is the path to use first. No PC tools.

1. Put the headset on and open the **Meta Quest Browser**.
2. Paste the play link. It has to be `https`. The commit build is on jsDelivr. After GitHub Pages is turned on, use `https://adrienfavela2030-create.github.io/gorilla-vr/`.
3. Wait until the page loads. On a Quest it should offer **Enter VR**, not the stop screen.
4. Open the browser menu (the three dots, or the menu button on the browser bar).
5. Choose **Install app** or **Add to library**. The wording varies by browser version. If you do not see it, reload once so the manifest and service worker finish, then open the menu again.
6. The icon appears in the app library under **Unknown sources** or as an installed web app. Open it from there next time. It fills the view (`standalone`) and can cache the game files for a later launch on the same network.

To remove it: library, the app, uninstall.

## Path 2. Sideload an APK

Do this when you want an install file, or a build you can upload to a release channel. You need a PC.

### Turn on developer mode

1. Install the **Meta Horizon** phone app and sign in with the same account as the headset.
2. In the phone app, open the headset, then **Headset settings**, then **Developer mode**. Turn it on. If the switch is missing, create a developer organization at [developer.oculus.com](https://developer.oculus.com/) and add this account.
3. Put the headset on, accept the USB debugging prompt the first time you plug it into the PC.

### Install a sideload tool

Use one of these:

- **Meta Quest Developer Hub** from the Meta developer downloads. Connect the headset with a data USB cable. Use the device page to install an APK.
- **SideQuest**: install SideQuest on the PC, connect the headset, and use **Install APK**.

Android Platform Tools (`adb`) also works:

```bash
adb devices
adb install -r app-release-signed.apk
```

After it installs, look in the headset library under **Unknown sources**.

### Build the APK

Meta’s current packager (checked against their docs dated November 25, 2026) is `@meta-quest/bubblewrap-cli` 1.24.1, not a one-shot `ovr-platform-util create-pwa` in the newer guide. The older platform utility can still package a PWA if you already have it:

```bash
ovr-platform-util create-pwa -o shush.apk --web-manifest-url https://YOUR-HOST/manifest.webmanifest --package-name com.shush.game
```

The Bubblewrap path is the one their packaging page tells you to follow.

1. Publish the site on HTTPS first. Bubblewrap reads the live manifest. GitHub Pages is the right host. jsDelivr commit URLs change every release and make a poor permanent app id.
2. On the PC, install Node.js 18 or newer. Java is also required. Bubblewrap can download a JDK and the Android command-line tools the first time if you let it.
3. Install the CLI:

```bash
npm install --global @meta-quest/bubblewrap-cli
bubblewrap --version
```

4. In an empty folder:

```bash
bubblewrap init --manifest=https://adrienfavela2030-create.github.io/gorilla-vr/manifest.webmanifest --metaquest
```

5. At the prompts:
   - App mode: **immersive** (it should open into WebXR).
   - Package name: `com.shush.game` (keep this forever if you update the app).
   - Display: the manifest is already `standalone`, which Meta requires. Do not switch the packaged manifest to `fullscreen`. Meta’s packager accepts `standalone` or `minimal-ui` only.
   - Signing: let it create a keystore, then save the keystore file and the passwords somewhere safe. Every update must use the same key.
6. Build:

```bash
bubblewrap build
```

The signed file is `app-release-signed.apk`. Sideload it with Developer Hub, SideQuest, or `adb install -r`.

7. If the install opens the browser instead of the app, publish `/.well-known/assetlinks.json` on the same host. Bubblewrap prints the file. It proves the site and the APK belong together.

The older `ovr-platform-util` download is listed with Meta’s platform tools if you need to upload a finished APK to a release channel later. Packaging itself is the Bubblewrap step above.

## Why this environment did not attach an APK

This build machine has Java, and it does not have the Android SDK, `adb`, `@meta-quest/bubblewrap-cli`, or `ovr-platform-util`. Bubblewrap’s first run downloads the SDK and then asks for a keystore password in an interactive prompt. The manifest also has to be on an HTTPS host you control before `bubblewrap init` can fetch it. GitHub Pages for this repo is still off (the Pages API returned 403 here). There is no signed APK to upload, and this agent’s GitHub token cannot publish a Release.
