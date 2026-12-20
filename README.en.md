# Index of FreeBasic official builds

[简体中文](README.md) · **English**

A zero-build static download page that reads the attachments (assets) of GitHub Releases, groups them into folders by rule, and shows each file's name, description, size, last-updated date and download count — click any file to download it directly.

**Live site:** https://fxl447098457.github.io/fbGithubPages/

## Data source

The page currently reads the Releases of `freebasic/fbc` and lets visitors switch between versions:

- Every file in a release is shown — nothing is filtered (`exclude` is empty by default), so future files cannot be accidentally hidden
- Each version lists its assets (`FreeBASIC-x.y.z-source-bootstrap.tar.xz` and `sha1sums.txt`) plus GitHub's auto-generated `Source code (zip)` and `Source code (tar.gz)` archives (linked straight to `github.com/.../archive/refs/tags/<tag>.zip` / `.tar.gz`)
- To hide the auto-generated source archives, set `showSourceCode` to `false`
- **Note:** the GitHub Releases of `freebasic/fbc` contain no Windows / Linux compiled binaries (official binaries are hosted on SourceForge)
- To point the page at your own repository, change `owner` / `repo` to that repository and `layoutOwner` / `layoutRepo` to your site repository

## Features

- Zero build, zero dependencies: plain HTML / CSS / JS, works as soon as it is pushed to GitHub Pages
- Always in sync: new releases in the data source show up automatically — no redeploy needed
- Grouping by type, search (`/` or `Ctrl / ⌘ + K`), sorting, collapsible folders, version switching
- Manage mode: the site owner unlocks with a GitHub token to create / rename / delete folders and drag files between them; changes are saved to `layout.json`
- Light / dark theme (follows the system by default, switchable manually)
- Responsive layout for mobile
- Clear states for no files, load errors and empty search results

## Manage mode (site owner)

There is a **Manage** button in the top bar. The owner (or a collaborator with write access) of the `layoutOwner` / `layoutRepo` repository — currently `fxl447098457/fbGithubPages` — can use it to organize how files are grouped. The data source may belong to someone else: `layout.json` is always stored in your own site repository.

1. Click **Manage** and paste a GitHub **fine-grained token**:
   - Open [Fine-grained tokens](https://github.com/settings/personal-access-tokens/new) to create one
   - Under Repository access pick `layoutOwner` / `layoutRepo`, and set **Contents** permission to **Read and write**
2. Once unlocked you are in manage mode (a "Manage mode" banner appears at the top):
   - **New folder**: create a folder with a name and an optional description
   - The ✎ / 🗑 buttons on each folder: rename (description included) or delete it; files inside fall back to automatic grouping
   - **Drag a file card** into any folder to move it; alternatively use the folder button on the card to pick a destination from a menu
   - Every change is saved to `layout.json` in the root of `layoutOwner` / `layoutRepo` (rapid changes are merged into one commit). The banner shows Saving… / Saved / Save failed with a Retry button
3. Click **Done** to leave; visitors see the same organization after refreshing.

Notes:

- The token is stored only in your own browser (localStorage) and is never published with the page. Revoke it on GitHub whenever you like; avoid leaving it on shared computers.
- Visitors are read-only and need no token — they only see the organized result.
- Files you never dragged (including same-named files in future releases) still follow the `folders` rules in `config.js`; files you moved always stay where you put them, even if they match a rule.
- Placement is recorded by file name, so same-named files across versions (for example `sha1sums.txt` in every build) share one placement.
- To get back to pure rule-based grouping, delete `layout.json` from `layoutOwner` / `layoutRepo` (or restore an older version of it).
- `layout.json` shape: `folders` (`id` / `name` / `desc` / `rule`) and `placement` (file name → folder id; `__other__` means Other files). `rule` keeps the original `config.js` rule name for that folder, so renaming a folder does not break rule-based grouping.

## Configuration (`config.js`)

| Field | Description |
| --- | --- |
| `owner` / `repo` | Data source repository whose Releases are listed (currently `freebasic/fbc`) |
| `layoutOwner` / `layoutRepo` | Optional. Repository where manage mode saves `layout.json` (currently `fxl447098457/fbGithubPages`); defaults to `owner` / `repo` |
| `release` | `'latest'` = newest stable release; or pin a specific tag such as `'1.10.1'` |
| `token` | Optional. Unauthenticated API calls are limited to 60 per hour; a token raises it to 5000. **It will be visible in the page source**, so it is usually unnecessary for a public repository. |
| `exclude` | Optional. Regex (case-insensitive) of file names to hide; empty = show everything (currently empty) |
| `showSourceCode` | Whether to also show GitHub's auto-generated `Source code (zip / tar.gz)` archives (currently `true`) |
| `title` / `brand` / `subtitle` | Browser & page title / short top-bar title; `subtitle` is optional and hidden by default |
| `showDownloadCount` | Whether to show the cumulative download count reported by GitHub |
| `folders` | Folder grouping rules; matched in array order, first match wins |
| `uncategorized` | Files matching no rule go here (shown last) |
| `files` | Per-file description, or manually assign a folder |

> If `owner` / `repo` are left empty, the page runs in **demo mode** with built-in sample data so you can preview the layout.

### Folder grouping

Each folder accepts three kinds of matching, freely combinable:

```js
folders: [
  { name: 'Installers', desc: 'Apps you can run or install directly', match: '\\.(exe|msi|dmg|pkg|apk)$' },
  { name: 'Special', files: ['my-tool-portable.zip'] }   // exact file names
]
```

- `match`: a regex string tested against the full file name (case-insensitive)
- `files`: an array of exact file names
- A folder with neither `match` nor `files` never collects files automatically, but can still be targeted by `folder` in the `files` config

### File descriptions / manual folder

The key is the full file name in the Release:

```js
files: {
  'sha1sums.txt': 'SHA-1 checksums for this build',                       // shorthand: description only
  'FreeBASIC-1.10.1-win64.zip': { desc: 'Windows 64-bit build', folder: 'Installers' }
}
```

Files without a description simply show size, last-updated date and download count.

## Local preview & debugging

```bash
# either one
python -m http.server 8080
# or just open index.html in a browser (file:// works too)
```

URL parameters can temporarily override the configuration without editing `config.js`:

```
index.html?repo=octocat/Hello-World&tag=v1.0
index.html?layout=fxl447098457/fbGithubPages
```

- `repo=owner/name`: override the data source repository
- `layout=owner/name`: override the repository that stores `layout.json` in manage mode
- `tag=...`: default version tag to show

## Deployment notes

- The data source repository must be **public** (Releases of private repositories are not readable anonymously)
- Releases must be published (drafts never appear in the API results)
- If a freshly published file does not show up, refresh once — the GitHub API caches briefly
- The page calls `https://api.github.com/repos/{owner}/{repo}/releases`; each visitor uses their own 60 requests/hour anonymous quota, which is plenty for normal traffic
- The default GitHub Pages URL is free; to bind a custom domain, set it under Settings → Pages → Custom domain. All paths in the code are relative, so nothing needs to change

## Project structure

```
.
├── index.html        # Page markup + inline SVG icon sprite (UI copy is English)
├── config.js         # Data source, copy, folder rules, exclude rule, file descriptions
├── layout.json       # Optional: created on first change in manage mode; stores folders and placement
├── assets/
│   ├── style.css     # Styles (light / dark themes)
│   └── app.js        # Data loading, filtering, grouping, search, sorting, rendering, manage mode
├── README.md         # Chinese README
└── README.en.md      # English README (this file)
```
