package main

import (
	"strings"
	"testing"
)

// TestProtonVPNURL 验证 ProtonVPN 仓库 URL 的版本号提取与模板替换
func TestProtonVPNURL(t *testing.T) {
	const rawURL = "https://repo.protonvpn.com/debian/dists/stable/main/binary-all/protonvpn-stable-release_1.0.10_all.deb"

	pkg := extractPkgNameFromURL(rawURL)
	if pkg != "protonvpn-stable-release" {
		t.Errorf("pkg name = %q, want %q", pkg, "protonvpn-stable-release")
	}

	ver := extractVersionFromURL(rawURL)
	if ver != "1.0.10" {
		t.Errorf("version = %q, want %q", ver, "1.0.10")
	}

	tmpl := replaceVersionWithPattern(rawURL, "{VERSION}")
	want := "https://repo.protonvpn.com/debian/dists/stable/main/binary-all/protonvpn-stable-release_{VERSION}_all.deb"
	if tmpl != want {
		t.Errorf("template = %q, want %q", tmpl, want)
	}

	// 反向：用模板 + 新版本号生成新 URL
	newURL := tmpl
	for i := 0; i < len(newURL); i++ {
		_ = i
	}
	replaced := replaceAllOnce(newURL, "{VERSION}", "1.1.0")
	wantNew := "https://repo.protonvpn.com/debian/dists/stable/main/binary-all/protonvpn-stable-release_1.1.0_all.deb"
	if replaced != wantNew {
		t.Errorf("new url = %q, want %q", replaced, wantNew)
	}
}

func replaceAllOnce(s, old, new string) string {
	return strings.Replace(s, old, new, 1)
}
