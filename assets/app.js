/* ============================================================
   资源下载 · 页面逻辑
   读取 config.js 的仓库配置 → 请求 GitHub Releases API
   → 按规则 / layout.json 分组 → 渲染文件卡片（点击即下载）
   管理员可用 GitHub token 解锁管理模式：新建 / 重命名 / 删除文件夹，
   拖放文件归类，改动保存到仓库根目录的 layout.json
   ============================================================ */

(function () {
  'use strict';

  /* ---------- 配置 ---------- */

  const DEFAULTS = {
    owner: '',
    repo: '',
    layoutOwner: '',
    layoutRepo: '',
    release: 'latest',
    token: '',
    title: 'Index of FreeBasic official builds.',
    brand: '',
    folders: [],
    showSourceCode: true,
    uncategorized: { name: 'Other files', desc: '' },
    files: {},
    showDownloadCount: true,
    demo: false
  };

  const CFG = Object.assign({}, DEFAULTS, window.FM_CONFIG || {});
  CFG.exclude = CFG.exclude || '';

  // 支持 URL 临时覆盖（方便本地调试）：
  //   ?repo=owner/name   数据源仓库
  //   ?layout=owner/name 管理模式保存 layout.json 的仓库
  //   ?tag=1.10.1        默认展示的版本标签
  try {
    const sp = new URLSearchParams(location.search);
    const rp = sp.get('repo');
    if (rp && rp.indexOf('/') !== -1) {
      const i = rp.indexOf('/');
      CFG.owner = rp.slice(0, i).trim();
      CFG.repo = rp.slice(i + 1).trim();
      CFG.demo = false;
    }
    const lp = sp.get('layout');
    if (lp && lp.indexOf('/') !== -1) {
      const j = lp.indexOf('/');
      CFG.layoutOwner = lp.slice(0, j).trim();
      CFG.layoutRepo = lp.slice(j + 1).trim();
    }
    const tg = sp.get('tag');
    if (tg) CFG.release = tg;
  } catch (e) { /* 忽略 URL 解析问题 */ }

  const OTHER_ID = '__other__';
  const TOKEN_KEY = 'fm-gh-token';
  const LAYOUT_FILE = 'layout.json';

  // 不展示的文件（config.js 的 exclude 正则，不区分大小写）
  const EXCLUDE_RE = (function () {
    if (!CFG.exclude) return null;
    try { return new RegExp(String(CFG.exclude), 'i'); } catch (e) { return null; }
  })();

  function isExcludedFile(name) {
    return !!(EXCLUDE_RE && EXCLUDE_RE.test(name));
  }

  /* ---------- 状态 ---------- */

  const state = {
    releases: [],
    activeTag: '',
    query: '',
    sort: 'name-asc',
    collapsed: new Set(),
    loading: true,
    error: null,
    noReleases: false,
    usingDemo: false,
    // 布局（文件夹 + 文件归属）
    hasLayout: false,
    layout: { version: 1, folders: [], placement: {} },
    layoutSha: null,
    // 管理
    manage: false,
    authBusy: false,
    auth: { token: '', login: '' },
    save: { status: 'idle', error: null, savedAt: 0, timer: null, inFlight: false, dirty: false }
  };

  try {
    const savedToken = localStorage.getItem(TOKEN_KEY);
    if (savedToken) state.auth.token = savedToken;
  } catch (e) { /* 忽略 */ }

  /* ---------- DOM ---------- */

  const els = {
    brandTitle: document.getElementById('brand-title'),
    title: document.getElementById('page-title'),
    meta: document.getElementById('meta-row'),
    toolbar: document.getElementById('toolbar'),
    banner: document.getElementById('banner'),
    content: document.getElementById('content'),
    search: document.getElementById('search-input'),
    searchClear: document.getElementById('search-clear'),
    searchKbd: document.getElementById('search-kbd'),
    sort: document.getElementById('sort-select'),
    releaseWrap: document.getElementById('release-wrap'),
    releaseSelect: document.getElementById('release-select'),
    themeToggle: document.getElementById('theme-toggle'),
    toast: document.getElementById('toast'),
    manageBtn: document.getElementById('manage-btn'),
    manageBtnLabel: document.getElementById('manage-btn-label'),
    newFolderBtn: document.getElementById('new-folder-btn'),
    dialog: document.getElementById('dialog'),
    dialogForm: document.getElementById('dialog-form'),
    dlgTitle: document.getElementById('dlg-title'),
    dlgBody: document.getElementById('dialog-body'),
    dlgError: document.getElementById('dialog-error'),
    dlgCancel: document.getElementById('dialog-cancel'),
    dlgConfirm: document.getElementById('dialog-confirm'),
    dlgClose: document.getElementById('dialog-close')
  };

  /* ---------- 工具函数 ---------- */

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function safeUrl(url) {
    return /^https?:\/\//i.test(url || '') ? url : '#';
  }

  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function formatDate(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function fullTime(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return formatDate(iso) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function formatSize(bytes) {
    if (typeof bytes !== 'number' || !isFinite(bytes) || bytes < 0) return '—';
    if (bytes < 1024) return bytes + ' B';
    const units = ['KB', 'MB', 'GB', 'TB'];
    let value = bytes;
    let i = -1;
    do {
      value /= 1024;
      i++;
    } while (value >= 1024 && i < units.length - 1);
    const text = value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2);
    return text + ' ' + units[i];
  }

  function formatNumber(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '';
    return n.toLocaleString('en-US');
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      els.toast.classList.remove('show');
    }, 2600);
  }

  function b64Encode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  /* ---------- 文件类型 → 图标 / 配色 ---------- */

  const EXT_KINDS = {
    archive: ['zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'lz4'],
    package: ['exe', 'msi', 'msix', 'dmg', 'pkg', 'apk', 'ipa', 'deb', 'rpm', 'appimage', 'flatpak', 'appx', 'msixbundle'],
    doc: ['pdf', 'md', 'txt', 'rtf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'epub', 'odt', 'ods', 'odp', 'chm'],
    image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'tif', 'tiff', 'avif', 'heic', 'psd', 'ai', 'fig', 'sketch'],
    media: ['mp4', 'mkv', 'mov', 'avi', 'webm', 'flv', 'wmv', 'm4v', 'mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'opus', 'srt'],
    code: ['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'rs', 'c', 'h', 'cpp', 'hpp', 'cc', 'cs', 'java', 'kt', 'go', 'rb', 'php', 'swift', 'html', 'htm', 'css', 'scss', 'less', 'json', 'xml', 'yml', 'yaml', 'toml', 'sh', 'bash', 'bat', 'ps1', 'cmd', 'sql', 'vue', 'svelte', 'lua', 'dart'],
    disc: ['iso', 'img', 'bin', 'vhd', 'vmdk', 'nrg']
  };

  const KIND_LOOKUP = (function () {
    const map = {};
    Object.keys(EXT_KINDS).forEach(function (kind) {
      EXT_KINDS[kind].forEach(function (ext) { map[ext] = kind; });
    });
    return map;
  })();

  function fileKind(name) {
    const lower = String(name || '').toLowerCase();
    const dot = lower.lastIndexOf('.');
    if (dot === -1) return 'file';
    return KIND_LOOKUP[lower.slice(dot + 1)] || 'file';
  }

  /* ---------- 数据归一化 ---------- */

  function encodeTagPath(tag) {
    return String(tag).split('/').map(encodeURIComponent).join('/');
  }

  // GitHub 为每个 Release 自动生成的源码归档（不在 assets 里）：用 github.com/archive 直链
  function sourceArchiveAssets(raw, tag, publishedAt) {
    if (!CFG.showSourceCode) return [];
    if (!raw.zipball_url && !raw.tarball_url) return []; // 演示数据等非真实接口数据不加
    if (!tag) return [];
    const base = 'https://github.com/' + encodeURIComponent(CFG.owner) + '/' + encodeURIComponent(CFG.repo) +
      '/archive/refs/tags/' + encodeTagPath(tag);
    return [
      { name: 'Source code (zip)', size: null, updatedAt: publishedAt, url: base + '.zip', desc: '', downloads: null, kind: 'archive' },
      { name: 'Source code (tar.gz)', size: null, updatedAt: publishedAt, url: base + '.tar.gz', desc: '', downloads: null, kind: 'archive' }
    ];
  }

  function normalizeRelease(raw) {
    const rawAssets = Array.isArray(raw.assets) ? raw.assets : [];
    const publishedAt = raw.publishedAt || raw.published_at || raw.created_at || '';
    const tag = raw.tag || raw.tag_name || '';

    const assets = rawAssets.map(function (a) {
      return {
        name: a.name || '',
        size: typeof a.size === 'number' ? a.size : null,
        updatedAt: a.updatedAt || a.updated_at || a.created_at || publishedAt,
        // 浏览器可直接下载的地址优先（a.url 是 API 端点，匿名打开只会返回 JSON）
        url: a.browser_download_url || a.url || '',
        desc: a.desc || '',
        downloads: typeof a.downloads === 'number' ? a.downloads : (typeof a.download_count === 'number' ? a.download_count : null)
      };
    }).filter(function (a) { return !!a.name && !isExcludedFile(a.name); });

    sourceArchiveAssets(raw, tag, publishedAt).forEach(function (a) {
      if (!assets.some(function (x) { return x.name === a.name; })) assets.push(a);
    });

    return {
      tag: tag,
      name: raw.name || raw.tag_name || '',
      publishedAt: publishedAt,
      htmlUrl: raw.htmlUrl || raw.html_url || '',
      prerelease: !!raw.prerelease,
      assets: assets
    };
  }

  function pickDefaultTag(list) {
    if (CFG.release && CFG.release !== 'latest') {
      const wanted = list.find(function (r) { return r.tag === CFG.release; });
      if (wanted) return wanted.tag;
    }
    const stable = list.find(function (r) { return !r.prerelease; });
    return (stable || list[0] || {}).tag || '';
  }

  function getActiveRelease() {
    if (!state.releases.length) return null;
    return state.releases.find(function (r) { return r.tag === state.activeTag; }) || state.releases[0];
  }

  /* ---------- 演示数据 ---------- */

  function buildDemoRelease() {
    const now = Date.now();
    const DAY = 86400000;
    function mk(name, size, daysAgo, downloads, desc) {
      return {
        name: name,
        size: size,
        updatedAt: new Date(now - daysAgo * DAY).toISOString(),
        url: '#',
        desc: desc || '',
        downloads: downloads
      };
    }
    return {
      tag: 'v2.4.1',
      name: 'v2.4.1',
      publishedAt: new Date(now - 3 * DAY).toISOString(),
      htmlUrl: 'https://github.com/',
      prerelease: false,
      assets: [
        mk('Aurora-2.4.1-win64-Setup.exe', 52934656, 3, 1284, 'Windows 64-bit installer (recommended)'),
        mk('Aurora-2.4.1-win64.msi', 54001664, 3, 642, 'MSI package for managed deployments'),
        mk('Aurora-2.4.1-macos-arm64.dmg', 71303168, 3, 903, 'macOS disk image, Apple Silicon'),
        mk('Aurora-2.4.1-linux-x86_64.AppImage', 63438848, 4, 377, 'Single-file Linux executable, no install needed'),
        mk('Aurora-2.4.1-portable-win64.zip', 49545216, 3, 512, 'Portable Windows build, unzip and run'),
        mk('Aurora-2.4.1-linux-x64.tar.gz', 50331648, 4, 208, 'Linux tarball build'),
        mk('Aurora-2.4.1-docs.zip', 8912896, 3, 96, 'Documentation bundle'),
        mk('User-Guide.pdf', 4194304, 5, 431, 'Complete user guide and FAQ'),
        mk('CHANGELOG.md', 18432, 3, 55, 'What changed in v2.4.1'),
        mk('Aurora-2.4.1-checksums.txt', 1536, 3, 88, 'SHA-256 checksums to verify your download'),
        mk('aurora-banner.png', 286720, 6, 41, 'Banner and documentation images'),
        mk('licenses.zip', 645120, 10, 27, 'Third-party open source licenses')
      ]
    };
  }

  /* ---------- 排序 ---------- */

  const COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

  const SORTERS = {
    'name-asc': function (a, b) { return COLLATOR.compare(a.name, b.name); },
    'name-desc': function (a, b) { return COLLATOR.compare(b.name, a.name); },
    'size-desc': function (a, b) { return (b.size - a.size) || COLLATOR.compare(a.name, b.name); },
    'size-asc': function (a, b) { return (a.size - b.size) || COLLATOR.compare(a.name, b.name); },
    'time-desc': function (a, b) { return (new Date(b.updatedAt) - new Date(a.updatedAt)) || COLLATOR.compare(a.name, b.name); }
  };

  /* ---------- 布局模型 ----------
     layout.json:
     {
       "version": 1,
       "folders": [{ "id": "cfg-0", "name": "Installers", "desc": "...", "rule": "Installers" }],
       "placement": { "file.exe": "cfg-0", "other.bin": "__other__" }
     }
     - id：文件夹稳定标识，重命名不影响 placement
     - rule：对应 config.js folders 里的原始名字，用于把「按扩展名规则」归类的新文件映射到（可能已改名的）文件夹
     - placement：文件 → 文件夹 id 或 __other__，优先级最高
     没有 layout.json 时，直接按 config.js 的 folders 规则动态分组（只读展示，与管理模式初始化后的结果一致）
  */

  function configFolders() {
    const list = Array.isArray(CFG.folders) ? CFG.folders : [];
    const out = [];
    list.forEach(function (f, i) {
      if (!f || !f.name) return;
      out.push({ id: 'cfg-' + i, name: f.name, desc: f.desc || '', rule: f.name });
    });
    return out;
  }

  function uncConfig() {
    const raw = CFG.uncategorized || {};
    return { name: raw.name || 'Other files', desc: raw.desc || '' };
  }

  function effectiveFolders() {
    return state.hasLayout ? state.layout.folders : configFolders();
  }

  function compiledRules() {
    const list = Array.isArray(CFG.folders) ? CFG.folders : [];
    return list.map(function (f) {
      if (!f || !f.name) return null;
      let re = null;
      if (f.match) {
        try { re = new RegExp(f.match, 'i'); } catch (e) { re = null; }
      }
      return { name: f.name, re: re, files: Array.isArray(f.files) ? f.files : null };
    }).filter(Boolean);
  }

  // 进入管理或第一次修改前，用当前生效的文件夹生成可编辑的 layout 副本
  function opEnsureLayout() {
    if (state.hasLayout) return;
    state.hasLayout = true;
    state.layout = { version: 1, folders: configFolders(), placement: {} };
  }

  function normalizeLayout(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const folders = [];
    const seen = new Set();
    (Array.isArray(raw.folders) ? raw.folders : []).forEach(function (f, i) {
      if (!f || typeof f.name !== 'string' || !f.name.trim()) return;
      let id = (typeof f.id === 'string' && f.id) ? f.id : 'f-' + i;
      if (seen.has(id)) id = id + '-' + i;
      seen.add(id);
      folders.push({
        id: id,
        name: f.name,
        desc: typeof f.desc === 'string' ? f.desc : '',
        rule: (typeof f.rule === 'string' && f.rule) ? f.rule : null
      });
    });
    const placement = {};
    if (raw.placement && typeof raw.placement === 'object') {
      Object.keys(raw.placement).forEach(function (k) {
        if (k && typeof raw.placement[k] === 'string' && raw.placement[k]) placement[k] = raw.placement[k];
      });
    }
    return { version: 1, folders: folders, placement: placement };
  }

  // config.js 里新增、但 layout.json 里还没有的规则文件夹，自动补进列表
  function mergeConfigFolders(layout) {
    const known = new Set();
    layout.folders.forEach(function (f) {
      known.add(f.name);
      if (f.rule) known.add(f.rule);
    });
    (Array.isArray(CFG.folders) ? CFG.folders : []).forEach(function (f, i) {
      if (!f || !f.name || known.has(f.name)) return;
      layout.folders.push({ id: 'rule-' + i, name: f.name, desc: f.desc || '', rule: f.name });
      known.add(f.name);
    });
    return layout;
  }

  async function fetchLayout() {
    state.hasLayout = false;
    state.layout = { version: 1, folders: [], placement: {} };
    state.layoutSha = null;
    if (state.usingDemo || !layoutOwnerName() || !layoutRepoName()) return;
    try {
      const url = 'https://raw.githubusercontent.com/' +
        encodeURIComponent(layoutOwnerName()) + '/' + encodeURIComponent(layoutRepoName()) +
        '/HEAD/' + LAYOUT_FILE + '?t=' + Date.now();
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return;
      const raw = await res.json();
      const layout = normalizeLayout(raw);
      if (!layout) return;
      state.layout = mergeConfigFolders(layout);
      state.hasLayout = true;
    } catch (e) { /* 没有或读取失败：回退到 config.js 规则 */ }
  }

  // 决定一个文件属于哪个文件夹：placement > config.files.folder > config 规则 > 其他文件
  function resolveFolderId(asset, folders, rules) {
    if (state.hasLayout) {
      const pv = state.layout.placement[asset.name];
      if (pv === OTHER_ID) return OTHER_ID;
      if (pv && folders.some(function (f) { return f.id === pv; })) return pv;
    }

    const raw = (CFG.files || {})[asset.name];
    const ov = typeof raw === 'string' ? { desc: raw } : (raw || {});
    if (ov.folder) {
      const hit = folders.find(function (f) { return f.name === ov.folder; }) ||
        folders.find(function (f) { return f.rule === ov.folder; });
      if (hit) return hit.id;
    }

    for (let i = 0; i < rules.length; i++) {
      const r = rules[i];
      const matched = (r.files && r.files.indexOf(asset.name) !== -1) || (r.re && r.re.test(asset.name));
      if (!matched) continue;
      const hit = folders.find(function (f) { return f.rule === r.name; }) ||
        folders.find(function (f) { return f.name === r.name; });
      if (hit) return hit.id;
    }
    return OTHER_ID;
  }

  function groupAssets(release, query, keepEmpty) {
    const q = query || '';
    const folders = effectiveFolders();
    const rules = compiledRules();
    const filesCfg = CFG.files || {};
    const unc = uncConfig();

    const groups = new Map();
    const order = [];
    folders.forEach(function (f) {
      groups.set(f.id, { id: f.id, name: f.name, desc: f.desc || '', files: [], isOther: false });
      order.push(f.id);
    });

    release.assets.forEach(function (asset) {
      const fid = resolveFolderId(asset, folders, rules);
      const raw = filesCfg[asset.name];
      const ov = typeof raw === 'string' ? { desc: raw } : (raw || {});
      const desc = ov.desc != null ? String(ov.desc) : (asset.desc || '');
      const targetName = fid === OTHER_ID ? unc.name : (groups.get(fid) ? groups.get(fid).name : '');

      if (q) {
        const hay = (asset.name + ' ' + desc + ' ' + targetName).toLowerCase();
        if (hay.indexOf(q) === -1) return;
      }

      let group = groups.get(fid);
      if (!group) {
        group = {
          id: fid,
          name: fid === OTHER_ID ? unc.name : fid,
          desc: fid === OTHER_ID ? unc.desc : '',
          files: [],
          isOther: fid === OTHER_ID
        };
        groups.set(fid, group);
        order.push(fid);
      }
      group.files.push({
        name: asset.name,
        size: asset.size,
        updatedAt: asset.updatedAt,
        url: asset.url,
        downloads: asset.downloads,
        desc: desc,
        kind: asset.kind || fileKind(asset.name)
      });
    });

    const sorter = SORTERS[state.sort] || SORTERS['name-asc'];
    const out = [];
    let otherGroup = null;
    order.forEach(function (id) {
      const group = groups.get(id);
      const isOther = id === OTHER_ID;
      // 只读模式下隐藏空文件夹；管理模式下保留空文件夹作为拖放目标（搜索时除外）
      if (!group.files.length && !(keepEmpty && !q && !isOther)) return;
      group.files.sort(sorter);
      if (isOther) { otherGroup = group; return; }
      out.push(group);
    });
    if (otherGroup && otherGroup.files.length) out.push(otherGroup);
    return out;
  }

  // 在当前版本里定位某文件（用于移动对话框 / 拖放）
  function locateFile(fileName) {
    const rel = getActiveRelease();
    if (!rel) return null;
    const asset = rel.assets.find(function (a) { return a.name === fileName; });
    if (!asset) return null;
    return { asset: asset, folderId: resolveFolderId(asset, effectiveFolders(), compiledRules()) };
  }

  /* ---------- 渲染 ---------- */

  function renderAll() {
    renderBanner();
    renderManageUI();
    els.toolbar.hidden = state.loading || !!state.error || state.noReleases;
    renderMeta();
    renderVersionSelect();

    if (state.loading) {
      els.content.innerHTML = skeletonHTML();
      return;
    }
    if (state.error) {
      els.content.innerHTML = '';
      return;
    }
    if (state.noReleases) {
      els.content.innerHTML = repoEmptyHTML();
      return;
    }

    const rel = getActiveRelease();
    if (!rel || !rel.assets.length) {
      els.content.innerHTML = emptyStateHTML('No downloadable files in this build', 'Newly published files will show up here automatically.', 'folder');
      return;
    }
    renderContent();
    updateSearchUI();
  }

  function renderManageUI() {
    const available = !state.loading && !state.error && !state.usingDemo && !state.noReleases;
    els.manageBtn.hidden = !available;
    els.manageBtn.classList.toggle('is-active', state.manage);
    els.manageBtnLabel.textContent = state.manage ? 'Done' : 'Manage';
    els.manageBtn.title = state.manage ? 'Exit manage mode' : 'Manage folders and files';
    els.manageBtn.setAttribute('aria-pressed', String(state.manage));
    els.newFolderBtn.hidden = !state.manage;
  }

  function renderContent() {
    const rel = getActiveRelease();
    if (!rel || !rel.assets.length) return;
    els.content.innerHTML = renderFolders(rel);
  }

  function renderMeta() {
    const rel = getActiveRelease();
    if (!rel) {
      els.meta.hidden = true;
      els.meta.innerHTML = '';
      return;
    }
    const totalSize = rel.assets.reduce(function (sum, a) { return sum + (a.size || 0); }, 0);
    const chips = [];
    chips.push(
      '<span class="chip chip-tag"><span class="dot' + (rel.prerelease ? ' dot-pre' : '') + '"></span>' +
      esc(rel.tag || rel.name || 'Untitled build') + '</span>'
    );
    if (rel.publishedAt) {
      chips.push('<span class="chip" title="Published: ' + esc(fullTime(rel.publishedAt)) + '">Published ' +
        esc(formatDate(rel.publishedAt)) + '</span>');
    }
    chips.push('<span class="chip">' + rel.assets.length + (rel.assets.length === 1 ? ' file' : ' files') + '</span>');
    chips.push('<span class="chip">' + esc(formatSize(totalSize)) + ' total</span>');
    els.meta.innerHTML = chips.join('');
    els.meta.hidden = false;
  }

  function renderVersionSelect() {
    if (state.releases.length <= 1) {
      els.releaseWrap.hidden = true;
      return;
    }
    els.releaseWrap.hidden = false;
    els.releaseSelect.innerHTML = state.releases.map(function (r) {
      return '<option value="' + esc(r.tag) + '">' + esc(r.tag) + (r.prerelease ? ' · Pre-release' : '') + '</option>';
    }).join('');
    els.releaseSelect.value = state.activeTag;
  }

  function renderBanner() {
    const b = els.banner;
    if (state.loading) {
      b.hidden = true;
      b.innerHTML = '';
      b.className = 'banner';
      return;
    }
    if (state.error) {
      b.hidden = false;
      b.className = 'banner banner-danger';
      b.innerHTML =
        '<svg class="icon" aria-hidden="true"><use href="#i-alert"></use></svg>' +
        '<div class="banner-body"><strong>Failed to load</strong> · ' + esc(errorText(state.error)) + '</div>' +
        '<button type="button" class="btn-retry" data-action="retry">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-refresh"></use></svg>Retry</button>';
      return;
    }
    if (state.usingDemo) {
      b.hidden = false;
      b.className = 'banner banner-info';
      b.innerHTML =
        '<svg class="icon" aria-hidden="true"><use href="#i-info"></use></svg>' +
        '<div class="banner-body"><strong>Demo mode</strong> · Showing sample data. Open <code>config.js</code> and fill in ' +
        '<code>owner</code> and <code>repo</code> to load your real files.</div>';
      return;
    }
    if (state.manage) {
      b.hidden = false;
      const s = state.save;
      let tail = '';
      if (s.status === 'saving') {
        tail = '<span class="save-state is-saving"><span class="save-dot"></span>Saving…</span>';
      } else if (s.status === 'error') {
        tail = '<span class="save-state is-error" title="' + esc(s.error || '') + '">Save failed</span>' +
          '<button type="button" class="btn-retry" data-action="retry-save">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-refresh"></use></svg>Retry</button>';
      } else if (s.status === 'saved' || s.savedAt) {
        const t = s.savedAt ? fullTime(new Date(s.savedAt).toISOString()) : '';
        tail = '<span class="save-state is-saved" title="Saved at ' + esc(t) + '">' +
          '<svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg>Saved</span>';
      }
      b.className = 'banner banner-manage' + (s.status === 'error' ? ' is-save-error' : '');
      b.innerHTML =
        '<svg class="icon" aria-hidden="true"><use href="#i-pencil"></use></svg>' +
        '<div class="banner-body"><strong>Manage mode</strong> · Drag files into a folder, rename or add folders. Changes are saved to <code>' + LAYOUT_FILE + '</code> in your repository.</div>' + tail;
      return;
    }
    b.hidden = true;
    b.innerHTML = '';
    b.className = 'banner';
  }

  function errorText(code) {
    switch (code) {
      case 'NOT_FOUND':
        return 'Could not find the repository (404). Check owner and repo in config.js, and make sure the repository is public.';
      case 'RATE_LIMIT':
        return 'Request limit reached. Wait a moment and refresh, or set a token in config.js to raise the limit.';
      case 'TIMEOUT':
        return 'The request timed out. Check your network connection and try again.';
      default:
        return 'Could not load the file index (' + code + '). Check your connection and try again.';
    }
  }

  function renderFolders(release) {
    const q = state.query.trim().toLowerCase();
    const filtering = q.length > 0;
    const groups = groupAssets(release, q, state.manage);

    if (!groups.length) {
      if (filtering) {
        return emptyStateHTML('No matching files', 'Try another keyword, or clear the search to see all files.', 'search', true);
      }
      return emptyStateHTML('No downloadable files in this build', 'Newly published files will show up here automatically.', 'folder');
    }

    return groups.map(function (group) {
      const collapsed = !filtering && state.collapsed.has(group.id);
      const editable = state.manage && !group.isOther;
      return '' +
        '<section class="folder' + (collapsed ? ' collapsed' : '') + '" data-folder-id="' + esc(group.id) + '">' +
          '<div class="folder-head">' +
            '<button type="button" class="folder-toggle" aria-expanded="' + String(!collapsed) + '">' +
              '<span class="folder-icon"><svg class="icon" aria-hidden="true"><use href="#i-folder"></use></svg></span>' +
              '<span class="folder-title">' +
                '<span class="folder-title-row">' +
                  '<span class="folder-name">' + esc(group.name) + '</span>' +
                  '<span class="count">' + group.files.length + '</span>' +
                '</span>' +
                (group.desc ? '<span class="folder-desc">' + esc(group.desc) + '</span>' : '') +
              '</span>' +
              '<svg class="icon chevron" aria-hidden="true"><use href="#i-chevron"></use></svg>' +
            '</button>' +
            (editable ?
              '<div class="folder-actions">' +
                '<button type="button" class="icon-btn" data-action="rename-folder" data-id="' + esc(group.id) + '" title="Rename folder" aria-label="Rename folder ' + esc(group.name) + '">' +
                  '<svg class="icon" aria-hidden="true"><use href="#i-pencil"></use></svg></button>' +
                '<button type="button" class="icon-btn is-danger" data-action="delete-folder" data-id="' + esc(group.id) + '" title="Delete folder" aria-label="Delete folder ' + esc(group.name) + '">' +
                  '<svg class="icon" aria-hidden="true"><use href="#i-trash"></use></svg></button>' +
              '</div>' : '') +
          '</div>' +
          '<div class="file-grid">' +
            (group.files.length
              ? group.files.map(function (file) { return fileCardHTML(file, group); }).join('')
              : '<div class="folder-empty">Empty folder — drag files here</div>') +
          '</div>' +
        '</section>';
    }).join('');
  }

  function fileCardHTML(file, group) {
    const meta = [];
    const sizeText = formatSize(file.size);
    if (sizeText !== '—') meta.push('<span>' + esc(sizeText) + '</span>');
    if (file.updatedAt) {
      if (meta.length) meta.push('<span class="sep">·</span>');
      meta.push('<span title="Last updated: ' + esc(fullTime(file.updatedAt)) + '">' +
        esc(formatDate(file.updatedAt)) + '</span>');
    }
    if (CFG.showDownloadCount && typeof file.downloads === 'number') {
      if (meta.length) meta.push('<span class="sep">·</span>');
      meta.push('<span class="dl-count" title="Total downloads">' +
        esc(formatNumber(file.downloads)) + (file.downloads === 1 ? ' download' : ' downloads') + '</span>');
    }

    const iconHtml = '<span class="file-icon kind-' + file.kind + '"><svg class="icon" aria-hidden="true"><use href="#i-' + file.kind + '"></use></svg></span>';
    const infoHtml = '<span class="file-info">' +
      '<span class="file-name">' + esc(file.name) + '</span>' +
      (file.desc ? '<span class="file-desc">' + esc(file.desc) + '</span>' : '') +
      '<span class="file-meta">' + meta.join('') + '</span>' +
    '</span>';

    // 管理模式：可拖拽的卡片 + 移动到…按钮
    if (state.manage) {
      return '' +
        '<div class="file-card is-manage" draggable="true" data-file="' + esc(file.name) + '" data-folder-id="' + esc(group.id) + '" title="Drag into another folder">' +
          iconHtml + infoHtml +
          '<button type="button" class="move-btn" data-action="move-file" data-file="' + esc(file.name) + '" title="Move to folder" aria-label="Move ' + esc(file.name) + ' to folder">' +
            '<svg class="icon" aria-hidden="true"><use href="#i-folder-move"></use></svg></button>' +
        '</div>';
    }

    const demo = state.usingDemo;
    const href = demo ? '#' : safeUrl(file.url);
    return '' +
      '<a class="file-card" href="' + esc(href) + '"' + (demo ? ' data-demo="1"' : '') + ' draggable="false"' +
        ' title="Download ' + esc(file.name) + '"' + (demo ? '' : ' rel="noopener"') + '>' +
        iconHtml + infoHtml +
        '<span class="dl" aria-hidden="true"><svg class="icon"><use href="#i-download"></use></svg></span>' +
      '</a>';
  }

  function emptyStateHTML(title, desc, icon, withClear) {
    return '' +
      '<div class="empty">' +
        '<div class="empty-icon"><svg class="icon" aria-hidden="true"><use href="#i-' + (icon || 'folder') + '"></use></svg></div>' +
        '<p class="empty-title">' + esc(title) + '</p>' +
        (desc ? '<p class="empty-desc">' + esc(desc) + '</p>' : '') +
        (withClear ? '<button type="button" class="btn-secondary" data-action="clear-search">Clear search</button>' : '') +
      '</div>';
  }

  function repoEmptyHTML() {
    return '' +
      '<div class="empty">' +
        '<div class="empty-icon"><svg class="icon" aria-hidden="true"><use href="#i-package"></use></svg></div>' +
        '<p class="empty-title">No builds available yet</p>' +
        '<p class="empty-desc">New builds will show up here automatically once they are published.</p>' +
      '</div>';
  }

  function skeletonHTML() {
    let cards = '';
    for (let i = 0; i < 6; i++) {
      cards += '<div class="sk-card"><div class="sk sk-icon"></div><div class="sk-lines">' +
        '<div class="sk sk-line w1"></div><div class="sk sk-line w2"></div></div></div>';
    }
    let folders = '';
    for (let i = 0; i < 2; i++) {
      folders += '<div class="sk-folder">' +
        '<div class="sk-head"><div class="sk sk-icon"></div><div class="sk sk-line"></div></div>' +
        '<div class="sk-grid">' + cards + '</div></div>';
    }
    return folders;
  }

  function updateSearchUI() {
    const hasValue = els.search.value.length > 0;
    els.searchClear.hidden = !hasValue;
    els.searchKbd.hidden = hasValue;
  }

  /* ---------- 保存 layout.json 到仓库 ---------- */

  function sourceRepoBase() {
    return 'https://api.github.com/repos/' + encodeURIComponent(CFG.owner) + '/' + encodeURIComponent(CFG.repo);
  }

  function layoutOwnerName() {
    return CFG.layoutOwner || CFG.owner || '';
  }

  function layoutRepoName() {
    return CFG.layoutRepo || CFG.repo || '';
  }

  // 管理模式读写的 layout.json 所在仓库（数据源可以是别人的仓库）
  function layoutRepoBase() {
    return 'https://api.github.com/repos/' + encodeURIComponent(layoutOwnerName()) + '/' + encodeURIComponent(layoutRepoName());
  }

  function authHeaders() {
    return { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + state.auth.token };
  }

  function scheduleSave() {
    state.save.status = 'saving';
    state.save.error = null;
    clearTimeout(state.save.timer);
    state.save.timer = setTimeout(function () {
      state.save.timer = null;
      saveLayout();
    }, 600);
    renderBanner();
  }

  async function putLayout(knownSha) {
    const api = layoutRepoBase() + '/contents/' + LAYOUT_FILE;
    const headers = authHeaders();
    let sha = knownSha;
    if (!sha) {
      const get = await fetch(api + '?ref=HEAD', { headers: headers, cache: 'no-store' });
      if (get.ok) {
        const j = await get.json();
        sha = (j && j.sha) || null;
      } else if (get.status !== 404) {
        throw new Error('HTTP ' + get.status);
      }
    }
    const payload = {
      message: 'chore: update layout',
      content: b64Encode(JSON.stringify(state.layout, null, 2) + '\n')
    };
    if (sha) payload.sha = sha;
    const put = await fetch(api, {
      method: 'PUT',
      headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
      body: JSON.stringify(payload)
    });
    if (!put.ok) {
      const msg = (put.status === 401 || put.status === 403)
        ? 'Permission denied (HTTP ' + put.status + ')'
        : 'HTTP ' + put.status;
      const err = new Error(msg);
      err.conflict = (put.status === 409 || put.status === 422);
      throw err;
    }
    const data = await put.json();
    state.layoutSha = (data && data.content && data.content.sha) || null;
  }

  async function saveLayout() {
    if (!state.auth.token) {
      state.save.status = 'error';
      state.save.error = 'Not signed in';
      renderBanner();
      return;
    }
    if (state.save.inFlight) {
      state.save.dirty = true;
      return;
    }
    state.save.inFlight = true;
    state.save.dirty = false;
    state.save.status = 'saving';
    state.save.error = null;
    renderBanner();

    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await putLayout(attempt === 0 ? state.layoutSha : null);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (err && err.conflict) {
          state.layoutSha = null;
          continue;
        }
        break;
      }
    }

    state.save.inFlight = false;
    if (lastErr) {
      state.save.status = 'error';
      state.save.error = (lastErr && lastErr.message) ? lastErr.message : 'Unknown error';
      renderBanner();
      if (!state.manage) showToast('Save failed: ' + state.save.error);
    } else {
      state.save.status = 'saved';
      state.save.savedAt = Date.now();
      state.save.error = null;
      renderBanner();
    }
    if (state.save.dirty) {
      state.save.dirty = false;
      scheduleSave();
    }
  }

  /* ---------- 管理操作 ---------- */

  function afterLayoutChange() {
    if (!state.manage) return;
    renderAll();
    scheduleSave();
  }

  function folderNameExists(name, exceptId) {
    const lower = name.toLowerCase();
    if (lower === uncConfig().name.toLowerCase()) return true;
    return effectiveFolders().some(function (f) {
      return f.id !== exceptId && f.name.toLowerCase() === lower;
    });
  }

  function createFolder(name, desc) {
    opEnsureLayout();
    const id = 'f-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    state.layout.folders.push({ id: id, name: name, desc: desc || '', rule: null });
    afterLayoutChange();
  }

  function renameFolder(id, name, desc) {
    opEnsureLayout();
    const folder = state.layout.folders.find(function (f) { return f.id === id; });
    if (!folder) return;
    folder.name = name;
    if (desc != null) folder.desc = desc;
    afterLayoutChange();
  }

  function deleteFolder(id) {
    if (!state.hasLayout) return;
    state.layout.folders = state.layout.folders.filter(function (f) { return f.id !== id; });
    Object.keys(state.layout.placement).forEach(function (k) {
      if (state.layout.placement[k] === id) delete state.layout.placement[k];
    });
    afterLayoutChange();
  }

  function moveFile(fileName, targetId) {
    opEnsureLayout();
    if (targetId !== OTHER_ID && !state.layout.folders.some(function (f) { return f.id === targetId; })) return;
    const loc = locateFile(fileName);
    if (!loc || loc.folderId === targetId) return;
    state.layout.placement[fileName] = targetId;
    afterLayoutChange();
  }

  function countFilesInFolder(folderId) {
    const rel = getActiveRelease();
    if (!rel) return 0;
    const folders = effectiveFolders();
    const rules = compiledRules();
    return rel.assets.filter(function (a) { return resolveFolderId(a, folders, rules) === folderId; }).length;
  }

  /* ---------- 对话框 ---------- */

  const dialogState = { onSubmit: null, busy: false, prevLabel: '' };

  function openDialog(opts) {
    dialogState.onSubmit = opts.onSubmit || null;
    dialogState.busy = false;
    dialogState.prevLabel = '';
    els.dlgTitle.textContent = opts.title || '';
    els.dlgBody.innerHTML = opts.bodyHtml || '';
    els.dlgError.hidden = true;
    els.dlgError.textContent = '';
    els.dlgConfirm.disabled = false;
    els.dlgCancel.disabled = false;
    els.dlgConfirm.className = 'btn-primary' + (opts.danger ? ' is-danger' : '');
    els.dlgConfirm.textContent = opts.confirmLabel || 'Save';
    els.dlgCancel.textContent = opts.cancelLabel || 'Cancel';
    els.dialog.classList.remove('is-busy');

    if (typeof els.dialog.showModal === 'function' && !els.dialog.open) {
      try { els.dialog.showModal(); } catch (e) { els.dialog.setAttribute('open', ''); }
    } else if (!els.dialog.open) {
      els.dialog.setAttribute('open', '');
    }

    if (opts.focus !== false) {
      const first = els.dlgBody.querySelector('input:not([type="radio"])') ||
        els.dlgBody.querySelector('input[type="radio"]:checked');
      if (first) {
        try {
          first.focus();
          if (first.select && first.type !== 'radio') first.select();
        } catch (e) { /* 忽略 */ }
      }
    }
  }

  function closeDialog() {
    dialogState.onSubmit = null;
    dialogState.busy = false;
    if (typeof els.dialog.close === 'function') {
      try { els.dialog.close(); } catch (e) { /* 忽略 */ }
    }
    els.dialog.removeAttribute('open');
  }

  function setDialogError(msg) {
    els.dlgError.textContent = msg || '';
    els.dlgError.hidden = !msg;
  }

  function setDialogBusy(busy, label) {
    dialogState.busy = busy;
    els.dlgConfirm.disabled = busy;
    els.dlgCancel.disabled = busy;
    els.dlgClose.disabled = busy;
    els.dialog.classList.toggle('is-busy', busy);
    if (busy) {
      dialogState.prevLabel = els.dlgConfirm.textContent;
      els.dlgConfirm.textContent = label || 'Working…';
    } else if (dialogState.prevLabel) {
      els.dlgConfirm.textContent = dialogState.prevLabel;
      dialogState.prevLabel = '';
    }
  }

  function getFieldValue(name) {
    const el = els.dlgBody.querySelector('[name="' + name + '"]');
    return el ? el.value : '';
  }

  function folderFieldsHtml(name, desc) {
    return '' +
      '<label class="field"><span>Name</span>' +
        '<input type="text" name="folder-name" maxlength="40" autocomplete="off" spellcheck="false" placeholder="e.g. Drivers" value="' + esc(name || '') + '" required>' +
      '</label>' +
      '<label class="field"><span>Description <em>optional</em></span>' +
        '<input type="text" name="folder-desc" maxlength="100" autocomplete="off" spellcheck="false" placeholder="Shown under the folder name" value="' + esc(desc || '') + '">' +
      '</label>';
  }

  function openNewFolderDialog() {
    openDialog({
      title: 'New folder',
      confirmLabel: 'Create',
      bodyHtml: folderFieldsHtml('', ''),
      onSubmit: function () {
        const name = getFieldValue('folder-name').trim();
        const desc = getFieldValue('folder-desc').trim();
        if (!name) return setDialogError('Please enter a folder name.');
        if (folderNameExists(name, null)) return setDialogError('A folder with this name already exists.');
        createFolder(name, desc);
        closeDialog();
      }
    });
  }

  function openRenameFolderDialog(id) {
    const folder = effectiveFolders().find(function (f) { return f.id === id; });
    if (!folder) return;
    openDialog({
      title: 'Rename folder',
      confirmLabel: 'Save',
      bodyHtml: folderFieldsHtml(folder.name, folder.desc),
      onSubmit: function () {
        const name = getFieldValue('folder-name').trim();
        const desc = getFieldValue('folder-desc').trim();
        if (!name) return setDialogError('Please enter a folder name.');
        if (folderNameExists(name, id)) return setDialogError('A folder with this name already exists.');
        renameFolder(id, name, desc);
        closeDialog();
      }
    });
  }

  function openDeleteFolderDialog(id) {
    const folder = effectiveFolders().find(function (f) { return f.id === id; });
    if (!folder) return;
    const n = countFilesInFolder(id);
    let msg = 'The folder <strong>' + esc(folder.name) + '</strong> will be removed.';
    if (n > 0) {
      msg += ' ' + n + (n === 1 ? ' file' : ' files') +
        ' inside will fall back to automatic grouping (usually Other files).';
    }
    openDialog({
      title: 'Delete folder?',
      confirmLabel: 'Delete',
      danger: true,
      focus: false,
      bodyHtml: '<p class="dlg-text">' + msg + '</p>',
      onSubmit: function () {
        deleteFolder(id);
        closeDialog();
      }
    });
  }

  function openMoveDialog(fileName) {
    const loc = locateFile(fileName);
    if (!loc) return;
    const folders = effectiveFolders();
    const unc = uncConfig();
    const options = folders.map(function (f) { return { value: f.id, label: f.name }; });
    options.push({ value: OTHER_ID, label: unc.name });
    const bodyHtml =
      '<p class="dlg-filename">' + esc(fileName) + '</p>' +
      '<div class="dlg-options">' + options.map(function (o) {
        return '<label class="dlg-option">' +
          '<input type="radio" name="target" value="' + esc(o.value) + '"' + (o.value === loc.folderId ? ' checked' : '') + '>' +
          '<span class="dlg-option-label">' + esc(o.label) + '</span>' +
        '</label>';
      }).join('') + '</div>';
    openDialog({
      title: 'Move to folder',
      confirmLabel: 'Move',
      focus: false,
      bodyHtml: bodyHtml,
      onSubmit: function () {
        const checked = els.dlgBody.querySelector('input[name="target"]:checked');
        if (!checked) return setDialogError('Pick a folder first.');
        moveFile(fileName, checked.value);
        closeDialog();
      }
    });
  }

  async function verifyToken(token) {
    try {
      const headers = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token };
      const ures = await fetch('https://api.github.com/user', { headers: headers, cache: 'no-store' });
      if (ures.status === 401 || ures.status === 403) return { ok: false, reason: 'invalid' };
      if (!ures.ok) return { ok: false, reason: 'network' };
      const uj = await ures.json();

      const rres = await fetch(layoutRepoBase(), { headers: headers, cache: 'no-store' });
      if (rres.status === 401) return { ok: false, reason: 'invalid' };
      if (rres.status === 403 || rres.status === 404) return { ok: false, reason: 'noaccess' };
      if (!rres.ok) return { ok: false, reason: 'network' };
      const rj = await rres.json();
      const p = rj.permissions || {};
      if (!(p.push || p.admin || p.maintain)) return { ok: false, reason: 'readonly', login: uj.login || '' };
      return { ok: true, login: uj.login || '' };
    } catch (e) {
      return { ok: false, reason: 'network' };
    }
  }

  function authErrorText(reason) {
    if (reason === 'readonly') return 'This token cannot write to the repository. Set Contents permission to Read and write and approve the repository.';
    if (reason === 'noaccess') return 'This token has no access to ' + layoutOwnerName() + '/' + layoutRepoName() + '.';
    if (reason === 'network') return 'Could not reach GitHub. Check your connection and try again.';
    return 'Token is invalid or expired.';
  }

  function openAuthDialog(message) {
    openDialog({
      title: 'Manage files',
      confirmLabel: 'Unlock',
      bodyHtml:
        (message ? '<p class="dlg-text dlg-note">' + esc(message) + '</p>' : '') +
        '<p class="dlg-text">To edit folders you need a GitHub token with write access to this repository.</p>' +
        '<ol class="dlg-steps">' +
          '<li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">Fine-grained tokens</a> and create a token for <code>' + esc(layoutOwnerName() + '/' + layoutRepoName()) + '</code>.</li>' +
          '<li>Set <strong>Contents</strong> permission to <strong>Read and write</strong>.</li>' +
          '<li>Paste the token below. It is stored only in this browser.</li>' +
        '</ol>' +
        '<label class="field"><span>GitHub token</span>' +
          '<input type="password" name="token" autocomplete="off" spellcheck="false" placeholder="github_pat_…" required>' +
        '</label>',
      onSubmit: async function () {
        const token = getFieldValue('token').trim();
        if (!token) return setDialogError('Paste your token first.');
        setDialogBusy(true, 'Checking…');
        const res = await verifyToken(token);
        if (!res.ok) {
          setDialogBusy(false);
          setDialogError(authErrorText(res.reason));
          return;
        }
        state.auth.token = token;
        state.auth.login = res.login || '';
        try { localStorage.setItem(TOKEN_KEY, token); } catch (e) { /* 忽略 */ }
        setDialogBusy(false);
        closeDialog();
        enterManage();
      }
    });
  }

  /* ---------- 管理会话 ---------- */

  function enterManage() {
    state.manage = true;
    opEnsureLayout();
    state.collapsed.clear();
    if (state.save.status === 'saved') state.save.status = 'idle';
    renderAll();
  }

  function exitManage() {
    state.manage = false;
    state.collapsed.clear();
    if (state.save.timer) {
      clearTimeout(state.save.timer);
      state.save.timer = null;
      saveLayout();
    }
    renderAll();
  }

  async function onManageClick() {
    if (state.manage) { exitManage(); return; }
    if (state.loading || state.error || state.usingDemo || state.authBusy) return;

    if (state.auth.token) {
      state.authBusy = true;
      renderBanner();
      const res = await verifyToken(state.auth.token);
      state.authBusy = false;
      renderBanner();
      if (res.ok) {
        state.auth.login = res.login || '';
        enterManage();
        return;
      }
      if (res.reason === 'network') {
        showToast('Could not reach GitHub. Check your connection and try again.');
        return;
      }
      state.auth.token = '';
      try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* 忽略 */ }
      openAuthDialog(res.reason === 'readonly'
        ? 'Your saved token no longer has write access. Please create a new one.'
        : 'Your saved token is no longer valid. Please sign in again.');
      return;
    }
    openAuthDialog('');
  }

  /* ---------- 拖放 ---------- */

  const dragState = { fileName: null, fromFolder: null, targetEl: null };

  function clearDropTarget() {
    if (dragState.targetEl) dragState.targetEl.classList.remove('drop-target');
    dragState.targetEl = null;
  }

  function onDragStart(e) {
    if (!state.manage) return;
    const card = e.target && e.target.closest ? e.target.closest('.file-card.is-manage') : null;
    if (!card) return;
    dragState.fileName = card.getAttribute('data-file');
    dragState.fromFolder = card.getAttribute('data-folder-id');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', dragState.fileName || ''); } catch (err) { /* 忽略 */ }
    }
    card.classList.add('dragging');
    document.body.classList.add('is-dragging');
  }

  function onDragEnd() {
    clearDropTarget();
    document.body.classList.remove('is-dragging');
    const dragging = els.content.querySelectorAll('.file-card.dragging');
    for (let i = 0; i < dragging.length; i++) dragging[i].classList.remove('dragging');
    dragState.fileName = null;
    dragState.fromFolder = null;
  }

  function onDragOver(e) {
    if (!state.manage || !dragState.fileName) return;
    const section = e.target && e.target.closest ? e.target.closest('.folder') : null;
    if (!section) return;
    e.preventDefault();
    if (e.dataTransfer) {
      try { e.dataTransfer.dropEffect = 'move'; } catch (err) { /* 忽略 */ }
    }
    if (dragState.targetEl !== section) {
      clearDropTarget();
      section.classList.add('drop-target');
      dragState.targetEl = section;
    }
  }

  function onDrop(e) {
    if (!state.manage) return;
    const section = e.target && e.target.closest ? e.target.closest('.folder') : null;
    if (!section) return;
    e.preventDefault();
    const targetId = section.getAttribute('data-folder-id');
    let fileName = dragState.fileName;
    if (!fileName && e.dataTransfer && e.dataTransfer.getData) {
      try { fileName = e.dataTransfer.getData('text/plain'); } catch (err) { fileName = null; }
    }
    const fromFolder = dragState.fromFolder;
    clearDropTarget();
    document.body.classList.remove('is-dragging');
    dragState.fileName = null;
    dragState.fromFolder = null;
    if (!fileName || !targetId || targetId === fromFolder) return;
    moveFile(fileName, targetId);
  }

  function onDragLeave(e) {
    if (!dragState.fileName) return;
    const to = e.relatedTarget;
    if (!to || !els.content.contains(to)) clearDropTarget();
  }

  /* ---------- 主题 ---------- */

  function toggleTheme() {
    const root = document.documentElement;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('fm-theme', next); } catch (e) { /* 忽略 */ }
  }

  /* ---------- 加载数据 ---------- */

  function enterDemo() {
    const rel = normalizeRelease(buildDemoRelease());
    state.usingDemo = true;
    state.noReleases = false;
    state.manage = false;
    state.hasLayout = false;
    state.releases = [rel];
    state.activeTag = rel.tag;
    state.loading = false;
    state.error = null;
    renderAll();
  }

  async function loadReleases() {
    if (CFG.demo || !CFG.owner || !CFG.repo) {
      enterDemo();
      return;
    }

    state.loading = true;
    state.error = null;
    state.noReleases = false;
    state.usingDemo = false;
    state.manage = false;
    renderAll();

    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, 12000);

    try {
      const headers = { Accept: 'application/vnd.github+json' };
      if (CFG.token) headers.Authorization = 'Bearer ' + CFG.token;
      const url = sourceRepoBase() + '/releases?per_page=50';

      const res = await fetch(url, { headers: headers, signal: controller.signal });
      if (!res.ok) {
        if (res.status === 404) throw new Error('NOT_FOUND');
        if (res.status === 403 || res.status === 429) throw new Error('RATE_LIMIT');
        throw new Error('HTTP ' + res.status);
      }

      const rel = await res.json();
      await fetchLayout();

      // 过滤掉没有可展示文件的版本（例如只包含被 exclude 排除的源码包）
      const list = (Array.isArray(rel) ? rel : [])
        .filter(function (r) { return r && !r.draft; })
        .map(normalizeRelease)
        .filter(function (r) { return r.assets.length > 0; });

      if (!list.length) {
        state.releases = [];
        state.activeTag = '';
        state.noReleases = true;
        state.loading = false;
        renderAll();
        return;
      }

      state.releases = list;
      state.activeTag = pickDefaultTag(list);
      state.loading = false;
      renderAll();
    } catch (err) {
      state.loading = false;
      state.error = (err && err.name === 'AbortError')
        ? 'TIMEOUT'
        : (err && err.message ? err.message : 'UNKNOWN');
      renderAll();
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------- 事件 ---------- */

  function clearSearch() {
    els.search.value = '';
    state.query = '';
    updateSearchUI();
    renderContent();
    els.search.focus();
  }

  function onContentClick(e) {
    const target = e.target;
    if (!target || !target.closest) return;

    const actionEl = target.closest('[data-action]');
    if (actionEl) {
      const action = actionEl.getAttribute('data-action');
      if (action === 'clear-search') { clearSearch(); return; }
      if (action === 'rename-folder') { openRenameFolderDialog(actionEl.getAttribute('data-id')); return; }
      if (action === 'delete-folder') { openDeleteFolderDialog(actionEl.getAttribute('data-id')); return; }
      if (action === 'move-file') { openMoveDialog(actionEl.getAttribute('data-file')); return; }
      return;
    }

    const demoLink = target.closest('[data-demo]');
    if (demoLink) {
      e.preventDefault();
      showToast('Demo mode: set your repository in config.js to download real files');
      return;
    }

    const toggle = target.closest('.folder-toggle');
    if (toggle) {
      const section = toggle.closest('.folder');
      if (!section) return;
      const id = section.getAttribute('data-folder-id') || '';
      const collapsed = section.classList.toggle('collapsed');
      toggle.setAttribute('aria-expanded', String(!collapsed));
      if (collapsed) state.collapsed.add(id);
      else state.collapsed.delete(id);
    }
  }

  function bindEvents() {
    els.search.addEventListener('input', function () {
      state.query = els.search.value;
      updateSearchUI();
      if (!state.loading && !state.error) renderContent();
    });

    els.searchClear.addEventListener('click', clearSearch);

    els.sort.addEventListener('change', function () {
      state.sort = els.sort.value;
      if (!state.loading && !state.error) renderContent();
    });

    els.releaseSelect.addEventListener('change', function () {
      state.activeTag = els.releaseSelect.value;
      state.collapsed.clear();
      renderMeta();
      renderContent();
    });

    els.themeToggle.addEventListener('click', toggleTheme);
    els.manageBtn.addEventListener('click', onManageClick);
    els.newFolderBtn.addEventListener('click', openNewFolderDialog);

    els.content.addEventListener('click', onContentClick);
    els.content.addEventListener('dragstart', onDragStart);
    els.content.addEventListener('dragend', onDragEnd);
    els.content.addEventListener('dragover', onDragOver);
    els.content.addEventListener('drop', onDrop);
    els.content.addEventListener('dragleave', onDragLeave);

    els.banner.addEventListener('click', function (e) {
      const btn = e.target.closest && e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      if (action === 'retry') loadReleases();
      else if (action === 'retry-save') saveLayout();
    });

    // 对话框
    els.dlgCancel.addEventListener('click', closeDialog);
    els.dlgClose.addEventListener('click', closeDialog);

    els.dialogForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (dialogState.busy || !dialogState.onSubmit) return;
      dialogState.onSubmit();
    });

    els.dialog.addEventListener('click', function (e) {
      if (e.target === els.dialog && !dialogState.busy) closeDialog();
    });

    els.dialog.addEventListener('cancel', function (e) {
      if (dialogState.busy) {
        if (e && e.preventDefault) e.preventDefault();
        return;
      }
      dialogState.onSubmit = null;
    });

    document.addEventListener('keydown', function (e) {
      const t = e.target;
      const editing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' ||
        t.tagName === 'SELECT' || t.isContentEditable);

      if (!editing && !(els.dialog && els.dialog.open) &&
        (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'))) {
        e.preventDefault();
        els.search.focus();
        els.search.select();
        return;
      }
      if (e.key === 'Escape' && t === els.search) {
        if (els.search.value) clearSearch();
        else els.search.blur();
      }
    });

    window.addEventListener('beforeunload', function (e) {
      if (state.manage && (state.save.timer || state.save.inFlight || state.save.status === 'error')) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  /* ---------- 启动 ---------- */

  function initStatic() {
    const title = CFG.title || 'Index of FreeBasic official builds.';
    document.title = title;
    els.title.textContent = title;
    els.brandTitle.textContent = CFG.brand || title;

    els.sort.value = state.sort;
    updateSearchUI();
  }

  initStatic();
  bindEvents();
  loadReleases();
})();
