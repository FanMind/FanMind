import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest

from pr_component_scope import changed_paths, mobile_build_required


class ComponentScopeTest(unittest.TestCase):
    def test_mobile_store_documents_only(self):
        self.assertFalse(mobile_build_required([b"docs/mobile/STORE_LISTING.md"]))
        for paths in ([], [b"docs/mobile/unknown.md"], [b"docs/mobile/STORE_LISTING.md", b"apps/mobile/app.json"]):
            self.assertTrue(mobile_build_required(paths))

    def test_git_merge_diff_retains_both_sides_of_renames(self):
        with TemporaryDirectory() as directory:
            previous = os.getcwd()
            self.addCleanup(os.chdir, previous)
            os.chdir(directory)

            def git(*args):
                return subprocess.check_output(["git", *args], text=True, stderr=subprocess.PIPE).strip()

            git("init", "-b", "main")
            git("config", "user.name", "Test")
            git("config", "user.email", "test@example.invalid")
            Path("backend.js").write_text("runtime")
            git("add", ".")
            git("commit", "-m", "base")
            base = git("rev-parse", "HEAD")
            git("checkout", "-b", "topic")
            Path("docs/sales").mkdir(parents=True)
            git("mv", "backend.js", "docs/sales/topic.md")
            git("commit", "-m", "rename")
            git("checkout", "main")
            git("merge", "--no-ff", "topic", "-m", "candidate")
            head = git("rev-parse", "HEAD")
            paths = changed_paths("pull_request", base, head)
            self.assertCountEqual(paths, [b"backend.js", b"docs/sales/topic.md"])
            self.assertTrue(mobile_build_required(paths))
            self.assertEqual(changed_paths("pull_request", head, head), [])
            os.chdir(previous)

    def test_full_diagnostics_and_unbound_diffs(self):
        self.assertFalse(changed_paths("workflow_dispatch", "a" * 40, "b" * 40))
        self.assertFalse(changed_paths("pull_request", "", ""))


if __name__ == "__main__":
    unittest.main()
