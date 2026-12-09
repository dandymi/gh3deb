## gh3deb v1.0.0

This is a fork of [LeisureLinux/ghdeb](https://github.com/LeisureLinux/ghdeb) with the following improvements integrated:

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

### Installation

```bash
# Install via APT (recommended)
curl -fsSL https://repo.freelamp.com/apt.key | sudo gpg --dearmor -o /usr/share/keyrings/freelamp.gpg
sudo tee /etc/apt/sources.list.d/freelamp.sources >/dev/null <<'EOF'
Types: deb
URIs: https://repo.freelamp.com
Suites: bookworm
Components: main
Signed-By: /usr/share/keyrings/freelamp.gpg
EOF
sudo apt update
sudo apt install gh3deb

# Or install directly from GitHub Releases
gh3deb install dandymi/gh3deb

# Build and install from source
git clone https://github.com/dandymi/gh3deb.git
cd gh3deb && make build && sudo make install
```