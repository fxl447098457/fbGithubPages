/**
 * ============================================================
 *  站点配置
 * ============================================================
 *  owner / repo：数据源仓库。页面读取这个仓库 Releases 里的全部文件
 *  （assets + GitHub 自动生成的 Source code 归档）并展示为下载列表（当前为 freebasic/fbc）。
 *
 *  layoutOwner / layoutRepo：管理模式保存 layout.json 的仓库。
 *  数据源是别人的仓库时，填你自己的站点仓库；不填则与 owner / repo 相同。
 *
 *  owner / repo 留空时页面会以「演示模式」展示示例数据。
 *  改完直接刷新页面即可，无需构建。
 */
window.FM_CONFIG = {
  // ── 数据源仓库 ──────────────────────────────────────────
  owner: 'freebasic',       // GitHub 用户名或组织名
  repo: 'fbc',              // 仓库名

  // ── 管理模式保存 layout.json 的仓库（可选） ──────────────
  // 管理模式下新建 / 重命名文件夹、拖放归类的结果会提交到这里的 layout.json。
  // 数据源是别人的仓库时，这里填你自己的站点仓库；token 需要对该仓库有 Contents 写权限。
  layoutOwner: 'fxl447098457',
  layoutRepo: 'fbGithubPages',

  // ── 版本 ─────────────────────────────────────────────────
  release: 'latest',  // 'latest' = 最新稳定版；也可以写死标签，如 '1.10.1'
  // token: '',       // 可选：匿名调用 API 每小时 60 次，填 token 可到 5000 次。
                      // 注意 token 会暴露在页面源码里，公开仓库一般不需要。

  // ── 过滤（可选） ─────────────────────────────────────────
  // 不展示的文件名（正则，不区分大小写）。留空 = Release 里的文件全部显示，不会漏掉任何文件。
  // 例：想藏掉源码包可以写 '[-_.]source([-_.]|$)'。
  exclude: '',

  // 是否同时显示 GitHub 为每个版本自动生成的 "Source code (zip / tar.gz)" 归档
  showSourceCode: true,

  // ── 外观文案 ─────────────────────────────────────────────
  title: 'Index of FreeBasic official builds.',
  brand: 'FreeBasic builds',   // 顶栏显示的短标题
  // subtitle: '',             // 可选：标题下方的说明文字（默认不显示，保持页面简洁）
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
      desc: 'Compressed archives and packages',
      match: '\\.(zip|7z|rar|tar|gz|tgz|xz|bz2|zst)$'
    },
    {
      name: 'Documents',
      desc: 'Checksums, readmes and other text files',
      match: '\\.(pdf|md|txt|docx?|xlsx?|pptx?|epub|csv)$'
    },
    {
      name: 'Images',
      desc: 'Screenshots, banners and design assets',
      match: '\\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|psd)$'
    },
    {
      name: 'Source code',
      desc: 'Source archives generated automatically for each version',
      files: ['Source code (zip)', 'Source code (tar.gz)']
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
    // 'sha1sums.txt': 'SHA-1 checksums for the release files',
    // 'FreeBASIC-1.10.1-win64.zip': { desc: 'Windows 64-bit build', folder: 'Installers' }
  }
};
