# Index of FreeBasic official builds · 文件下载页

**简体中文** · [English](README.en.md)

一个纯静态的文件下载页：自动读取 GitHub 仓库 **Releases** 中的附件（assets），按规则归入分组，展示文件类型图标、文件名、描述、大小、最后更新时间和下载次数，点击任意文件即可直接下载。

**在线地址：** https://fxl447098457.github.io/fbGithubPages/

## 特性

- 零构建、零依赖：原生 HTML / CSS / JS，推送到 GitHub Pages 即用
- 自动同步：发 Release、上传附件后页面自动出现新文件，无需重新部署
- 按类型分组、搜索（`/` 或 `Ctrl / ⌘ + K`）、排序、文件夹折叠、多版本切换
- 管理模式：仓库 owner 用 GitHub token 解锁后可新建 / 重命名 / 删除文件夹，拖放文件归类，改动保存到 `layout.json`
- 浅色 / 深色主题（默认跟随系统，可手动切换）
- 响应式布局，适配移动端
- 仓库无 Release、加载失败、搜索无结果都有明确的状态提示

## 添加 / 更新文件

1. 打开 [创建 Release](https://github.com/fxl447098457/fbGithubPages/releases/new)，填写版本号并上传附件，然后发布。
2. 稍等片刻刷新页面，新文件会自动出现在对应分组里（GitHub API 有约 1 分钟缓存）。
3. 想给某个文件加描述或手动指定分组，在 `config.js` 的 `files` 里按完整文件名添加即可。

> 文件按扩展名自动归类：安装程序 → Installers，压缩包 → Archives，文档 → Documents，图片 → Images，其余 → Other files。规则可在 `config.js` 的 `folders` 里调整。

## 管理模式（仓库 owner）

页面顶部有一个 **Manage** 按钮，仓库 owner（或有写权限的协作者）可以用它整理文件归类：

1. 点击 **Manage**，粘贴一个 GitHub **fine-grained token**：
   - 打开 [Fine-grained tokens](https://github.com/settings/personal-access-tokens/new) 新建 token
   - Repository access 只选本仓库，权限里把 **Contents** 设为 **Read and write**
2. 解锁后进入管理模式（顶部出现 Manage mode 提示条）：
   - **New folder**：新建文件夹，可填写名称和描述
   - 文件夹右侧的 ✎ / 🗑：重命名（顺便可改描述）或删除文件夹；删除后里面的文件会回到自动分组
   - **拖拽文件卡片**到任意文件夹即可归类；也可以点卡片右侧的文件夹按钮，用菜单选择
   - 每次改动自动保存到仓库根目录的 `layout.json`（连续操作合并成一次提交），顶部显示 Saving… / Saved / Save failed，失败可点 Retry
3. 点 **Done** 退出；之后普通访客刷新页面就能看到同样的整理结果。

说明：

- token 只保存在你自己的浏览器（localStorage），不会随页面发布；用完可在 GitHub 随时撤销，公共电脑上用完建议撤销。
- 普通访客只读、不需要 token，只能看到整理后的结果。
- 没被手动拖过的文件（包括以后新发布的 Release 文件）仍按 `config.js` 的 `folders` 规则归类；被拖过的文件始终跟随你的设置，即使它符合某条规则。
- 想恢复纯规则分组：删除仓库里的 `layout.json` 即可（或把它恢复到历史版本）。
- `layout.json` 结构：`folders`（`id` / `name` / `desc` / `rule`）和 `placement`（文件名 → 文件夹 id，`__other__` 表示其他文件）。`rule` 记录该文件夹对应的 `config.js` 规则名，重命名不会影响规则归类。

## 配置说明（`config.js`）

| 字段 | 说明 |
| --- | --- |
| `owner` / `repo` | GitHub 用户名（或组织名）+ 仓库名 |
| `release` | `'latest'` = 最新稳定版；也可写死某个标签（如 `'v1.2.0'`） |
| `token` | 可选。匿名调用 API 每小时 60 次，填 token 可到 5000 次。**会暴露在页面源码里**，公开仓库一般不需要 |
| `title` / `subtitle` | 页面标题和副标题（显示在浏览器标签与页面顶部） |
| `showDownloadCount` | 是否显示 GitHub 统计的累计下载次数 |
| `folders` | 文件夹分组规则，按数组顺序匹配，第一个命中的生效 |
| `uncategorized` | 没有命中任何规则的文件归到这里（显示在最后） |
| `files` | 单个文件的描述，或手动指定文件夹 |

> `owner` / `repo` 留空时页面处于**演示模式**，展示内置示例数据，方便先看效果。

### 文件夹分组

每个分组支持三种匹配方式，可任意组合：

```js
folders: [
  { name: 'Installers', desc: 'Apps you can run or install directly', match: '\\.(exe|msi|dmg|pkg|apk)$' },
  { name: 'Special', files: ['my-tool-portable.zip'] }   // 精确文件名
]
```

- `match`：对完整文件名生效的正则字符串（不区分大小写）
- `files`：精确匹配的文件名数组
- 未设置 `match` / `files` 的分组不会自动收文件，但可以被 `files` 配置里的 `folder` 手动指定

### 文件描述 / 手动指定分组

key 是 Release 里的完整文件名：

```js
files: {
  'app-1.2.0-win64.exe': 'Windows 64-bit installer (recommended)',  // 简写：只写描述
  'app-1.2.0-macos.dmg': { desc: 'macOS disk image', folder: 'Installers' }
}
```

未配置描述的文件只显示大小、更新时间和下载次数。

## 本地预览与调试

```bash
# 任选其一
python -m http.server 8080
# 或直接用浏览器打开 index.html（file:// 也能正常工作）
```

调试时可以用 URL 参数临时指定仓库，不用改 `config.js`：

```
index.html?repo=octocat/Hello-World&tag=v1.0
```

## 部署注意

- 仓库必须是 **公开** 的（私有仓库的 Release 无法匿名访问）
- Release 必须是已发布状态（草稿不会出现在 API 结果里）
- 刚上传完附件如果没出现，刷新一次即可（GitHub API 有短暂缓存）
- 页面请求的是 `https://api.github.com/repos/{owner}/{repo}/releases`，每个访客各自消耗 60 次/小时的匿名额度，正常访问量下够用
- 默认使用 GitHub Pages 免费地址；要绑自定义域名，在仓库 Settings → Pages → Custom domain 填写即可，代码里全部是相对路径，无需改动

## 目录结构

```
.
├── index.html        # 页面结构 + 内联 SVG 图标（界面文案为英文）
├── config.js         # 仓库、文案、文件夹分组、文件描述
├── layout.json       # 可选：首次在管理模式改动后自动生成，记录文件夹与文件归属
├── assets/
│   ├── style.css     # 样式（浅色 / 深色双主题）
│   └── app.js        # 数据加载、分组、搜索、排序、渲染
├── README.md         # 中文说明（本文件）
└── README.en.md      # English README
```
