import type { ReadingCopyManifest } from '../src/article-contract';

export type Article = {
  id: string; title: string; publication: string; platform: string | null; byline: string | null;
  published_on?: string | null;
  added_at: number; publication_id?: string | null; publication_website?: string | null;
  url: string; status: 'needs_capture' | 'ready_to_download'; version: number | null;
  fraction: number | null; block_id: string | null; updated_at: number | null;
  progress_version: number | null; finished_at: number | null;
  reason: string | null; saved_manually: number; saved_automatically: number;
};
export type Position = { version: number; fraction: number; blockId: string | null; updatedAt: number; finished: boolean; finishedAt?: number };
export type Package = { manifest: ReadingCopyManifest; files: Record<string, Blob> };
type Shelf = { profile: string; items: Article[] };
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
export const savedPackage = (profile: string, item: Article) => get<Package>('copies', [profile, item.id, item.version].join(':'));
export const savedPosition = (profile: string, id: string) => get<Position>('positions', profile + ':' + id);
export const storePosition = (profile: string, id: string, position: Position) => put('positions', profile + ':' + id, position);
export async function clearDevice() {
  for (const store of ['shelf','copies','positions']) await transaction(store, 'readwrite', db => db.clear());
}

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
export async function downloadPackage(profile: string, item: Article, persist: boolean) {
  const existing = await savedPackage(profile, item);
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
  if (persist) await put('copies', [profile, item.id, item.version].join(':'), result);
  return result;
}

export async function renderedCopy(copy: Package) {
  const html = await copy.files[copy.manifest.body.path].text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const urls: string[] = [];
  const objectUrl = (file: Blob) => {
    const url = URL.createObjectURL(file);
    urls.push(url);
    return url;
  };
  const coverFile = copy.manifest.coverPath && copy.files[copy.manifest.coverPath];
  let cover: HTMLImageElement | null = null;
  if (coverFile) {
    const image = new Image();
    image.alt = '';
    image.src = objectUrl(coverFile);
    await image.decode().catch(() => {});
    if (image.naturalWidth && image.naturalHeight) cover = image;
  }
  const wideCover = Boolean(cover && cover.naturalWidth / cover.naturalHeight >= 4 / 3);
  for (const img of doc.querySelectorAll('img')) {
    const file = copy.files[img.getAttribute('src') ?? ''];
    if (!file) { img.remove(); continue; }
    img.src = objectUrl(file);
  }
  let intro = '';
  if (wideCover) {
    const opening = [...doc.body.children].find(node => node.tagName !== 'FIGURE' && node.textContent?.trim());
    if (opening?.tagName === 'P' && !opening.querySelector('img')) {
      intro = opening.outerHTML;
      opening.remove();
    }
  }
  return { html: doc.body.innerHTML, intro, cover, wideCover, release: () => urls.forEach(url => URL.revokeObjectURL(url)) };
}
