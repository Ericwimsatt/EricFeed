import { strToU8, zipSync, type Zippable } from 'fflate';
import coverUrl from './book-cover.jpg';
import { downloadPackage, type Article } from './device';
import { compareFavoriteOrder } from './library-views';

const bookTitle = 'feeder Reading Library';
const dateFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' });
const xml = (text: string) => text.replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[ch]!);
const declaration = '<?xml version="1.0" encoding="UTF-8"?>';
const xhtml = (title: string, body: string) => declaration +
  '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">' +
  '<head><title>' + xml(title) + '</title><link rel="stylesheet" href="book.css"/></head><body>' + body + '</body></html>';

export async function makeBook(items: Article[], onProgress?: (completed: number, total: number) => void) {
  const archive: Zippable = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(declaration +
      '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>' +
      '<rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
    'OEBPS/book.css': strToU8('body{font-family:serif;line-height:1.55}img{max-width:100%;height:auto}blockquote{margin-inline:1.4em}' +
      '.cover img{display:block;margin:auto;max-height:95vh}'),
  };
  const favorites: string[] = [];
  const recentlyAdded: string[] = [];
  const manifest = [
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="css" href="book.css" media-type="text/css"/>',
    '<item id="cover-image" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>',
    '<item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>',
  ];
  const spine = ['<itemref idref="cover"/>'];
  const excluded: string[] = [];
  const ordered = items.filter(item => item.version).sort((a, b) => Number(Boolean(b.is_favorite)) - Number(Boolean(a.is_favorite))
    || (a.is_favorite ? compareFavoriteOrder(a, b) : b.added_at - a.added_at));
  for (const [index, item] of ordered.entries()) {
    try {
      const copy = await downloadPackage(item, true);
      const chapter = 'chapter-' + spine.length;
      const dom = new DOMParser().parseFromString(await copy.files[copy.manifest.body.path].text(), 'text/html');
      for (const img of dom.querySelectorAll('img')) img.setAttribute('src', chapter + '/' + img.getAttribute('src'));
      const serializer = new XMLSerializer();
      const body = [...dom.body.childNodes].map(node => serializer.serializeToString(node)).join('');
      for (const [index, asset] of copy.manifest.images.entries()) {
        const path = chapter + '/' + asset.path;
        archive['OEBPS/' + path] = new Uint8Array(await copy.files[asset.path].arrayBuffer());
        manifest.push('<item id="' + chapter + '-image-' + index + '" href="' + xml(path) + '" media-type="' + xml(asset.mediaType) + '"/>');
      }
      const date = item.published_on && new Date(item.published_on);
      const details = date && Number.isFinite(date.getTime())
        ? dateFormat.format(date) + ' · ' + item.publication
        : item.publication;
      const byline = item.byline ? details + ' · ' + item.byline : details;
      archive['OEBPS/' + chapter + '.xhtml'] = strToU8(xhtml(item.title,
        '<article><header><h1>' + xml(item.title) + '</h1><p>' + xml(byline) +
        '</p></header>' + body + '</article>'));
      const contents = item.is_favorite ? favorites : recentlyAdded;
      contents.push('<li><a href="' + chapter + '.xhtml">' + xml(item.title + ' · ' + details) + '</a></li>');
      manifest.push('<item id="' + chapter + '" href="' + chapter + '.xhtml" media-type="application/xhtml+xml"/>');
      spine.push('<itemref idref="' + chapter + '"/>');
    } catch {
      excluded.push(item.title + ' · reading files unavailable on this device');
    }
    onProgress?.(index + 1, ordered.length);
  }
  const count = favorites.length + recentlyAdded.length;
  if (!count) return { count, excluded, file: undefined };

  const cover = await fetch(coverUrl);
  if (!cover.ok) throw new Error('The book cover is unavailable');
  archive['OEBPS/cover.jpg'] = new Uint8Array(await cover.arrayBuffer());
  archive['OEBPS/cover.xhtml'] = strToU8(xhtml('Cover',
    '<section class="cover" epub:type="cover"><img src="cover.jpg" alt="feeder icon on a bed of grass"/></section>'));
  const groups = [
    { title: 'Favorites', entries: favorites },
    { title: 'Recently Added', entries: recentlyAdded },
  ].filter(group => group.entries.length);
  archive['OEBPS/nav.xhtml'] = strToU8(xhtml('Contents', '<nav epub:type="toc"><h1>Contents</h1><ol>' +
    groups.map(({ title, entries }) => '<li><span>' + title + '</span><ol>' + entries.join('') + '</ol></li>').join('') +
    '</ol></nav>'));
  const date = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  archive['OEBPS/package.opf'] = strToU8(declaration +
    '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">' +
    '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:' + crypto.randomUUID() +
    '</dc:identifier><dc:title>' + bookTitle + '</dc:title><dc:language>en</dc:language>' +
    '<meta property="dcterms:modified">' + date + '</meta></metadata><manifest>' + manifest.join('') +
    '</manifest><spine>' + spine.join('') + '</spine></package>');
  return { count, excluded, file: new Blob([zipSync(archive, { level: 3 })], { type: 'application/epub+zip' }) };
}
