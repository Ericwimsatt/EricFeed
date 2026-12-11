CREATE TABLE profiles (
  id TEXT PRIMARY KEY NOT NULL,
  google_subject TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

CREATE TABLE publications (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  website_url TEXT UNIQUE,
  platform TEXT NOT NULL DEFAULT 'website' CHECK (platform IN ('website', 'substack'))
);

CREATE TABLE articles (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  publication_id TEXT REFERENCES publications(id),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  published_on TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (profile_id, id)
);

CREATE TABLE article_authors (
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  PRIMARY KEY (article_id, position)
);

-- Each normalized URL resolves to at most one article in a profile.
-- A snapshot can be saved before its publisher URL and publication are known.
CREATE TABLE article_urls (
  profile_id TEXT NOT NULL,
  article_id TEXT NOT NULL,
  url TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('publisher', 'snapshot', 'alias')),
  PRIMARY KEY (profile_id, url),
  FOREIGN KEY (profile_id, article_id) REFERENCES articles(profile_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX article_urls_one_publisher ON article_urls(article_id) WHERE kind = 'publisher';
CREATE INDEX article_urls_by_article ON article_urls(article_id);

CREATE TABLE capture_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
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

CREATE INDEX capture_attempts_by_article ON capture_attempts(article_id, started_at DESC);

-- A copy is published only after sanitization and all manifest objects are in R2.
-- The composite foreign key makes unverified and cross-article captures ineligible.
CREATE TABLE article_copies (
  article_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1),
  capture_attempt_id TEXT NOT NULL UNIQUE,
  capture_status TEXT NOT NULL DEFAULT 'verified' CHECK (capture_status = 'verified'),
  manifest_key TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (article_id, version),
  FOREIGN KEY (article_id, capture_attempt_id, capture_status)
    REFERENCES capture_attempts(article_id, id, status) ON DELETE CASCADE
);

CREATE TABLE current_article_copies (
  article_id TEXT PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL,
  FOREIGN KEY (article_id, version) REFERENCES article_copies(article_id, version) ON DELETE CASCADE
);

CREATE TABLE library_entries (
  profile_id TEXT NOT NULL,
  article_id TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (profile_id, article_id),
  FOREIGN KEY (profile_id, article_id) REFERENCES articles(profile_id, id) ON DELETE CASCADE
);

CREATE INDEX library_entries_recent ON library_entries(profile_id, added_at DESC);

CREATE TABLE library_saves (
  profile_id TEXT NOT NULL,
  article_id TEXT NOT NULL,
  origin TEXT NOT NULL CHECK (origin IN ('manual', 'automatic')),
  request_id TEXT NOT NULL,
  saved_at INTEGER NOT NULL,
  PRIMARY KEY (profile_id, origin, request_id),
  FOREIGN KEY (profile_id, article_id) REFERENCES library_entries(profile_id, article_id) ON DELETE CASCADE
);

CREATE INDEX library_saves_by_entry ON library_saves(profile_id, article_id, origin);

CREATE TABLE reading_progress (
  profile_id TEXT NOT NULL,
  article_id TEXT NOT NULL,
  copy_version INTEGER NOT NULL,
  block_id TEXT,
  fraction_read REAL NOT NULL CHECK (fraction_read BETWEEN 0 AND 1),
  started_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL CHECK (updated_at >= started_at),
  finished_at INTEGER CHECK (finished_at >= started_at AND finished_at <= updated_at),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  PRIMARY KEY (profile_id, article_id),
  FOREIGN KEY (profile_id, article_id) REFERENCES library_entries(profile_id, article_id) ON DELETE CASCADE,
  FOREIGN KEY (article_id, copy_version) REFERENCES article_copies(article_id, version)
);

CREATE VIEW library_article_status AS
SELECT
  entries.profile_id,
  entries.article_id,
  entries.added_at,
  copies.version AS copy_version,
  CASE WHEN copies.version IS NULL THEN 'needs_capture' ELSE 'ready_to_download' END AS reading_status,
  EXISTS (
    SELECT 1 FROM library_saves AS saves
    WHERE saves.profile_id = entries.profile_id AND saves.article_id = entries.article_id AND saves.origin = 'manual'
  ) AS saved_manually,
  EXISTS (
    SELECT 1 FROM library_saves AS saves
    WHERE saves.profile_id = entries.profile_id AND saves.article_id = entries.article_id AND saves.origin = 'automatic'
  ) AS saved_automatically
FROM library_entries AS entries
LEFT JOIN current_article_copies AS copies ON copies.article_id = entries.article_id;
