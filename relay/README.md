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
