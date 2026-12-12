import { strToU8, zipSync, type Zippable } from 'fflate';
import { downloadPackage, type Article } from './device';

const xml = (text: string) => text.replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[ch]!);
const declaration = '<?xml version="1.0" encoding="UTF-8"?>';
const xhtml = (title: string, body: string) => declaration +
  '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">' +
  '<head><title>' + xml(title) + '</title><link rel="stylesheet" href="book.css"/></head><body>' + body + '</body></html>';

export async function makeBook(profile: string, items: Article[]) {
  const archive: Zippable = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(declaration +
      '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>' +
      '<rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
    'OEBPS/book.css': strToU8('body{font-family:serif;line-height:1.55}img{max-width:100%;height:auto}blockquote{margin-inline:1.4em}'),
  };
  const chapters: string[] = [];
  const manifest = ['<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="css" href="book.css" media-type="text/css"/>'];
  const spine: string[] = [];
  const excluded: string[] = [];
  for (const item of items) {
    if (!item.version) continue;
    try {
      const copy = await downloadPackage(profile, item, true);
      const chapter = 'chapter-' + (chapters.length + 1);
      const dom = new DOMParser().parseFromString(await copy.files[copy.manifest.body.path].text(), 'text/html');
      for (const img of dom.querySelectorAll('img')) img.setAttribute('src', chapter + '/' + img.getAttribute('src'));
      const serializer = new XMLSerializer();
      const body = [...dom.body.childNodes].map(node => serializer.serializeToString(node)).join('');
      for (const [index, asset] of copy.manifest.images.entries()) {
        const path = chapter + '/' + asset.path;
        archive['OEBPS/' + path] = new Uint8Array(await copy.files[asset.path].arrayBuffer());
        manifest.push('<item id="' + chapter + '-image-' + index + '" href="' + xml(path) + '" media-type="' + xml(asset.mediaType) + '"/>');
      }
      archive['OEBPS/' + chapter + '.xhtml'] = strToU8(xhtml(item.title,
        '<article><h1>' + xml(item.title) + '</h1><p>' + xml(item.publication + (item.byline ? ' · ' + item.byline : '')) +
        '</p>' + body + '</article>'));
      chapters.push('<li><a href="' + chapter + '.xhtml">' + xml(item.title) + '</a></li>');
      manifest.push('<item id="' + chapter + '" href="' + chapter + '.xhtml" media-type="application/xhtml+xml"/>');
      spine.push('<itemref idref="' + chapter + '"/>');
    } catch {
      excluded.push(item.title + ' · reading files unavailable on this device');
    }
  }
  if (!chapters.length) return { count: 0, excluded, file: undefined };
  archive['OEBPS/nav.xhtml'] = strToU8(xhtml('Contents', '<nav epub:type="toc"><h1>Contents</h1><ol>' + chapters.join('') + '</ol></nav>'));
  const date = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  archive['OEBPS/package.opf'] = strToU8(declaration +
    '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">' +
    '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:' + crypto.randomUUID() +
    '</dc:identifier><dc:title>EricFeed Reading Library</dc:title><dc:language>en</dc:language>' +
    '<meta property="dcterms:modified">' + date + '</meta></metadata><manifest>' + manifest.join('') +
    '</manifest><spine>' + spine.join('') + '</spine></package>');
  return { count: chapters.length, excluded, file: new Blob([zipSync(archive, { level: 3 })], { type: 'application/epub+zip' }) };
}
