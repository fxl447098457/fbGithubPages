/* ============================================================
   资源下载 · 页面逻辑
   读取 config.js 的仓库配置 → 请求 GitHub Releases API
   → 按规则分组 → 渲染文件卡片（点击即下载）
   ============================================================ */

(function () {
  'use strict';

  /* ---------- 配置 ---------- */

  const DEFAULTS = {
    owner: '',
    repo: '',
    release: 'latest',
    token: '',
    title: 'Downloads',
    subtitle: '',
    folders: [],
    uncategorized: { name: 'Other files', desc: '' },
    files: {},
    showDownloadCount: true,
    demo: false
  };

  const CFG = Object.assign({}, DEFAULTS, window.FM_CONFIG || {});

  // 支持 URL 临时覆盖仓库：?repo=owner/name&tag=v1.0（方便本地调试）
  try {
    const sp = new URLSearchParams(location.search);
    const rp = sp.get('repo');
    if (rp && rp.indexOf('/') !== -1) {
      const i = rp.indexOf('/');
      CFG.owner = rp.slice(0, i).trim();
      CFG.repo = rp.slice(i + 1).trim();
      CFG.demo = false;
    }
    const tg = sp.get('tag');
    if (tg) CFG.release = tg;
  } catch (e) { /* 忽略 URL 解析问题 */ }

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
    usingDemo: false
  };

  /* ---------- DOM ---------- */

  const els = {
    brandTitle: document.getElementById('brand-title'),
    title: document.getElementById('page-title'),
    subtitle: document.getElementById('page-subtitle'),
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
    repoLink: document.getElementById('repo-link'),
    footerLink: document.getElementById('footer-link'),
    themeToggle: document.getElementById('theme-toggle'),
    toast: document.getElementById('toast')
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
    }, 2400);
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

  function normalizeRelease(raw) {
    const assets = Array.isArray(raw.assets) ? raw.assets : [];
    const publishedAt = raw.publishedAt || raw.published_at || raw.created_at || '';
    return {
      tag: raw.tag || raw.tag_name || '',
      name: raw.name || raw.tag_name || '',
      publishedAt: publishedAt,
      htmlUrl: raw.htmlUrl || raw.html_url || '',
      prerelease: !!raw.prerelease,
      assets: assets.map(function (a) {
        return {
          name: a.name || '',
          size: typeof a.size === 'number' ? a.size : 0,
          updatedAt: a.updatedAt || a.updated_at || a.created_at || publishedAt,
          // 浏览器可直接下载的地址优先（a.url 是 API 端点，匿名打开只会返回 JSON）
          url: a.browser_download_url || a.url || '',
          desc: a.desc || '',
          downloads: typeof a.downloads === 'number' ? a.downloads : (typeof a.download_count === 'number' ? a.download_count : null)
        };
      }).filter(function (a) { return !!a.name; })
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
        mk('Aurora-2.4.1-source.zip', 8912896, 3, 96, 'Source snapshot (generated by GitHub)'),
        mk('User-Guide.pdf', 4194304, 5, 431, 'Complete user guide and FAQ'),
        mk('CHANGELOG.md', 18432, 3, 55, 'What changed in v2.4.1'),
        mk('Aurora-2.4.1-checksums.txt', 1536, 3, 88, 'SHA-256 checksums to verify your download'),
        mk('aurora-banner.png', 286720, 6, 41, 'Banner and documentation images'),
        mk('licenses.zip', 645120, 10, 27, 'Third-party open source licenses')
      ]
    };
  }

  /* ---------- 分组与排序 ---------- */

  const COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

  const SORTERS = {
    'name-asc': function (a, b) { return COLLATOR.compare(a.name, b.name); },
    'name-desc': function (a, b) { return COLLATOR.compare(b.name, a.name); },
    'size-desc': function (a, b) { return (b.size - a.size) || COLLATOR.compare(a.name, b.name); },
    'size-asc': function (a, b) { return (a.size - b.size) || COLLATOR.compare(a.name, b.name); },
    'time-desc': function (a, b) { return (new Date(b.updatedAt) - new Date(a.updatedAt)) || COLLATOR.compare(a.name, b.name); }
  };

  function compileFolders() {
    const list = Array.isArray(CFG.folders) ? CFG.folders : [];
    return list.map(function (f) {
      if (!f || !f.name) return null;
      let re = null;
      if (f.match) {
        try { re = new RegExp(f.match, 'i'); } catch (e) { re = null; }
      }
      return {
        name: f.name,
        desc: f.desc || '',
        re: re,
        files: Array.isArray(f.files) ? f.files : null
      };
    }).filter(Boolean);
  }

  function groupAssets(release, query) {
    const q = query || '';
    const folders = compileFolders();
    const filesCfg = CFG.files || {};
    const uncRaw = CFG.uncategorized || {};
    const unc = { name: uncRaw.name || 'Other files', desc: uncRaw.desc || '' };

    const cfgByName = new Map();
    const groups = new Map();
    const order = [];

    function preRegister(name, desc) {
      cfgByName.set(name, { name: name, desc: desc || '' });
      if (!groups.has(name)) {
        groups.set(name, { name: name, desc: desc || '', files: [] });
        order.push(name);
      }
    }
    folders.forEach(function (f) { preRegister(f.name, f.desc); });

    function matchFolder(name) {
      for (let i = 0; i < folders.length; i++) {
        const f = folders[i];
        if (f.files && f.files.indexOf(name) !== -1) return f.name;
        if (f.re && f.re.test(name)) return f.name;
      }
      return unc.name;
    }

    release.assets.forEach(function (asset) {
      const raw = filesCfg[asset.name];
      const ov = typeof raw === 'string' ? { desc: raw } : (raw || {});
      const folderName = ov.folder || matchFolder(asset.name);
      const desc = ov.desc != null ? String(ov.desc) : (asset.desc || '');

      if (q) {
        const hay = (asset.name + ' ' + desc + ' ' + folderName).toLowerCase();
        if (hay.indexOf(q) === -1) return;
      }

      let group = groups.get(folderName);
      if (!group) {
        const cfg = cfgByName.get(folderName) || (folderName === unc.name ? unc : null);
        group = { name: folderName, desc: cfg ? (cfg.desc || '') : '', files: [] };
        groups.set(folderName, group);
        order.push(folderName);
      }
      group.files.push({
        name: asset.name,
        size: asset.size,
        updatedAt: asset.updatedAt,
        url: asset.url,
        downloads: asset.downloads,
        desc: desc,
        kind: fileKind(asset.name)
      });
    });

    const sorter = SORTERS[state.sort] || SORTERS['name-asc'];
    const out = [];
    let uncGroup = null;
    order.forEach(function (name) {
      const group = groups.get(name);
      if (!group.files.length) return;
      group.files.sort(sorter);
      if (name === unc.name) { uncGroup = group; return; }
      out.push(group);
    });
    if (uncGroup) out.push(uncGroup);
    return out;
  }

  /* ---------- 渲染 ---------- */

  function renderAll() {
    renderBanner();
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
      els.content.innerHTML = emptyStateHTML('No downloadable files in this release', 'Publish a release with assets and they will show up here.', 'folder');
      return;
    }
    renderContent();
    updateSearchUI();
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
      esc(rel.tag || rel.name || 'Untitled release') + '</span>'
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
        '<code>owner</code> and <code>repo</code> to load real files from your repository\'s Releases.</div>';
      return;
    }
    b.hidden = true;
    b.innerHTML = '';
  }

  function errorText(code) {
    switch (code) {
      case 'NOT_FOUND':
        return 'Repository not found (404). Check the owner and repo values in config.js, and make sure the repository is public.';
      case 'RATE_LIMIT':
        return 'GitHub API rate limit exceeded (60 requests/hour for unauthenticated requests). Wait a bit and refresh, or set a token in config.js to raise the limit.';
      case 'NO_RELEASES':
        return 'This repository has no releases yet.';
      case 'TIMEOUT':
        return 'The request timed out. Check your network connection and try again.';
      default:
        return 'Could not load release data (' + code + '). Check your connection and try again.';
    }
  }

  function renderFolders(release) {
    const q = state.query.trim().toLowerCase();
    const filtering = q.length > 0;
    const groups = groupAssets(release, q);

    if (!groups.length) {
      if (filtering) {
        return emptyStateHTML('No matching files', 'Try another keyword, or clear the search to see all files.', 'search', true);
      }
      return emptyStateHTML('No downloadable files in this release', 'Publish a release with assets and they will show up here.', 'folder');
    }

    return groups.map(function (group) {
      const collapsed = !filtering && state.collapsed.has(group.name);
      return '' +
        '<section class="folder' + (collapsed ? ' collapsed' : '') + '" data-folder="' + esc(group.name) + '">' +
          '<button type="button" class="folder-head" aria-expanded="' + String(!collapsed) + '">' +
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
          '<div class="file-grid">' + group.files.map(fileCardHTML).join('') + '</div>' +
        '</section>';
    }).join('');
  }

  function fileCardHTML(file) {
    const demo = state.usingDemo;
    const href = demo ? '#' : safeUrl(file.url);
    const meta = ['<span>' + esc(formatSize(file.size)) + '</span>'];
    if (file.updatedAt) {
      meta.push('<span class="sep">·</span><span title="Last updated: ' + esc(fullTime(file.updatedAt)) + '">' +
        esc(formatDate(file.updatedAt)) + '</span>');
    }
    if (CFG.showDownloadCount && typeof file.downloads === 'number') {
      meta.push('<span class="sep">·</span><span class="dl-count" title="Total downloads">' +
        esc(formatNumber(file.downloads)) + (file.downloads === 1 ? ' download' : ' downloads') + '</span>');
    }

    return '' +
      '<a class="file-card" href="' + esc(href) + '"' + (demo ? ' data-demo="1"' : '') +
        ' title="Download ' + esc(file.name) + '"' + (demo ? '' : ' rel="noopener"') + '>' +
        '<span class="file-icon kind-' + file.kind + '"><svg class="icon" aria-hidden="true"><use href="#i-' + file.kind + '"></use></svg></span>' +
        '<span class="file-info">' +
          '<span class="file-name">' + esc(file.name) + '</span>' +
          (file.desc ? '<span class="file-desc">' + esc(file.desc) + '</span>' : '') +
          '<span class="file-meta">' + meta.join('') + '</span>' +
        '</span>' +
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
    const newUrl = 'https://github.com/' + encodeURIComponent(CFG.owner) + '/' +
      encodeURIComponent(CFG.repo) + '/releases/new';
    return '' +
      '<div class="empty">' +
        '<div class="empty-icon"><svg class="icon" aria-hidden="true"><use href="#i-package"></use></svg></div>' +
        '<p class="empty-title">No releases yet</p>' +
        '<p class="empty-desc">Create a release on GitHub and upload assets — they will show up here automatically, no redeploy needed.</p>' +
        '<a class="btn-secondary" href="' + newUrl + '" target="_blank" rel="noopener noreferrer">Create a release on GitHub</a>' +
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
    renderAll();

    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, 12000);

    try {
      const headers = { Accept: 'application/vnd.github+json' };
      if (CFG.token) headers.Authorization = 'Bearer ' + CFG.token;
      const url = 'https://api.github.com/repos/' +
        encodeURIComponent(CFG.owner) + '/' + encodeURIComponent(CFG.repo) +
        '/releases?per_page=50';

      const res = await fetch(url, { headers: headers, signal: controller.signal });
      if (!res.ok) {
        if (res.status === 404) throw new Error('NOT_FOUND');
        if (res.status === 403 || res.status === 429) throw new Error('RATE_LIMIT');
        throw new Error('HTTP ' + res.status);
      }

      const data = await res.json();
      const list = (Array.isArray(data) ? data : [])
        .filter(function (r) { return r && !r.draft; })
        .map(normalizeRelease);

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

    if (target.closest('[data-action="clear-search"]')) {
      clearSearch();
      return;
    }

    const demoLink = target.closest('[data-demo]');
    if (demoLink) {
      e.preventDefault();
      showToast('Demo mode: set your repository in config.js to download real files');
      return;
    }

    const head = target.closest('.folder-head');
    if (head) {
      const section = head.closest('.folder');
      if (!section) return;
      const name = section.getAttribute('data-folder') || '';
      const collapsed = section.classList.toggle('collapsed');
      head.setAttribute('aria-expanded', String(!collapsed));
      if (collapsed) state.collapsed.add(name);
      else state.collapsed.delete(name);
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
    els.content.addEventListener('click', onContentClick);

    els.banner.addEventListener('click', function (e) {
      const btn = e.target.closest && e.target.closest('[data-action="retry"]');
      if (btn) loadReleases();
    });

    document.addEventListener('keydown', function (e) {
      const t = e.target;
      const editing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' ||
        t.tagName === 'SELECT' || t.isContentEditable);

      if (!editing && (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'))) {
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
  }

  /* ---------- 启动 ---------- */

  function initStatic() {
    const title = CFG.title || 'Downloads';
    document.title = title;
    els.title.textContent = title;
    els.brandTitle.textContent = title;
    els.subtitle.textContent = CFG.subtitle || "All files published in the project's GitHub Releases, organized by type. Click any file to download.";

    const hasRepo = !!(CFG.owner && CFG.repo);
    const repoUrl = hasRepo
      ? 'https://github.com/' + encodeURIComponent(CFG.owner) + '/' + encodeURIComponent(CFG.repo)
      : 'https://github.com';
    els.repoLink.href = hasRepo ? repoUrl + '/releases' : repoUrl;
    els.footerLink.href = repoUrl;
    els.footerLink.textContent = hasRepo ? (CFG.owner + '/' + CFG.repo) : 'Demo data';

    els.sort.value = state.sort;
    updateSearchUI();
  }

  initStatic();
  bindEvents();
  loadReleases();
})();
