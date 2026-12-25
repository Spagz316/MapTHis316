# Planes relay (Cloudflare Worker)

The free plane feeds (adsb.lol, adsb.fi) block maps on other websites, so Live planes needs a small relay that asks
the feeds for the map. It runs free on your own Cloudflare account. It only answers plane questions and only lets
https://spagz316.github.io read the answers.

## Set it up on your phone (about 10 minutes)

1. Go to dash.cloudflare.com and sign up with your email. Confirm the email Cloudflare sends you.
2. In the menu, open **Workers & Pages** (under Compute), then tap **Create**, then **Start with Hello World!**.
3. Name it `planes` and tap **Deploy**. The first time, Cloudflare asks you to pick a workers.dev name; any name is fine.
4. Tap **Edit code**. Select all the sample code and delete it.
5. Open this file, select all and copy it: `relay/planes-worker.js` in the MapTHis316 repo
   (raw view: https://raw.githubusercontent.com/Spagz316/MapTHis316/main/relay/planes-worker.js).
   Paste it into the Cloudflare editor and tap **Deploy**.
6. Copy the Worker's address, like `https://planes.yourname.workers.dev`. Opening it should say
   "MapTHis316 planes relay is running."
7. On the map, open the layers menu, turn on **Live planes**, tap **Planes relay address**, paste the address and tap **Save**.

The free plan allows 100,000 requests a day. The map asks about every 12 seconds while Live planes is on.

## Let Cloudflare update it from GitHub (no pasting)

Once the `planes` Worker exists, Cloudflare can pull the code straight from this repo whenever `relay/` changes on
main. `relay/wrangler.toml` tells it what to deploy; its `name` must stay `planes`, the same as the Worker.

1. In Cloudflare, open **Workers & Pages** and tap the **planes** Worker.
2. Tap **Settings**, then **Build** (also called Builds), then **Connect**.
3. The first time, GitHub asks you to install and authorize the **Cloudflare Workers and Pages** app. Picking
   **Only select repositories** with `MapTHis316` is enough.
4. Pick your GitHub account, the `MapTHis316` repository and the `main` branch.
5. Set **Root directory** to `relay`. Leave **Build command** empty and **Deploy command** as `npx wrangler deploy`.
6. Save (or **Connect**). Cloudflare deploys it straight away, and again after every push that changes the relay.
7. Optional, to skip builds when only the map changes: under **Build watch paths**, set **Include paths** to `relay/*`.

The address stays the same, so nothing changes on the map.

Connected Dec 19, 2026: the planes Worker now deploys by itself from `relay/` on main.

# Walkie-Talkie relay (Cloudflare Worker)

The Walkie-Talkie on the New England Trucking Map passes voice between phones on the same channel. It needs a small
relay that runs free on your own Cloudflare account (the same account as the planes relay is fine). It carries voice
only between people on the same channel, at the moment they talk, and keeps nothing: no recordings, no logs, no
accounts. People pick a call sign on their phone; there's no sign-up. Light use costs nothing on the free plan.

## Set it up from your phone (about 5 minutes, no computer)

Cloudflare builds it straight from this repo, using `relay/walkie/wrangler.toml` (Worker name `walkie`, one Durable
Object per channel, the free-plan kind).

1. In Cloudflare, open **Workers & Pages**, tap **Create application**, then **GitHub**.
2. Pick the `MapTHis316` repository.
3. Name the project `walkie` (it has to match the settings file).
4. Set the root directory (path) to `relay/walkie`. Leave the build command empty and the deploy command as
   `npx wrangler deploy`.
5. Tap **Save and Deploy**. When it finishes, open the Worker's address, like `https://walkie.yourname.workers.dev`.
   It should say "MapTHis316 Walkie-Talkie relay is running."
6. On the map, open the **New England Trucking Map**, open the layers menu, turn on **Walkie-Talkie** (Trucking section)
   and pick your call sign. In the Walkie-Talkie chip, open **Settings**, paste the address into **Relay Address** and
   tap **Save**. `https://` is fine; the map turns it into `wss://`.
7. Everyone who should hear each other puts the same relay address in their map.

After that, any change to the relay on main redeploys it by itself.

## Or from a computer

1. On a computer, download the MapTHis316 repo (on GitHub: **Code**, then **Download ZIP**) and unzip it.
2. Open a terminal in the `relay` folder and run:
   `npx wrangler login` (a browser window opens; tap **Allow**), then
   `npx wrangler deploy -c talk-wrangler.toml`
3. It prints the Worker's address. Then do steps 6 and 7 above.

Free plan limits: 100,000 requests a day and a generous amount of Durable Object time. Each time someone joins a channel
is one request, and voice only flows while someone holds the talk button, so a group of drivers stays well inside it.
The relay caps each press at 30 seconds, one key-up every 2 seconds per phone, and 50 people per channel. It only
answers the MapTHis316 website and the Android app.

# Key server (Cloudflare Worker)

`keys/keys-worker.js` lets friends and beta testers use the keyed feeds (Diesel Price, Live Traffic, 511, Work Zones) through your
keys without having their own. Your keys live only in Cloudflare as secrets. They are never in this repo, in the map's
files, in backups or on anyone's phone. The server only passes on the exact requests the map makes, only for your
website and the Android app, with a limit of 240 requests a minute for each phone.

A feed works only when it's listed in `FEEDS` in `keys/wrangler.toml` **and** its secret is set. MJ picked `eia` and
`here` (Dec 20). The others stay off because their terms limit sharing a key:

| Feed | `FEEDS` name | Secret name | Terms |
| --- | --- | --- | --- |
| Diesel Price (U.S. EIA) | `eia` | `EIA_KEY` | Fine. Public data; credit EIA. Shared for 12 hours. |
| Live Traffic (HERE) | `here` | `HERE_KEY` | Each phone's own request passed through is allowed; one answer can't be shared between users, so nothing is shared. HERE's end-user terms must be shown. |
| Live Traffic (TomTom) | `tomtom` | `TOMTOM_KEY` | The free licence may cover only your own testing, and sharing results between users isn't allowed. |
| 511 Connecticut (CTroads) | `ct511` | `CT511_KEY` | Site terms forbid passing its content on without CTDOT's written consent. Also limited to 10 calls a minute. |
| 511 NH, VT, ME (New England 511) | `ne511` | `NE511_KEY` | The keyed feed has no terms of its own that we could find. |
| Work Zones (MassDOT, Build 133) | `wz` | `WZ_KEY` | Free key from api-app.massdot-swzm.com (My Account). MassDOT publishes the same work zones as an open, public-domain (CC0) file, so passing them on should be fine; check MassDOT's API terms when you sign up. Each phone's request is passed through, kept 60 seconds. |
| Live Truck Parking (TPIMS, Build 136) | `tpims` | none | No key: the states' public truck parking files (Illinois, Kentucky, Minnesota, Ohio). Ohio's is on a plain http address a web page can't read, so Ohio needs this; the others are a fallback when their server doesn't let a web page read them. Counts are shared 2 minutes, site lists a day. |

## Set it up from your phone (about 10 minutes, no computer, no pasting code)

1. In Cloudflare, open **Workers & Pages**, tap **Create application**, then **GitHub**.
2. Pick the `MapTHis316` repository.
3. Name the project `keys` (it has to match the settings file).
4. Set the root directory (path) to `relay/keys`. Leave the build command empty and the deploy command as
   `npx wrangler deploy`.
5. Tap **Save and Deploy** and wait for the build to finish.
6. Open the new **keys** Worker, then **Settings**, then **Variables and Secrets**.
7. Tap **Add**, pick **Secret**, name it **EIA_KEY**, type your EIA key as the value, and save. Type keys only here.
8. Do the same for **HERE_KEY** with your HERE key. (TomTom and 511 stay off; a secret does nothing until its feed is
   also listed in `FEEDS`.)
9. Open the Worker's address (Settings, Domains & Routes, the workers.dev one). It should say the key server is running.
10. In the map: Layers, Live Planes & Ships, **Key Server Address**. Paste that address and tap Save. It shows which
    feeds it passes on. Give friends the same address.

To switch a feed on or off later, change `FEEDS` in `keys/wrangler.toml` on GitHub; Cloudflare rebuilds it by itself.
Live traffic through the key server stops for the day after `HERE_DAILY_CAP` tiles (1,000 by default, set in `keys/wrangler.toml`), so nobody can use up your HERE allowance. It starts again at midnight UTC.

Test the Worker on a computer with `node relay/keys/test-keys.mjs`. The Walkie-Talkie relay's tag check: `node relay/test-talk.mjs`.
