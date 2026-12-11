# SHUSH

A WebXR monkie. You move by pushing the world with your hands. There is no joystick walk.

**Play:** https://cdn.jsdelivr.net/gh/adrienfavela2030-create/gorilla-vr@19973d87553819ea2211b7acafa79c03885bb4f1/index.html

That commit link is the build that is actually SHUSH. The `/main/` addresses on raw.githack and jsDelivr were still serving a cached older page when this was published. GitHub Pages at https://adrienfavela2030-create.github.io/gorilla-vr/ is not turned on: the token available here got HTTP 403, `Resource not accessible by integration`, from the Pages API.

The entry point is `index.html` at the repo root. Styles and modules use relative paths, so the same files work at the site root, under `/gorilla-vr/`, and under a branch path on raw.githack. It loads three.js r128 and PeerJS from public CDNs. It is a static site: no build step and no account server.

## How to play

Open the link in the **Meta Quest Browser** and tap **Enter VR**. Plant your hands and push to move. Grip grabs. The primary button hops, or turns a shapeshifter. The stick snap-turns. Stick click respawns. Y on the left controller opens the owner or co-owner panel when this account is allowed to see it.

Phones and desktop browsers get a stop screen. Testers add `?dev=1` (and `?fast=1` to skip the intro). That override is not the way to play.

Install steps are in `INSTALL_ON_QUEST.md`. The account server is in `DEPLOY.md`.

The lobby computer is **ShushOS**. Color sliders run from 1 to 9. A room word is shared by the two lobbies: `main/BIG` and `btm/BIG` are different rooms with the same word. Walk through the hunt door and the word follows you.

## Hunt

In the BE THE MONSTER lobby, four TVs run a 20 second map vote (Backrooms, Facility, Warehouse) and then a 20 second mode vote. The modes are shuffled: One Monster, Two Monsters, Shapeshifter, Infection. Most votes win. A tie is random. A VIP vote counts double. The hunt lasts two minutes, with a sonar call every 45 seconds. When it ends, or you are caught, you return to that lobby. Gore and ripping run only during the hunt.

## Levels

XP comes from visiting, finishing a hunt, winning, and mining. The Original is the starter. The others unlock at levels 20, 40, 60, 80, and 100: Brute, Digger, Chainsaw Head, Stalker, Colossus.

## Panels

**Owner (`vxfs`)** can search a signed-in player, give or remove VIP, kick, ban for 10 minutes or forever, unban, give or take zolts, give XP, teleport, bring a player, fly, noclip, freeze, change the map, force a vote, mute, hide a nameplate, announce, and close the room.

**Co-owner (`caydeeagoat_80895`)** can do all of that except give or remove VIP and change roles.

With the server deployed, those actions are checked against the Meta account id. Typing the name does nothing. With no server, a device key can open the owner panel and the panel says the powers are not verified.

## What stays on the device until the server is set

Zolts, XP, friends, and the color are local until `?api=` points at the worker in `DEPLOY.md`. After that, the worker’s copy is the one that counts. A modified client can still ignore a freeze. It cannot ignore a ban on the next sign-in.

A web page cannot read the Quest’s signed-in Meta user. That needs a native app and the Platform SDK. See `DEPLOY.md`.

Multiplayer movement is still peer-to-peer through `0.peerjs.com`. It is not a simulation server.

## Local preview

```
python3 -m http.server 8080
```

Open `http://127.0.0.1:8080/?dev=1&fast=1`. Without `dev=1` the stop screen stays up.

## Quest performance

Shadows are off. The pixel ratio is capped. On a Quest the body spheres use fewer segments than on a desktop test, with smooth normals so they stay round. Real lightmaps and GPU texture compression are not in this static build. A native Unity project would also get the Platform SDK login and a lower, more predictable frame time. The draw-call cost to watch is the computer key caps, each with its own label.
