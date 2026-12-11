# BE THE MONSTER

A WebXR creature simulator. You move by pushing the world with your hands. There is no joystick walk.

**Play:** https://raw.githack.com/adrienfavela2030-create/gorilla-vr/main/index.html

The entry point is `index.html` at the repo root. It loads three.js r128 and PeerJS from public CDNs, then the modules in `js/`. It is a static site: no build step, no account server.

## How to play

- **Quest:** open the link in the Meta Quest Browser and tap **Enter VR**. Plant your hands and push to move. Grip grabs. The primary button uses your creature's ability. The stick snap-turns. Stick click respawns.
- **Phone or desktop:** drag the left or right side of the screen to swing that arm. Drag the top band to look. **L Grip** and **R Grip** hold a grab. **F** uses the ability. **V** swaps the camera. **R** respawns. **M** opens the menu. You can also tap the plates in the lobby.

## Creatures

- **The Original** — balanced, short lunge. Unlocked from the start.
- **The Brute** — heavier push, ground slam. Unlocks when you enter the warehouse.
- **The Digger** — shovel. Unlocks when you enter the backrooms. Dig the mounds.
- **Chainsaw Head** — spinning saw. Unlocks when you enter the arena. While it runs, grabs and head contact tear faster.

## Gore

On by default. **Low** uses fewer chunks and no floor stains. **Off** drops the limb without blood, bone, or veins. A hard throw bends an arm or hand (crack). Only a very hard impact knocks a creature out, and it gets back up. Practice creatures in the arena are local dummies, not networked players.

## What this host cannot do

Progress, the name, and settings are stored in `localStorage` on this device. They are not checked by a server.

Meta account login is not implemented. The official flow needs a Meta app, a backend, and a redirect this static page cannot safely complete.

VIP is not implemented. Nothing in the client can grant it. The glass room in the lobby stays shut.

Multiplayer is peer-to-peer through the public PeerJS broker (`0.peerjs.com`). It is not server-authoritative. If that broker does not answer, room creation fails in the open and the game says so. Two clients in one room were not verified on a headset in this build.

## Local preview

Serve the folder over HTTP (modules will not load from `file://`):

```
python3 -m http.server 8080
```

Then open `http://127.0.0.1:8080/`. Add `?fast=1` to shorten the loading sequence.
