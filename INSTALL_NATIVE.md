# Install SHUSH on a Quest, from an iPhone

The native game is the Godot project in `native/`. The website is a separate build and this install does not change it.

You do not need a computer. You do not need developer mode, SideQuest, or a USB cable. The headset installs SHUSH from the Meta Horizon Store on a private **ALPHA** channel. Only people you invite can see it. That is also the path that makes the Meta account login and the entitlement check work.

Do the steps in order. Use Safari on the iPhone.

## 1. Create the Meta developer account

1. On the Quest, make sure you are signed into the account you play with. The iPhone should use that same Meta account.
2. In Safari, open [developers.meta.com](https://developers.meta.com/).
3. Sign in. If Meta asks you to create an organization, create one. Your own name is fine. You need to be an admin of that organization.
4. If a page asks you to accept a developer agreement, read it and accept it. The first store upload fails until an org admin has accepted the distribution agreement.

## 2. Create the Quest app

1. On the developer site, create a new app.
2. Choose **Meta Quest** (Horizon OS), not a phone app and not a web app.
3. Name it **SHUSH**.
4. When it asks for a package name, type this exactly, in lowercase:

```
com.shush.vr
```

5. Open the app, then **Development**, then **API**.
6. Copy the **App ID**. It is a number.
7. Copy the **App Secret**. If you only see a button to create it, create it and copy it before you leave the page. Treat it like a password.

The package name has to match the build. If the dashboard already has a different package name, the upload will be rejected. Create the app with `com.shush.vr` before the first upload.

## 3. Add the secrets on GitHub

Still in Safari.

1. Open [the gorilla-vr repository](https://github.com/adrienfavela2030-create/gorilla-vr).
2. Tap **Settings**. On a phone this may be under the row of tabs. Scroll sideways if you only see Code and Issues.
3. Open **Secrets and variables**, then **Actions**.
4. Tap **New repository secret** for each of these.

| Name | Value |
| --- | --- |
| `META_APP_ID` | The App ID number |
| `META_APP_SECRET` | The App Secret |
| `ANDROID_KEYSTORE_PASSWORD` | A password you invent, at least 16 characters |

Write the keystore password down in Notes. The workflow builds the same signing key from that password every time. **Do not change it** after the first upload that Meta accepts. A different password is a different signature, and the store will refuse the update.

Leave `ANDROID_KEYSTORE_BASE64` empty. That secret is only for someone who already has a keystore file from a computer. If it is set, the workflow uses that file instead of the password, and the alias inside the file must be `shush` unless you also set `ANDROID_KEY_ALIAS`.

Optional secrets:

| Name | Value |
| --- | --- |
| `SHUSH_API_URL` | The Cloudflare worker URL, with no slash at the end, once that worker is deployed |
| `META_USER_TOKEN` | A dashboard user token, only if you are not using the App Secret |

You do not edit a file on the phone. The workflow copies the App ID into the store build. Until those secrets exist, the game stays on the offline player and nothing is sent to the store.

## 4. Run the workflow

1. In the same repository, open **Actions**.
2. Tap **Quest APK** on the left.
3. Tap **Run workflow**, leave the branch on `main`, and start it.
4. Wait until the **Quest APK** job is green. The **Quest ALPHA** job stays green and does nothing until the three secrets above are saved. After you save them, run the workflow again.
5. Open the Quest ALPHA job. A successful upload prints a build id. If it says you must accept the Developer Distribution Agreement, open the legal-documents link from the log in Safari, accept it as the org admin, and run the workflow again.

Each run uses a higher version number, so Meta accepts it as an update. The age group sent with the build is **TEENS_AND_ADULTS**, because BE THE MONSTER has gore.

## 5. Invite yourself and install on the headset

1. Back on [developers.meta.com](https://developers.meta.com/), open the SHUSH app.
2. Open **Distribution**, then **Release channels**, then **ALPHA**.
3. Add your Quest account email as a user, or copy the channel invite link.
4. Put on the headset. Open the invite from the email, or open the store and look for SHUSH on the test channel.
5. Install it. It will not appear in the public store.

Launch SHUSH. The headset account signs in on its own. If the entitlement check fails, the build is not on a channel your account can see, or the App ID in the secrets does not match this app. The game then stays on the offline player and says so. That is not a Meta login.

You are a legless monkie. You move by pushing the world with your hands. The main lobby and the BE THE MONSTER lobby share the room word. The hunt lobby has four vote screens. Y on the left controller opens the owner panel for the verified owner, and the co panel for the co-owner. The co panel does not grant VIP.

## What the ALPHA job is doing

The debug job always builds `shush-quest-debug.apk` and uploads it as an Actions artifact. That file is debug-signed. The store will not take it.

The ALPHA job runs only when the secrets are set. It signs a release APK, checks the Quest manifest (`com.shush.vr`, arm64 only, version from the run number, VR category, head tracking, Quest 2 / Quest 3 devices), and uploads it with `ovr-platform-util` to the ALPHA channel. If a secret is missing, that job ends green and skips the upload.

## Optional: sideload from a computer

Skip this if you only have the iPhone and the Quest. A store build is the install path.

Someone with a computer can download the debug artifact `shush-quest-debug-apk` from the Actions run and sideload it. Developer mode has to be on for the headset (Meta Horizon phone app, headset settings, developer mode), and the headset has to allow USB debugging. Then either Meta Quest Developer Hub, SideQuest, or `adb install -r shush-quest-debug.apk` will install it. A sideloaded debug build does not get the store entitlement unless it was built with the App ID secret and the account is a member of the app.
