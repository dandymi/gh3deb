# gh3deb — Install & Upgrade .deb Packages from GitHub Releases

![gh3deb-demo](docs/demo/gh3deb-demo.gif)

**gh3deb ships two tools that share one goal — install and update apps that live outside the
classic repositories, sourced directly from GitHub / GitLab releases:**

| | gh3deb **Desktop** (`app/`) | gh3deb **CLI** (`cmd/`) |
|---|---|---|
| Runtime | Electron, cross-platform (Linux/Win/Mac) | Go, Debian/Ubuntu |
| Formats | **AppImage + .deb + .rpm** (+ portable binaries) | .deb |
| Discovery | curated catalog + any GitHub/GitLab repo | curated catalog + `owner/repo` |
| Updates | per-app & bulk checks vs latest release | apt-like `update`/`upgrade` |
| Launchers | `.desktop` / `.lnk` / `~/Applications` | handled by the system |

👉 **Desktop app docs: [`app/README.md`](app/README.md)** · relazione funzionale in
[`docs/FEATURES.md`](docs/FEATURES.md) · v2.0 release notes in
[`RELEASE-NOTES.md`](RELEASE-NOTES.md). The CLI documentation follows below, unchanged.

This is a fork of [LeisureLinux/ghdeb](https://github.com/LeisureLinux/ghdeb) with the following improvements integrated:

## Improvements Integrated

### Multi-Architecture Support Enhancement
- Added support for **loong64** (loongarch64) and **riscv64** architectures
- Cross-compilation capability for 5 architectures: amd64, arm64, armhf, loong64, riscv64

### x86-64 Microarchitecture Variants
- Automatic detection and selection of optimal x86-64 packages based on CPU capabilities
- Selects v2/v3/v4 variants automatically based on `/proc/cpuinfo` detection
- Falls back to plain `x86_64` package when no variant matches

### APT Source Format Update
- Updated to use the modern `deb822` format for APT source files (`.sources` instead of `.list`)

### Release Workflow Improvements
- Added `--pattern` option for version extraction from custom URL patterns
- Enhanced `install-url` command with better URL template handling
- Direct URL packages now integrate seamlessly with catalog management

### Download Resilience
- Improved HTTP/1.1 handling with explicit disable of HTTP/2 for proxy stability
- Enhanced retry logic with exponential backoff
- Better range request handling for download resumption

### Package Catalog Extensions
- Added new packages to the curated catalog (hyperfine, gitui, mise, uv, zellij, etc.)
- Support for non-GitHub sources via direct URLs in catalog
- GPG key verification for package signatures

### Development Features
- GitHub Actions workflow for automated releases
- Shell autocompletion for bash, zsh, and fish
- Bilingual output (Chinese/English) based on system locale

## Original README (LeisureLinux/ghdeb)

[![Release](https://img.shields.io/github/v/release/LeisureLinux/ghdeb)](https://github.com/LeisureLinux/ghdeb/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![GitHub Stars](https://img.shields.io/github/stars/LeisureLinux/ghdeb?style=social)](https://github.com/LeisureLinux/ghdeb/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/LeisureLinux/ghdeb?style=social)](https://github.com/LeisureLinux/ghdeb/network)

**ghdeb** is a lightweight CLI tool that manages `.deb` packages downloaded from GitHub Releases — one command, no PPA, no manual download. It ships with a curated list of known GitHub `.deb` packages for short-name installs.

```bash
gh3deb install sharkdp/bat          # install latest bat
gh3deb update                       # refresh version info to local snapshot (like apt update)
gh3deb list                         # list all catalog entries (reads local snapshot)
```

### What problem does ghdeb solve?

Many excellent CLI tools — **bat**, **fd**, **ripgrep**, **gh**, **rustdesk**, **localsend** — distribute `.deb` packages via GitHub Releases, but the install workflow is painful:

1. Open the GitHub releases page
2. Find the correct `.deb` file for your architecture
3. Copy the download URL, `wget` it
4. `sudo dpkg -i` to install
5. Repeat all of the above for every upgrade

**ghdeb reduces this to a single command.**

## How to install gh3deb?

### 方式一：通过 APT 仓库安装（推荐）

支持 amd64 / arm64 / armhf / loong64 / riscv64，Debian / Ubuntu 通用：

```bash
# 一次性配置 APT 源（含 GPG 公钥）
curl -fsSL https://repo.freelamp.com/apt.key | sudo gpg --dearmor -o /usr/share/keyrings/freelamp.gpg
sudo tee /etc/apt/sources.list.d/freelamp.sources >/dev/null <<'EOF'
Types: deb
URIs: https://repo.freelamp.com
Suites: bookworm
Components: main
Signed-By: /usr/share/keyrings/freelamp.gpg
EOF

# 更新并安装
sudo apt update
sudo apt install gh3deb
```

### 方式二：通过 gh3deb 自身安装（GitHub Releases）

```bash
# Download and install the latest release
gh3deb install LeisureLinux/ghdeb

# Or install a specific version
gh3deb install LeisureLinux/ghdeb@v0.6.0
```

### 方式三：从源码编译

```bash
git clone https://github.com/LeisureLinux/ghdeb.git
cd gh3deb && make build && sudo make install
```

## How to use the package catalog?

gh3deb ships with a curated catalog of 50+ popular GitHub `.deb` packages. You can install them by short name:

```bash
# Install by short name (mapped via catalog)
gh3deb install bat                         # → sharkdp/bat
gh3deb install fd                        # → sharkdp/fd
gh3deb install ripgrep                   # → BurntSushi/ripgrep
gh3deb install gh                       # → cli/cli

# Search the catalog
gh3deb search monitor                    # regex search by name/summary
gh3deb update                          # refresh version info to local snapshot
gh3deb list                            # list all catalog entries (reads local snapshot)
gh3deb catalog show bat                # show entry details
```

### Adding custom packages to the catalog

```bash
# Add a GitHub-hosted package
gh3deb catalog add myapp --repo user/myapp --summary "My awesome app"

# Add a non-GitHub source (direct .deb URL)
gh3deb catalog add myapp --url "https://example.com/myapp_{version}_{arch}.deb"

# Change the repo of an existing entry
gh3deb catalog modify myapp --repo user/myapp2

# Remove an entry
gh3deb catalog delete myapp
```

Catalog entries are stored in the system catalog at `/etc/gh3deb/catalog.toml`.

## How to manage packages?

```bash
# Reinstall a package
gh3deb reinstall bat

# Uninstall and purge config
gh3deb purge rustdesk

# Clean downloaded .deb cache
gh3deb clean
gh3deb clean --dry-run                 # preview only
```

## How to install any .deb package from GitHub?

```bash
# Install the latest release of any GitHub project that provides .deb assets
gh3deb install cli/cli                 # GitHub CLI
gh3deb install rustdesk/rustdesk     # RustDesk remote desktop
gh3deb install localsend/localsend   # LocalSend file sharing
gh3deb install jgraph/drawio         # draw.io diagrams

# Install a specific version
gh3deb install LeisureLinux/ghdeb@v0.6.0
```

gh3deb automatically detects your system architecture (`dpkg --print-architecture`) and selects the matching `.deb` asset from the release.

## How to install .deb packages from a direct URL?

```bash
# Install a .deb package directly from an HTTP/HTTPS URL
gh3deb install-url https://example.com/myapp_1.0_amd64.deb

# The command will:
# 1. Download the .deb file to the cache directory
# 2. Verify the file architecture (packages declaring "all" work on any arch)
# 3. Install it using dpkg
# 4. Display SHA256 hash for verification
```

This is useful when:
- Installing from custom package hosts
- Installing from CI/CD artifact URLs
- Installing from non-GitHub sources

### Two kinds of URLs

gh3deb distinguishes between two kinds of URLs:

**1. URLs without a release number** — a "latest" style link that always points at
the current build:

```bash
gh3deb install-url https://example.com/myapp-latest_amd64.deb
```

The version is read from the `.deb` metadata itself, which is the authoritative
source. Re-running the command fetches whatever is current at that time.

**2. URLs containing a release number** — where the version is part of the path
or file name:

```bash
gh3deb install-url https://example.com/myapp_1.0.10_amd64.deb
```

To let gh3deb recognise *subsequent* releases, tell it where the release number
sits inside the URL with `--pattern`:

```bash
gh3deb install-url https://example.com/myapp_{VERSION}_amd64.deb --pattern {VERSION}
gh3deb install-url https://example.com/v{VERSION}/myapp.deb   --pattern {VERSION}
gh3deb install-url https://example.com/myapp-v{VERSION}.deb    --pattern {VERSION}
```

The URL is then stored as a template in the catalog, so `gh3deb upgrade-url`
can build the download URL of any newer release.

### How direct URL packages are managed in the catalog

A package installed from a URL is registered in the system catalog
(`.toml`) like any other entry, but with `repo` empty and
`url` holding the download template:

```toml
[protonvpn-stable-release]
pretty_name = "protonvpn-stable-release"
summary = "Package installed from URL (version: 1.0.10)"
url = "https://repo.protonvpn.com/debian/dists/stable/main/binary-all/protonvpn-stable-release_{VERSION}_all.deb"
# latest_url = "https://…"   # optional: address returning the version as plain text
```

The entry is recognised as URL-based when `url` is set and `repo` is not
(`CatalogEntry.IsDirectURL`). Once registered, URL packages take part
in the normal gh3deb workflow:

| Command | Behaviour for a URL package |
|---------|----------------------------|
| `gh3deb install <name>` | Installs the newest release discovered for the URL template |
| `gh3deb upgrade <name>` | Checks for a newer release and installs it |
| `gh3deb upgrade` | URL packages are included in the "upgrade everything" sweep |
| `gh3deb update` | Refreshes the package's latest version into the snapshot (used by `list`) |
| `gh3deb list` | Shows the URL, the installed version and the latest version |
| `gh3deb show <name>` | Shows the URL template, installed state and latest version |
| `gh3deb purge <name>` | Uninstalls via `apt-get purge` using the dpkg package name |
| `gh3deb catalog validate` | URL entries are never pruned (they have no GitHub release to inspect) |

You can also register such an entry by hand:

```bash
gh3deb catalog add myapp \
    --url "https://example.com/myapp_{VERSION}_amd64.deb" \
    --latest-url "https://example.com/latest" \
    --summary "My app"
```

### How new releases are discovered

`gh3deb upgrade-url <pkg>` compares the installed version (read from `dpkg`)
against the newest available one and installs it when a newer release exists.
The latest version is discovered automatically, trying these sources in order:

| Order | Source | When it applies |
|-------|--------|-----------------|
| 1 | `latest_url` from the catalog | You supplied `--latest-url` pointing at an address that returns the version number as plain text |
| 2 | APT repository `Packages` index | The URL lives in a standard repo layout (`…/dists/<suite>/<component>/binary-<arch>/…`) — gh3deb reads the index, which also yields the exact download path |
| 3 | Directory listing | The server exposes an HTML index of the directory, from which gh3deb picks the highest matching version |

Version comparison follows Debian rules, so `1.0.10` is correctly seen as newer
than `1.0.9`, and revisions such as `1.0.3-3` beat `1.0.3-2`.

```bash
# Install with version tracking enabled
gh3deb install-url https://repo.protonvpn.com/debian/dists/stable/main/binary-all/protonvpn-stable-release_1.0.10_all.deb \
    --pattern "{VERSION}"

# Later — gh3deb finds the new release on its own
gh3deb upgrade-url protonvpn-stable-release
# 🔍 Current version: 1.0.10
# 📌 Latest version: 1.0.11
# 🔍 New version detected: 1.0.10 → 1.0.11
#    Download URL: https://repo.protonvpn.com/…/protonvpn-stable-release_1.0.11_all.deb
# Install new version? (y/N):
```

Because the APT `Packages` index also carries the exact file path, packages
hosted in an APT repository can be upgraded even without `--pattern`.

## How to refresh version info?

`gh3deb update` works like `apt update`: it queries each catalog entry's latest
version from GitHub, checks the locally installed version, determines which
packages are upgradeable, and removes catalog entries that no longer provide a
`.deb` for your architecture. The results are saved to a single system-level cache file
(`.json`), and `gh3deb list` reads only that cache without
hitting the network. Like `apt update`, `gh3deb update` writes to the root-owned
system cache and may prompt for `sudo`.

```bash
# Refresh version info and prune stale entries
gh3deb update

# List entries (reads the local snapshot, no network)
gh3deb list
```

## How to upgrade all GitHub-sourced packages?

```bash
# Upgrade everything gh3deb manages
gh3deb upgrade

# Upgrade a specific package
gh3deb upgrade LeisureLinux/ghdeb

# Upgrade by package name
gh3deb upgrade rustdesk
```

## How to maintain the package catalog?

gh3deb uses the curated `catalog.toml` directly — it does not scan packages installed on your system. You can still maintain the catalog manually:

```bash
# Change the GitHub repo behind a catalog entry
gh3deb catalog modify <name> --repo owner/repo

# Validate one entry (drop it if no matching-arch .deb exists)
gh3deb catalog validate <name>

# Validate the whole catalog (drop every entry without a matching-arch .deb)
gh3deb catalog validate --all
```

`catalog validate` removes any entry whose latest Release lacks a `.deb` for your architecture. `catalog modify` lets you repoint an entry to a different GitHub repository.

## How to view package information?

```bash
# Show latest release info (without installing)
gh3deb info LeisureLinux/ghdeb

# Refresh version info (GitHub latest + installed) into local snapshot
gh3deb update

# List all managed packages with versions (reads local snapshot)
gh3deb list

# View operation history for a package
gh3deb history LeisureLinux/ghdeb
```

## How does architecture matching work?

gh3deb intelligently matches release assets to your system architecture:

| System Arch | Matches Filename Keywords |
|-------------|---------------------------|
| amd64       | amd64, x86_64, x86-64, x64 |
| arm64       | arm64, aarch64            |

It prefers standard packages and skips musl/static/portable variants.

### x86-64 microarchitecture variants (v2/v3/v4)

Some projects (e.g. `daeuniverse/dae`) publish multiple `.deb` files targeting
different x86-64 CPU microarchitecture levels, named like
`dae-linux-x86_64_v3_avx2.deb`. gh3deb inspects `/proc/cpuinfo` to detect the
highest x86-64 microarchitecture level your CPU supports (v1/v2/v3/v4 per the
x86-psABI levels) and automatically picks the best-matching variant:

- **v1** — baseline x86-64
- **v2** — SSE4.2 / POPCNT / CX16 / LAHF-LM
- **v3** — AVX2 / BMI1 / BMI2 / FMA / F16C / MOVBE
- **v4** — AVX-512 (AVX512F/BW/CD/DQ/VL)

A level-N CPU will prefer a `_vN_` asset it can run, falling back to the plain
`x86_64` package when no matching variant exists.

## How to configure a proxy for GitHub downloads?

```bash
# Via environment variable
export https_proxy=http://your-proxy:8080
gh3deb install LeisureLinux/ghdeb

# Or via config file (~/.config/gh3deb/config.json)
echo '{"proxy": "http://your-proxy:8080"}' > ~/.config/gh3deb/config.json
```

gh3deb also supports download retry (3 attempts with exponential backoff) and resume downloads.

## How to set up shell autocompletion?

```bash
# zsh — installed at
#   /usr/share/zsh/site-functions/_gh3deb
# bash — installed at
#   /usr/share/bash-completion/completions/gh3deb
# fish — installed at
#   /usr/share/fish/vendor_completions.d/_gh3deb
```

## How does gh3deb compare to other tools?

| Tool | Approach | Limitation |
|------|----------|------------|
| **gh3deb** | Client-side CLI, zero config | — |
| gitdeb | Shell script | No stars, no community validation |
| debian-package-installer | Python + JSON config | Requires configuration files |
| github-apt-repos (★110) | Server-side APT repo builder | Overkill for personal use |
| inapt (★8) | Server-side APT proxy | Requires infrastructure |
| apt-transport-github (★13) | APT transport | Marked "NOT YET READY", unmaintained |

**gh3deb fills the gap for a lightweight, zero-config client-side CLI tool.**

## FAQ

### Does gh3deb replace apt?
No. gh3deb manages packages that are **not** in any apt repository — typically `.deb` files distributed via GitHub Releases. Regular system packages should still be managed with `apt`.

### What happens if I remove a package with `apt remove`?
gh3deb detects the actual installation state via `dpkg-query`. Running `gh3deb upgrade` will automatically reinstall packages that were removed but are still tracked.

### Does gh3deb support non-.deb assets?
gh3deb focuses on `.deb` packages. For other asset types (AppImage, tarball), use the GitHub release page directly.

### Is gh3deb safe to use?
gh3deb downloads `.deb` files from official GitHub Releases and installs them with `dpkg -i`. It sets `DEBIAN_FRONTEND=noninteractive` to avoid interactive prompts. Always review packages from third-party repositories.

## ☕ Support / 打赏支持

If gh3deb saves you time, consider buying me a coffee ☕

| 微信 / WeChat | 支付宝 / Alipay |
|-------------|-----------------|
| ![wechat](docs/donate/wechat.jpg) | ![alipay](docs/donate/alipay.jpg) |

[![Sponsor](https://img.shields.io/github/sponsors/LeisureLinux)](https://github.com/sponsors/LeisureLinux)

## License

MIT, derived from [LeisureLinux/ghdeb](https://github.com/LeisureLinux/ghdeb)