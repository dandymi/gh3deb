.PHONY: build install clean test app-install app-test app-start app-catalog app-dist

BINARY = gh3deb

# DESTDIR 为打包暂存根目录（Debian 打包惯例），PREFIX 为实际安装前缀
DESTDIR ?=
PREFIX  ?= /usr/local
BINDIR  ?= $(PREFIX)/bin
MANDIR  ?= $(PREFIX)/share/man
DATADIR ?= $(PREFIX)/share

build:
	go build -ldflags="-s -w" -o $(BINARY) ./cmd/gh3deb/

install: build
	install -d $(DESTDIR)$(BINDIR)
	install -m 755 $(BINARY) $(DESTDIR)$(BINDIR)/$(BINARY)
	# 安装英文版 man 手册（默认）
	install -d $(DESTDIR)$(MANDIR)/man1
	install -m 644 man/en_US/$(BINARY).1 $(DESTDIR)$(MANDIR)/man1/$(BINARY).1
	# 安装 bash 补全
	install -d $(DESTDIR)$(DATADIR)/bash-completion/completions
	install -m 644 completion/$(BINARY).bash $(DESTDIR)$(DATADIR)/bash-completion/completions/$(BINARY)
	# 安装 zsh 补全
	install -d $(DESTDIR)$(DATADIR)/zsh/site-functions
	install -m 644 completion/$(BINARY).zsh $(DESTDIR)$(DATADIR)/zsh/site-functions/_$(BINARY)
	# 安装 fish 补全
	install -d $(DESTDIR)$(DATADIR)/fish/vendor_completions.d
	install -m 644 completion/$(BINARY).fish $(DESTDIR)$(DATADIR)/fish/vendor_completions.d/_$(BINARY)
	@echo "提示: 运行 'mandb' 更新 man 数据库 (可选)"
	@echo "提示: bash 用户请运行 'source $(DATADIR)/bash-completion/completions/$(BINARY)' 或重新登录"
	@echo "提示: zsh 用户请运行 'compinit' 或重新登录"
	@echo "提示: fish 用户补全已自动安装"

clean:
	go clean

# 交叉编译
build-all:
	GOOS=linux GOARCH=amd64 go build -ldflags="-s -w" -o dist/$(BINARY)-linux-amd64 ./cmd/gh3deb/
	GOOS=linux GOARCH=arm64 go build -ldflags="-s -w" -o dist/$(BINARY)-linux-arm64 ./cmd/gh3deb/
	GOOS=linux GOARCH=arm GOARM=7 go build -ldflags="-s -w" -o dist/$(BINARY)-linux-armhf ./cmd/gh3deb/

# 交叉编译所有架构的 .deb 包
build-all-deb:
	@bash build-all-deb.sh

# 单架构 .deb 包（用法: make build-deb ARCH=arm64）
ARCH ?= $(shell go env GOARCH)
build-deb:
	@bash build-deb.sh $(ARCH)

# ---------- gh3deb desktop (Electron, in app/) ----------
app-install:
	cd app && npm install

app-test:
	cd app && npm test

app-start:
	cd app && npm start

# regenerate the desktop catalog from the legacy CLI catalog.toml
app-catalog:
	cd app && npm run gen-catalog

# package the desktop app for the current platform (electron-builder)
app-dist:
	cd app && npm run dist