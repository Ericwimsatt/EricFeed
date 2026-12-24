export function articleIdFromPath(pathname) {
  return /^\/articles\/(a-[a-f0-9]{32})(?:\/|$)/.exec(pathname)?.[1];
}

function slug(value, fallback) {
  const words = value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  return encodeURIComponent(words || fallback);
}

export function articlePath({ id, publication, title }) {
  return '/articles/' + id + '/' + slug(publication, 'unknown-publication') + '/' + slug(title, 'untitled');
}
