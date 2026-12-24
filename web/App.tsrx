import { useEffect, useState } from 'octane';
import { articleIdFromPath, articlePath } from '../src/article-route.mjs';
import { api, coverUrl, downloadPackage, renderedCopy, savedPackage, savedPosition,
  savedShelf, saveShelf, storePosition, type Article, type Position } from './device';
import { makeBook } from './book';
import { compareFavoriteOrder, completionDate, essaysInProgress, groupPublications, readingPercent } from './library-views';
import { PublicationShelf, publicationPath, publisherMark } from './PublicationShelf.tsrx';
import { HamburgerMenuButton } from './HamburgerMenuButton.tsrx';

const completedDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const publicationDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

const androidLocal = import.meta.env.MODE === 'android' && location.hostname === '127.0.0.1';
type Run = { finished_at: number | null; errors: string };
type Feed = { id: string; name: string; enabled: boolean };
type InstallPrompt = Event & { prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }> };
type FavoriteActions = {
  disabled: boolean;
  update: (item: Article, moveToTop?: boolean) => Promise<void>;
};

function Publication({ name, platform }: { name: string; platform: string | null }) @{
  <span class="publication">
    @if (platform === 'substack') {
      <svg width="13" height="14" viewBox="0 0 16 16" aria-label="Substack" role="img"><path fill="currentColor" d="M1 1h14v2H1zm0 3h14v2H1zm0 3h14v8l-7-4-7 4z"/></svg>
    }
    <span class="publication-name">{name}</span>
  </span>
}

function PublicationDate({ date, className }: { date: string; className?: string }) @{
  <time class={className} datetime={date}>{publicationDateFormat.format(new Date(date))}</time>
}

function CoverPlaceholder({ item }: { item: Article }) @{
  const name = item.publication === 'Unknown publication' ? '' : item.publication;
  const { icon, initials } = publisherMark(name, item.publication_website);
  const tint = [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 4;
  <div class="cover cover-placeholder" data-tint={tint} aria-hidden="true">
    @if (icon || !name) { <img src={icon ?? '/icon.svg'} alt="" width="32" height="32" /> }
    @else { <span class="cover-initials">{initials}</span> }
  </div>
}

function FavoriteButton({ item, actions }: { item: Article; actions: FavoriteActions }) @{
  <button type="button" class="favorite-toggle" disabled={actions.disabled}
    aria-label={'Favorite: ' + item.title} aria-pressed={Boolean(item.is_favorite)}
    title={item.is_favorite ? 'Remove from Favorites' : 'Add to Favorites'}
    onClick={() => void actions.update(item)}>
    <svg width="19" height="19" viewBox="0 0 24 24" fill={item.is_favorite ? 'currentColor' : 'none'}
      stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
      <path d="m12 2.7 2.8 5.9 6.5 1-4.7 4.6 1.1 6.5-5.7-3.1-5.7 3.1 1.1-6.5-4.7-4.6 6.5-1z" />
    </svg>
  </button>
}

function Card({ item, open, offline, favoriteActions, moveToTop = false, hideOfflineLabel = false }: {
  item: Article; open: (event: MouseEvent) => void; offline: boolean; hideOfflineLabel?: boolean;
  favoriteActions: FavoriteActions; moveToTop?: boolean;
}) @{
  const percent = readingPercent(item);
  const [cover, setCover] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    let object: string | undefined;
    savedPackage(item).then(copy => {
      if (!active) return;
      setReady(Boolean(copy));
      if (copy?.manifest.coverPath && copy.files[copy.manifest.coverPath]) {
        object = URL.createObjectURL(copy.files[copy.manifest.coverPath]);
        setCover(object);
      } else if (!offline) {
        coverUrl(item).then(url => { if (active) setCover(url); }).catch(() => {});
      }
    }).catch(() => {});
    return () => { active = false; if (object) URL.revokeObjectURL(object); };
  }, [item.id, item.version, offline]);
  <article class="card">
    <a class="card-open" href={articlePath(item)} onClick={open}>
      <div class="card-cover">
        @if (cover) { <img class="cover" src={cover!} alt="" loading="lazy" onError={() => setCover(null)} /> }
        @else { <CoverPlaceholder item={item} /> }
        <div class="card-cover-caption"><Publication name={item.publication} platform={item.platform} /></div>
      </div>
      <div class="card-main">
        <h3 title={item.title}>{item.title}</h3>
        <div class="card-meta">
          @if (item.byline) { <p class="card-author" title={item.byline}>{item.byline}</p> }
          @if (!item.version) { <p class="card-state">Needs capture</p> }
          @else if (item.finished_at) { <p class="card-state">Finished</p> }
          @else if (percent > 0) {
            <p class="card-state">{percent + '%'}<span class="card-progress-label"> read</span></p>
          } @else if (item.published_on) {
            <PublicationDate date={item.published_on} className="card-state" />
          } @else if (ready && !hideOfflineLabel) { <p class="card-state">Saved offline</p> }
        </div>
      </div>
    </a>
    <div class="card-actions">
      @if (moveToTop) {
        <button type="button" class="card-action" disabled={favoriteActions.disabled}
          aria-label={'Move to top of Favorites: ' + item.title} title="Move to top of Favorites"
          onClick={() => void favoriteActions.update(item, true)}>
          <svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor"
            stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M10 16V4m-5 5 5-5 5 5" />
          </svg>
        </button>
      }
      <FavoriteButton item={item} actions={favoriteActions} />
    </div>
  </article>
}

function Reader({ item, offline, backDestination, backLabel, saved, downloaded, favoriteActions, favoriteError }: {
  item: Article; offline: boolean; backDestination: string; backLabel: string;
  saved: (item: Article, position: Position, sync: boolean) => void; downloaded: () => void;
  favoriteActions: FavoriteActions; favoriteError: string;
}) @{
  const [status, setStatus] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    let dispose: (() => void) | undefined;
    let stopScroll: (() => void) | undefined;
    const articleId = item.id;
    const stillReading = () => (articleIdFromPath(location.pathname) ?? location.hash.slice(1)) === articleId;
    setReady(false);
    if (!item.version) {
      setStatus('Capture the full article with the Chrome extension to read it offline.');
      return;
    }
    setStatus('Opening reading copy…');
    const load = async () => {
      const [copy, local] = await Promise.all([downloadPackage(item, false), savedPosition(articleId)]);
      const view = await renderedCopy(copy);
      if (!active) { view.release(); return; }
      dispose = view.release;
      const body = document.getElementById('reading-copy')!;
      const intro = document.getElementById('reader-intro')!;
      const cover = document.getElementById('reader-cover')!;
      cover.dataset.layout = view.cover ? (view.wideCover ? 'wide' : 'narrow') : '';
      cover.replaceChildren(...(view.cover ? [view.cover] : []));
      intro.innerHTML = view.intro;
      body.innerHTML = view.html;
      const blocks = [...intro.querySelectorAll<HTMLElement>('[id]'), ...body.querySelectorAll<HTMLElement>('[id]')];
      const remote: Position | undefined = item.updated_at && item.progress_version ? {
        version: item.progress_version, fraction: item.fraction ?? 0, blockId: item.block_id, updatedAt: item.updated_at, finished: Boolean(item.finished_at), finishedAt: item.finished_at ?? undefined,
      } : undefined;
      const current = local && local.updatedAt >= (remote?.updatedAt ?? 0) ? local : remote;
      setStatus('');
      setReady(true);
      const maxScroll = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const block = current?.version === item.version ? blocks.find(node => node.id === current.blockId) : null;
      if (block) window.scrollTo(0, block.getBoundingClientRect().top + window.scrollY - 100);
      else window.scrollTo(0, (current?.fraction ?? 0) * maxScroll());

      let frame = 0;
      let timer = 0;
      let latest = current;
      let suppressed = true;
      const initial = requestAnimationFrame(() => { suppressed = false; });
      function onScroll() {
        if (suppressed || frame || !stillReading()) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const max = maxScroll();
          if (!max || !stillReading()) return;
          const fraction = Math.min(1, Math.max(0, window.scrollY / max));
          // Focusing a toolbar button or leaving the view can scroll the document to its header.
          if (fraction === 0 && latest?.fraction) return;
          const visible = blocks.find(node => node.getBoundingClientRect().bottom > 110);
          const updatedAt = Date.now();
          const localFinish = Number(localStorage.getItem('ericfeed-finished:' + articleId));
          const finishedAt = item.finished_at ?? latest?.finishedAt ?? (latest?.finished ? latest.updatedAt : undefined)
            ?? (localFinish > 1 ? localFinish : localFinish || fraction >= .985 ? updatedAt : undefined);
          const next = { version: item.version!, fraction, blockId: visible?.id ?? null, updatedAt,
            finished: Boolean(finishedAt), finishedAt };
          if (latest && latest.fraction === next.fraction) return;
          latest = next;
          saved(item, next, false);
          storePosition(articleId, next).catch(() => setStatus('Reading position could not be stored on this device.'));
          window.clearTimeout(timer);
          timer = window.setTimeout(() => { timer = 0; saved(item, next, true); }, 550);
        });
      }
      const flush = () => { if (latest) saved(item, latest, true); };
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('pagehide', flush);
      stopScroll = () => {
        window.removeEventListener('scroll', onScroll);
        window.removeEventListener('pagehide', flush);
        cancelAnimationFrame(initial);
        cancelAnimationFrame(frame);
        window.clearTimeout(timer);
        if (timer) flush();
      };
    };
    load().catch(error => { if (active) setStatus('Could not open this copy. ' + error.message); });
    return () => { active = false; stopScroll?.(); dispose?.(); };
  }, [item.id, item.version]);

  const closeMenu = () => document.getElementById('reader-menu')?.hidePopover();
  const download = async () => {
    closeMenu();
    try {
      setStatus('Downloading…');
      await downloadPackage(item, true);
      setStatus('Ready on this device.');
      downloaded();
    } catch (error) { setStatus('Download failed. ' + (error as Error).message); }
  };
  <section class="reader">
    <nav class="reader-controls" aria-label="Reader navigation">
      <a class="app-button reader-icon" href={backDestination} aria-label={backLabel}>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 10H4m5-5-5 5 5 5" /></svg>
      </a>
      <div class="reader-actions">
        <FavoriteButton item={item} actions={favoriteActions} />
        @if (!offline) {
          <>
            <HamburgerMenuButton label="Article actions" target="reader-menu" />
            <div id="reader-menu" class="reader-menu" popover="auto">
              <a href={item.url} target="_blank" rel="noreferrer" onClick={closeMenu}>Open original</a>
              <button type="button" onClick={() => { closeMenu(); void favoriteActions.update(item); }} disabled={favoriteActions.disabled}>
                {item.is_favorite ? 'Remove from Favorites' : 'Add to Favorites'}
              </button>
              @if (item.version) { <button type="button" onClick={download}>Save to this device</button> }
            </div>
          </>
        }
      </div>
    </nav>
    <div class="reader-cover" id="reader-cover"></div>
    <div class="reader-sheet">
      <header class="reader-head reader-measure">
        <Publication name={item.publication} platform={item.platform} />
        <h1 class="reader-title">{item.title}</h1>
        @if (item.byline || item.published_on) {
          <p class="reader-byline">
            @if (item.byline) { <span>{item.byline}</span> }
            @if (item.byline && item.published_on) { <span aria-hidden="true">·</span> }
            @if (item.published_on) { <PublicationDate date={item.published_on} /> }
          </p>
        }
      </header>
      <div class="reader-measure reader-content">
        @if (offline) { <p>Offline</p> }
        @if (favoriteError) { <p role="alert">{favoriteError}</p> }
        <p class="reader-status" role="status">{status}</p>
        <div class="reader-intro" id="reader-intro"></div>
        <article class="reading-copy" id="reading-copy"></article>
        @if (ready) {
          <div class="reader-end"><a class="app-button" href="/">Return to library</a></div>
        }
      </div>
    </div>
  </section>
}

function EssayShelf({ id, title, essays, expanded, limit, infinite = false, offline, epoch, open, favoriteActions }: {
    id: string; title: string; essays: Article[]; expanded: boolean;
    limit: number; infinite?: boolean; offline: boolean; epoch: number; open: (event: MouseEvent) => void;
    favoriteActions: FavoriteActions;
  }) @{
  const [publication, setPublication] = useState('');
  const [origin, setOrigin] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(limit);
  const hasMore = infinite && !expanded && visibleLimit < essays.length;
  const sentinelId = id + '-more';
  useEffect(() => {
    if (!hasMore || typeof IntersectionObserver === 'undefined') return;
    const sentinel = document.getElementById(sentinelId);
    if (!sentinel) return;

    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      setVisibleLimit(visibleLimit + limit);
    }, { rootMargin: '0px 0px 240px 0px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, sentinelId, visibleLimit, limit]);

  const publications = [...new Set(essays.map(item => item.publication))].sort();
  const visible = expanded ? essays.filter(item => (!publication || item.publication === publication) &&
    (!origin || (origin === 'automatic' ? item.saved_automatically : item.saved_manually))) : essays.slice(0, visibleLimit);
  const recentlyAddedViewAll = id === 'recently-added' && expanded;
  const compactCards = !expanded || recentlyAddedViewAll;
  <section class="shelf" aria-labelledby={id}>
    <div class="shelf-heading">
      <h2 id={id}>
        @if (!expanded && essays.length) {
          <a class="shelf-link" href={'/' + id}>
            <span>{title}</span>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10h13m-5-5 5 5-5 5" /></svg>
          </a>
        } @else { <span>{title}</span> }
      </h2>
      @if (expanded) {
        <a class="app-button" href="/">Back to library</a>
      }
    </div>
    <div id={id + '-essays'} class={compactCards ? 'compact-shelf-cards' : ''}>
      @if (expanded && essays.length) {
        <div class="filters">
          <label>Publication
            <select value={publication} onChange={event => setPublication((event.target as HTMLSelectElement).value)}>
              <option value="">All publications</option>
              @for (const name of publications; key name) { <option value={name}>{name}</option> }
            </select>
          </label>
          <label>Saved by
            <select value={origin} onChange={event => setOrigin((event.target as HTMLSelectElement).value)}>
              <option value="">All sources</option><option value="manual">Me</option><option value="automatic">Automatic import</option>
            </select>
          </label>
        </div>
      }
      <div class={'shelf-grid' + (id === 'continue-reading' && !expanded ? ' shelf-grid-resume' : '')}>
        @for (const item of visible; key item.id + ':' + epoch) {
          <Card item={item} offline={offline} open={open} hideOfflineLabel={recentlyAddedViewAll}
            favoriteActions={favoriteActions} moveToTop={expanded && id === 'favorites'} />
        }
        @empty {
          <p>{id === 'favorites' && !essays.length ? 'Select the star on an essay to add it to Favorites.'
            : expanded ? 'No essays match these filters.' : 'Your library is empty.'}</p>
        }
      </div>
      @if (hasMore) { <div id={sentinelId} aria-hidden="true"></div> }
    </div>
  </section>
}

function Library({ offline, items: libraryItems, refresh, install }: {offline: boolean; items: Article[];
    refresh: () => Promise<void>; install?: () => Promise<void>}) @{
  const items = libraryItems.filter(item => item.version !== null);
  const [href, setHref] = useState(location.href);
  const { pathname, hash } = new URL(href);
  const pathId = articleIdFromPath(pathname);
  const currentId = pathId ?? hash.slice(1);
  const expanded = pathname.slice(1);
  const shelfPath = pathname.startsWith('//') ? '/' : pathname;
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [bookProgress, setBookProgress] = useState<{ completed: number; total: number } | null>(null);
  const [savingFavorite, setSavingFavorite] = useState(false);
  const [favoriteError, setFavoriteError] = useState('');
  const [downloadCount, setDownloadCount] = useState(0);
  const [epoch, setEpoch] = useState(0);
  const [positions, setPositions] = useState<Record<string, Position>>({});
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [excluded, setExcluded] = useState<string[]>([]);

  useEffect(() => {
    const change = () => { setHref(location.href); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', change);
    window.addEventListener('popstate', change);
    return () => {
      window.removeEventListener('hashchange', change);
      window.removeEventListener('popstate', change);
    };
  }, []);
  useEffect(() => {
    let alive = true;
    const sync = async () => {
      const entries = await Promise.all(items.map(async item => [item, await savedPosition(item.id), await savedPackage(item)] as const));
      if (!alive) return;
      setDownloadCount(entries.filter(([, , copy]) => Boolean(copy)).length);
      setPositions(before => {
        const next = { ...before };
        for (const [item, local] of entries) {
          if (local && local.updatedAt >= (item.updated_at ?? 0) && local.updatedAt >= (next[item.id]?.updatedAt ?? 0)) next[item.id] = local;
        }
        return next;
      });
      if (!offline) for (const [item, local] of entries) {
        if (local && local.updatedAt > (item.updated_at ?? 0)) api('progress/' + item.id, local).catch(() => {});
      }
    };
    sync().catch(() => {});
    return () => { alive = false; };
  }, [libraryItems, offline, epoch]);

  useEffect(() => {
    const favorites = items.filter(item => item.is_favorite);
    if (offline || !favorites.length) return;
    let active = true;
    let retry = 0;
    const downloadFavorites = async () => {
      let downloaded = false;
      let failed = false;
      for (const item of favorites) {
        if (!active) return;
        try {
          if (await savedPackage(item) || !active) continue;
          await downloadPackage(item, true);
          downloaded = true;
        } catch {
          failed = true;
        }
      }
      if (!active) return;
      if (downloaded) setEpoch(value => value + 1);
      if (failed) retry = window.setTimeout(downloadFavorites, 30_000);
    };
    void downloadFavorites();
    return () => { active = false; window.clearTimeout(retry); };
  }, [libraryItems, offline]);

  useEffect(() => {
    if (offline) return;
    let active = true;
    let timer = 0;
    const tick = async () => {
      try {
        const { run } = await api<{ run: Run | null }>('import-run');
        if (!active) return;
        setRun(run);
        if (run && !run.finished_at) timer = window.setTimeout(tick, 1250);
      } catch {}
    };
    api<{ sources: Feed[] }>('sources').then(result => { if (active) setFeeds(result.sources); }).catch(() => {});
    tick();
    return () => { active = false; window.clearTimeout(timer); };
  }, [offline]);

  const record = (item: Article, position: Position, sync: boolean) => {
    setPositions(before => (before[item.id]?.updatedAt ?? 0) >= position.updatedAt ? before : { ...before, [item.id]: position });
    if (sync && navigator.onLine) api('progress/' + item.id, position).catch(() => {});
  };
  const current = libraryItems.find(item => item.id === currentId);
  useEffect(() => {
    if (!current || pathId) return;
    window.history.replaceState({ articleBack: shelfPath }, '', articlePath(current));
    setHref(location.href);
  }, [current, pathId, shelfPath]);
  const external = currentId === 'external-essays';
  const settings = currentId === 'settings';
  const history = expanded === 'reading-history';
  const publicationPage = expanded.startsWith('publications/');
  const atLibrary = !pathId && !current && !external && !settings && !history && !publicationPage;
  const closeMenu = () => document.getElementById('library-menu')?.hidePopover();
  const all = items.map(item => {
    const local = positions[item.id];
    return local && local.updatedAt >= (item.updated_at ?? 0) ? {
      ...item, fraction: local.fraction, updated_at: local.updatedAt, finished_at: completionDate(item, local),
      block_id: local.blockId, progress_version: local.version,
    } : item;
  });
  const publications = groupPublications(libraryItems, all);
  const publication = publicationPage ? publications.find(source => publicationPath(source.id) === pathname) : undefined;
  const finished = history ? all.filter(item => item.finished_at).sort((a, b) => b.finished_at! - a.finished_at!) : [];
  const backDestination = pathId ? window.history.state?.articleBack ?? '/' : current || external || settings ? pathname : '/';
  const backLabel = backDestination === '/reading-history' ? 'Back to reading history' : backDestination.startsWith('/publications/')
    ? 'Back to publication' : 'Back to library';
  const resume = essaysInProgress(all);
  const favorites = [
    ...all.filter(item => item.is_favorite),
    ...libraryItems.filter(item => item.is_favorite && !item.version),
  ].sort(compareFavoriteOrder);
  const open = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    window.history.pushState({ articleBack: shelfPath }, '', (event.currentTarget as HTMLAnchorElement).href);
    setHref(location.href);
    window.scrollTo(0, 0);
  };
  const favorite = async (item: Article, moveToTop = false) => {
    if (offline || savingFavorite) return;
    setSavingFavorite(true);
    setFavoriteError('');
    try {
      const path = 'favorites/' + item.id;
      if (moveToTop) await api(path + '/move-to-top', {});
      else await api(path, { favorite: !item.is_favorite });
      await refresh();
    } catch (error) {
      setFavoriteError('Could not update Favorites. ' + (error as Error).message);
    } finally {
      setSavingFavorite(false);
    }
  };
  const favoriteActions = { disabled: offline || savingFavorite, update: favorite };
  const downloadLibrary = async () => {
    closeMenu();
    setPending(true);
    setExcluded([]);
    const failures = libraryItems.filter(item => !item.version)
      .map(item => item.title + ' · ' + (item.reason || 'reading copy unavailable'));
    try {
      await navigator.storage?.persist?.().catch(() => false);
      for (const [index, item] of items.entries()) {
        setMessage('Downloading essay ' + (index + 1) + ' of ' + items.length + '…');
        try {
          await downloadPackage(item, true);
        } catch (error) {
          failures.push(item.title + ' · ' + (error as Error).message);
        }
      }
      setExcluded(failures);
      setMessage(failures.length ? 'Download finished with exclusions.' : 'Download finished.');
    } finally {
      setEpoch(value => value + 1);
      setPending(false);
    }
  };
  const book = async () => {
    closeMenu();
    setPending(true);
    setExcluded([]);
    setMessage('Preparing your book…');
    setBookProgress({ completed: 0, total: items.length });
    try {
      if (!offline) await navigator.storage?.persist().catch(() => false);
      const { file, excluded } = await makeBook(items, (completed, total) => setBookProgress({ completed, total }));
      if (file) {
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'feeder Reading Library.epub';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
      setExcluded(excluded);
      setEpoch(value => value + 1);
      setMessage(file ? 'Book exported and saved to this device.' : 'No essays could be exported.');
    } catch (error) { setMessage('Could not export the book. ' + (error as Error).message); }
    finally {
      setBookProgress(null);
      setPending(false);
    }
  };
  const add = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const links = String(new FormData(form).get('links') ?? '').trim().split(/\s+/).filter(Boolean);
    if (!links.length) return;
    setPending(true);
    setMessage('Importing links…');
    try {
      const { results } = await api<{ results: { status: string }[] }>('import', { links });
      setMessage(results.every(item => item.status === 'failed') ? 'Could not import the links.' : 'Links submitted.');
      form.reset();
      await refresh();
    } catch (error) { setMessage((error as Error).message); }
    finally { setPending(false); }
  };
  const runNow = async () => {
    closeMenu();
    setPending(true);
    setMessage('');
    try {
      await api('import-run', {});
      for (;;) {
        const result = await api<{ run: Run }>('import-run');
        setRun(result.run);
        if (result.run.finished_at) break;
        await new Promise(resolve => setTimeout(resolve, 1250));
      }
      await refresh();
      setMessage('Import finished.');
    } catch (error) { setMessage((error as Error).message); }
    finally { setPending(false); }
  };
  const toggle = async (source: Feed, enabled: boolean) => {
    try { setFeeds((await api<{ sources: Feed[] }>('sources', { sourceId: source.id, enabled })).sources); }
    catch (error) { setMessage((error as Error).message); }
  };

  <>
    @if (!atLibrary && !current) {
      <nav class="reader-nav" aria-label="Reader navigation">
        <a class="app-button" href={backDestination}>{backLabel}</a>
        @if (offline) { <span>Offline</span> }
      </nav>
    }
    <main class={current ? 'reader-main' : ''}>
      @if (!current && favoriteError) { <p role="alert">{favoriteError}</p> }
      @if (current) {
        <Reader key={current.id} item={current} offline={offline} backDestination={backDestination}
          backLabel={backLabel} saved={record} downloaded={() => setEpoch(value => value + 1)}
          favoriteActions={favoriteActions} favoriteError={favoriteError} />
      } @else if (pathId) {
        <section class="secondary-view"><h1>Article unavailable</h1></section>
      } @else if (history) {
        <section class="secondary-view">
          <h1>Reading history</h1>
          <ul class="history-list">
            @for (const item of finished; key item.id) {
              <li>
                <div>
                  <a href={articlePath(item)} onClick={open}>{item.title}</a>
                  <Publication name={item.publication} platform={item.platform} />
                </div>
                <time datetime={new Date(item.finished_at!).toISOString()}>Finished {completedDateFormat.format(item.finished_at!)}</time>
              </li>
            }
            @empty { <li>You haven’t finished any essays yet.</li> }
          </ul>
        </section>
      } @else if (publicationPage) {
        <section class="secondary-view">
          <h1>{publication?.name ?? 'Publication'}</h1>
          <div class="shelf-grid">
            @for (const item of (publication?.unread ?? []); key item.id + ':' + epoch) {
              <Card item={item} offline={offline} open={open} favoriteActions={favoriteActions} />
            }
            @empty { <p>{publication ? 'No unread essays from this publication.' : 'This publication is unavailable.'}</p> }
          </div>
        </section>
      } @else if (external) {
        <section class="secondary-view">
          <h1>External essays</h1>
          <ul class="external-essays">
            @for (const item of items; key item.id) {
              <li><a href={item.url} target="_blank" rel="noreferrer">{item.title}</a>
                <Publication name={item.publication} platform={item.platform} />
              </li>
            }
            @empty { <li>No essays to open.</li> }
          </ul>
        </section>
      } @else if (settings) {
        <section class="secondary-view">
          <h1>Save links and settings</h1>
          @if (offline) {
            <p>Connect to the internet to save links or manage automatic imports.</p>
          } @else {
            <>
              <form class="save-form" onSubmit={add}>
                <label for="links">Article URLs</label>
                <textarea id="links" name="links" rows="3" placeholder="Paste one URL per line"></textarea>
                <button class="app-button" type="submit" disabled={pending}>Import links</button>
              </form>
              <fieldset class="feeds"><legend>Automatic imports</legend>
                @for (const feed of feeds; key feed.id) {
                  <label><input type="checkbox" checked={feed.enabled} onChange={event => toggle(feed, (event.target as HTMLInputElement).checked)} />{feed.name}</label>
                }
              </fieldset>
            </>
          }
          <p role="status">{message}</p>
        </section>
      } @else {
        <>
          <section class="library-header">
            <div class="library-heading">
              <h1>Your library</h1>
              <HamburgerMenuButton label="Library menu" target="library-menu" />
              <nav id="library-menu" class="library-menu" popover="auto" aria-label="Library menu">
                <a href="#external-essays" onClick={closeMenu}>View external essays</a>
                <a href="/reading-history" onClick={closeMenu}>Reading history</a>
                @if (install) {
                  <button type="button" onClick={() => {
                    closeMenu();
                    void install().catch(() => setMessage('Open your browser menu to install feeder.'));
                  }}>Install feeder</button>
                }
                <button type="button" onClick={downloadLibrary} disabled={pending || offline || !items.length}>Download library for offline reading</button>
                @if (import.meta.env.MODE !== 'android') {
                  <button type="button" onClick={book} disabled={pending || (offline ? !downloadCount : !items.length)}>Download library EPUB</button>
                }
                <button type="button" onClick={runNow} disabled={offline || pending || Boolean(run && !run.finished_at)}>Run import now</button>
                <a href="#settings" onClick={closeMenu}>Save links and settings</a>
                @if (import.meta.env.MODE === 'android') {
                  <a href="/android/backend" onClick={closeMenu}>Library backend</a>
                }
              </nav>
            </div>
            @if (offline) { <>
              <p>Offline</p>
              @if (import.meta.env.MODE === 'android') {
                <button type="button" class="app-button" onClick={refresh}>Reconnect to library</button>
              }
            </> }
            @if (downloadCount || import.meta.env.MODE === 'android') {
              <p>{downloadCount} {downloadCount === 1 ? 'essay' : 'essays'} ready offline</p>
            }
            <p role="status">{bookProgress && bookProgress.completed === bookProgress.total ? 'Packaging your EPUB…' : message}</p>
            @if (bookProgress) {
              <div class="book-progress">
                @if (bookProgress.completed < bookProgress.total) { <>
                  <progress max={bookProgress.total} value={bookProgress.completed} aria-label="Preparing essays for EPUB"
                    aria-valuetext={bookProgress.completed + ' of ' + bookProgress.total + ' essays processed'}></progress>
                  <span aria-hidden="true">{bookProgress.completed} of {bookProgress.total} essays processed</span>
                </> } @else {
                  <progress aria-label="Packaging your EPUB"></progress>
                }
              </div>
            }
            @if (excluded.length) {
              <details><summary>Excluded essays</summary>
                <ul>@for (const title of excluded; key title) { <li>{title}</li> }</ul>
              </details>
            }
            @if (run && !run.finished_at) { <p class="run-state" role="status">Importing essays…</p> }
            @if (run && run.errors !== '[]') {
              <details><summary>Import issues</summary><ul>
                @for (const error of (JSON.parse(run.errors) as string[]); key error) { <li>{error}</li> }
              </ul></details>
            }
          </section>
          @if (resume.length && (expanded === 'continue-reading' || !expanded)) {
            <EssayShelf id="continue-reading" title="Continue reading" essays={resume} expanded={expanded === 'continue-reading'}
              limit={4} offline={offline} epoch={epoch} open={open} favoriteActions={favoriteActions} />
          }
          @if (expanded === 'continue-reading' && !resume.length) {
            <section class="secondary-view">
              <p>No essays in progress.</p>
              <a class="app-button" href="/">Back to library</a>
            </section>
          }
          @if (!expanded && publications.length) { <PublicationShelf publications={publications} /> }
          @if (!expanded || expanded === 'favorites') {
            <EssayShelf id="favorites" title="Favorites" essays={favorites} expanded={expanded === 'favorites'}
              limit={4} offline={offline} epoch={epoch} open={open} favoriteActions={favoriteActions} />
          }
          @if (!expanded || expanded === 'recently-added') {
            <EssayShelf id="recently-added" title="Recently added" essays={all} expanded={expanded === 'recently-added'}
              limit={8} infinite={!expanded} offline={offline} epoch={epoch} open={open} favoriteActions={favoriteActions} />
          }
        </>
      }
    </main>
  </>
}

export function App() @{
  const [items, setItems] = useState<Article[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState('');
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  useEffect(() => {
    if (!import.meta.env.PROD || import.meta.env.MODE === 'android') return;
    const available = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    const installed = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', available);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', available);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);
  const install = installPrompt ? async () => {
    setInstallPrompt(null);
    await installPrompt.prompt();
  } : undefined;
  const refresh = async () => {
    try {
      const library = await api<{ items: Article[] }>('library');
      setItems(library.items);
      setOffline(false);
      setError('');
      await saveShelf(library).catch(() => {});
    } catch {
      const local = await savedShelf().catch(() => undefined);
      if (local) setItems(local.items);
      setOffline(true);
      setError(androidLocal
        ? 'Connect your phone to the Mac with feeder running, then try again.'
        : 'feeder is unavailable. Connect to the internet to open your library.');
    }
  };
  useEffect(() => {
    refresh();
    window.addEventListener('online', refresh);
    const visible = () => { if (document.visibilityState === 'visible' && navigator.onLine) void refresh(); };
    document.addEventListener('visibilitychange', visible);
    const lost = () => setOffline(true);
    window.addEventListener('offline', lost);
    return () => {
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('offline', lost);
    };
  }, []);

  <>
    @if (items) {
      <Library items={items} offline={offline} refresh={refresh} install={install} />
    } @else {
      <main class="library-loading">
        <h1>feeder</h1>
        @if (error) {
          <>
            <p role="alert">{error}</p>
            <button type="button" class="app-button" onClick={refresh}>Try again</button>
          </>
        } @else {
          <p role="status">Opening your library…</p>
        }
        @if (import.meta.env.MODE === 'android') {
          <p><a href="/android/backend">Library backend</a></p>
        }
      </main>
    }
  </>
}
