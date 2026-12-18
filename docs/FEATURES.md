# gh3deb Desktop — relazione funzionale

Stato attuale dell'applicazione desktop (`app/`, Electron). Per l'architettura interna vedi
[`app/README.md`](../app/README.md); per il CLI legacy vedi il README principale.

## Cos'è

gh3deb Desktop è un'applicazione Electron multi-platform (Linux/Windows/macOS) che gestisce il
ciclo completo **scoperta → installazione → aggiornamento → disinstallazione** di applicazioni
distribuite **solo come release GitHub o GitLab**, fuori dai repository classici delle
distribuzioni. È l'ibrido tra [Gear Lever](https://github.com/mijorus/gearlever) (gestione
locale AppImage con integrazione desktop) e [AppImage Pool](https://github.com/prateekmedia/appimagepool)
(catalogo con download diretti), esteso ai pacchetti .deb e .rpm.

## Le quattro viste

| Vista | Cosa fa |
|---|---|
| **Discover** | Griglia del catalogo con ricerca e categorie (cli, gui, dev, network, system, media, office). Ogni card mostra nome, progetto, badge della fonte (GitHub/GitLab) e formati disponibili. Pulsante *Install* immediato o click per il dettaglio. |
| **Installed** | Elenco delle app tracciate con versione, formato, origine, data di installazione; azioni: avvio, verifica presenza file, check aggiornamento, disinstalla. Segnala "file missing" se l'eseguibile è stato cancellato a mano. |
| **Updates** | Check bulk di tutte le app installate contro l'ultima release pubblicata; badge con il conteggio, "Update all" o update singolo. |
| **Settings** | Cartella di installazione, token GitHub/GitLab (per superare i rate limit), intervallo di auto-check, shortcut sul Desktop, info di sistema. |

## Formati e modalità di installazione

Per ogni release l'app scarica la lista degli asset e **sceglie automaticamente il miglior
pacchetto** per OS/architettura correnti (porting della logica Go del CLI, incluso il fallback
arch-less e la selezione delle varianti x86-64 v2/v3/v4 in base alla CPU reale da
`/proc/cpuinfo`). L'utente può però scegliere formato e versione specifica dal pannello di
dettaglio.

| Formato | Installazione | Piattaforma |
|---|---|---|
| **AppImage** | download in `~/Applications` → `chmod +x` → estrazione icona dal runtime AppImage → scrittura `.desktop` in `~/.local/share/applications` | Linux |
| **.deb** | download in cache → `dpkg-deb` per leggere nome/versione → `pkexec apt-get install ./file.deb` (fallback `dpkg -i`) | Linux |
| **.rpm** | download → `rpm -qp` per i metadati → `pkexec dnf/dnf5/zypper install` (fallback `rpm -Uvh`), rilevamento automatico del gestore | Linux |
| **Portable** | `.exe` → scorciatoie `.lnk` (Desktop + Start Menu); `.dmg` → montaggio hdiutil e copia `.app` in `~/Applications`; archivi su Linux estratti con launcher generato | Win/Mac/Linux |

Privilegi per deb/rpm solo via **dialogo polkit (pkexec)**: nessuna credenziale toccata dall'app.

## Tracciamento dell'origine

Ogni installazione scrive un record in `installed.json` con: **fonte** (github/gitlab),
**progetto** (owner/repo, path completo per GitLab), **tag e URL della release**,
**nome/URL/dimensione dell'asset**, versione, data di installazione/aggiornamento, percorsi
locali. Le stesse informazioni vengono incise nelle chiavi
**`X-GH3Deb-Source/Project/Tag/Asset`** dentro il file `.desktop` generato: il launcher stesso
documenta la provenienza, leggibile anche fuori dall'app.

## Integrazione desktop

- **Linux**: `.desktop` freedesktop con icona estratta dall'AppImage (fallback: tile SVG
  generato con la lettera del nome), `update-desktop-database`, copia opzionale sul Desktop;
  rimozione completa all'uninstall.
- **Windows**: scorciatoie `.lnk` via Electron shell su Desktop e Start Menu.
- **macOS**: bundle `.app` piazzati in `~/Applications`.

## Aggiornamenti

Confronto **compatibile dpkg** (epoch/upstream/revision, tilde, prefissi `v`) tra versione
installata e ultimo tag: gestione corretta di `1.2.3~rc1 < 1.2.3`, `1.02.0 == 1.2.0`,
revisioni `-1`. Cache delle query release di 5 minuti, concorrenza limitata, progress
tracciato via job IPC. L'update AppImage **rimpiazza il file sul posto** mantenendo lo stesso
nome → il launcher resta valido senza toccare nulla.

## Catalogo e repo custom

- Catalogo incluso: **51 app** migrate dal catalogo TOML del CLI + entry curate (GitLab: glab;
  GUI: Obsidian, Joplin, LocalSend, RustDesk, Gear Lever, AppImage Pool…). Generato da
  `catalog/catalog.toml` via `app/scripts/gen-catalog.js` — fonte unica di verità.
- **"Add repository"**: si incolla un URL GitHub/GitLab (anche con sottogruppi) e diventa un'app
  tracciata a tutti gli effetti, con arricchimento automatico dall'ultima release; rimovibile.
- Se il catalogo non dichiara i formati, l'app li **rileva dagli asset reali** della release —
  il catalogo non può mentire.

## Architettura in breve

```
main/ (Electron main, CommonJS, zero dipendenze runtime)
  core/ sources · resolve · version · catalog · store ·
        downloads · desktop · icons · updater · jobs · installers/
  ipc.js (API whitelist) ←→ preload (contextBridge) ←→ renderer (vanilla JS sandboxed)
```

Core puro Node stdlib → tutta la logica è testabile **senza Electron** (`node --test`, 21 test
di cui 2 live contro le API reali). Renderer con `contextIsolation`, CSP senza connessioni
remote, mock-mode per l'anteprima in browser.

## Sicurezza

Download solo HTTPS con redirect seguiti e retry; token salvati in locale (`settings.json`,
mode 0600, mascherati nella UI) e usati solo per le API release; apertura link esterni
filtrata su https; installazione di pacchetti di sistema solo con autorizzazione polkit
interattiva.

## Limiti attuali

- Le viste Win/Mac coprono i portable (exe/msi/dmg/zip): AppImage/deb/rpm restano Linux-only
  per natura del formato.
- Packaging electron-builder configurato ma da eseguire su ciascuna piattaforma; icone bundled
  non ancora incluse.
- Firma/verifica checksum degli asset (sha256) presente nei dati degli asset ma non ancora
  verificata automaticamente all'installazione.
