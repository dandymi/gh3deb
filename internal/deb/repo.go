// Package deb 提供 Debian 仓库索引解析能力。
//
// 对于托管在标准 APT 仓库布局中的 .deb 包，版本信息（以及每个版本的下载
// 路径）都记录在仓库的 Packages 索引文件中。解析该索引可以让 gh3deb
// 自主判断是否存在比已安装版本更新的版本，而无需用户提供任何外部线索。
package deb

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
)

// RepoEntry 表示 Packages 索引中的一个软件包条目
type RepoEntry struct {
	Package      string // 软件包名
	Version      string // 版本号（Debian 版本格式）
	Architecture string // 目标架构
	Filename     string // 相对仓库根目录的 .deb 路径
	Size         int64  // 文件大小
	SHA256       string // SHA256 校验和
}

// ParsePackagesIndex 解析 Debian 格式的 Packages 索引内容。
// 输入可以是纯文本，也可以是 gzip 压缩内容（自动识别魔数）。
func ParsePackagesIndex(data []byte) []RepoEntry {
	if len(data) >= 2 && data[0] == 0x1f && data[1] == 0x8b {
		if zr, err := gzip.NewReader(bytes.NewReader(data)); err == nil {
			defer zr.Close()
			if plain, err := io.ReadAll(zr); err == nil {
				data = plain
			}
		}
	}

	var entries []RepoEntry
	var cur RepoEntry
	flush := func() {
		if cur.Package != "" {
			entries = append(entries, cur)
		}
		cur = RepoEntry{}
	}

	scanner := bufio.NewScanner(bytes.NewReader(data))
	scanner.Buffer(make([]byte, 0, 64*1024), 4*1024*1024)
	for scanner.Scan() {
		line := strings.TrimRight(scanner.Text(), "\r")
		if strings.TrimSpace(line) == "" {
			flush()
			continue
		}
		// 多行字段（如 Description）以空格开头，跳过
		if line[0] == ' ' || line[0] == '\t' {
			continue
		}
		idx := strings.IndexByte(line, ':')
		if idx < 0 {
			continue
		}
		key := strings.TrimSpace(line[:idx])
		val := strings.TrimSpace(line[idx+1:])
		switch key {
		case "Package":
			cur.Package = val
		case "Version":
			cur.Version = val
		case "Architecture":
			cur.Architecture = val
		case "Filename":
			cur.Filename = val
		case "Size":
			cur.Size, _ = strconv.ParseInt(val, 10, 64)
		case "SHA256":
			cur.SHA256 = val
		}
	}
	flush()
	return entries
}

// LatestEntry 返回索引中指定软件包的最新版本条目。
// 版本比较遵循 Debian 规则（见 CompareVersions），因此 1.0.10 > 1.0.9，
// 且 1.0.3-3 > 1.0.3-2 > 1.0.3。
func LatestEntry(entries []RepoEntry, name string) *RepoEntry {
	var best *RepoEntry
	for i := range entries {
		if entries[i].Package != name {
			continue
		}
		if best == nil {
			best = &entries[i]
			continue
		}
		if CompareVersions(entries[i].Version, best.Version) > 0 {
			best = &entries[i]
		}
	}
	return best
}

// AllVersions 返回索引中指定软件包的全部版本（去重，按版本从新到旧排序）
func AllVersions(entries []RepoEntry, name string) []string {
	seen := make(map[string]bool)
	var out []string
	for _, e := range entries {
		if e.Package != name || seen[e.Version] {
			continue
		}
		seen[e.Version] = true
		out = append(out, e.Version)
	}
	// 冒泡排序（版本数通常很少），按从新到旧
	for i := 0; i < len(out); i++ {
		for j := i + 1; j < len(out); j++ {
			if CompareVersions(out[j], out[i]) > 0 {
				out[i], out[j] = out[j], out[i]
			}
		}
	}
	return out
}

// RepoIndexURLs 根据 .deb 的下载 URL 推导出该仓库的 Packages 索引地址。
//
// 标准 APT 仓库布局如下：
//
//	https://host/debian/dists/stable/main/binary-all/foo_1.0_all.deb
//	                                       └── 索引在此目录
//
// 返回的切片按优先级排列：先尝试未压缩的 Packages，再尝试 .gz。
// 若 URL 不符合仓库布局，则返回空切片。
func RepoIndexURLs(debURL string) []string {
	// 拆分 URL：取出 path 部分
	path := debURL
	if i := strings.Index(path, "://"); i >= 0 {
		rest := path[i+3:]
		slash := strings.IndexByte(rest, '/')
		if slash < 0 {
			return nil
		}
		path = rest[slash:]
	}
	// 去掉查询参数与片段
	if i := strings.IndexAny(path, "?#"); i >= 0 {
		path = path[:i]
	}
	// 去掉文件名，保留目录
	segments := strings.Split(strings.Trim(path, "/"), "/")
	if len(segments) < 2 {
		return nil
	}
	segments = segments[:len(segments)-1]

	// 找到 binary-<arch> 目录
	binIdx := -1
	for i, seg := range segments {
		if strings.HasPrefix(seg, "binary-") {
			binIdx = i
		}
	}
	if binIdx < 0 {
		return nil
	}

	// 索引所在目录（到 binary-<arch> 为止）
	base := segments[:binIdx+1]
	// dists 之后的部分是 suite/component
	distsIdx := -1
	for i, seg := range segments {
		if seg == "dists" {
			distsIdx = i
			break
		}
	}
	if distsIdx < 0 || distsIdx > binIdx {
		return nil
	}

	// 构造绝对 URL 前缀
	scheme := "https://"
	if i := strings.Index(debURL, "://"); i >= 0 {
		scheme = debURL[:i+3]
	}
	host := ""
	if i := strings.Index(debURL, "://"); i >= 0 {
		rest := debURL[i+3:]
		if slash := strings.IndexByte(rest, '/'); slash >= 0 {
			host = rest[:slash]
		} else {
			host = rest
		}
	}

	dir := scheme + host + "/" + strings.Join(base, "/")
	return []string{
		dir + "/Packages",
		dir + "/Packages.gz",
	}
}

// FetchPackagesIndex 下载并解析指定 URL 的 Packages 索引。
// 若纯文本地址返回 404，会自动尝试同目录下的 .gz 版本。
func FetchPackagesIndex(httpClient *http.Client, indexURLs []string) ([]RepoEntry, error) {
	if httpClient == nil {
		httpClient = http.DefaultClient
	}
	var lastErr error
	for _, u := range indexURLs {
		resp, err := httpClient.Get(u)
		if err != nil {
			lastErr = err
			continue
		}
		body, readErr := io.ReadAll(resp.Body)
		resp.Body.Close()
		if readErr != nil {
			lastErr = readErr
			continue
		}
		if resp.StatusCode != http.StatusOK {
			lastErr = fmt.Errorf("%s: HTTP %d", u, resp.StatusCode)
			continue
		}
		entries := ParsePackagesIndex(body)
		if len(entries) > 0 {
			return entries, nil
		}
		lastErr = fmt.Errorf("%s: 索引为空", u)
	}
	if lastErr == nil {
		lastErr = fmt.Errorf("无法定位仓库索引")
	}
	return nil, lastErr
}

// RepoRootURL 根据 .deb 下载 URL 推导 APT 仓库根目录的绝对地址。
//
// 例如 https://host/debian/dists/stable/main/binary-all/foo.deb
// 对应仓库根目录 https://host/debian/，
// 与索引中的 Filename 字段（相对仓库根目录）拼接即可得到完整下载地址。
//
// 若 URL 不符合 dists 布局则返回空串。
func RepoRootURL(debURL string) string {
	scheme := "https://"
	host := ""
	path := debURL
	if i := strings.Index(debURL, "://"); i >= 0 {
		scheme = debURL[:i+3]
		rest := debURL[i+3:]
		if slash := strings.IndexByte(rest, '/'); slash >= 0 {
			host = rest[:slash]
			path = rest[slash:]
		} else {
			host = rest
			path = "/"
		}
	}
	if i := strings.IndexAny(path, "?#"); i >= 0 {
		path = path[:i]
	}
	segments := strings.Split(strings.Trim(path, "/"), "/")
	for i, seg := range segments {
		if seg == "dists" {
			root := segments[:i]
			if len(root) == 0 {
				return scheme + host + "/"
			}
			return scheme + host + "/" + strings.Join(root, "/") + "/"
		}
	}
	return ""
}
