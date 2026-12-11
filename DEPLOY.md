# Deploy the SHUSH server

The game on jsDelivr stays a static page. Accounts, bans, VIP, zolts, XP, and friends become real when this worker is deployed and the page is pointed at it. Until then the game keeps the on-device profile and says so.

You need a free Cloudflare account. The worker uses one KV namespace. That fits the Workers free plan. No credit card is required for the free plan.

## 1. Meta app, if you want real Meta login

1. Go to https://developers.facebook.com/apps and create an app. Add the Facebook Login product.
2. In Facebook Login settings, set the Valid OAuth Redirect URI to the exact page people open. For GitHub Pages that is `https://adrienfavela2030-create.github.io/gorilla-vr/`. Add the jsDelivr origin only if Meta accepts it. A `raw.githack.com` or `cdn.jsdelivr.net` URL is a poor redirect because those hosts are not yours. Prefer Pages.
3. Copy the App ID and App Secret. Do not put the secret in the game files.

The Quest headset will not hand its signed-in user to this web page. Automatic headset login needs a native Quest build with the Meta Platform SDK. This worker only finishes the web OAuth code exchange.

## 2. Cloudflare

From the `server` folder:

```bash
npx wrangler login
npx wrangler kv namespace create SHUSH
npx wrangler kv namespace create SHUSH --preview
```

Paste the two ids into `server/wrangler.toml` in place of `REPLACE_WITH_KV_ID` and `REPLACE_WITH_PREVIEW_KV_ID`.

`OWNER_HANDLE` is already `vxfs`. `COOWNER_HANDLE` is already `caydeeagoat_80895`. After the first real Meta login, copy the numeric id from the worker logs or from `/v1/me` and set `OWNER_META_ID` and `COOWNER_META_ID`. The numeric id is the lock. The handle match is only a stand-in until that id is set.

Secrets:

```bash
npx wrangler secret put META_APP_SECRET
npx wrangler secret put DEV_LOGIN_KEY
```

Put the Meta app id in `wrangler.toml` as `META_APP_ID`. Leave it blank if you are not ready. `DEV_LOGIN_KEY` turns on a temporary sign-in so you can test the owner panel before Meta approves the app. It is not a Meta login. Turn it off later with `npx wrangler secret delete DEV_LOGIN_KEY` and redeploy.

```bash
npx wrangler deploy
```

The command prints a URL like `https://shush.<your-account>.workers.dev`.

## 3. Point the game at the worker

Open the game with `?api=` set to that URL once:

`https://cdn.jsdelivr.net/gh/adrienfavela2030-create/gorilla-vr@COMMIT/index.html?api=https://shush.<account>.workers.dev`

The page remembers it in this browser. To bake it into a build, set `CONFIG_API` in `js/api.js` and ship that commit.

On the sign-in screen, Log in with Meta starts the OAuth redirect when the worker reports that Meta is configured. Dev sign-in appears only when `DEV_LOGIN_KEY` is set. Use the handle `vxfs` with the dev key to open the owner panel, and `caydeeagoat_80895` for the co panel.

## 4. What the server actually checks

Every admin call sends the session token. The worker loads that account and allows the action only if the Meta id, or the handle before the id is set, is the owner or the co-owner. A co-owner who calls give-VIP gets HTTP 403. A banned account gets 403 on every later call, including a new browser, until an owner or co-owner unbans them. Zolts and XP are the numbers stored in KV. The page copies them down. A modified client can still ask for a mine reward, but the worker rate-limits that, and it cannot edit another player's row.

Movement cheats, fly, and noclip on your own machine are still local. Kick, freeze, bring, and close-room arrive as inbox messages the client applies. Someone running a modified page can ignore a freeze. They cannot ignore a ban, because the next sign-in and the next presence update are refused.

## 5. GitHub Pages

This environment could not enable Pages (the API returned 403). In the GitHub repo: Settings, Pages, Deploy from branch `main`, folder `/ (root)`. Then use `https://adrienfavela2030-create.github.io/gorilla-vr/` as the Meta redirect URI.
