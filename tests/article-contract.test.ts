import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBrowserCapture, readingCopyPrefix } from "../src/article-contract.ts";

const request = {
  schemaVersion: 1,
  requestId: "click-1",
  pageUrl: "https://archive.is/example",
  article: {
    title: "The Harbor",
    publisherUrl: "https://example.com/essays/the-harbor",
    publication: { name: "Example Journal", platform: "substack" },
    authors: ["Example Author"],
    publishedOn: "2026-12-07",
  },
};

test("parses a link-only archive capture with original publisher metadata", () => {
  assert.deepEqual(parseBrowserCapture(request), request);
});

test("parses browser HTML as untrusted content and ignores supplied server fields", () => {
  const content = { html: "<p>Article text</p>", coverUrl: "https://example.com/cover.jpg" };
  assert.deepEqual(
    parseBrowserCapture({ ...request, status: "ready_to_download", content }),
    { ...request, content },
  );
});

test("rejects invalid metadata and URLs", () => {
  assert.throws(() => parseBrowserCapture({ ...request, schemaVersion: 2 }), /schemaVersion/);
  assert.throws(() => parseBrowserCapture({ ...request, pageUrl: "javascript:void(0)" }), /HTTPS/);
  assert.throws(() => parseBrowserCapture({
    ...request,
    article: { ...request.article, publishedOn: "2026-02-30" },
  }), /calendar date/);
  assert.throws(() => parseBrowserCapture({
    ...request,
    content: { html: "<p>Text</p>", userConfirmedComplete: "yes" },
  }), /must be a boolean/);
});

test("gives each capture its own object prefix and rejects path traversal", () => {
  assert.equal(readingCopyPrefix("reader", "essay", "capture-1"), "profiles/reader/articles/essay/captures/capture-1/");
  assert.notEqual(readingCopyPrefix("reader", "essay", "capture-1"), readingCopyPrefix("reader", "essay", "capture-2"));
  assert.throws(() => readingCopyPrefix("reader", "essay", "../capture-2"), /identifier/);
});
