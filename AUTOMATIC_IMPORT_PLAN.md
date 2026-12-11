# EricFeed automatic import

The nightly run should put complete essays in your private reading library before morning. Show **ready to download** as the main result. Keep a short list of incomplete saves and flag the publications worth browsing manually, with a reason and a link back to the article.

## Scheduling and account

Run in Cloudflare on a nightly schedule in Pacific time. The scheduler gets the profile and enabled sources from D1. Google sign-in connects you to that profile. The job runs in Cloudflare with the computer, Chrome, and the tablet offline. **Run now** starts the same pipeline through the signed-in web or Android app. If a run is active for this profile, return its existing run ID. Store status and intermediate counts in D1 so the app can reconnect to a run after closing. The exact nightly time can be chosen with the scheduler implementation.

Publisher sign-ins belong to the browser. When a full article requires one, flag it for a Chrome capture from a readable tab. For The Trend Report, test delivery of full subscriber posts by email as a future route that can run unattended. FT Alphaville also advertises free access with registration, so a signed-in Chrome capture is a concrete path for that source.

## Pipeline

1. Poll enabled RSS or Atom feeds and The Yale Review's issue index. Use HTTP validators when supplied. Keep a per-source cursor and use overlap to catch late entries. Only advance checkpoints for successful discovery. Keep source failures independent.
2. Match by feed item identity and normalized publisher or snapshot URLs. Add a discovery record once per article and retain existing reading progress and the original add date. See the [data structure plan](DATA_STRUCTURE_PLAN.md).
3. Check for verified full text in the feed. Otherwise retrieve the publisher page, then try an existing archive snapshot when one is available. Use separate source adapters where needed. Treat security challenges, excerpts, and unknown snapshot availability as capture outcomes, including when they arrive with HTTP 200.
4. Sanitize the copy, verify completeness, and download required assets. Promote the verified package when its manifest and files are stored. Keep other items under **Needs capture**. Later manual capture should update the same article.
5. Show discovery progress as sources checked out of enabled sources. Once discovery establishes the batch, show articles processed out of candidates. Report new verified copies, items needing a capture, and source failures separately. A repeat run can retry failed stages without duplicating the library or changing the first-added date.

An article is **ready to download** when the cloud has a verified package. It is **ready on this device** once the Android app has saved and verified that package. Keep both states visible before travel.

## Initial sources and evidence

The Dec 10 pilot sampled two recent pieces per publication. It prepared 10 of 16 article packages, with all 22 image references resolved locally. The Android airplane-mode check remains a separate release test.

| Source | Discovery | Dec 10 sample |
|---|---|---|
| The Atlantic | Publisher Atom | 0/2. Publisher fetches were blocked and the sampled snapshot lookup hit a challenge. |
| FT Alphaville | Publisher RSS | 0/2. Publisher fetches hit security verification and the sampled snapshot lookup hit a challenge. |
| The Trend Report | Substack RSS | 0/2 signed out. Both checked posts showed a public preview. A prior sample was readable to the subscriber. |
| The New Yorker | Magazine RSS | 2/2 from publisher pages. Link-only feed and access can vary by article or session. |
| Harper's Magazine | Publisher RSS | 2/2 in this run. Other feed entries can be excerpts. Normalize relative links. |
| TIME | Publisher RSS | 2/2 from publisher pages. A separate earlier request was refused. |
| The American Scholar | Publisher RSS | 2/2, with the article bodies checked against publisher pages. |
| The Yale Review | Issue index | 2/2 from publisher pages. The tested feed URL returned 404. |

## Telemetry and acceptance

Log one outcome per stage and capture attempt, with run ID, publication, article ID, capture path, HTTP status, content type, duration, bytes, and an application reason code. Track discovery, fetch, archive lookup, extraction, sanitization, completeness, and required-asset results separately. Keep article text and credentials out of telemetry. Track verified copies per source alongside discovery counts. Sort manual-browsing flags by the selected publications with unfinished captures and explain what action would help.

Verify that a scheduled run and **Run now** share the same behavior, retries and overlapping requests preserve unique entries, and a partial run can recover after a failed source. Test a real complete browser or snapshot capture for a blocked publication. Include a teaser, a link-only entry, a challenge reported as HTTP 200, and a complete article in a release run. Confirm the teaser, link-only entry, and challenge stay out of the offline batch.
