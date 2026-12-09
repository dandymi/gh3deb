package deb

import "testing"

// TestVersionOrderingEdgeCases 验证 Debian 版本序中朴素字符串比较会出错的场景
func TestVersionOrderingEdgeCases(t *testing.T) {
	cases := []struct {
		a, b string
		want int // -1, 0, 1
	}{
		{"1.0.10", "1.0.9", 1},   // 字符串比较会认为 "1.0.10" < "1.0.9"
		{"1.0.9", "1.0.10", -1},  //
		{"1.0.3-3", "1.0.3-2", 1}, // 修订号参与比较
		{"1.0.3-2", "1.0.3", 1},   //
		{"2.0", "2.0", 0},        //
		{"1:1.0", "2.0", 1},       // epoch 优先
		{"1.0~rc1", "1.0", -1},    // ~ 排在空之前
		{"1.0.10", "1.0.10", 0},   //
		{"1.11", "1.9", 1},        //
	}

	for _, c := range cases {
		if got := CompareVersions(c.a, c.b); got != c.want {
			t.Errorf("CompareVersions(%q, %q) = %d, want %d", c.a, c.b, got, c.want)
		}
	}
}

// TestLatestEntryPicksDebianNewest 验证 LatestEntry 使用 Debian 版本序而非字符串序
func TestLatestEntryPicksDebianNewest(t *testing.T) {
	entries := []RepoEntry{
		{Package: "p", Version: "1.0.9"},
		{Package: "p", Version: "1.0.10"},
		{Package: "p", Version: "1.0.3-2"},
		{Package: "p", Version: "1.0.3-3"},
	}
	latest := LatestEntry(entries, "p")
	if latest == nil || latest.Version != "1.0.10" {
		t.Errorf("latest = %+v, want version 1.0.10", latest)
	}
}

// TestRepoRootURL 验证仓库根目录推导
func TestRepoRootURL(t *testing.T) {
	cases := []struct{ in, want string }{
		{
			"https://repo.protonvpn.com/debian/dists/stable/main/binary-all/protonvpn-stable-release_1.0.10_all.deb",
			"https://repo.protonvpn.com/debian/",
		},
		{
			"http://127.0.0.1:8899/debian/dists/stable/main/binary-all/mockapp_1.0.0_all.deb",
			"http://127.0.0.1:8899/debian/",
		},
		{
			"https://example.com/foo.deb",
			"",
		},
	}
	for _, c := range cases {
		if got := RepoRootURL(c.in); got != c.want {
			t.Errorf("RepoRootURL(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}
