# SHUSH

A WebXR monkie. You move by pushing the world with your hands. There is no joystick walk.

**Play:** https://cdn.jsdelivr.net/gh/adrienfavela2030-create/gorilla-vr@19973d87553819ea2211b7acafa79c03885bb4f1/index.html

That commit link is the build that is actually SHUSH. The `/main/` addresses on raw.githack and jsDelivr were still serving a cached older page when this was published. GitHub Pages at https://adrienfavela2030-create.github.io/gorilla-vr/ is not turned on: the token available here got HTTP 403, `Resource not accessible by integration`, from the Pages API.

The entry point is `index.html` at the repo root. Styles and modules use relative paths, so the same files work at the site root, under `/gorilla-vr/`, and under a branch path on raw.githack. It loads three.js r128 and PeerJS from public CDNs. It is a static site: no build step and no account server.

## How to play

- **Quest:** open the link in the Meta Quest Browser and tap **Enter VR**. Plant your hands and push to move. Grip grabs. The primary button hops. The stick snap-turns. Stick click respawns. Y on the left controller opens owner tools after this device's key is set.
- **Phone or desktop:** drag the left or right side of the screen to swing that arm. Drag the top band to look. **L Grip** and **R Grip** hold a grab. **F** hops. **V** swaps the camera. **R** respawns. **M** opens the menu. **Y** toggles the owner panel when this browser has unlocked it. You can also tap the plates, the computer keys, and the shop.

The lobby computer is **ShushOS**. It sets your name, your monkie color, a room code, and the room mode. A separate handheld screen sits beside the CRT.

## Monkie

Everyone is a monkie unless the room mode is **BE THE MONSTER**. That mode is chosen on the computer, and only the room host can change it. Gore and ripping stay inside that mode.

The other bodies are still here once that mode is on:

- **The Original** — short lunge. Unlocked from the start.
- **The Brute** — heavier push, ground slam. Unlocks when you enter the warehouse.
- **The Digger** — shovel. Unlocks when you enter the backrooms.
- **Chainsaw Head** — spinning saw. Unlocks when you enter the arena.

## Zolts

Zolts are kept in this browser. The mines have ore you hit with a pickaxe. Grab a chunk to collect zolts. The lobby shop sells a cap, shades, a pickaxe, and a backpack. Hold a backpack behind your shoulder and let go to wear it. Reach over that shoulder to pull a stored item back out.

## What this host cannot do

Progress, the name, the color, zolts, and the backpack are stored in `localStorage` on this device. They are not checked by a server. Anyone who can edit that storage can change them.

Meta account login is not active. The sign-in screen has a Log in with Meta button that does nothing until three things exist: a Meta developer app, an OAuth redirect on this site, and a backend that verifies the token. A saved Meta token is not trusted without that verifier. A web page cannot read the account signed in on a Quest headset. That requires a native Quest build.

VIP is not implemented. The glass room in the lobby stays shut.

The owner label is **vxfs**. Typing that name does not open the owner panel. The panel unlocks with a key saved as a hash on one browser. Kicks and bans are enforced by the PeerJS room host for that session only. They are not global, and a new peer id walks around a ban. Real owner powers and persistent bans need a backend.

Multiplayer is peer-to-peer through the public PeerJS broker (`0.peerjs.com`). It is not server-authoritative. If that broker does not answer, room creation fails in the open and the game says so. Two clients in one room were not verified on a headset in this build.

## Local preview

Serve the folder over HTTP (modules will not load from `file://`):

```
python3 -m http.server 8080
```

Then open `http://127.0.0.1:8080/`. Add `?fast=1` to shorten the loading sequence and skip the sign-in screen.
