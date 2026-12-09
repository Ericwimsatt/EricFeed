# EricFeed project plan

EricFeed is a private read-it-later library for essays. Save things while browsing, spend a few minutes downloading the library before a flight, then open it on an old Android tablet and pick up where you left off. A single Google sign-in connects the desktop, phone, and tablet to the same profile.

## What it should do

- **Browse the library.** Show each essay with a title and cover art. Keep the Roblox browsing reference as a direction for illustrated cards. Include Continue Reading and Recently Added sections, and filters for publication and how an essay entered the library (saved by me or added automatically). Use the saved date for Recently Added and keep publication date separately.
- **Get the source right.** A Substack essay shows the newsletter's name with a small Substack icon. A magazine essay shows its publication or section, such as The Atlantic or FT Alphaville. Preserve the publisher link and the archive snapshot link independently, so an article saved via archive.is still shows its publication.
- **Save from desktop and phone.** Provide a Chrome extension for the current page and a phone share action where the platform supports it. Include a paste-link entry point on any signed-in device and bulk URL import for loading a reading list. Accept publisher URLs and existing archive.is snapshot URLs. Keep one library entry when the same essay arrives through two routes and retain both manual and automatic save history.
- **Bring in new essays each morning.** Poll a short, configurable list of publication feeds, starting with RSS or Atom. For each source, control whether new items are added automatically. Add fresh entries only, and show whether complete text is ready or an item needs a usable copy. A missed run can catch up without duplicating articles.
- **Prepare for a flight.** Download selected essays or the full readable library while online. Show what is ready on this device, what is still downloading, and which essays need attention. Store readable text, cover art, and available article images locally. Save reading position and completion locally and sync them when connectivity returns. The downloaded library opens in airplane mode after a restart, without a new sign-in.

## Capture and archive handling

Use the publisher URL to identify an essay when it is known. An archive snapshot is another copy of that essay. Extract the readable article and available images into a private, sanitized copy. Record how it was obtained and remove embedded scripts and external embeds from the reader copy. Distinguish a complete capture from a teaser, a missing snapshot, or a failed extraction.

A supplied archive.is snapshot is a first-class save input. Test server-side import against representative links early. If automated retrieval fails, keep the entry and let the user attach a readable copy via deliberate desktop capture or HTML/text import. Eligible feed items can be discovered even when their full text is unavailable. Evaluate automatic lookup of existing snapshots separately, including how often it yields a complete, usable copy.

## Build order

1. **Validate both hard parts.** Use an actual trip tablet and a sample set with public Substack posts, The Atlantic and FT Alphaville links, and archive.is snapshots. Prove that the chosen capture path gets full text and that a downloaded batch survives airplane mode and restart.
2. **Build the private library.** Add Google sign-in, bulk and single URL import, publication metadata, archive provenance, local downloads, and progress sync.
3. **Make saving quick.** Add the Chrome extension and a phone sharing path. Keep the paste-link and readable-copy imports available.
4. **Automate discovery.** Add the morning run, source settings, and retry and deduplication behavior. Investigate source-specific adapters only where feeds leave a meaningful gap.
5. **Design the browsing experience.** Decide layout and cover treatment with real article data and on the target tablet.

## Technical decisions to make

- Compare an installable web reader with a native Android reader. Evaluate a downloadable EPUB as a portable flight backup.
- Compare server-side extraction, browser-assisted capture, and HTML/text import for the snapshot path.
- Compare RSS-first discovery with forwarded newsletters and selective publication-specific adapters.
- Evaluate Cloudflare Workers for the API and scheduling, D1 for profile and library records, and private R2 storage for article bodies and images. Choose how to connect Google sign-in to the API and capture clients.

## Release checks

- Bulk-save a mixed list, including an archive.is link, and confirm source names and manual/automatic filters are accurate.
- Run morning discovery twice and manually save a previously imported article. Confirm the library has one essay with both histories.
- Verify a desktop save and a phone save appear in the same Google profile.
- Download an actual batch on the old tablet. Toggle airplane mode, restart the tablet, open the library, and read several essays with images. Resume a partially read essay and finish it offline, then reconnect and confirm completion syncs.
- Interrupt a download and confirm it can resume or retry. A partial download, teaser, or failed archive import must never be marked ready to read offline.
