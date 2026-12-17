"""Verify PowerShell scripts have UTF-8 BOM, examples JSON files are valid and
start with the "editor" that the editor writes, and the placeholders of
index.html are the ones that the build scripts and the GitHub Pages workflow
fill in.

Windows PowerShell 5.1 reads files without a BOM using the system ANSI code page,
so UTF-8 BOM (EF BB BF) must be preserved on every scripts/*.ps1 file.
"""

import json
import re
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

    def test_examples_start_with_editor(self):
        # "editor" as the editor writes it: EDITOR in index.html, whose license is the one in LICENSE.
        html = (ROOT / "index.html").read_text(encoding="utf-8")
        m = re.search(r"^const EDITOR=Object\.freeze\(\{(.*)\}\);$", html, re.M)
        self.assertIsNotNone(m, "index.html must define const EDITOR=Object.freeze({...}); on one line")
        editor = dict(re.findall(r"(\w+):'([^']*)'", m.group(1)))
        self.assertEqual(list(editor), ["name", "url", "license"])
        license_line = (ROOT / "LICENSE").read_text(encoding="utf-8").splitlines()[0]
        self.assertEqual(license_line, f"{editor['license']} License")
        for f in sorted((ROOT / "examples").glob("*.json")):
            with self.subTest(file=f.name):
                data = json.loads(f.read_text(encoding="utf-8"))
                self.assertEqual(next(iter(data)), "editor", "editor must be the first key")
                self.assertEqual(data["editor"], editor)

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

    def test_github_link_matches_editor_url(self):
        index_html = (ROOT / "index.html").read_text(encoding="utf-8")
        m = re.search(r"^const EDITOR=Object\.freeze\(\{(.*)\}\);$", index_html, re.M)
        self.assertIsNotNone(m)
        editor = dict(re.findall(r"(\w+):'([^']*)'", m.group(1)))
        for rel in ("index.html", "assets/compare.html"):
            with self.subTest(file=rel):
                text = (ROOT / rel).read_text(encoding="utf-8")
                tag = re.search(r'<a\s+id="bGitHub"\s+([^>]+)>', text)
                self.assertIsNotNone(tag, f'{rel} is missing <a id="bGitHub">')
                attrs = tag.group(1)
                self.assertIn(f'href="{editor["url"]}"', attrs)
                self.assertIn('target="_blank"', attrs)
                self.assertIn('rel="noopener noreferrer"', attrs)

    def test_theme_menu_present_in_editor_and_compare(self):
        for rel in ("index.html", "assets/compare.html"):
            with self.subTest(file=rel):
                text = (ROOT / rel).read_text(encoding="utf-8")
                self.assertIn('id="bThemeMenu"', text)
                self.assertIn('id="themeMenu"', text)
                self.assertIn("arch-diagram-editor:theme", text)
                for mode in ("system", "light", "dark"):
                    self.assertIn(f'data-theme="{mode}"', text)
                self.assertIn(':root:not([data-theme="light"])', text)
                self.assertIn(':root[data-theme="dark"]', text)


if __name__ == "__main__":
    unittest.main()
