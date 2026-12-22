// Package build embeds a diagram JSON and every examples/*.json into index.html
// to produce a standalone offline pJPD HTML file.
package build

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/pollenjp/pjpd/scripts/internal/repo"
)

const (
	diagramMark = "__PJPD_DIAGRAM_JSON__"
	samplesMark = "__PJPD_SAMPLES_JSON__"
)

var sampleNameRe = regexp.MustCompile(`^[A-Za-z0-9._-]+$`)

// DefaultOutPath derives <diagram>.html from <diagram>.json.
func DefaultOutPath(jsonPath string) string {
	if len(jsonPath) >= 5 && strings.EqualFold(jsonPath[len(jsonPath)-5:], ".json") {
		return jsonPath[:len(jsonPath)-5] + ".html"
	}
	return jsonPath + ".html"
}

func cleanText(raw []byte) string {
	s := strings.TrimPrefix(string(raw), "\xef\xbb\xbf")
	return strings.TrimRight(s, "\r\n")
}

func escapeScriptClose(s string) string {
	return strings.ReplaceAll(s, "<", `\u003c`)
}

// Build embeds jsonPath and all valid examples/*.json from repoRoot into
// <repoRoot>/index.html and writes the resulting standalone HTML to outPath
// (defaulting to DefaultOutPath(jsonPath) when outPath is empty).
// It returns the written output path.
func Build(repoRoot, jsonPath, outPath string) (string, error) {
	info, err := os.Stat(jsonPath)
	if err != nil || info.IsDir() {
		return "", fmt.Errorf("diagram JSON not found: %s", jsonPath)
	}
	if outPath == "" {
		outPath = DefaultOutPath(jsonPath)
	}

	tplPath := filepath.Join(repoRoot, "index.html")
	examplesDir := filepath.Join(repoRoot, "examples")

	tplRaw, err := os.ReadFile(tplPath)
	if err != nil {
		return "", fmt.Errorf("failed to read template %s: %w", tplPath, err)
	}
	jsonRaw, err := os.ReadFile(jsonPath)
	if err != nil {
		return "", fmt.Errorf("diagram JSON not found: %s", jsonPath)
	}

	tpl := cleanText(tplRaw)
	diagramJSON := cleanText(jsonRaw)
	if strings.TrimSpace(diagramJSON) == "" {
		return "", fmt.Errorf("diagram JSON is empty: %s", jsonPath)
	}

	before, after, foundMark := strings.Cut(tpl, diagramMark)
	if !foundMark || strings.Contains(after, diagramMark) {
		return "", fmt.Errorf("template must contain exactly one %s placeholder: %s", diagramMark, tplPath)
	}
	middle, rest, foundSamples := strings.Cut(after, samplesMark)
	if !foundSamples || strings.Contains(rest, samplesMark) || strings.Contains(before, samplesMark) {
		return "", fmt.Errorf("template must contain exactly one %s placeholder after %s: %s", samplesMark, diagramMark, tplPath)
	}

	samplesJSON, err := collectSamples(examplesDir)
	if err != nil {
		return "", err
	}

	var out strings.Builder
	out.Grow(len(tpl) + len(diagramJSON) + len(samplesJSON) + 64)
	out.WriteString(before)
	out.WriteString(escapeScriptClose(diagramJSON))
	out.WriteString(middle)
	out.WriteString(escapeScriptClose(samplesJSON))
	out.WriteString(rest)
	out.WriteByte('\n')

	//nolint:gosec // G306: standalone HTML output is meant to be readable by browsers and static servers
	if err := os.WriteFile(outPath, []byte(out.String()), 0o644); err != nil {
		return "", fmt.Errorf("failed to write %s: %w", outPath, err)
	}
	return outPath, nil
}

func collectSamples(examplesDir string) (string, error) {
	dirInfo, err := os.Stat(examplesDir)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return "{}", nil
		}
		return "", fmt.Errorf("failed to stat examples directory %s: %w", examplesDir, err)
	}
	if !dirInfo.IsDir() {
		return "{}", nil
	}

	entries, err := os.ReadDir(examplesDir)
	if err != nil {
		return "", fmt.Errorf("failed to read examples directory %s: %w", examplesDir, err)
	}

	fileNames := make([]string, 0, len(entries))
	for _, e := range entries {
		if strings.HasSuffix(e.Name(), ".json") {
			fileNames = append(fileNames, e.Name())
		}
	}
	// Sort in exact byte order of file names (including ".json"), matching LC_ALL=C sort and StringComparer.Ordinal.
	slices.Sort(fileNames)

	var b strings.Builder
	b.WriteByte('{')
	sep := ""
	for _, fileName := range fileNames {
		sampleName := strings.TrimSuffix(fileName, ".json")
		if !sampleNameRe.MatchString(sampleName) {
			continue
		}
		samplePath := filepath.Join(examplesDir, fileName)
		fi, statErr := os.Stat(samplePath)
		if statErr != nil || fi.IsDir() {
			continue
		}
		raw, readErr := os.ReadFile(samplePath)
		if readErr != nil {
			return "", fmt.Errorf("failed to read sample %s: %w", samplePath, readErr)
		}
		sample := cleanText(raw)
		if strings.TrimSpace(sample) == "" {
			continue
		}
		b.WriteString(sep)
		b.WriteByte('"')
		b.WriteString(sampleName)
		b.WriteString(`":`)
		b.WriteString(sample)
		sep = ","
	}
	b.WriteByte('}')
	return b.String(), nil
}

// Run executes the CLI entrypoint for `go tool build`.
func Run(args []string, repoRoot string, stdout, stderr io.Writer) int {
	if len(args) < 1 || len(args) > 2 || args[0] == "-h" || args[0] == "--help" {
		_, _ = fmt.Fprintln(stderr, "Usage: go tool build <diagram>.json [<output>.html]")
		return 2
	}
	if repoRoot == "" {
		var err error
		repoRoot, err = repo.FindRoot()
		if err != nil {
			_, _ = fmt.Fprintln(stderr, err)
			return 1
		}
	}
	jsonPath := args[0]
	outPath := ""
	if len(args) == 2 {
		outPath = args[1]
	}
	written, err := Build(repoRoot, jsonPath, outPath)
	if err != nil {
		_, _ = fmt.Fprintln(stderr, err)
		return 1
	}
	_, _ = fmt.Fprintln(stdout, written)
	return 0
}
