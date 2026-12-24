-- Flatten the existing library while preserving article IDs, manifest keys and history.
-- Rebuild foreign-key tables in dependency order with foreign keys enabled.
DROP VIEW library_article_status;

CREATE TABLE articles_shared (
  id TEXT PRIMARY KEY NOT NULL,
  publication_id TEXT REFERENCES publications(id),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  published_on TEXT,
  created_at INTEGER NOT NULL
);
INSERT INTO articles_shared (id,publication_id,title,published_on,created_at)
  SELECT id,publication_id,title,published_on,created_at FROM articles;

CREATE TABLE article_authors_shared (
  article_id TEXT NOT NULL REFERENCES articles_shared(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  PRIMARY KEY (article_id, position)
);
INSERT INTO article_authors_shared (article_id,position,name)
  SELECT article_id,position,name FROM article_authors;

CREATE TABLE article_urls_shared (
  article_id TEXT NOT NULL,
  url TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('publisher', 'snapshot', 'alias')),
  PRIMARY KEY (url),
  FOREIGN KEY (article_id) REFERENCES articles_shared(id) ON DELETE CASCADE
);
INSERT INTO article_urls_shared (article_id,url,kind)
  SELECT article_id,url,kind FROM article_urls;

CREATE TABLE capture_attempts_shared (
  id TEXT PRIMARY KEY NOT NULL,
  article_id TEXT NOT NULL REFERENCES articles_shared(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('browser_tab', 'publisher_page', 'feed', 'archive_snapshot', 'file_import')),
  source_url TEXT,
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  status TEXT NOT NULL CHECK (status IN ('pending', 'verified', 'needs_capture', 'failed')),
  reason_code TEXT,
  verification_method TEXT CHECK (
    verification_method IN ('publisher_match', 'validated_full_text_source', 'user_confirmed')
  ),
  CHECK (status = 'pending' OR (finished_at IS NOT NULL AND finished_at >= started_at)),
  CHECK (status <> 'pending' OR finished_at IS NULL),
  CHECK ((status = 'verified') = (verification_method IS NOT NULL)),
  CHECK ((status IN ('needs_capture', 'failed')) = (reason_code IS NOT NULL)),
  UNIQUE (article_id, id, status)
);
INSERT INTO capture_attempts_shared (id,article_id,method,source_url,started_at,finished_at,status,reason_code,verification_method)
  SELECT id,article_id,method,source_url,started_at,finished_at,status,reason_code,verification_method FROM capture_attempts;

CREATE TABLE article_copies_shared (
  article_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  capture_attempt_id TEXT NOT NULL UNIQUE,
  capture_status TEXT NOT NULL DEFAULT 'verified' CHECK (capture_status = 'verified'),
  manifest_key TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (article_id, version),
  FOREIGN KEY (article_id, capture_attempt_id, capture_status)
    REFERENCES capture_attempts_shared(article_id, id, status) ON DELETE CASCADE
);
INSERT INTO article_copies_shared (article_id,version,capture_attempt_id,capture_status,manifest_key,created_at)
  SELECT article_id,version,capture_attempt_id,capture_status,manifest_key,created_at FROM article_copies;

CREATE TABLE current_article_copies_shared (
  article_id TEXT PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL,
  FOREIGN KEY (article_id, version) REFERENCES article_copies_shared(article_id, version) ON DELETE CASCADE
);
INSERT INTO current_article_copies_shared (article_id,version)
  SELECT article_id,version FROM current_article_copies;

CREATE TABLE library_entries_shared (
  article_id TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
  PRIMARY KEY (article_id),
  FOREIGN KEY (article_id) REFERENCES articles_shared(id) ON DELETE CASCADE
);
INSERT INTO library_entries_shared (article_id,added_at,is_favorite)
  SELECT article_id,added_at,is_favorite FROM library_entries;

CREATE TABLE library_saves_shared (
  article_id TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('manual', 'automatic')),
  request_id TEXT NOT NULL,
  saved_at INTEGER NOT NULL,
  PRIMARY KEY (origin, request_id),
  FOREIGN KEY (article_id) REFERENCES library_entries_shared(article_id) ON DELETE CASCADE
);
INSERT INTO library_saves_shared (article_id,origin,request_id,saved_at)
  SELECT article_id,origin,request_id,saved_at FROM library_saves;

CREATE TABLE reading_progress_shared (
  article_id TEXT NOT NULL,
  copy_version INTEGER NOT NULL,
  block_id TEXT,
  fraction_read REAL NOT NULL CHECK (fraction_read BETWEEN 0 AND 1),
  started_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL CHECK (updated_at >= started_at),
  finished_at INTEGER CHECK (finished_at >= started_at AND finished_at <= updated_at),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  PRIMARY KEY (article_id),
  FOREIGN KEY (article_id) REFERENCES library_entries_shared(article_id) ON DELETE CASCADE,
  FOREIGN KEY (article_id, copy_version) REFERENCES article_copies_shared(article_id, version)
);
INSERT INTO reading_progress_shared (article_id,copy_version,block_id,fraction_read,started_at,updated_at,finished_at,revision)
  SELECT article_id,copy_version,block_id,fraction_read,started_at,updated_at,finished_at,revision FROM reading_progress;

CREATE TABLE import_runs_shared (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  finished_at INTEGER,
  checked INTEGER NOT NULL DEFAULT 0,
  sources INTEGER NOT NULL,
  processed INTEGER NOT NULL DEFAULT 0,
  candidates INTEGER NOT NULL DEFAULT 0,
  ready INTEGER NOT NULL DEFAULT 0,
  needs_capture INTEGER NOT NULL DEFAULT 0,
  errors TEXT NOT NULL DEFAULT '[]'
);
INSERT INTO import_runs_shared (id,created_at,finished_at,checked,sources,processed,candidates,ready,needs_capture,errors)
  SELECT id,created_at,finished_at,checked,sources,processed,candidates,ready,needs_capture,errors FROM import_runs;

CREATE TABLE feed_sources_shared (
  source_id TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  PRIMARY KEY (source_id)
);
INSERT INTO feed_sources_shared (source_id,enabled)
  SELECT source_id,enabled FROM feed_sources;

DROP TABLE feed_sources;
DROP TABLE import_runs;
DROP TABLE reading_progress;
DROP TABLE library_saves;
DROP TABLE library_entries;
DROP TABLE current_article_copies;
DROP TABLE article_copies;
DROP TABLE capture_attempts;
DROP TABLE article_urls;
DROP TABLE article_authors;
DROP TABLE articles;
DROP TABLE sessions;
DROP TABLE profiles;

ALTER TABLE articles_shared RENAME TO articles;
ALTER TABLE article_authors_shared RENAME TO article_authors;
ALTER TABLE article_urls_shared RENAME TO article_urls;
ALTER TABLE capture_attempts_shared RENAME TO capture_attempts;
ALTER TABLE article_copies_shared RENAME TO article_copies;
ALTER TABLE current_article_copies_shared RENAME TO current_article_copies;
ALTER TABLE library_entries_shared RENAME TO library_entries;
ALTER TABLE library_saves_shared RENAME TO library_saves;
ALTER TABLE reading_progress_shared RENAME TO reading_progress;
ALTER TABLE import_runs_shared RENAME TO import_runs;
ALTER TABLE feed_sources_shared RENAME TO feed_sources;

CREATE UNIQUE INDEX article_urls_one_publisher ON article_urls(article_id) WHERE kind = 'publisher';
CREATE INDEX article_urls_by_article ON article_urls(article_id);
CREATE INDEX capture_attempts_by_article ON capture_attempts(article_id, started_at DESC);
CREATE INDEX library_entries_recent ON library_entries(added_at DESC);
CREATE INDEX library_saves_by_entry ON library_saves(article_id, origin);
CREATE UNIQUE INDEX import_one_running ON import_runs((1)) WHERE finished_at IS NULL;

CREATE VIEW library_article_status AS
SELECT
  entries.article_id,
  entries.added_at,
  copies.version AS copy_version,
  CASE WHEN copies.version IS NULL THEN 'needs_capture' ELSE 'ready_to_download' END AS reading_status,
  EXISTS (
    SELECT 1 FROM library_saves AS saves
    WHERE saves.article_id = entries.article_id AND saves.origin = 'manual'
  ) AS saved_manually,
  EXISTS (
    SELECT 1 FROM library_saves AS saves
    WHERE saves.article_id = entries.article_id AND saves.origin = 'automatic'
  ) AS saved_automatically
FROM library_entries AS entries
LEFT JOIN current_article_copies AS copies ON copies.article_id = entries.article_id;
