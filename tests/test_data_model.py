import sqlite3
import unittest
from pathlib import Path

MIGRATION = Path(__file__).resolve().parents[1] / "migrations" / "0001_article_library.sql"


class ArticleLibraryTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.executescript(MIGRATION.read_text())
        self.db.executescript("""
            INSERT INTO profiles VALUES ('reader', 'google-subject', 1), ('other', 'other-subject', 1);
            INSERT INTO publications (id, name) VALUES ('journal', 'Example Journal');
            INSERT INTO articles VALUES
              ('essay', 'reader', 'journal', 'The Harbor', '2026-12-07', 2),
              ('second', 'reader', 'journal', 'Another essay', NULL, 2);
            INSERT INTO library_entries VALUES ('reader', 'essay', 2);
            INSERT INTO library_saves VALUES ('reader', 'essay', 'automatic', 'feed-item-1', 2);
            INSERT INTO capture_attempts
              (id, article_id, method, started_at, finished_at, status, reason_code, verification_method)
              VALUES
              ('teaser', 'essay', 'feed', 2, 3, 'needs_capture', 'excerpt', NULL),
              ('complete', 'essay', 'browser_tab', 4, 5, 'verified', NULL, 'user_confirmed');
        """)

    def status(self):
        return self.db.execute(
            "SELECT reading_status, copy_version, added_at, saved_manually, saved_automatically "
            "FROM library_article_status WHERE profile_id = 'reader' AND article_id = 'essay'"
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
              (profile_id, article_id, copy_version, block_id, fraction_read, started_at, updated_at)
              VALUES ('reader', 'essay', 1, 'p-4', 0.42, 6, 6);
            INSERT INTO library_entries VALUES ('reader', 'essay', 7)
              ON CONFLICT(profile_id, article_id) DO NOTHING;
            INSERT INTO library_saves VALUES ('reader', 'essay', 'manual', 'click-1', 7);
            INSERT INTO library_saves VALUES ('reader', 'essay', 'manual', 'click-1', 8)
              ON CONFLICT(profile_id, origin, request_id) DO NOTHING;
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

    def test_url_identity_is_unique_per_profile_and_ownership_is_enforced(self):
        url = "https://example.com/essays/the-harbor"
        self.db.execute("INSERT INTO article_urls VALUES ('reader', 'essay', ?, 'publisher')", (url,))
        self.db.execute(
            "INSERT INTO article_urls VALUES ('reader', 'essay', 'https://archive.is/example', 'snapshot')"
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO article_urls VALUES ('reader', 'second', ?, 'alias')", (url,))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO library_entries VALUES ('other', 'essay', 4)")
        self.db.execute("DELETE FROM profiles WHERE id = 'reader'")
        self.assertEqual(self.db.execute("PRAGMA foreign_key_check").fetchall(), [])


if __name__ == "__main__":
    unittest.main()
