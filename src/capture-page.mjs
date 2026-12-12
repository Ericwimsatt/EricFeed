// Self-contained because Chrome injects this function into an isolated world.
export function inspectPage(mode = 'article', page = globalThis) {
  const { document, location } = page;
  const read = selector => document.querySelector(selector);
  const attr = (selector, name = 'content') => read(selector)?.getAttribute(name)?.trim();
  const hostname = location.hostname;
  const archive = /^(?:www\.)?archive\.(?:is|today|ph|li|vn|md|fo)$/.test(hostname);
  const absolute = value => {
    try {
      if (typeof value !== 'string' || !value.trim()) return undefined;
      const url = new URL(value, location.href);
      return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : undefined;
    } catch {
      return undefined;
    }
  };
  const ft = hostname === 'www.ft.com' || hostname === 'ft.com';
  const listing = ft ? 'https://www.ft.com/alphaville'
    : absolute(attr('link[type="application/rss+xml"]', 'href') ?? '/');
  const plain = node => node?.innerText?.trim() || node?.textContent?.trim() || '';
  const clean = value => value?.replace(/\s+/g, ' ').trim();
  const structured = [...document.querySelectorAll('script[type="application/ld+json"]')]
    .flatMap(node => {
      try {
        const value = JSON.parse(node.textContent);
        return Array.isArray(value) ? value : value['@graph'] ?? [value];
      } catch {
        return [];
      }
    }).find(value => [].concat(value?.['@type']).some(type => /Article|BlogPosting/.test(type)));
  const embedded = archive && [attr('link[rel="canonical"]', 'href'),
    ...[...document.querySelectorAll('#HEADER a[href]')].map(anchor => anchor.getAttribute('href'))]
    .map(value => value?.match(/^https?:\/\/[^/]+\/(?:[\d.-]+\/)?(https?:\/\/.+)$/)?.[1]).find(Boolean);
  const candidates = [
    embedded,
    attr('link[rel="canonical"]', 'href'), attr('meta[property="og:url"]'),
    structured?.mainEntityOfPage?.['@id'], structured?.url,
    ...(archive ? [...document.querySelectorAll('#HEADER a[href], #SHARE_LONGLINK')]
      .map(anchor => anchor.getAttribute('href') || anchor.textContent) : []),
  ];
  const publisherUrl = candidates.map(absolute).find(url => {
    if (!url) return false;
    const parsed = new URL(url);
    return !/^(?:www\.)?archive\./.test(parsed.hostname) && parsed.hostname !== 'liberapay.com' && parsed.pathname.length > 1;
  }) ?? (archive ? undefined : location.href);
  const host = new URL(publisherUrl ?? location.href).hostname;
  const isTime = host === 'time.com' || host === 'www.time.com';
  const sourceNames = {
    'www.ft.com': 'FT Alphaville', 'ft.com': 'FT Alphaville',
    'www.theatlantic.com': 'The Atlantic', 'www.newyorker.com': 'The New Yorker',
    'www.nytimes.com': 'The New York Times', '1234kyle5678.substack.com': 'The Trend Report',
    'www.personalcanon.com': 'Personal Canon',
  };
  const isNewsletter = /(?:^|\.)substack\.com$/.test(host) || host === 'www.personalcanon.com';
  const readerSubscribe = host === 'substack.com' && attr('article a[href*="/subscribe?"]', 'href');
  const readerOrigin = readerSubscribe && new URL(readerSubscribe, location.href).origin;
  const name = (readerOrigin === 'https://www.slowboring.com' ? 'Slow Boring' : null) || sourceNames[host] || clean(structured?.publisher?.name) ||
    attr('meta[property="og:site_name"]') || host.replace(/^www\./, '');
  const title = (archive && plain(read('#CONTENT article h1'))) || clean(structured?.headline) || attr('meta[property="og:title"]') || plain(read('h1')) || document.title;
  const date = String(structured?.datePublished ?? attr('meta[property="article:published_time"]') ?? '').slice(0, 10);
  const authors = [].concat(structured?.author ?? attr('meta[name="author"]') ?? [])
    .map(author => clean(typeof author === 'string' ? author : author?.name)).filter(Boolean);
  const publication = { name, websiteUrl: readerOrigin || new URL(publisherUrl ?? location.href).origin,
    platform: isNewsletter ? 'substack' : 'website' };
  const pageUrl = location.href;
  const article = { title: title.replace(/^\(\d+\)\s*/, ''), publisherUrl, publication,
    ...(authors.length ? { authors } : {}), ...(/^\d{4}-\d{2}-\d{2}$/.test(date) ? { publishedOn: date } : {}) };

  if (mode === 'publication') {
    const links = new Map();
    const listingRoot = ft ? read('#site-content, [role="main"]') : read('main, [role="main"]') ?? document;
    const selector = ft ? 'a.js-teaser-heading-link[href]' : 'a[href]';
    for (const anchor of listingRoot?.querySelectorAll(selector) ?? []) {
      const url = absolute(anchor.getAttribute('href'));
      const label = clean(plain(anchor));
      if (!url || !label || label.length < 12) continue;
      const target = new URL(url);
      if (target.hostname !== hostname || !(ft ? /^\/content\/[a-f0-9-]{36}\/?$/i : /\/p\/[^/]+|\/article\/[^/]+|\/\d{4}\/\d{2}\//.test(target.pathname))) continue;
      target.search = '';
      target.hash = '';
      if (!links.has(target.href)) links.set(target.href, label);
    }
    return { listing, publication, links: [...links].slice(0, 40).map(([url, title]) => ({ url, title })) };
  }

  const selectors = [
    '[data-component="text-block"]', 'article .available-content .markup', '.body.markup', '.available-content .markup', '.article__content-body', '.article-body__content', '.wysiwyg-content', '.amscho-article-content', '.article-content',
    '[itemprop="articleBody"]', '.article__body', '.n-content-body',
  ];
  const timeStory = isTime ? read('main article:has([data-testid="paragraph-content"])') : null;
  const articleRoot = timeStory ?? selectors.slice(1).map(read).find(Boolean)
    ?? (archive ? read('#CONTENT article, #CONTENT [itemprop="articleBody"], #CONTENT main, #CONTENT') : null)
    ?? read('main article, article, main');
  let roots = host === 'www.nytimes.com' && !archive && document.querySelectorAll(selectors[0]).length
    ? [...document.querySelectorAll(selectors[0])] : articleRoot ? [articleRoot] : [];
  // Archive.is converts prose paragraphs to styled divs in these snapshots.
  let flattened = false;
  if (archive && articleRoot && !articleRoot.querySelector('p')) {
    const styles = {
      'www.nytimes.com': /font-family:nyt-imperial[^;]+;font-size:20px/i,
      'www.newyorker.com': /margin-block-end:48px|^box-sizing:border-box;display:block;margin-block-end:0px;margin-block-start:0px/i,
      'www.theatlantic.com': /font-size:28px;padding-left:50px;padding-right:50px/i,
    };
    const rule = styles[host];
    if (rule) {
      const matches = [...articleRoot.querySelectorAll('div[style]')]
        .filter(node => rule.test(node.getAttribute('style')) && !node.querySelector('div') && plain(node).length > 35
          && !/^(?:take a break with our puzzles|new yorker favorites|sign up for)/i.test(plain(node)));
      const prose = host === 'www.newyorker.com'
        ? matches.filter(node => /TNY Adobe Caslon Pro/i.test(node.parentElement?.parentElement?.getAttribute('style') ?? ''))
        : matches;
      roots = prose;
      flattened = true;
    }
  }
  const omit = 'script,style,form,iframe,object,embed,button,nav,aside,footer,header,svg,video,template,noscript,' +
    '[hidden],[aria-hidden="true"],[class*="subscription-widget"],[class*="paywall"],[class*="share-dialog"],' +
    '[class*="newsletter"],[class*="related-article"],[data-component="related-links"]' +
    (isTime ? ',[data-ad-wrapper]' : '');
  const paywall = 'continue reading with|unlock (?:this|the full) (?:article|post)|subscribe (?:to read|to unlock|for full)|this post is for (?:paid )?subscribers|you.ve reached your article limit|checking your browser|verify (?:that )?you are human|enable javascript and cookies to continue|already a subscriber\\?|paid subscribers only|want to read the full article';
  const hasPreview = new RegExp(paywall, 'i').test(plain(
    archive ? articleRoot : read('article.newsletter-post') ?? read('main, [role="main"]') ?? document.body
  ));
  const blocks = [];
  const allowed = new Set('p h2 h3 h4 h5 blockquote em strong i b a br hr ul ol li figure figcaption sup sub table thead tbody tr th td img pre code dl dt dd'.split(' '));
  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  function render(node) {
    if (node.nodeType === 3) return escape(node.textContent);
    if (node.nodeType !== 1 || node.matches(omit) || /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(node.getAttribute('style') ?? '')) return '';
    const tag = node.localName;
    if (tag === 'p' && (/^(?:advertisement|give a gift subscription|upgrade to paid)$/i.test(plain(node))
        || (isTime && /opinions expressed do not necessarily reflect the views of time/i.test(plain(node)))
        || (host === 'yalereview.org' && /^read .{1,120}(?:story|essay|poem|review),/i.test(plain(node)))
        || (host === '1234kyle5678.substack.com' && /gift a subscription below/i.test(plain(node))))) return '';
    if (tag === 'img') {
      const src = absolute(node.currentSrc || node.getAttribute('data-src') || node.getAttribute('src'));
      return src ? '<img src="' + escape(src) + '" alt="' + escape(node.getAttribute('alt') ?? '') + '">' : '';
    }
    if (tag === 'br' || tag === 'hr') return '<' + tag + '>';
    const inner = [...node.childNodes].map(render).join('');
    if (!inner.trim()) return '';
    if (tag === 'p' || tag === 'blockquote') blocks.push(clean(plain(node)));
    if (!allowed.has(tag)) return inner;
    const href = tag === 'a' && node.getAttribute('href');
    const link = href && (href.startsWith('#') ? href : absolute(href));
    return '<' + tag + (link ? ' href="' + escape(link) + '"' : '') + '>' + inner + '</' + tag + '>';
  }
  const html = roots.map(root => {
    if (!flattened) return render(root);
    const html = render(root);
    if (html) blocks.push(plain(root));
    return html ? '<p>' + html + '</p>' : '';
  }).join('');
  const words = blocks.join(' ').split(/\s+/).length;
  const complete = Boolean(!hasPreview && roots.length && blocks.length >= 3 && words >= 90);
  const coverUrl = archive ? undefined : attr('meta[property="og:image"]');
  return {
    schemaVersion: 1, pageUrl, article, listing,
    reason: complete ? undefined : hasPreview ? 'publisher_preview' : 'insufficient_body',
    stats: { words, paragraphs: blocks.length, tail: blocks.at(-1)?.slice(-140) },
    ...(complete ? { content: { html, ...(coverUrl && absolute(coverUrl) ? { coverUrl: absolute(coverUrl) } : {}) } } : {}),
  };
}
