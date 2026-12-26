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
  const substackReader = hostname === 'substack.com' && /^\/home\/post\/p-\d+\/?$/.test(location.pathname);
  const readerArticle = substackReader ? read('article.newsletter-post, article') : null;
  const readerHeadline = clean(structured?.headline || attr('meta[property="og:title"]'));
  const readerTabTitle = document.title?.replace(/^\(\d+\)\s*/, '');
  const readerLinks = [...(readerArticle?.querySelectorAll('a[href]') ?? [])];
  const readerPost = readerLinks.map(anchor => {
    const url = absolute(anchor.getAttribute('href'));
    const headline = clean(anchor.getAttribute('aria-label') || plain(anchor));
    if (!url || !headline) return;
    const target = new URL(url);
    if (target.protocol !== 'https:' || target.origin === location.origin || !/^\/p\/[^/]+\/?$/.test(target.pathname)) return;
    if (headline === readerHeadline || readerTabTitle?.startsWith(headline + ' - ')) return { url, headline };
  }).find(Boolean);
  const candidates = [
    embedded,
    readerPost?.url,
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
  const espnStory = /^(?:www\.)?espn\.com$/.test(hostname) && /\/story\/_\/id\/\d+(?:\/|$)/.test(location.pathname);
  const sourceNames = {
    'www.ft.com': 'FT Alphaville', 'ft.com': 'FT Alphaville',
    'www.theatlantic.com': 'The Atlantic', 'www.newyorker.com': 'The New Yorker',
    'www.nytimes.com': 'The New York Times', '1234kyle5678.substack.com': 'The Trend Report',
    'www.personalcanon.com': 'Personal Canon',
  };
  const isNewsletter = substackReader || /(?:^|\.)substack\.com$/.test(host) || host === 'www.personalcanon.com';
  const readerSubscribe = host === 'substack.com' && absolute(attr('article a[href*="/subscribe?"]', 'href'));
  const readerOrigin = readerPost ? new URL(readerPost.url).origin : readerSubscribe && new URL(readerSubscribe).origin;
  const readerName = readerOrigin && readerLinks.map(anchor => {
    const url = absolute(anchor.getAttribute('href'));
    return url && url === readerOrigin + '/' ? clean(plain(anchor)) : undefined;
  }).find(Boolean);
  const readerSuffix = readerPost && readerTabTitle?.startsWith(readerPost.headline + ' - ')
    ? clean(readerTabTitle.slice(readerPost.headline.length + 3)) : undefined;
  const name = (espnStory && 'ESPN') || readerName || readerSuffix || (readerOrigin === 'https://www.slowboring.com' ? 'Slow Boring' : null) || sourceNames[host] || clean(structured?.publisher?.name) ||
    attr('meta[property="og:site_name"]') || host.replace(/^www\./, '');
  const title = (espnStory && plain(read('article.article h1'))) || (archive && plain(read('#CONTENT article h1'))) || readerPost?.headline || clean(structured?.headline) || attr('meta[property="og:title"]') || plain(read('h1')) || document.title;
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
  const ftStory = ft ? read('#article-body.n-content-body, article.n-content-body') : null;
  const articleRoot = espnStory ? read('article.article .article-body') : ftStory ?? timeStory ?? selectors.slice(1).map(read).find(Boolean)
    ?? (archive ? read('#CONTENT article, #CONTENT [itemprop="articleBody"], #CONTENT main, #CONTENT')
      ?? read('main article, article, main') : null);
  let articleContainer = articleRoot?.closest('article') ?? articleRoot;
  let roots = host === 'www.nytimes.com' && !archive && document.querySelectorAll(selectors[0]).length
    ? [...document.querySelectorAll(selectors[0])] : articleRoot ? [articleRoot] : [];
  // Archive.is converts prose paragraphs to styled divs in these snapshots.
  const flattened = new Set();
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
      for (const paragraph of prose) flattened.add(paragraph);
      // Keep the figures outside the prose blocks, including the lead above the body.
      const scope = articleContainer ?? articleRoot;
      const proseContainer = prose[0]?.parentElement;
      roots = [...scope.querySelectorAll('div[style], figure, img')].filter(node => {
        if (flattened.has(node)) return true;
        if (node.localName === 'figure') return node.querySelector('img') && !node.parentElement?.closest('figure');
        if (node.localName !== 'img' || node.closest('figure')) return false;
        for (let parent = node.parentElement; parent && parent !== scope; parent = parent.parentElement) {
          if (flattened.has(parent)) return false;
        }
        return node.matches('#article-lead-image, [itemprop="image"]') ||
          proseContainer?.contains(node) || articleRoot.querySelector('#article-body, [itemprop="articleBody"]')?.contains(node);
      });
    }
  }
  const omit = 'script,style,form,iframe,object,embed,button,nav,aside,footer,header,svg,video,template,noscript,' +
    '[hidden],[aria-hidden="true"],[class*="subscription-widget"],[class*="paywall"],[class*="share-dialog"],' +
    '[class*="related-article"],[data-component="related-links"]' +
    (isTime ? ',[data-ad-wrapper]' : '') +
    (espnStory ? ',.article-meta,.content-reactions,.ad-300,#vs_design-inline' : '');
  const pageChrome = '[role="navigation"],[role="banner"],[role="contentinfo"],[role="complementary"],' +
    '[role="dialog"],#comments,.comments,.discussion,.related-posts';
  const suppressed = node => node.matches('[hidden],[aria-hidden="true"]') ||
    /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(node.getAttribute('style') ?? '');
  const paywall = 'continue reading with|unlock (?:this|the full) (?:article|post)|subscribe (?:to read|to unlock|for full)|this post is for (?:paid )?subscribers|you.ve reached your article limit|checking your browser|verify (?:that )?you are human|enable javascript and cookies to continue|already a subscriber\\?|paid subscribers only|want to read the full article';
  const previewScope = archive || espnStory ? articleRoot : read('main, [role="main"]') ?? document.body;
  const accessPrompt = /^(?:subscribe(?: for free)?|sign (?:in|up)|log in|register) to continue reading(?: (?:this|the full) (?:article|post))?[.!]?$/i;
  const hasAccessPrompt = [...(previewScope?.querySelectorAll('h1,h2,h3,h4,h5,h6,p,button,a,[role="heading"]') ?? [])]
    .some(node => {
      if (!accessPrompt.test(clean(plain(node)))) return false;
      for (let parent = node; parent; parent = parent.parentElement) {
        if (suppressed(parent) || parent.matches(pageChrome)) return false;
      }
      return true;
    });
  const hasPreview = hasAccessPrompt || new RegExp(paywall, 'i').test(plain(
    archive || espnStory ? articleRoot : read('article.newsletter-post') ?? previewScope
  ));
  function hiddenInPreview(node) {
    if (!hasPreview) return false;
    const style = page.getComputedStyle?.(node);
    return suppressed(node) || style?.display === 'none' || style?.visibility === 'hidden' ||
      style?.visibility === 'collapse' || style?.contentVisibility === 'hidden' || style?.opacity === '0';
  }
  const blocks = [];
  const allowed = new Set('p h2 h3 h4 h5 blockquote em strong i b a br hr ul ol li figure figcaption sup sub table thead tbody tr th td img pre code dl dt dd'.split(' '));
  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  function srcset(value = '') {
    const candidates = [];
    let remaining = value ?? '';
    while (remaining) {
      const match = /^[\s,]*(\S+)([\s\S]*)$/.exec(remaining);
      if (!match) break;
      const [, token, rest] = match;
      const url = absolute(token.replace(/,+$/, ''));
      const descriptor = token.endsWith(',') ? '' : rest.split(',', 1)[0];
      if (url) candidates.push({ url, size: parseFloat(descriptor) || 1 });
      remaining = token.endsWith(',') ? rest : rest.slice(descriptor.length + 1);
    }
    return candidates.sort((a, b) => b.size - a.size).map(candidate => candidate.url);
  }
  function imageUrl(node) {
    const size = ['width', 'height'].map(attr => parseFloat(node.getAttribute(attr)));
    if (node.naturalWidth === 1 || node.naturalHeight === 1 || size.some(value => value === 1)) return;
    const picture = node.closest('picture');
    const original = archive && absolute(node.getAttribute('currentsourceurl'));
    const lazySources = [node, ...(picture?.querySelectorAll('source[data-srcset]') ?? [])];
    return original || lazySources.flatMap(source => srcset(source.getAttribute('data-srcset')))[0] ||
      absolute(node.getAttribute('data-src')) || absolute(node.getAttribute('data-lazy-src')) ||
      absolute(node.currentSrc) || [node, ...(picture?.querySelectorAll('source[srcset]') ?? [])]
        .flatMap(source => srcset(source.getAttribute('srcset')))[0] || absolute(node.getAttribute('src'));
  }
  function renderImage(node) {
    const src = imageUrl(node);
    return src ? '<img src="' + escape(src) + '" alt="' + escape(node.getAttribute('alt') ?? '') + '">' : '';
  }
  function render(node, fallbackRoot) {
    if (node.nodeType === 3) return escape(node.textContent);
    if (node.nodeType !== 1 || suppressed(node) || hiddenInPreview(node)) return '';
    if (espnStory && node.matches('aside.inline-photo')) {
      const figure = node.querySelector('figure');
      return figure ? render(figure) : '';
    }
    if (node.matches(omit) || ((fallbackRoot || hasPreview) && node.matches(pageChrome))) return '';
    // TIME's article root uses a newsletter-related class to adjust spacing.
    if (node !== timeStory && node !== fallbackRoot && node.matches('[class*="newsletter"]')) return '';
    const tag = node.localName;
    if (hasPreview && /^(?:p|a|h[1-6])$/.test(tag) && accessPrompt.test(clean(plain(node)))) return '';
    if (tag === 'p' && (/^(?:advertisement|give a gift subscription|upgrade to paid)$/i.test(plain(node))
        || (isTime && /opinions expressed do not necessarily reflect the views of time/i.test(plain(node)))
        || (host === 'yalereview.org' && /^read .{1,120}(?:story|essay|poem|review),/i.test(plain(node)))
        || (host === '1234kyle5678.substack.com' && /gift a subscription below/i.test(plain(node))))) return '';
    if (tag === 'img') return renderImage(node);
    if (tag === 'br' || tag === 'hr') return '<' + tag + '>';
    const inner = [...node.childNodes].map(child => render(child, fallbackRoot)).join('');
    if (!inner.trim()) return '';
    if (tag === 'p' || tag === 'blockquote') blocks.push(clean(plain(node)));
    if (!allowed.has(tag)) return inner;
    const href = tag === 'a' && node.getAttribute('href');
    const link = href && (href.startsWith('#') ? href : absolute(href));
    return '<' + tag + (link ? ' href="' + escape(link) + '"' : '') + '>' + inner + '</' + tag + '>';
  }
  function renderRoot(root, fallbackRoot) {
    for (let parent = root.parentElement; hasPreview && parent; parent = parent.parentElement) {
      if (hiddenInPreview(parent) || parent.matches(omit + ',' + pageChrome)) return '';
    }
    return render(root, fallbackRoot);
  }
  let html = roots.map(root => {
    if (flattened.size) {
      for (let parent = root.parentElement; parent && parent !== articleContainer; parent = parent.parentElement) {
        if (suppressed(parent) || parent.matches('nav,footer,[class*="related-article"],[data-component="related-links"]')) return '';
      }
    }
    if (!flattened.has(root)) return renderRoot(root);
    const html = renderRoot(root);
    if (html) blocks.push(plain(root));
    return html ? '<p>' + html + '</p>' : '';
  }).join('');
  const proseStats = () => ({ words: blocks.join(' ').split(/\s+/).filter(Boolean).length,
    paragraphs: blocks.length, tail: blocks.at(-1)?.slice(-140) });
  let stats = proseStats();
  const hasEnoughProse = ({ words, paragraphs }) => paragraphs >= 3 && words >= 90;
  if (!archive && (hasPreview ? !stats.words : !hasEnoughProse(stats))) {
    const storySelector = 'article, [role="article"]';
    const mainSelector = 'main, [role="main"]';
    const storyRoots = [...document.querySelectorAll(storySelector)];
    const mainRoots = [...document.querySelectorAll(mainSelector)];
    // On listing pages, avoid pooling short previews from multiple stories into one copy.
    const candidates = [...storyRoots, ...mainRoots.filter(root => root.querySelectorAll(storySelector).length <= 1)];
    if (!hasPreview && !storyRoots.length && !mainRoots.length && read('h1') && document.body) candidates.push(document.body);
    let best;
    for (const root of candidates) {
      if (best && !root.matches(storySelector)) break;
      if (root.closest(omit + ',' + pageChrome)) continue;
      blocks.length = 0;
      const candidate = renderRoot(root, root);
      const candidateStats = proseStats();
      if (hasPreview ? !candidateStats.words : !hasEnoughProse(candidateStats)) continue;
      if (!best || candidateStats.words > best.stats.words) best = { root, html: candidate, stats: candidateStats };
    }
    if (best) {
      html = best.html;
      stats = best.stats;
      articleContainer = best.root;
    }
  }
  const complete = !hasPreview && hasEnoughProse(stats);
  const lead = articleContainer?.querySelector('#article-lead-image, img[itemprop="image"], [itemprop="image"] img, header img');
  const structuredImages = [].concat(structured?.image ?? []).map(value => typeof value === 'string' ? value : value?.url ?? value?.contentUrl);
  const coverUrl = (!archive && [attr('meta[property="og:image"]'), ...structuredImages].map(absolute).find(Boolean)) ||
    (lead && imageUrl(lead));
  const body = { html, ...(coverUrl ? { coverUrl } : {}) };
  return {
    schemaVersion: 1, pageUrl, article, listing: readerOrigin || listing,
    reason: complete ? undefined : hasPreview ? 'publisher_preview' : 'insufficient_body',
    stats,
    ...(complete ? { content: body } : hasPreview && stats.words ? { partialContent: body } : {}),
  };
}
