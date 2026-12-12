import type { LibraryPublication } from './library-views';

const icons = import.meta.glob<string>('./publication-icons/*.png', { eager: true, import: 'default' });
export const publicationPath = (id: string) => '/publications/' + encodeURIComponent(id);

export function publisherMark(name: string, website?: string | null) {
  const host = website && URL.parse(website)?.hostname.replace(/^www\./, '');
  const words = name.replace(/^The\s+/i, '').split(/\s+/);
  const initials = /^[A-Z]{2,4}$/.test(words[0]) ? words[0] : words.slice(0, 2).map(word => word[0]).join('');
  return { initials, icon: host ? icons['./publication-icons/' + host + '.png'] : undefined };
}

function PublicationLink({ publication }: { publication: LibraryPublication }) @{
  const { icon, initials } = publisherMark(publication.name, publication.website);
  const count = publication.newUnread;
  <a class="publication-link" href={publicationPath(publication.id)}
    aria-label={publication.name + (count ? ', ' + count + (count === 1 ? ' new unread essay' : ' new unread essays') : '')}>
    <span class="publisher-mark" aria-hidden="true">
      @if (icon) { <img src={icon} alt="" width="32" height="32" /> }
      @else { <span>{initials}</span> }
      @if (count) { <span class="publication-badge">{count}</span> }
    </span>
    <span>{publication.name}</span>
  </a>
}

export function PublicationShelf({ publications }: { publications: LibraryPublication[] }) @{
  <section class="shelf" aria-labelledby="publications">
    <div class="shelf-heading"><h2 id="publications">Publications</h2></div>
    <ul class="publication-rail">
      @for (const publication of publications; key publication.id) {
        <li><PublicationLink publication={publication} /></li>
      }
    </ul>
  </section>
}
