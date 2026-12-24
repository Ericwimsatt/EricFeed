import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';

test('the reader shows a matching cover once and keeps it inline when it follows text', async t => {
  const { Node } = parseHTML('');
  let pixels;
  const context = {
    clearRect() {},
    drawImage(image, x, y, width, height) {
      if (image.src === otherUrl) {
        pixels = [0, 0, 0, 255];
      } else if (image.src === versionUrl) {
        assert.deepEqual([x, y, width, height], [0, 30, 160, 120]);
        pixels = [99, 89, 79, 255];
      } else {
        pixels = [100, 90, 80, 255];
      }
    },
    getImageData: () => ({ data: new Uint8ClampedArray(pixels) }),
  };
  let versionUrl;
  let otherUrl;
  const blobs = {
    cover: new Blob(['cover']),
    version: new Blob(['version']),
    other: new Blob(['other']),
  };
  const createObjectURL = URL.createObjectURL;
  t.mock.method(URL, 'createObjectURL', blob => {
    const url = createObjectURL(blob);
    if (blob === blobs.version) versionUrl = url;
    if (blob === blobs.other) otherUrl = url;
    return url;
  });
  Object.assign(globalThis, {
    Node,
    NodeFilter: { SHOW_ELEMENT: 1, SHOW_TEXT: 4 },
    indexedDB: { open: () => ({}) },
    DOMParser: class {
      parseFromString(html) {
        return parseHTML('<html><body>' + html + '</body></html>').document;
      }
    },
    document: { createElement: () => ({ getContext: () => context }) },
    Image: class {
      naturalWidth = 160;
      get naturalHeight() { return this.src === versionUrl ? 180 : 120; }
      decode() { return Promise.resolve(); }
    },
  });
  const { renderedCopy } = await import('../web/device.ts');
  const render = async html => {
    const view = await renderedCopy({
      manifest: {
        body: { path: 'article.html' }, coverPath: 'cover',
        images: Object.keys(blobs).map(path => ({ path, sha256: path })),
      },
      files: { ...blobs, 'article.html': new Blob([html]) },
    });
    t.after(view.release);
    return view;
  };

  const leading = await render(' \n<figure><p><a><img src="cover" alt="A ferry"></a></p></figure><p>Opening text.</p>');
  assert.equal(leading.cover.alt, 'A ferry');
  assert.doesNotMatch(leading.html, /<img|<figure/);
  assert.equal(leading.intro, '<p>Opening text.</p>');

  const cropped = await render('<figure><img src="version"><figcaption>Photo credit</figcaption></figure><p>Opening text.</p>');
  assert.ok(cropped.cover);
  assert.doesNotMatch(cropped.html, /<img/);
  assert.match(cropped.html, /<figcaption>Photo credit<\/figcaption><\/figure><p>Opening text/);

  const embedded = await render('<p><em>Opening text.</em><img src="version"><img src="other"></p>');
  assert.equal(embedded.cover, null);
  assert.equal(embedded.intro, '');
  assert.equal(embedded.html.match(/<img/g).length, 2);

  const distinct = await render('<h2>Opening text</h2><figure><img src="other"></figure>');
  assert.ok(distinct.cover);
  assert.match(distinct.html, /<img/);
});
