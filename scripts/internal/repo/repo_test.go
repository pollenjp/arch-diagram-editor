package repo

import (
	"os"
	"path/filepath"
	"testing"
)

func TestFindRootFrom(t *testing.T) {
	tmp := t.TempDir()
	if err := os.WriteFile(filepath.Join(tmp, "go.mod"), []byte("module example.com/m\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(tmp, "index.html"), []byte("<!doctype html>\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	nested := filepath.Join(tmp, "a", "b", "c")
	if err := os.MkdirAll(nested, 0o750); err != nil {
		t.Fatal(err)
	}

	got, err := FindRootFrom(nested)
	if err != nil {
		t.Fatalf("FindRootFrom failed: %v", err)
	}
	if got != tmp {
		t.Fatalf("FindRootFrom = %q, want %q", got, tmp)
	}

	outside := t.TempDir()
	if _, err := FindRootFrom(outside); err == nil {
		t.Fatal("expected error when go.mod/index.html do not exist")
	}
}

func TestFileURLForOS(t *testing.T) {
	cases := []struct {
		name string
		goos string
		path string
		want string
	}{
		{
			name: "unix plain",
			goos: "linux",
			path: "/tmp/pjpd/page-1.html",
			want: "file:///tmp/pjpd/page-1.html",
		},
		{
			name: "unix special chars",
			goos: "linux",
			path: "/tmp/my dir/diagram#1?.html",
			want: "file:///tmp/my%20dir/diagram%231%3F.html",
		},
		{
			name: "windows drive",
			goos: "windows",
			path: `C:\Users\alice\AppData\Local\Temp\page-1.html`,
			want: "file:///C:/Users/alice/AppData/Local/Temp/page-1.html",
		},
		{
			name: "windows spaces and hash",
			goos: "windows",
			path: `C:\Users\Alice Smith\My Diagrams\map#1.html`,
			want: "file:///C:/Users/Alice%20Smith/My%20Diagrams/map%231.html",
		},
		{
			name: "windows UNC",
			goos: "windows",
			path: `\\fileserver\share\diagrams\page.html`,
			want: "file://fileserver/share/diagrams/page.html",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := FileURLForOS(tc.path, tc.goos); got != tc.want {
				t.Fatalf("FileURLForOS(%q, %q) = %q, want %q", tc.path, tc.goos, got, tc.want)
			}
		})
	}
}
