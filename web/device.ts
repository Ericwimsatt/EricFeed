import type { ReadingCopyManifest } from '../src/article-contract';

export type Article = {
  id: string; title: string; publication: string; platform: string | null; byline: string | null;
  published_on?: string | null;
  added_at: number; publication_id?: string | null; publication_website?: string | null;
  url: string; status: 'needs_capture' | 'ready_to_download'; version: number | null;
  fraction: number | null; block_id: string | null; updated_at: number | null;
  progress_version: number | null; finished_at: number | null;
  reason: string | null; saved_manually: number; saved_automatically: number;
  is_favorite?: number;
  favorited_at?: number | null;
};
export type Position = { version: number; fraction: number; blockId: string | null; updatedAt: number; finished: boolean; finishedAt?: number };
export type Package = { manifest: ReadingCopyManifest; files: Record<string, Blob> };
type Shelf = { items: Article[] };
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('EricFeed', 1);
  request.onupgradeneeded = () => {
    for (const name of ['shelf', 'copies', 'positions']) request.result.createObjectStore(name);
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function transaction<T>(store: string, mode: IDBTransactionMode, task: (store: IDBObjectStore) => IDBRequest<T>) {
  const tx = (await db).transaction(store, mode);
  const request = task(tx.objectStore(store));
  return new Promise<T>((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}
const get = <T>(store: string, id: string) => transaction<T | undefined>(store, 'readonly', db => db.get(id));
const put = (store: string, id: string, value: unknown) => transaction(store, 'readwrite', db => db.put(value, id));
export const savedShelf = () => get<Shelf>('shelf', 'latest');
export const saveShelf = (shelf: Shelf) => put('shelf', 'latest', shelf);
// Retain the existing device storage keys for downloaded copies and positions.
const copyKey = (item: Article) => 'owner:' + item.id + ':' + item.version;
export const savedPackage = (item: Article) => get<Package>('copies', copyKey(item));
export const savedPosition = (id: string) => get<Position>('positions', 'owner:' + id);
export const storePosition = (id: string, position: Position) => put('positions', 'owner:' + id, position);

export async function api<T>(url: string, data?: unknown): Promise<T> {
  const response = await fetch('/api/' + url, data === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error ?? 'Request failed');
  return value;
}

const endpoint = (item: Article, file: string) => 'copies/' + item.id + '/' + item.version + '/' + file;
export async function coverUrl(item: Article) {
  if (!item.version) return null;
  const manifest = await api<ReadingCopyManifest>(endpoint(item, 'manifest.json'));
  return manifest.coverPath ? '/api/' + endpoint(item, manifest.coverPath) : null;
}
export async function downloadPackage(item: Article, persist: boolean) {
  const existing = await savedPackage(item);
  if (existing) return existing;
  const manifest = await api<ReadingCopyManifest>(endpoint(item, 'manifest.json'));
  if (manifest.articleId !== item.id || manifest.copyVersion !== item.version || manifest.schemaVersion !== 1) throw new Error('Invalid reading copy');
  const files: Record<string, Blob> = {};
  await Promise.all([manifest.body, ...manifest.images].map(async asset => {
    const response = await fetch('/api/' + endpoint(item, asset.path));
    if (!response.ok) throw new Error('A reading file is unavailable');
    const bytes = await response.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hash = [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
    if (asset.byteLength !== bytes.byteLength || hash !== asset.sha256) throw new Error('A reading file did not pass verification');
    files[asset.path] = new Blob([bytes], { type: asset.mediaType });
  }));
  const result = { manifest, files };
  if (persist) await put('copies', copyKey(item), result);
  return result;
}

export async function renderedCopy(copy: Package) {
  const html = await copy.files[copy.manifest.body.path].text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const urls = new Map<string, string>();
  const objectUrl = (path: string) => {
    const existing = urls.get(path);
    if (existing) return existing;
    const url = URL.createObjectURL(copy.files[path]);
    urls.set(path, url);
    return url;
  };
  const coverPath = copy.manifest.coverPath;
  let cover: HTMLImageElement | null = null;
  const leadingImages: HTMLImageElement[] = [];
  if (coverPath && copy.files[coverPath]) {
    const image = new Image();
    image.alt = '';
    image.src = objectUrl(coverPath);
    await image.decode().catch(() => {});
    if (image.naturalWidth && image.naturalHeight) {
      const coverHash = copy.manifest.images.find(asset => asset.path === coverPath)?.sha256;
      const matches = new Map([[coverPath, true]]);
      for (const asset of copy.manifest.images) {
        if (coverHash && asset.sha256 === coverHash) matches.set(asset.path, true);
      }
      const compare = compareToCover(image);
      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      let textSeen = false;
      cover = image;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeType === Node.TEXT_NODE) {
          if (node.textContent?.trim()) textSeen = true;
          continue;
        }
        if ((node as Element).tagName !== 'IMG') continue;
        const inline = node as HTMLImageElement;
        const path = inline.getAttribute('src');
        if (!path || !copy.files[path]) continue;
        if (!matches.has(path)) matches.set(path, await compare(objectUrl(path)));
        if (!matches.get(path)) continue;
        if (textSeen) {
          cover = null;
          break;
        }
        leadingImages.push(inline);
      }
    }
  }
  if (cover) {
    cover.alt = leadingImages.find(img => img.alt.trim())?.alt ?? '';
    for (const img of leadingImages) {
      const paragraph = img.closest('p');
      const figure = img.closest('figure');
      img.remove();
      for (const wrapper of [paragraph, figure]) {
        if (wrapper && !wrapper.textContent?.trim() && !wrapper.querySelector('img,hr')) wrapper.remove();
      }
    }
  }
  const wideCover = Boolean(cover && cover.naturalWidth / cover.naturalHeight >= 4 / 3);
  for (const img of doc.querySelectorAll('img')) {
    const path = img.getAttribute('src');
    if (!path || !copy.files[path]) { img.remove(); continue; }
    img.src = objectUrl(path);
  }
  let intro = '';
  if (wideCover) {
    const opening = [...doc.body.children].find(node =>
      (node.tagName !== 'FIGURE' || leadingImages.length > 0) && node.textContent?.trim());
    if (opening?.tagName === 'P' && !opening.querySelector('img')) {
      intro = opening.outerHTML;
      opening.remove();
    }
  }
  return { html: doc.body.innerHTML, intro, cover, wideCover, release: () => urls.forEach(url => URL.revokeObjectURL(url)) };
}

function compareToCover(cover: HTMLImageElement) {
  const size = 24;
  const aspect = cover.naturalWidth / cover.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return async () => false;
  context.imageSmoothingQuality = 'high';
  const sample = (image: HTMLImageElement) => {
    // Publishers often center-crop the body image to make the cover.
    const width = Math.min(image.naturalWidth, image.naturalHeight * aspect);
    const height = Math.min(image.naturalHeight, image.naturalWidth / aspect);
    context.clearRect(0, 0, size, size);
    context.drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) / 2,
      width, height, 0, 0, size, size);
    return context.getImageData(0, 0, size, size).data;
  };
  let reference: Uint8ClampedArray | undefined;
  return async (url: string) => {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) return false;
      const baseline = reference ??= sample(cover);
      const pixels = sample(image);
      const error = pixels.reduce((total, channel, index) => total + Math.abs(channel - baseline[index]), 0);
      return error / pixels.length <= 6;
    } catch {
      return false;
    }
  };
}
