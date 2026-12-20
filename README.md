# 资源下载 · GitHub Pages 文件管理页

一个纯静态的文件下载页：自动读取 GitHub 仓库 **Releases** 中的附件（assets），按规则归入"文件夹"，展示文件类型图标、文件名、描述、大小、最后更新时间与下载次数，点击任意文件即可直接下载。

- 零构建、零依赖：原生 HTML / CSS / JS，推到 GitHub Pages 即用
- 适配浅色 / 深色主题（默认跟随系统，可手动切换）
- 支持搜索、排序、文件夹折叠、多版本切换、移动端

## 快速开始

1. 打开 `config.js`，把 `owner` 和 `repo` 改成你的公开仓库：

   ```js
   owner: 'your-name',
   repo: 'your-repo',
   ```

2. 把整个目录推送到仓库，在仓库 **Settings → Pages** 里选择分支和根目录（`/`）。
3. 打开 Pages 地址即可。之后每次发 Release、上传附件，页面会自动同步，无需重新部署。

> `owner` / `repo` 留空时页面处于**演示模式**，展示内置示例数据，方便先看效果。

本地预览：

```bash
# 任选其一
python -m http.server 8080
# 或直接用浏览器打开 index.html（file:// 也能正常工作）
```

调试时也可以用 URL 参数临时指定仓库，不用改 `config.js`：

```
index.html?repo=octocat/Hello-World&tag=v1.0
```

## 配置说明（`config.js`）

| 字段 | 说明 |
| --- | --- |
| `owner` / `repo` | GitHub 用户名（或组织名）+ 仓库名 |
| `release` | `'latest'` = 最新稳定版；也可写死某个标签（如 `'v1.2.0'`） |
| `token` | 可选。匿名调用 API 每小时 60 次，填 token 可到 5000 次。**会暴露在页面源码里**，公开仓库一般不需要 |
| `title` / `subtitle` | 页面标题和副标题 |
| `showDownloadCount` | 是否显示 GitHub 统计的累计下载次数 |
| `folders` | 文件夹分组规则，按数组顺序匹配，第一个命中的生效 |
| `uncategorized` | 没有命中任何规则的文件归到这里（显示在最后） |
| `files` | 单个文件的描述或手动指定文件夹 |

### 文件夹分组

每个分组支持三种匹配方式，可任意组合：

```js
folders: [
  { name: '安装包', desc: '可直接运行的程序', match: '\\.(exe|msi|dmg|pkg|apk)$' },
  { name: '特供版', files: ['my-tool-portable.zip'] }   // 精确文件名
]
```

- `match`：对完整文件名生效的正则字符串（不区分大小写）
- `files`：精确匹配的文件名数组
- 未设置 `match` / `files` 的分组不会自动收文件，但可以被 `files` 配置里的 `folder` 手动指定

### 文件描述 / 手动指定分组

key 是 Release 里的完整文件名：

```js
files: {
  'app-1.2.0-win64.exe': 'Windows 64 位安装程序（推荐）',      // 简写：只写描述
  'app-1.2.0-macos.dmg': { desc: 'macOS 安装镜像', folder: '安装包' }
}
```

未配置描述的文件只显示大小、时间和下载次数。

> `config.js` 里默认的 `files` 条目是配套演示数据的示例，换成真实仓库后请按需替换。

## 部署注意

- 仓库必须是 **公开** 的（私有仓库的 Release 无法匿名访问）
- Release 必须是已发布状态（草稿不会出现在 API 结果里）
- 刚上传完附件如果没出现，刷新一次即可（GitHub API 有短暂缓存）
- 页面请求的是 `https://api.github.com/repos/{owner}/{repo}/releases`，每个访客各自消耗 60 次/小时的匿名额度，正常访问量下够用

## 目录结构

```
.
├── index.html        # 页面结构 + 内联 SVG 图标
├── config.js         # 仓库、文案、文件夹分组、文件描述
├── assets/
│   ├── style.css     # 样式（浅色 / 深色双主题）
│   └── app.js        # 数据加载、分组、搜索、排序、渲染
└── README.md
```
