# EricFeed data structure

Every publication uses the same article and reading-copy format. A reading copy preserves headings, links, lists, quotes, tables, figures, captions, and footnotes where the source supplies them. EricFeed supplies the fonts, spacing, and image sizing. Interactive embeds can become a static figure or a link to the source.

## D1 records

The [initial migration](migrations/0001_article_library.sql) defines these records.

| Record | Stores |
|---|---|
| Profile | The internal account ID and its Google subject. |
| Publication | Display name, site, and platform. For a Substack, display the newsletter name with the Substack icon. |
| Article, authors, and URLs | A private article ID, publication, title, publication date, byline order, and normalized publisher, snapshot, and alias URLs. A snapshot-only save can wait for its publisher identity to be resolved. |
| Capture attempt | Article, strategy, actual capture URL, outcome, reason, and evidence of completeness. A snapshot is capture provenance and the publisher remains the publication. |
| Article copy | Immutable version, verified capture reference, and private R2 manifest key. The current-copy record determines which version to serve. |
| Library entry and save history | When the essay first entered your library and whether manual saves, automatic imports, or both contributed to it. |
| Reading progress | The saved copy version, block ID, fraction, start and finish times, and a revision for syncing updates. |

Use internal IDs for relations. Store event timestamps as UTC Unix milliseconds and the publisher's calendar date as `YYYY-MM-DD` when available. Use the original publisher URL as the primary matching key when known. Add normalized aliases for other observed URLs, including snapshots. Strip fragments and known tracking parameters during normalization. Preserve query parameters that can change article identity. When newly resolved publisher and snapshot URLs already point to different entries, reconcile them before publishing the capture and preserve both save histories and the reading position.

The `library_article_status` view exposes source-independent availability and manual/automatic filters. Downloaded-on-this-device state belongs to the Android local database. A previous verified copy remains available if a later capture fails.

## R2 reading package

Each verified copy contains a UTF-8 `article.html` fragment, local assets under `images/`, and `manifest.json`. The [shared contract](src/article-contract.ts) describes the manifest. The manifest lists each file's relative path, media type, byte length, and SHA-256, plus the cover path when available. Add package-relative paths for every required image and stable paragraph or heading IDs within each copy version. Web, Android, and EPUB use the same reading package. Android verifies and stores all files before marking the local download ready. After a new copy version, a reader can use the saved fraction if the old block ID cannot be mapped.

For example, a stored body can contain:

```html
<p id="p-1">The ferry left before dawn.</p>
<h2 id="section-the-harbor">The harbor</h2>
<figure>
  <img src="images/harbor.jpg" alt="Fishing boats at the harbor">
  <figcaption>The harbor just after sunrise.</figcaption>
</figure>
```

Use the profile, article, and capture attempt IDs in the private object prefix so concurrent attempts write independently. Trust the server's sanitized fragment and verified asset manifest, and serve files only after checking that the signed-in profile owns the article. Publish a copy by writing all R2 objects first, then adding the verified attempt/copy and updating the current-copy pointer in one D1 batch. Use unique copy versions per article and retry a version conflict against the latest version. Only a successful transaction exposes the package. A failed publication can leave unpublished R2 objects for later cleanup.

Keep the first library addition during retries and later saves. Deduplicate retries using the save origin and request ID for the profile. The first insert fixes `added_at`. The writer checks an existing request's article before applying a retry. Keep progress independent of captures and use the progress revision for conditional sync updates.

## Chrome extension boundary

The extension and API share [BrowserCaptureRequest and BrowserCaptureResponse](src/article-contract.ts). The planned entry point is authenticated `POST /api/v1/captures/browser`. Use a new opaque `requestId` per save action and reuse it for retries of that action. The server gets the profile ID from authentication.

```json
{
  "schemaVersion": 1,
  "requestId": "a1ab485f-b514-4f43-83b8-1a3609634c03",
  "pageUrl": "https://example.com/essays/the-harbor",
  "article": {
    "title": "The Harbor",
    "publisherUrl": "https://example.com/essays/the-harbor",
    "publication": { "name": "Example Journal", "platform": "website" },
    "authors": ["Example Author"]
  },
  "content": {
    "html": "<p>The ferry left before dawn.</p>"
  }
}
```

On an archive page, send the archive URL as `pageUrl` and the original URL separately as `article.publisherUrl` when known. Omit unavailable metadata. Represent a link-only save by omitting `content`. For an extracted article, resolve image and link references against the loaded page before sending the fragment. Set `userConfirmedComplete` only for an explicit confirmation after preview. The server independently resolves article identity, sanitizes every submitted fragment, verifies completeness, and bundles the required images before publishing it. A `processing` response means the save started, `needs_capture` means it lacks a verified copy, and `ready_to_download` means the library already has a verified server copy.

The migration and request parser are implemented here. The authenticated API route, HTML sanitizer, R2 publisher, and reader clients build on this contract.
