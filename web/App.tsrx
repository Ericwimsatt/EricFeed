import { useEffect, useState } from 'octane';
import { api, clearDevice, coverUrl, downloadPackage, renderedCopy, savedPackage, savedPosition,
  savedShelf, saveShelf, storePosition, type Article, type Position } from './device';
import { makeBook } from './book';
import { completionDate, essaysInProgress, groupPublications, readingPercent } from './library-views';
import { PublicationShelf, publicationPath, publisherMark } from './PublicationShelf.tsrx';
import { HamburgerMenuButton } from './HamburgerMenuButton.tsrx';
import { Appearance } from './Appearance.tsrx';

const completedDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const publicationDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

type Session = { profile?: string; google?: boolean; local?: boolean };
type Run = { finished_at: number | null; errors: string };
type Feed = { id: string; name: string; enabled: boolean };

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

function Card({ item, profile, open, offline, hideOfflineLabel = false }: {
  item: Article; profile: string; open: (item: Article) => void; offline: boolean; hideOfflineLabel?: boolean;
}) @{
  const percent = readingPercent(item);
  const [cover, setCover] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    let object: string | undefined;
    savedPackage(profile, item).then(copy => {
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
  }, [profile, item.id, item.version, offline]);
  <article class="card">
    <button class="card-open" onClick={() => open(item)}>
      <div class="card-cover">
        @if (cover) { <img class="cover" src={cover!} alt="" loading="lazy" onError={() => setCover(null)} /> }
        @else { <CoverPlaceholder item={item} /> }
        <div class="card-cover-caption"><Publication name={item.publication} platform={item.platform} /></div>
      </div>
      <div class="card-main">
        <h3 title={item.title}>{item.title}</h3>
        <div class="card-meta">
          @if (item.byline) { <p class="card-author" title={item.byline}>{item.byline}</p> }
          @if (item.finished_at) { <p class="card-state">Finished</p> }
          @else if (percent > 0) {
            <p class="card-state">{percent + '%'}<span class="card-progress-label"> read</span></p>
          } @else if (item.published_on) {
            <PublicationDate date={item.published_on} className="card-state" />
          } @else if (ready && !hideOfflineLabel) { <p class="card-state">Saved offline</p> }
        </div>
      </div>
    </button>
  </article>
}

function Reader({ item, profile, offline, backDestination, backLabel, saved, downloaded }: {
  item: Article; profile: string; offline: boolean; backDestination: string; backLabel: string;
  saved: (item: Article, position: Position, sync: boolean) => void; downloaded: () => void;
}) @{
  const [status, setStatus] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    let dispose: (() => void) | undefined;
    let stopScroll: (() => void) | undefined;
    const articleId = item.id;
    setReady(false);
    if (!item.version) return;
    setStatus('Opening reading copy…');
    const load = async () => {
      const [copy, local] = await Promise.all([downloadPackage(profile, item, false), savedPosition(profile, articleId)]);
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
        if (suppressed || frame || location.hash.slice(1) !== articleId) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const max = maxScroll();
          if (!max || location.hash.slice(1) !== articleId) return;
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
          storePosition(profile, articleId, next).catch(() => setStatus('Reading position could not be stored on this device.'));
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
  }, [item.id, item.version, profile]);

  const closeMenu = () => document.getElementById('reader-menu')?.hidePopover();
  const download = async () => {
    closeMenu();
    try {
      setStatus('Downloading…');
      await downloadPackage(profile, item, true);
      setStatus('Ready on this device.');
      downloaded();
    } catch (error) { setStatus('Download failed. ' + (error as Error).message); }
  };
  <section class="reader">
    <header class="reader-head">
      <div class="reader-cover" id="reader-cover" aria-hidden="true"></div>
      <nav class="reader-controls" aria-label="Reader navigation">
        <a class="app-button reader-icon" href={backDestination} aria-label={backLabel}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 10H4m5-5-5 5 5 5" /></svg>
        </a>
        @if (!offline) {
          <>
            <HamburgerMenuButton label="Article actions" target="reader-menu" />
            <div id="reader-menu" class="reader-menu" popover="auto">
              <a href={item.url} target="_blank" rel="noreferrer" onClick={closeMenu}>Open original</a>
              @if (item.version) { <button type="button" onClick={download}>Save to this device</button> }
            </div>
          </>
        }
      </nav>
      <h1 class="reader-title reader-measure">{item.title}</h1>
      <div class="reader-heading">
        <div class="reader-measure">
          <Publication name={item.publication} platform={item.platform} />
          @if (item.byline || item.published_on) {
            <p class="reader-byline">
              @if (item.byline) { <span>{item.byline}</span> }
              @if (item.byline && item.published_on) { <span aria-hidden="true">·</span> }
              @if (item.published_on) { <PublicationDate date={item.published_on} /> }
            </p>
          }
          <div class="reader-intro" id="reader-intro"></div>
        </div>
      </div>
    </header>
    <div class="reader-measure reader-content">
      @if (offline) { <p>Offline</p> }
      <p class="reader-status" role="status">{status}</p>
      <article class="reading-copy" id="reading-copy"></article>
      @if (ready) {
        <div class="reader-end"><a class="app-button" href="/">Return to library</a></div>
      }
    </div>
  </section>
}

function EssayShelf({ id, title, essays, expanded, limit, infinite = false, profile, offline, epoch, open }: {
    id: string; title: string; essays: Article[]; expanded: boolean;
    limit: number; infinite?: boolean; profile: string; offline: boolean; epoch: number; open: (item: Article) => void;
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
      @if (expanded) {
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
          <Card item={item} profile={profile} offline={offline} open={open} hideOfflineLabel={recentlyAddedViewAll} />
        }
        @empty { <p>{expanded ? 'No essays match these filters.' : 'Your library is empty.'}</p> }
      </div>
      @if (hasMore) { <div id={sentinelId} aria-hidden="true"></div> }
    </div>
  </section>
}

function Library({ profile, offline, items: libraryItems, refresh, wipe }: {profile: string; offline: boolean; items: Article[];
    refresh: () => Promise<void>; wipe: () => Promise<void>}) @{
  const items = libraryItems.filter(item => item.version !== null);
  const expanded = location.pathname.slice(1);
  const [currentId, setCurrentId] = useState(location.hash.slice(1));
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [hasDownloads, setHasDownloads] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [positions, setPositions] = useState<Record<string, Position>>({});
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [code, setCode] = useState('');
  const [excluded, setExcluded] = useState<string[]>([]);

  useEffect(() => {
    const change = () => { setCurrentId(location.hash.slice(1)); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    let alive = true;
    const sync = async () => {
      const entries = await Promise.all(items.map(async item => [item, await savedPosition(profile, item.id), await savedPackage(profile, item)] as const));
      if (!alive) return;
      setHasDownloads(entries.some(([, , copy]) => Boolean(copy)));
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
  }, [libraryItems, offline, epoch, profile]);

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
  const current = items.find(item => item.id === currentId);
  const external = currentId === 'external-essays';
  const settings = currentId === 'settings';
  const history = expanded === 'reading-history';
  const publicationPage = expanded.startsWith('publications/');
  const atLibrary = !current && !external && !settings && !history && !publicationPage;
  const closeMenu = () => document.getElementById('library-menu')?.hidePopover();
  const all = items.map(item => {
    const local = positions[item.id];
    return local && local.updatedAt >= (item.updated_at ?? 0) ? {
      ...item, fraction: local.fraction, updated_at: local.updatedAt, finished_at: completionDate(item, local),
      block_id: local.blockId, progress_version: local.version,
    } : item;
  });
  const publications = groupPublications(libraryItems, all);
  const publication = publicationPage ? publications.find(source => publicationPath(source.id) === location.pathname) : undefined;
  const finished = history ? all.filter(item => item.finished_at).sort((a, b) => b.finished_at! - a.finished_at!) : [];
  const backDestination = current || external || settings ? location.pathname : '/';
  const backLabel = current && history ? 'Back to reading history' : current && publicationPage
    ? 'Back to publication' : 'Back to library';
  const resume = essaysInProgress(all);
  const open = (item: Article) => { location.hash = item.id; };
  const book = async () => {
    closeMenu();
    setPending(true);
    setExcluded([]);
    setMessage('Preparing your book…');
    try {
      if (!offline) await navigator.storage?.persist().catch(() => false);
      const { file, excluded } = await makeBook(profile, items);
      if (file) {
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'EricFeed Reading Library.epub';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
      setExcluded(excluded);
      setEpoch(value => value + 1);
      setMessage(file ? 'Book exported and saved to this device.' : 'No essays could be exported.');
    } catch (error) { setMessage('Could not export the book. ' + (error as Error).message); }
    finally { setPending(false); }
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
  const pair = async () => {
    try { setCode((await api<{ code: string }>('pairing-code', {})).code); }
    catch (error) { setMessage((error as Error).message); }
  };
  const signOut = async () => {
    closeMenu();
    try { await wipe(); }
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
      @if (current) {
        <Reader key={current.id} item={current} profile={profile} offline={offline} backDestination={backDestination}
          backLabel={backLabel} saved={record} downloaded={() => setEpoch(value => value + 1)} />
      } @else if (history) {
        <section class="secondary-view">
          <h1>Reading history</h1>
          <ul class="history-list">
            @for (const item of finished; key item.id) {
              <li>
                <div>
                  <a href={'#' + item.id}>{item.title}</a>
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
              <Card item={item} profile={profile} offline={offline} open={open} />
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
          <Appearance />
          @if (offline) {
            <p>Connect to the internet to save links or manage automatic imports.</p>
          } @else {
            <>
              <form class="save-form" onSubmit={add}>
                <label for="links">Article URLs</label>
                <textarea id="links" name="links" rows="3" placeholder="Paste one URL per line"></textarea>
                <button class="app-button" type="submit" disabled={pending}>Import links</button>
              </form>
              <div class="pair">
                <button class="app-button" onClick={pair}>Pair Chrome extension</button>
                @if (code) { <><p>Paste this single-use code into the extension within five minutes.</p><input aria-label="Chrome pairing code" value={code} readOnly /></> }
              </div>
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
                <button type="button" onClick={book} disabled={pending || (offline ? !hasDownloads : !items.length)}>Download library EPUB</button>
                <button type="button" onClick={runNow} disabled={offline || pending || Boolean(run && !run.finished_at)}>Run import now</button>
                <a href="#settings" onClick={closeMenu}>Save links and settings</a>
                <button type="button" onClick={signOut} disabled={offline}>Sign out</button>
              </nav>
            </div>
            @if (offline) { <p>Offline</p> }
            <p role="status">{message}</p>
            @if (excluded.length) {
              <details><summary>Essays that could not be exported</summary>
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
              limit={4} profile={profile} offline={offline} epoch={epoch} open={open} />
          }
          @if (expanded === 'continue-reading' && !resume.length) {
            <section class="secondary-view">
              <p>No essays in progress.</p>
              <a class="app-button" href="/">Back to library</a>
            </section>
          }
          @if (!expanded && publications.length) { <PublicationShelf publications={publications} /> }
          @if (expanded !== 'continue-reading') {
            <EssayShelf id="recently-added" title="Recently added" essays={all} expanded={expanded === 'recently-added'}
              limit={8} infinite={!expanded} profile={profile} offline={offline} epoch={epoch} open={open} />
          }
        </>
      }
    </main>
  </>
}

export function App() @{
  const [session, setSession] = useState<Session | null>(null);
  const [items, setItems] = useState<Article[]>([]);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState(new URLSearchParams(location.search).has('login') ? 'Google sign-in could not be completed.' : '');
  const refresh = async () => {
    try {
      const next = await api<Session>('session');
      setSession(next);
      setOffline(false);
      if (next.profile) {
        const library = await api<{ items: Article[] }>('library');
        setItems(library.items);
        await saveShelf({ profile: next.profile, items: library.items });
      }
    } catch {
      const local = await savedShelf().catch(() => undefined);
      if (local) {
        setSession({ profile: local.profile });
        setItems(local.items);
        setOffline(true);
      } else {
        setSession({});
        setError('EricFeed is unavailable. Connect to the internet to open your library.');
      }
    }
  };
  useEffect(() => {
    refresh();
    window.addEventListener('online', refresh);
    const lost = () => setOffline(true);
    window.addEventListener('offline', lost);
    return () => { window.removeEventListener('online', refresh); window.removeEventListener('offline', lost); };
  }, []);
  const wipe = async () => {
    const response = await fetch('/auth/logout', { method: 'POST' });
    if (!response.ok) throw new Error('Could not sign out.');
    await clearDevice();
    Object.keys(localStorage).filter(key => key.startsWith('ericfeed-finished:')).forEach(key => localStorage.removeItem(key));
    location.assign('/');
  };

  <>
  @if (session?.profile) {
    <Library profile={session.profile!} items={items} offline={offline} refresh={refresh} wipe={wipe} />
  } @else {
    <main class="sign-in">
      <img src="/icon.svg" alt="" width="48" height="48"/>
      <h1>EricFeed</h1>
      <p>Your private reading library.</p>
      @if (!session) { <p role="status">Opening your library…</p> }
      @if (error) { <p role="alert">{error}</p> }
      @if (session?.google) { <a class="app-button" data-variant="primary" href="/auth/google">Sign in with Google</a> }
      @if (session?.local) {
        <form action="/auth/local" method="post"><button class="app-button" data-variant="primary">Open local library</button></form>
      }
      @if (session && !session.google && !session.local && !error) { <p>Google sign-in is awaiting setup.</p> }
    </main>
  }
  </>
}
