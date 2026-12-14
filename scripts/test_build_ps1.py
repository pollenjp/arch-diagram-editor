"""Verify PowerShell scripts have UTF-8 BOM, examples JSON files are valid, and
the placeholders of index.html are the ones that the build scripts and the
GitHub Pages workflow fill in.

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
                # scripts/build.sh and build.ps1 put only plainly named files into a built HTML as its samples.
                self.assertRegex(f.stem, r"^[A-Za-z0-9._-]+$")

    def test_index_placeholders(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        for mark in ("__ARCH_DIAGRAM_JSON__", "__ARCH_SAMPLES_JSON__", "__ARCH_SAMPLES_SRC__"):
            with self.subTest(mark=mark):
                self.assertEqual(html.count(mark), 1, f"index.html must hold {mark} exactly once")
        self.assertLess(html.index("__ARCH_DIAGRAM_JSON__"), html.index("__ARCH_SAMPLES_JSON__"))

    def test_pages_workflow_writes_the_sample_source(self):
        pages = (ROOT / ".github" / "workflows" / "pages.yml").read_text(encoding="utf-8")
        self.assertIn(
            'sed -i "s|__ARCH_SAMPLES_SRC__|${GITHUB_REPOSITORY}/${GITHUB_SHA}|" _site/index.html',
            pages,
        )


if __name__ == "__main__":
    unittest.main()
