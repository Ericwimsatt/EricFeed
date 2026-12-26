ALTER TABLE article_copies ADD COLUMN is_partial INTEGER NOT NULL DEFAULT 0 CHECK (is_partial IN (0, 1));

DROP VIEW library_article_status;
CREATE VIEW library_article_status AS
SELECT
  entries.article_id,
  entries.added_at,
  current.version AS copy_version,
  CASE WHEN current.version IS NULL THEN 'needs_capture' ELSE 'ready_to_download' END AS reading_status,
  EXISTS (
    SELECT 1 FROM library_saves AS saves
    WHERE saves.article_id = entries.article_id AND saves.origin = 'manual'
  ) AS saved_manually,
  EXISTS (
    SELECT 1 FROM library_saves AS saves
    WHERE saves.article_id = entries.article_id AND saves.origin = 'automatic'
  ) AS saved_automatically,
  COALESCE(copies.is_partial, 0) AS is_partial
FROM library_entries AS entries
LEFT JOIN current_article_copies AS current ON current.article_id = entries.article_id
LEFT JOIN article_copies AS copies ON copies.article_id = current.article_id AND copies.version = current.version;
