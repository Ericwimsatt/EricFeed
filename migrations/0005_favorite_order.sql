ALTER TABLE library_entries ADD COLUMN favorited_at INTEGER;

UPDATE library_entries SET favorited_at = added_at WHERE is_favorite = 1;

CREATE INDEX library_entries_favorite_order ON library_entries(favorited_at DESC) WHERE is_favorite = 1;
