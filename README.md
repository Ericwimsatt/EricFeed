# EricFeed

EricFeed stores private reading copies, builds a single EPUB, and tracks reading position online and offline. The web app uses Octane and the saved Shelves design tokens. The Manifest V3 extension uses the same capture function and tokens.

## UI development

Run `npm ci` once, then `npm run dev`. Open [the dev client](http://127.0.0.1:5173/) and choose **Open local library**. Vite picks up changes under `web/` and in the shared theme without a build step. This mode supports imports, favorites, and progress writes in its own SQLite library at `.ericfeed/ui-dev/`. To develop against the existing local library, start with `ERICFEED_DATA=.ericfeed npm run dev`.

To preview the UI with live data, sign in to [the hosted library](https://feeder.gingernet.net/) and copy the value of the `reader_session` cookie from Chrome DevTools under **Application → Cookies → https://feeder.gingernet.net**. In a private local zsh terminal, run the following and paste the value when prompted:

```zsh
read -rs 'ericfeed_session?Production reader_session: '
ERICFEED_PRODUCTION_SESSION="$ericfeed_session" npm run dev:production
unset ericfeed_session
```

Open [the dev client with production data](http://127.0.0.1:5174/). It reads the live library, reading copies, images, and import status. Favorites, progress sync, imports, and sign-out are blocked in this mode. Use the local mode to exercise those flows. The production session value is a credential. Keep it in the terminal prompt and stop the dev server when finished. If the session expires, sign in to the hosted library again and restart with the new value.

## Local library

Run `npm ci`, then `npm run build` and `npm start`. Open [the local library](http://127.0.0.1:4173/) and choose **Open local library**. The loopback server stores the SQLite library and reading packages under `.ericfeed/`. The repo excludes those private files.

**Download library EPUB** downloads verified articles and their available images, stores their packages on this device, and reports exclusions. Open an article and choose **Save to this device** to download it individually. The offline reader retains its shell and downloaded packages in browser storage. Sign out clears the browser’s offline library. The EPUB is a separate copy and remains in the browser’s download location.

Run `npm test` for the capture contract, SQL constraints, FT link selection, sign-in and authorization, sanitization, and progress integration checks. On Eric’s computer, `npm run seed -- /tmp/ericfeed-nightly` can restore the verified pilot set while the original pilot files remain available.

## Chrome extension

`npm run build` writes the unpacked extension to `dist-extension/`. After loading it in Chrome, open **Save links and settings** in the web app, choose **Pair Chrome extension**, and paste the one-time code into the popup along with the web app address. The extension can submit saves with its paired credential. On a readable article, **Load entire article** captures its rendered body. On a preview, **Save link only** leaves the entry under **Needs capture**. **Load entire publication** queues up to 40 recent links from its listing. For FT it uses the Alphaville listing.

## Hosted app

The Worker is at [EricFeed on Cloudflare](https://ericfeed-library.ericwimsatt.workers.dev/). The Worker binds the `ericfeed-library` D1 database and `ericfeed-reading-copies` private R2 bucket. The D1 schema has been applied. Local capture and reading data live in the local library.

Create a Google OAuth web client with the redirect URI `https://ericfeed-library.ericwimsatt.workers.dev/auth/google/callback`. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_ALLOWED_EMAIL` as Worker secrets. The first verified sign-in by the allowed account creates the owner profile. Cloudflare’s two UTC triggers run the import at 4 a.m. Pacific across daylight saving changes once the owner profile exists.

`npm run build:cloud` produces the Cloudflare build. An authenticated maintainer can deploy it with `npx cf deploy --prebuilt`.
