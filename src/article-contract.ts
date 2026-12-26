/** Untrusted input from the Chrome extension. The server derives identity and readiness. */
export interface BrowserCaptureRequest {
  schemaVersion: 1;
  requestId: string;
  pageUrl: string;
  article: {
    title: string;
    publisherUrl?: string;
    publication?: { name: string; websiteUrl?: string; platform: "website" | "substack" };
    authors?: string[];
    publishedOn?: string;
  };
  /** Missing when saving a link without a reading copy. */
  content?: { html: string; coverUrl?: string; userConfirmedComplete?: boolean; partial?: boolean };
}

export interface BrowserCaptureResponse {
  articleId: string;
  status: "processing" | "needs_capture" | "ready_to_download";
  reasonCode?: string;
  partial?: true;
}

export interface PackageAsset {
  path: string;
  mediaType: string;
  byteLength: number;
  sha256: string;
}

export interface ReadingCopyManifest {
  schemaVersion: 1;
  articleId: string;
  copyVersion: number;
  body: PackageAsset;
  coverPath?: string;
  images: PackageAsset[];
}

function object(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError(`${field} must be an object`);
  }
  return value as Record<string, unknown>;
}

function nonempty(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(`${field} must be a nonempty string`);
  }
  return value.trim();
}

function webUrl(value: unknown, field: string): string {
  const url = URL.parse(nonempty(value, field));
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new TypeError(`${field} must be an HTTP or HTTPS URL without credentials`);
  }
  return url.href;
}

export function parseBrowserCapture(value: unknown): BrowserCaptureRequest {
  const input = object(value, "capture");
  if (input.schemaVersion !== 1) throw new TypeError("Unsupported capture schemaVersion");

  const metadata = object(input.article, "article");
  const article: BrowserCaptureRequest["article"] = { title: nonempty(metadata.title, "article.title") };
  if (metadata.publisherUrl !== undefined) {
    article.publisherUrl = webUrl(metadata.publisherUrl, "article.publisherUrl");
  }
  if (metadata.publication !== undefined) {
    const candidate = object(metadata.publication, "article.publication");
    if (candidate.platform !== "website" && candidate.platform !== "substack") {
      throw new TypeError("Unsupported article.publication.platform");
    }
    article.publication = { name: nonempty(candidate.name, "article.publication.name"), platform: candidate.platform };
    if (candidate.websiteUrl !== undefined) {
      article.publication.websiteUrl = webUrl(candidate.websiteUrl, "article.publication.websiteUrl");
    }
  }
  if (metadata.authors !== undefined) {
    if (!Array.isArray(metadata.authors)) throw new TypeError("article.authors must be an array");
    article.authors = metadata.authors.map((name: unknown) => nonempty(name, "article.authors[]"));
  }
  if (metadata.publishedOn !== undefined) {
    const date = nonempty(metadata.publishedOn, "article.publishedOn");
    const parsed = new Date(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== date) {
      throw new TypeError("article.publishedOn must be a calendar date formatted YYYY-MM-DD");
    }
    article.publishedOn = date;
  }

  const capture: BrowserCaptureRequest = {
    schemaVersion: 1,
    requestId: nonempty(input.requestId, "requestId"),
    pageUrl: webUrl(input.pageUrl, "pageUrl"),
    article,
  };
  if (input.content !== undefined) {
    const content = object(input.content, "content");
    capture.content = { html: nonempty(content.html, "content.html") };
    if (content.coverUrl !== undefined) capture.content.coverUrl = webUrl(content.coverUrl, "content.coverUrl");
    if (content.userConfirmedComplete !== undefined) {
      if (typeof content.userConfirmedComplete !== "boolean") throw new TypeError("content.userConfirmedComplete must be a boolean");
      capture.content.userConfirmedComplete = content.userConfirmedComplete;
    }
    if (content.partial !== undefined) {
      if (typeof content.partial !== "boolean") throw new TypeError("content.partial must be a boolean");
      if (content.partial && content.userConfirmedComplete) throw new TypeError("A partial copy cannot be confirmed complete");
      capture.content.partial = content.partial;
    }
  }
  return capture;
}

export function readingCopyPrefix(articleId: string, captureAttemptId: string): string {
  if (![articleId, captureAttemptId].every((id) => /^[a-zA-Z0-9_-]+$/.test(id))) {
    throw new TypeError("Invalid reading copy identifier");
  }
  return `articles/${articleId}/captures/${captureAttemptId}/`;
}
