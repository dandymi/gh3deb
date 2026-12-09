package deb

import (
	"net/http"
	"testing"
	"time"
)

// TestRepoIndexURLs 验证从 .deb 下载 URL 推导仓库索引地址
func TestRepoIndexURLs(t *testing.T) {
	cases := []struct {
		debURL string
		want   []string
	}{
		{
			debURL: "https://repo.protonvpn.com/debian/dists/stable/main/binary-all/protonvpn-stable-release_1.0.10_all.deb",
			want: []string{
				"https://repo.protonvpn.com/debian/dists/stable/main/binary-all/Packages",
				"https://repo.protonvpn.com/debian/dists/stable/main/binary-all/Packages.gz",
			},
		},
		{
			debURL: "https://dl.google.com/linux/chrome/deb/pool/main/g/google-chrome-stable/google-chrome-stable_120.0.6099.109-1_amd64.deb",
			want:   nil, // 非 dists 布局
		},
		{
			debURL: "https://example.com/foo_1.0_amd64.deb",
			want:   nil,
		},
	}

	for _, c := range cases {
		got := RepoIndexURLs(c.debURL)
		if len(got) != len(c.want) {
			t.Errorf("RepoIndexURLs(%q) = %v, want %v", c.debURL, got, c.want)
			continue
		}
		for i := range got {
			if got[i] != c.want[i] {
				t.Errorf("RepoIndexURLs(%q)[%d] = %q, want %q", c.debURL, i, got[i], c.want[i])
			}
		}
	}
}

// TestParsePackagesIndex 验证 Packages 索引解析
func TestParsePackagesIndex(t *testing.T) {
	data := []byte(`Package: protonvpn-stable-release
Architecture: all
Version: 1.0.10
Filename: dists/stable/main/binary-all/protonvpn-stable-release_1.0.10_all.deb
Size: 5146
SHA256: abc123

Package: protonvpn-stable-release
Architecture: all
Version: 1.0.9
Filename: dists/stable/main/binary-all/protonvpn-stable-release_1.0.9_all.deb
Size: 5100

Package: other-pkg
Architecture: amd64
Version: 2.0.0
Filename: dists/stable/main/binary-all/other-pkg_2.0.0_amd64.deb
`)

	entries := ParsePackagesIndex(data)
	if len(entries) != 3 {
		t.Fatalf("got %d entries, want 3", len(entries))
	}
	if entries[0].Package != "protonvpn-stable-release" || entries[0].Version != "1.0.10" {
		t.Errorf("entry0 = %+v", entries[0])
	}
	if entries[0].Size != 5146 {
		t.Errorf("size = %d, want 5146", entries[0].Size)
	}

	// 最新版本应为 1.0.10
	latest := LatestEntry(entries, "protonvpn-stable-release")
	if latest == nil || latest.Version != "1.0.10" {
		t.Errorf("latest = %+v", latest)
	}

	// Debian 版本序：1.0.10 > 1.0.9（不是字符串序）
	if CompareVersions("1.0.10", "1.0.9") <= 0 {
		t.Error("1.0.10 should be > 1.0.9")
	}

	// 修订号参与比较
	if CompareVersions("1.0.3-3", "1.0.3-2") <= 0 {
		t.Error("1.0.3-3 should be > 1.0.3-2")
	}

	all := AllVersions(entries, "protonvpn-stable-release")
	if len(all) != 2 || all[0] != "1.0.10" {
		t.Errorf("all versions = %v", all)
	}
}

// TestFetchProtonVPNIndex 实测：从 ProtonVPN 官方仓库拉取索引并找出最新版本
func TestFetchProtonVPNIndex(t *testing.T) {
	if testing.Short() {
		t.Skip("skip network test")
	}
	client := &http.Client{Timeout: 30 * time.Second}
	indexURLs := RepoIndexURLs("https://repo.protonvpn.com/debian/dists/stable/main/binary-all/protonvpn-stable-release_1.0.10_all.deb")
	entries, err := FetchPackagesIndex(client, indexURLs)
	if err != nil {
		t.Fatalf("FetchPackagesIndex: %v", err)
	}
	latest := LatestEntry(entries, "protonvpn-stable-release")
	if latest == nil {
		t.Fatal("protonvpn-stable-release not found in index")
	}
	t.Logf("latest version = %s, file = %s", latest.Version, latest.Filename)
	if latest.Version != "1.0.10" {
		t.Errorf("latest version = %s, want 1.0.10", latest.Version)
	}
}
