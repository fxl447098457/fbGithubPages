/**
 * ============================================================
 *  站点配置
 * ============================================================
 *  把 owner / repo 改成你自己的 GitHub 仓库，页面就会自动读取
 *  该仓库 Release 里的资产（assets）并展示为下载列表。
 *
 *  公开仓库不需要 token。改完直接刷新页面即可，无需构建。
 *  owner / repo 留空时页面会以「演示模式」展示示例数据。
 */
window.FM_CONFIG = {
  // ── GitHub 仓库 ──────────────────────────────────────────
  owner: 'fxl447098457',   // GitHub 用户名或组织名
  repo: 'fbGithubPages',   // 仓库名

  // ── 版本 ─────────────────────────────────────────────────
  release: 'latest',  // 'latest' = 最新稳定版；也可以写死标签，如 'v1.2.0'
  // token: '',       // 可选：匿名调用 API 每小时 60 次，填 token 可到 5000 次。
                      // 注意 token 会暴露在页面源码里，公开仓库一般不需要。

  // ── 外观文案 ─────────────────────────────────────────────
  title: 'Index of FreeBasic official builds.',
  brand: 'FreeBasic builds',   // 顶栏显示的短标题
  subtitle: 'Official FreeBasic builds, organized by type. Click any file to download.',
  showDownloadCount: true, // 是否在卡片上显示 GitHub 统计的累计下载次数

  // ── 文件夹分组 ───────────────────────────────────────────
  // 按数组顺序，用正则 match 匹配文件名，第一个命中的分组生效。
  // 想调整分组或换名字，直接改这里即可。
  folders: [
    {
      name: 'Installers',
      desc: 'Apps you can run or install directly',
      match: '\\.(exe|msi|dmg|pkg|apk|deb|rpm|appimage)$'
    },
    {
      name: 'Archives',
      desc: 'Portable builds, source snapshots and other archives',
      match: '\\.(zip|7z|rar|tar|gz|tgz|xz|bz2|zst)$'
    },
    {
      name: 'Documents',
      desc: 'Manuals, changelogs and licenses',
      match: '\\.(pdf|md|txt|docx?|xlsx?|pptx?|epub|csv)$'
    },
    {
      name: 'Images',
      desc: 'Screenshots, banners and design assets',
      match: '\\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|psd)$'
    }
  ],

  // 没有命中任何分组规则的文件放到这里
  uncategorized: { name: 'Other files', desc: 'Uncategorized release assets' },

  // ── 单个文件的描述 / 手动指定分组 ───────────────────────
  // key 是 Release 里的完整文件名。value 可以简写为描述字符串，
  // 也可以写成 { desc: '描述', folder: '分组名' }。
  // 没写在这里的文件只显示大小、更新时间和下载次数。
  files: {
    // 示例（按需取消注释并改成你的文件名）：
    // 'app-1.2.0-win64.exe': 'Windows 64-bit installer (recommended)',
    // 'app-1.2.0-macos.dmg': { desc: 'macOS disk image', folder: 'Installers' }
  }
};
