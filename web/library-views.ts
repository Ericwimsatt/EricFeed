import type { Article, Position } from './device';

const week = 7 * 24 * 60 * 60 * 1000;

export function readingPercent(item: Article) {
  return Math.round((item.fraction ?? 0) * 100);
}

export function compareFavoriteOrder(a: Article, b: Article) {
  return (b.favorited_at ?? b.added_at) - (a.favorited_at ?? a.added_at) || a.title.localeCompare(b.title);
}

export function essaysInProgress(items: Article[]) {
  return items.filter(item => !item.finished_at && readingPercent(item) > 0)
    .sort((a, b) => (b.updated_at ?? 0) - (a.updated_at ?? 0));
}

export type LibraryPublication = {
  id: string;
  name: string;
  website: string | null;
  latest: number;
  newUnread: number;
  unread: Article[];
};

export function publicationId(item: Article) {
  // Older offline shelves only saved the publication name.
  return item.publication_id ?? (item.publication !== 'Unknown publication' ? item.publication : undefined);
}

export function groupPublications(items: Article[], readable: Article[], now = Date.now()) {
  const publications = new Map<string, LibraryPublication>();
  for (const item of items) {
    const id = publicationId(item);
    if (!id) continue;
    const publication = publications.get(id);
    if (publication) {
      publication.latest = Math.max(publication.latest, item.added_at);
    } else {
      publications.set(id, {
        id, name: item.publication, website: item.publication_website ?? null,
        latest: item.added_at, newUnread: 0, unread: [],
      });
    }
  }
  for (const item of readable) {
    const id = publicationId(item);
    const publication = id && publications.get(id);
    if (!publication || item.finished_at) continue;
    publication.unread.push(item);
    if (item.added_at >= now - week && item.added_at <= now) publication.newUnread++;
  }
  return [...publications.values()].sort((a, b) => b.latest - a.latest || a.name.localeCompare(b.name));
}

export function completionDate(item: Article, local?: Position) {
  return item.finished_at ?? (local?.finished ? (local.finishedAt ?? local.updatedAt) : null);
}
