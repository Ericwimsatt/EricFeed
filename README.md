# feeder

feeder stores reading copies, builds a single EPUB, and tracks reading position online and offline. The web app uses Octane and the saved Shelves design tokens. The Manifest V3 extension uses the same capture function and tokens.

## UI development

Run `npm ci` once, then `npm run dev`. Open [the dev client](http://127.0.0.1:5173/) to open the library. Vite picks up changes under `web/` and in the shared theme without a build step. This mode supports imports, favorites, and progress writes in its own SQLite library at `.ericfeed/ui-dev/`. To develop against the existing local library, start with `ERICFEED_DATA=.ericfeed npm run dev`.

Run `npm run dev:production` and open [the dev client with production data](http://127.0.0.1:5174/). This preview reads the live library, reading copies, images, and import status. Use local mode to test writes.

## Local library

Run `npm ci`, then `npm run build` and `npm start`. Open [the local library](http://127.0.0.1:4173/) to open the library. The loopback server stores the SQLite library and reading packages under `.ericfeed/`. The repo excludes those private files.

**Download library EPUB** downloads verified articles and their available images, stores their packages on this device, and reports exclusions. Open an article and choose **Save to this device** to download it individually. The offline reader retains its shell and downloaded packages in browser storage. The EPUB is a separate copy and remains in the browser’s download location.

**Favorites** appears above **Recently added**. Use the article menu to add or remove a favorite. The reader downloads Favorites with verified copies automatically when you open the library online on each device.

Run `npm test` for the capture contract, SQL constraints, FT link selection, shared extension saves, sanitization, and progress integration checks. On Eric’s computer, `npm run seed -- /tmp/ericfeed-nightly` can restore the verified pilot set while the original pilot files remain available.

## Install the web app

Open [the hosted library](https://feeder.gingernet.net/) or the built local app at [127.0.0.1:4173](http://127.0.0.1:4173/). In Chrome or Edge, choose **Install feeder** from the library menu when it appears, or use the browser’s install control. On iPhone or iPad, open feeder in Safari, then choose **Share → Add to Home Screen** and enable **Open as Web App** if shown. On Mac Safari, choose **File → Add to Dock**.

Open the installed app once while online. Use **Download library for offline reading** in the library menu or **Save to this device** in an essay’s menu. Wait for the download to finish before disconnecting.

## Android viewer

The Android viewer bundles the reader and uses the hosted feeder library over Wi-Fi or mobile data by default. The viewer loads the latest library when you open or return to it. Choose **Save to this device** from an essay’s menu or **Download library for offline reading** from the library menu to keep verified copies in app-private storage. Check the offline count and any download exclusions before disconnecting.

Install a JDK and Android SDK Platform 35 with Build Tools 35.0.0. Set `JAVA_HOME` and `ANDROID_HOME`, then run `npm ci` and `bash android/build.sh`. Keep the generated debug keystore in `android/build/` to update the installed app with the same signature. Set `SERIAL` to the phone’s ID from `adb devices -l`, then install and launch the viewer.

```sh
adb -s "$SERIAL" install -r android/build/ericfeed-debug.apk
adb -s "$SERIAL" shell am start -n dev.ericfeed.viewer/.ReaderActivity
```

For local development, choose **Library backend → Local dev (USB)** from the Library menu or the connection error screen. Run the local library on the Mac and forward its port to the phone with USB debugging enabled.

```sh
PORT=4174 npm start
```

In a second terminal, forward the port.

```sh
adb -s "$SERIAL" reverse tcp:4174 tcp:4174
```

Choose **Library backend → Production** before traveling if you switched to local dev. Each backend has its own offline copies, and reading positions on the phone.

## Chrome extension

`npm run build` writes the unpacked extension to `dist-extension/`. Load it in Chrome and open it on an article or publication to save. Every installation sends its saves to the same hosted library.

**Save Article** captures the rendered text for **Recently added**. **Save to Favorites** captures the rendered text and adds the article to **Favorites**. If full text is unavailable, **Save link only** leaves the entry under **Needs capture**. **Save Publication** opens a progress tab and saves up to 40 essays using your Chrome session. Feeder bundles available cover and inline images with each reading copy, keeps the text if an image is unavailable, and queues links that still need a manual capture. For FT it uses the Alphaville listing.

## Hosted app

Open the hosted library at [feeder.gingernet.net](https://feeder.gingernet.net/). The same Worker also serves the [workers.dev address](https://ericfeed-library.ericwimsatt.workers.dev/). It binds the `ericfeed-library` D1 database and `ericfeed-reading-copies` private R2 bucket. The D1 schema has been applied. Local capture and reading data live in the local library.

The web app and Android viewer open the shared library directly. Anyone who can reach the hosted site can read its saved copies and change shared state. Cloudflare’s two UTC triggers run the import at 4 a.m. Pacific across daylight saving changes.

Build with `npm run build:cloud`. Back up D1 and apply any pending migrations in order, including the migrations for [the shared library](migrations/0004_shared_library.sql), [Favorites ordering](migrations/0005_favorite_order.sql), and [partial copies](migrations/0006_partial_copies.sql). Deploy the matching Worker build with `npx cf deploy --prebuilt` in the same rollout. Reload the unpacked extension and rebuild the Android viewer to pick up the client changes.

**After the trip** — Design authentication and accounts from scratch.
