import sqlite3
import unittest
from pathlib import Path

MIGRATIONS = sorted((Path(__file__).resolve().parents[1] / "migrations").glob("*.sql"))
SHARED_LIBRARY = next(i for i, migration in enumerate(MIGRATIONS) if migration.name == "0004_shared_library.sql")


class ArticleLibraryTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("PRAGMA foreign_keys = ON")
        for migration in MIGRATIONS[:SHARED_LIBRARY]:
            self.db.executescript(migration.read_text())
        self.db.executescript("""
            INSERT INTO profiles VALUES ('owner', 'google-subject', 1);
            INSERT INTO publications (id, name) VALUES ('journal', 'Example Journal');
            INSERT INTO articles VALUES
              ('essay', 'owner', 'journal', 'The Harbor', '2026-12-07', 2),
              ('second', 'owner', 'journal', 'Another essay', NULL, 2);
            INSERT INTO library_entries VALUES ('owner', 'essay', 2, 1);
            INSERT INTO library_saves VALUES ('owner', 'essay', 'automatic', 'feed-item-1', 2);
            INSERT INTO capture_attempts
              (id, article_id, method, started_at, finished_at, status, reason_code, verification_method)
              VALUES
              ('teaser', 'essay', 'feed', 2, 3, 'needs_capture', 'excerpt', NULL),
              ('complete', 'essay', 'browser_tab', 4, 5, 'verified', NULL, 'user_confirmed');
        """)

        for migration in MIGRATIONS[SHARED_LIBRARY:]:
            self.db.executescript(migration.read_text())

    def status(self):
        return self.db.execute(
            "SELECT reading_status, copy_version, added_at, saved_manually, saved_automatically "
            "FROM library_article_status WHERE article_id = 'essay'"
        ).fetchone()

    def publish_copy(self, capture_id, version):
        self.db.execute(
            "INSERT INTO article_copies (article_id, version, capture_attempt_id, manifest_key, created_at) "
            "VALUES ('essay', ?, ?, ?, 5)",
            (version, capture_id, f"copies/{capture_id}/manifest.json"),
        )
        self.db.execute(
            "INSERT INTO current_article_copies VALUES ('essay', ?) "
            "ON CONFLICT(article_id) DO UPDATE SET version = excluded.version",
            (version,),
        )

    def test_only_verified_captures_of_the_article_can_be_published(self):
        self.assertEqual(self.status(), ("needs_capture", None, 2, 0, 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.publish_copy("teaser", 1)
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "INSERT INTO article_copies (article_id, version, capture_attempt_id, manifest_key, created_at) "
                "VALUES ('second', 1, 'complete', 'bad/key', 5)"
            )
        self.publish_copy("complete", 1)
        self.assertEqual(self.status(), ("ready_to_download", 1, 2, 0, 1))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                "UPDATE capture_attempts SET status = 'failed', reason_code = 'invalid', "
                "verification_method = NULL WHERE id = 'complete'"
            )

    def test_manual_save_and_copy_replacement_preserve_library_state(self):
        self.publish_copy("complete", 1)
        self.db.executescript("""
            INSERT INTO reading_progress
              (article_id, copy_version, block_id, fraction_read, started_at, updated_at)
              VALUES ('essay', 1, 'p-4', 0.42, 6, 6);
            INSERT INTO library_entries (article_id, added_at) VALUES ('essay', 7)
              ON CONFLICT(article_id) DO NOTHING;
            INSERT INTO library_saves VALUES ('essay', 'manual', 'click-1', 7);
            INSERT INTO library_saves VALUES ('essay', 'manual', 'click-1', 8)
              ON CONFLICT(origin, request_id) DO NOTHING;
            INSERT INTO capture_attempts
              (id, article_id, method, started_at, finished_at, status, verification_method)
              VALUES ('new-version', 'essay', 'publisher_page', 8, 9, 'verified', 'publisher_match');
        """)
        self.publish_copy("new-version", 2)
        self.assertEqual(self.status(), ("ready_to_download", 2, 2, 1, 1))
        self.assertEqual(
            self.db.execute("SELECT copy_version, block_id, fraction_read FROM reading_progress").fetchone(),
            (1, "p-4", 0.42),
        )
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM library_saves").fetchone(), (2,))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("DELETE FROM article_copies WHERE article_id = 'essay' AND version = 1")

    def test_url_identity_is_unique_in_the_shared_library(self):
        url = "https://example.com/essays/the-harbor"
        self.db.execute("INSERT INTO article_urls VALUES ('essay', ?, 'publisher')", (url,))
        self.db.execute("INSERT INTO article_urls VALUES ('essay', 'https://archive.is/example', 'snapshot')")
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO article_urls VALUES ('second', ?, 'alias')", (url,))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO library_entries (article_id, added_at) VALUES ('missing', 4)")

    def test_migration_preserves_saved_copies_and_progress(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.execute("PRAGMA foreign_keys = ON")
        for migration in MIGRATIONS[:SHARED_LIBRARY]:
            db.executescript(migration.read_text())
        db.executescript("""
            INSERT INTO profiles VALUES ('owner', 'google-subject', 1);
            INSERT INTO sessions VALUES ('old-session', 'owner', 'web', 100);
            INSERT INTO articles VALUES ('essay', 'owner', NULL, 'The Harbor', NULL, 2);
            INSERT INTO article_urls VALUES ('owner', 'essay', 'https://example.com/essay', 'publisher');
            INSERT INTO article_authors VALUES ('essay', 0, 'A. Writer');
            INSERT INTO library_entries VALUES ('owner', 'essay', 2, 1);
            INSERT INTO library_saves VALUES ('owner', 'essay', 'manual', 'save-1', 2);
            INSERT INTO capture_attempts
              (id, article_id, method, started_at, finished_at, status, verification_method)
              VALUES ('complete', 'essay', 'browser_tab', 4, 5, 'verified', 'user_confirmed');
            INSERT INTO article_copies VALUES ('essay', 1, 'complete', 'verified', 'legacy/manifest.json', 5);
            INSERT INTO current_article_copies VALUES ('essay', 1);
            INSERT INTO reading_progress VALUES ('owner', 'essay', 1, 'block-1', 0.4, 6, 7, NULL, 2);
            INSERT INTO feed_sources VALUES ('owner', 'test-feed', 0);
            INSERT INTO import_runs (id, profile_id, created_at, finished_at, sources)
              VALUES ('import-1', 'owner', 8, 9, 1);
        """)
        for migration in MIGRATIONS[SHARED_LIBRARY:]:
            db.executescript(migration.read_text())
        self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])
        self.assertEqual(db.execute("SELECT manifest_key FROM article_copies").fetchone(), ("legacy/manifest.json",))
        self.assertEqual(db.execute("SELECT article_id, copy_version, saved_manually FROM library_article_status").fetchone(), ("essay", 1, 1))
        self.assertEqual(db.execute("SELECT is_favorite, favorited_at FROM library_entries").fetchone(), (1, 2))
        self.assertEqual(db.execute("SELECT fraction_read, revision FROM reading_progress").fetchone(), (0.4, 2))
        self.assertEqual(db.execute("SELECT name FROM article_authors").fetchone(), ("A. Writer",))
        self.assertEqual(db.execute("SELECT enabled FROM feed_sources").fetchone(), (0,))
        self.assertEqual(db.execute("SELECT finished_at FROM import_runs").fetchone(), (9,))
        self.assertEqual(db.execute("SELECT name FROM sqlite_master WHERE name IN ('sessions', 'profiles')").fetchall(), [])


if __name__ == "__main__":
    unittest.main()
