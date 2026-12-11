# EricFeed project plan

EricFeed is a private read-it-later library for essays. Save things while browsing, spend a few minutes downloading the library before a flight, then open it on an old Android tablet and pick up where you left off. A single Google sign-in connects the desktop, phone, and tablet to the same profile.

## Detailed plans

- [Data structure and Chrome capture contract](DATA_STRUCTURE_PLAN.md)
- [Automatic import, progress, and telemetry](AUTOMATIC_IMPORT_PLAN.md)

## What it should do

- **Browse the library.** Show each essay with a title and cover art. Keep the Roblox browsing reference as a direction for illustrated cards. Include Continue Reading and Recently Added sections, and filters for publication and how an essay entered the library (saved by me or added automatically). Use the saved date for Recently Added and keep publication date separately.
- **Get the source right.** A Substack essay shows the newsletter's name with a small Substack icon. A magazine essay shows its publication or section, such as The Atlantic or FT Alphaville. Preserve the publisher link and the archive snapshot link independently, so an article saved via archive.is still shows its publication.
- **Save from desktop and phone.** Provide a Chrome extension for the current page and a phone share action where the platform supports it. Include a paste-link entry point on any signed-in device and bulk URL import for loading a reading list. Accept publisher URLs and existing archive.is snapshot URLs. Keep one library entry when the same essay arrives through two routes and retain both manual and automatic save history.
- **Bring in new essays each morning.** Poll a short, configurable list of RSS or Atom feeds. For each source, control whether new items are added automatically. Add fresh entries only, and show whether complete text is ready or an item needs a usable copy. A missed run can catch up without duplicating articles. A **Run now** action starts the same job on demand, with a progress bar and a summary of what was added, what needs a capture, and which feeds failed.
- **Prepare for a flight.** Download selected essays or the full readable library while online. Show what is ready on this device, what is still downloading, and which essays need attention. Store readable text, cover art, and available article images locally. Save reading position and completion locally and sync them when connectivity returns. The downloaded library opens in airplane mode after a restart, without a new sign-in.

## Capture and archive handling

Use the Quick save layout for the Chrome popup. Show the article title and one byline above **Save Article**, and the issue or listing above **Save Publication**. Inherit the colors, typography, and button component from the main app’s [Shelves design](designs/homepage/shelves.html).

- **Save Article** uploads the rendered HTML from a readable signed-in tab for cleaning and metadata extraction. For a public article, it can send the URL so EricFeed can fetch it. If the tab only shows a preview, show an error and ask the user to confirm **Save link only** or **Cancel**. Save a confirmed link under **Needs capture** until EricFeed has verified the full text.
- **Save Publication** queues article links from the latest issue or recent posts with one click. If EricFeed can’t identify the right listing, suggest the publication home page and let the user choose another detected listing before adding links. Use the browser’s publisher sign-in when capturing individual articles that require it.

Capture available figures and images with the rendered article. When a URL fetch or extraction fails, try an existing archive.is snapshot. Accept a snapshot URL directly, including from a phone or an already open archive tab. Test retrieval of supplied snapshots and the reliability of automatically finding an existing snapshot for the publisher URL. If neither path yields a complete copy, keep the entry available for a later capture or HTML/text import.

Identify an essay by its publisher URL when known, and store capture provenance and the snapshot URL separately. The server sanitizes every reading copy before storing or serving it, including Chrome captures, snapshots, feed content, and HTML imports. Keep readable formatting, strip scripts, event handlers and external embeds, and store approved images privately for offline use. A teaser or failed capture stays distinguishable from a complete copy. For an item saved from a phone or discovered by polling, try full text from the source first and use the same snapshot fallback when needed.

Treat discovery, sanitization, and completeness as separate results. A feed entry starts as a discovery record. Promote its content only when there is evidence of completeness, such as a match against the full publisher article, a validated full-text feed path with per-item checks, or a user-confirmed browser capture or snapshot. A successful fetch, a field named content, and a word count are diagnostic signals. Check for preview and truncation markers before promotion, and keep unverified captures in **Needs capture**. Record the capture source, completeness evidence, and failure reason without logging article text.

## Phone capture

- **Android.** Register the installed Android app as a share target. Sharing from the browser sends the publisher or archive URL to EricFeed's capture endpoint.
- **iPhone.** Offer a Share Sheet Shortcut that accepts the shared URL and opens EricFeed's signed-in save flow. If capturing the rendered page matters, test a Safari-only Shortcut that reads the active page. A Safari extension is another option for that flow.
- **Any phone.** Paste the URL into EricFeed. A URL-only save can be completed later with desktop capture or an attached snapshot if the server cannot get the full essay.

## Offline reader and backend

Build a small installed Android app as the primary flight reader. Bundle the reader interface in the app, keep downloaded bodies and images in app-private persistent files, and keep the library index and per-essay positions in a local database. Files for a flight belong in persistent app storage, outside the app cache and Chrome's site storage. Only verified reading copies enter flight downloads or EPUB exports. Count a download as ready on this device after its verified text and required assets are present. Before departure, show the number of ready essays and list any selected entries excluded from the batch with the reason. Load essays and images as the reader opens them, and sync progress after reconnecting. Use the trip tablet's Android version and WebView compatibility to choose the implementation. Sharing the web reader interface is an option if it runs well on that device.

Use the web app for iPhone access initially, with a Home Screen shortcut and the same Google profile. Browser-managed offline storage is optional on iOS, and the EPUB remains a portable flight copy. If iPhone or iPad becomes a primary offline reading device, add an installed iOS app with its own bundled reader and persistent files. Reuse the article format, backend API, and reader interface where practical.

An EPUB export can package the whole readable library or a selected flight batch as one book, with each essay as a chapter and images included. An EPUB reader can keep its own offline reading position. The export carries a point-in-time copy of the essays while EricFeed provides the live library and sync.

Use Google sign-in for a single authorized profile. Host the app and API on Cloudflare Workers, keep library metadata, reading progress, and poll runs in D1, and store reading copies and images in private R2. The morning schedule and **Run now** start the same background job. If a poll is already running, show its progress. Record completed feeds during discovery and completed article attempts during capture, including successes and failures, so the app can reload the status after a tab is closed.

## Build order

1. **Validate both hard parts.** Use an actual trip tablet and a sample set with public Substack posts, The Atlantic and FT Alphaville links, and archive.is snapshots. Prove that the chosen capture path gets full text and that a downloaded batch survives airplane mode and restart.
2. **Build the private library.** Add Google sign-in, bulk and single URL import, publication metadata, archive provenance, local downloads, and progress sync.
3. **Make saving quick.** Build the Chrome extension's full-article capture, snapshot fallback, and phone sharing. Keep the paste-link and readable-copy imports available.
4. **Automate discovery.** Add the morning run, on-demand polling with progress, source settings, retries, and deduplication. Investigate source-specific adapters only where feeds leave a meaningful gap.
5. **Design the browsing experience.** Decide layout and cover treatment with real article data and on the target tablet.

## Technical decisions to make

- Confirm the trip tablet's Android version and WebView support. Validate the installed reader's persistent storage and check EPUB export as a portable backup.
- Measure how often representative sources need a snapshot and how often snapshot lookup and extraction succeed.
- Verify the phone sharing flow on the actual phone browser and choose how Google sign-in pairs the Chrome extension with the profile.

## Release checks

- Bulk-save a mixed list, including an archive.is link, and confirm source names and manual/automatic filters are accurate.
- Run morning discovery twice and manually save a previously imported article. Confirm the library has one essay with both histories.
- Run discovery on demand. Confirm the progress bar advances as feeds and captures finish, survives reopening the app, and reports failures and additions separately. Confirm repeat clicks show the current run.
- Verify a desktop save and a phone save appear in the same Google profile.
- Capture an ordinary publisher article through Chrome and a teaser through the snapshot fallback. Verify that both save complete reading copies and that active content is stripped from every import path.
- Download an actual batch in the Android app. Clear EricFeed's Chrome site data, toggle airplane mode, restart the tablet, and read several essays with images in the installed app. Resume a partially read essay and finish it offline, then reconnect and confirm completion syncs.
- Interrupt a download and confirm it can resume or retry. A partial download, teaser, or failed archive import must never be marked ready to read offline.
- Run a mixed-source batch with a long excerpt, a link-only feed entry, an unverified snapshot, and an essay verified against the publisher. Confirm the flight queue and EPUB contain only the verified essay and explain the exclusions.
