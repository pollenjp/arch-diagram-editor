"""Verify PowerShell scripts have UTF-8 BOM and examples JSON files are valid.

Windows PowerShell 5.1 reads files without a BOM using the system ANSI code page,
so UTF-8 BOM (EF BB BF) must be preserved on every scripts/*.ps1 file.
"""

import json
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


class BuildPs1EncodingTest(unittest.TestCase):
    def test_ps1_files_have_utf8_bom(self):
        files = sorted(HERE.glob("*.ps1"))
        self.assertTrue(files, "No scripts/*.ps1 files found")
        for f in files:
            with self.subTest(file=f.name):
                data = f.read_bytes()
                self.assertTrue(
                    data.startswith(b"\xef\xbb\xbf"),
                    f"{f.name} is missing UTF-8 BOM (EF BB BF)",
                )
                data[3:].decode("utf-8")

    def test_examples_are_valid_json(self):
        examples_dir = ROOT / "examples"
        files = sorted(examples_dir.glob("*.json"))
        self.assertGreaterEqual(len(files), 5, "Expected at least 5 example JSON files")
        for f in files:
            with self.subTest(file=f.name):
                data = json.loads(f.read_text(encoding="utf-8"))
                self.assertIsInstance(data, dict)
                self.assertIn("nodes", data)
                self.assertIsInstance(data["nodes"], list)
                self.assertTrue(data["nodes"])


if __name__ == "__main__":
    unittest.main()
