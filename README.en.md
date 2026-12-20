# Downloads · GitHub Pages File Manager

[简体中文](README.md) · **English**

A zero-build static download page that reads the attachments (assets) of your GitHub repository's **Releases**, groups them into folders by rule, and shows each file's type icon, name, description, size, last-updated date and download count — click any file to download it directly.

**Live site:** https://fxl447098457.github.io/fbGithubPages/

## Features

- Zero build, zero dependencies: plain HTML / CSS / JS, works as soon as it is pushed to GitHub Pages
- Always in sync: publish a Release and upload assets, and they appear on the page automatically — no redeploy needed
- Grouping by type, search (`/` or `Ctrl / ⌘ + K`), sorting, collapsible folders, release switching
- Manage mode: the repository owner unlocks with a GitHub token to create / rename / delete folders and drag files between them; changes are saved to `layout.json`
- Light / dark theme (follows the system by default, switchable manually)
- Responsive layout for mobile
- Clear states for an empty repository, load errors and empty search results

## Adding / updating files

1. Open [New release](https://github.com/fxl447098457/fbGithubPages/releases/new), enter a tag, upload your assets and publish.
2. Refresh the page after a moment — new files show up in their groups automatically (the GitHub API caches for about a minute).
3. To add a description or force a file into a specific folder, list its full file name under `files` in `config.js`.

> Files are categorized by extension: installers → Installers, archives → Archives, documents → Documents, images → Images, everything else → Other files. You can adjust the rules in `folders` inside `config.js`.

## Manage mode (repository owner)

There is a **Manage** button in the top bar. The repository owner (or a collaborator with write access) can use it to organize how files are grouped:

1. Click **Manage** and paste a GitHub **fine-grained token**:
   - Open [Fine-grained tokens](https://github.com/settings/personal-access-tokens/new) to create one
   - Under Repository access pick only this repository, and set **Contents** permission to **Read and write**
2. Once unlocked you are in manage mode (a "Manage mode" banner appears at the top):
   - **New folder**: create a folder with a name and an optional description
   - The ✎ / 🗑 buttons on each folder: rename (description included) or delete it; files inside fall back to automatic grouping
   - **Drag a file card** into any folder to move it; alternatively use the folder button on the card to pick a destination from a menu
   - Every change is saved to `layout.json` in the repository root (rapid changes are merged into one commit). The banner shows Saving… / Saved / Save failed with a Retry button
3. Click **Done** to leave; visitors see the same organization after refreshing.

Notes:

- The token is stored only in your own browser (localStorage) and is never published with the page. Revoke it on GitHub whenever you like; avoid leaving it on shared computers.
- Visitors are read-only and need no token — they only see the organized result.
- Files you never dragged (including assets from future releases) still follow the `folders` rules in `config.js`; files you moved always stay where you put them, even if they match a rule.
- To get back to pure rule-based grouping, delete `layout.json` from the repository (or restore an older version of it).
- `layout.json` shape: `folders` (`id` / `name` / `desc` / `rule`) and `placement` (file name → folder id; `__other__` means Other files). `rule` keeps the original `config.js` rule name for that folder, so renaming a folder does not break rule-based grouping.

## Configuration (`config.js`)

| Field | Description |
| --- | --- |
| `owner` / `repo` | GitHub user name (or organization) + repository name |
| `release` | `'latest'` = newest stable release; or pin a specific tag such as `'v1.2.0'` |
| `token` | Optional. Unauthenticated API calls are limited to 60 per hour; a token raises it to 5000. **It will be visible in the page source**, so it is usually unnecessary for a public repository. |
| `title` / `subtitle` | Page title and subtitle (shown in the browser tab and page header) |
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
  'app-1.2.0-win64.exe': 'Windows 64-bit installer (recommended)',  // shorthand: description only
  'app-1.2.0-macos.dmg': { desc: 'macOS disk image', folder: 'Installers' }
}
```

Files without a description simply show size, last-updated date and download count.

## Local preview & debugging

```bash
# either one
python -m http.server 8080
# or just open index.html in a browser (file:// works too)
```

You can temporarily point the page at another repository via URL parameters, without editing `config.js`:

```
index.html?repo=octocat/Hello-World&tag=v1.0
```

## Deployment notes

- The repository must be **public** (Releases of private repositories are not readable anonymously)
- Releases must be published (drafts never appear in the API results)
- If freshly uploaded assets do not show up, refresh once — the GitHub API caches briefly
- The page calls `https://api.github.com/repos/{owner}/{repo}/releases`; each visitor uses their own 60 requests/hour anonymous quota, which is plenty for normal traffic
- The default GitHub Pages URL is free; to bind a custom domain, set it under Settings → Pages → Custom domain. All paths in the code are relative, so nothing needs to change

## Project structure

```
.
├── index.html        # Page markup + inline SVG icon sprite (UI copy is English)
├── config.js         # Repository, copy, folder rules, file descriptions
├── layout.json       # Optional: created on first change in manage mode; stores folders and placement
├── assets/
│   ├── style.css     # Styles (light / dark themes)
│   └── app.js        # Data loading, grouping, search, sorting, rendering
├── README.md         # Chinese README
└── README.en.md      # English README (this file)
```
