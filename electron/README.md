# 桌面微博 · 文少重制版 v2.0.0

> 2013 年那只蓝鸟，今天还在飞。

2013 年 6 月 28 日，你用 WinForms 写了一个 291×635 的窄窄的微博客户端：**「桌面微博 v0.1.1」**（程序集 `WeiBoWinForm 1.0.0.3`，ClickOnce 发布，整包 600 多 KB，基于 NetDimension.Weibo SDK + log4net）。

2026 年，它被重做成一个真正的现代桌面客户端：**Electron + 原生 HTML/CSS/JS（零前端框架）**。三栏布局、深浅色主题、九宫格发图、定时队列、草稿箱、图片灯箱、全文搜索……但蓝鸟、水滴背景、五个快捷登陆位、托盘四状态，连那句拼错的 `copyrihtt:wenguangjie` 都原样留着——**它不是"另一个微博客户端"，它还是你的桌面微博，只是长到了 2026 年该有的样子。**

![首页（浅色）](docs/screenshots/01-home-light.jpg)

---

## 一、直接运行

| 方式 | 做法 |
| --- | --- |
| **免安装便携版** | 双击 `dist/桌面微博-2.0.0-便携版.exe`（Windows x64，约 113 MB，单文件、自解压运行，不写注册表） |
| **解压即用版** | `dist/win-unpacked/桌面微博.exe`（整个文件夹拷走即可） |
| **从源码运行** | 需要 Node.js 22+：`npm install` 然后 `npm start` |
| **重新打包** | `npm run dist`（electron-builder），产物在 `dist/` |

**第一次打开**会先看到登录窗（和 2013 年一样）：

- 默认选中 1 号位「文少 · 离线演示账号」，直接点 **登录**（或 **先逛逛**）就进主界面。
- 默认走**离线演示模式**：30 条微博、10 个账号、3 条未读通知、10 条热搜、1 篇草稿、1 条定时发布，内容全是虚构的广州日常，所有读写都只发生在本机。
- 想连真实微博：切到登录窗的 **开放平台授权** 页签，填你自己的微博开放平台应用信息（见第四节）。

> 数据存放：`%APPDATA%\desktop-weibo\state.json`（`session` 登录态 + `data` 业务数据）。
> Access Token、App Secret 等敏感字段会用 Electron `safeStorage`（Windows 下即 DPAPI）加密后再落盘。

---

## 二、现代功能一览

**界面**

- 三栏现代布局：左侧导航 + 中间内容流 + 右侧热搜/资料卡；无边框自绘标题栏，支持窗口拖动、双击最大化、最小化/最大化/关闭。
- 三套外观：浅色「晨露白」/ 深色「深夜刷微博不刺眼」/ 跟随系统；两套强调色（微博橙 / 2013 年的 `#336699` 晨露蓝）。
- **2013 经典皮肤**：一键回到蓝白水滴时代（详见第三节）。
- 系统托盘：在线 / 隐身 / 忙碌 / 离开 四种状态、切换用户、设置、关于、退出；关闭默认最小化到托盘，气泡提示仍是「新浪微博 · 文少微博客户端」。
- 快捷键：`Ctrl+K` 搜索、`Ctrl+N` 发微博、`Ctrl+R` 刷新、`Ctrl+,` 设置、`Esc` 关弹窗、灯箱内 `←/→` 翻图。

**浏览与互动**

- 首页「关注 / 推荐」+「最新 / 最热」排序；发现·热门；我的微博；@提到我的；消息中心（评论/赞/@，未读红点、全部已读、点击直达详情）。
- 微博卡片：置顶、长文折叠/展开全文、九宫格（1~9 图自适应 + 视频卡片 + 链接卡 + 投票 + 转发嵌套框 + 热评预览）。
- 点赞 / 收藏 / 转发 / 评论（支持回复某人、评论点赞）；投票可点选并即时显示百分比；转发带原微博快照。
- 详情弹窗、图片灯箱（缩放、保存图片、键盘翻页）、演示视频播放器。
- 「我的收藏」「稍后再看」「个人主页」。
- **保留旧版分页条**：上一页 / 下一页 / 第 N 页 / 跳页（每页 10 条）。
- 全文搜索：综合 / 用户 / 话题 三个标签；话题页可「参与话题」。

**发布**

- 发布器：最多 **9 张图**（九宫格预览、可单张移除）、点击选图 / 拖拽 / 粘贴图片、表情与 @提及面板、插入话题。
- 2000 字上限（旧版是 140 字，保留「你还可以输入 N 字」的实时计数）。
- 定时发（`datetime-local` 到点自动发出，对应旧版的"时/分"）、草稿箱（关闭写了一半的发布器自动存草稿）、定时队列页。
- 可见范围（公开 / 仅自己可见）。

**账号**

- **五个快捷登陆位**：和 2013 年一模一样，1~5 号位，可保存 5 个账号，点空位会提示「这个位子还空着」。
- 「下次自动登录」默认勾选；同 uid 重复登录复用原槽位；支持切换用户。
- 真实账号走**微博开放平台 OAuth 2.0**：App Key / App Secret / 回调地址 → 打开微博授权页（外部浏览器或窗口内授权，自动截获 `code`）→ 换 Access Token → 拉取用户资料；也支持直接粘贴已有 Access Token。
- 旧版内嵌的 AppKey 没有带进新版，新版必须使用你自己名下的开放平台应用凭据。

---

## 三、留着的念想：2013 年的痕迹

| 2013 旧版 | 新版里在哪 |
| --- | --- |
| 蓝鸟图标 `ico.ico`（32px） | 高清重绘成 `src/assets/brand/bluebird.png` / `app-icon.ico`，出现在标题栏、登录窗、侧栏、头像位、关于页；托盘图标同款 |
| 登录背景 `LoginBack.png`（云朵与绿芽） | 登录窗左侧整幅重绘插画 `login-hero.jpg`，署名「LoginBack.png · 2013 → 2026 重绘」 |
| 主界面水滴背景（`FrmChat` 背景图） | 「2013 经典皮肤」里的整窗水滴背景 + 蓝白配色 |
| 发布窗琥珀色水滴背景（`UpdateStatu` 背景图） | 经典皮肤下发布器顶部横幅与底部水滴纹理（加了浅色薄纱保证文字可读） |
| 标题栏 `Default_Final.jpg` 天空渐变 | 经典皮肤下的蓝色渐变标题栏 + 旧版小图标 |
| 五个快捷登陆位 | 登录窗 5 个槽位卡片，1 个演示账号 + 4 个空位 |
| 「下次自动登录」「正在登录，请稍候...」 | 原字保留（登录遮罩副标题还写着「2013 年这句提示也是这么写的」） |
| 「您什么都没写耶」「图片已附加，发条微博看看吧～」 | 空内容 / 选图提示语原字保留 |
| 「你还可以输入 N 字」「#在这里输入你想要说的话题#」 | 字数计数与话题按钮原字保留（上限从 140 改为 2000） |
| 托盘：在线/隐身/忙碌/离开、切换用户、设置、关于、退出 | 托盘菜单 + 标题栏状态胶囊 + 设置页「行为与托盘」；气泡标题仍是「新浪微博 · 文少微博客户端」 |
| 上一页 / 下一页 / 第 N 页 分页条 | 原样保留在现代列表底部（样式重画） |
| 「互粉」 | 个人主页资料卡的「互粉」数字 |
| 2013 年「关于」窗口原文 `桌面微博v0.1.1 copyrihtt:wenguangjie` | 关于弹窗引用块原样保留，**拼写错误也不改**；并附 2013→2026 时间线和 12 项「从前代留下来的痕迹」清单 |
| 旧版内嵌小图标（话题 `#`、刷新箭头、相机、评论、转发等） | 经典皮肤下的话题按钮、刷新图标直接使用 2013 年的原始图片；其余图标按旧版语义重绘为矢量图标 |
| 原作者署名 wenguangjie / 2013 | 关于页、登录窗页脚、托盘提示、`package.json` 的 author、打包版权信息 |

关于弹窗里的原话与时间线：

![关于](docs/screenshots/13-about.jpg)

---

## 四、接入真实微博（开放平台 OAuth 2.0）

1. 到 [微博开放平台](https://open.weibo.com/) 创建「网页应用」，拿到 **App Key** 与 **App Secret**。
2. 在应用设置里把 **授权回调页** 配成 `https://api.weibo.com/oauth2/default.html`（或你自己的回调地址，需与登录窗里填写的完全一致）。
3. 登录窗 →「开放平台授权」→ 填 App Key / App Secret / 回调地址 → 点「打开微博授权页」在浏览器里授权，或点「窗口内授权」在应用内的小窗口里授权；授权后自动截获回调里的 `code` 并换取 Access Token。
4. 也可以直接在下方粘贴一个已有的 Access Token 点「验证并登录」。

说明与边界：

- 新版使用的接口：`statuses/home_timeline`、`statuses/public_timeline`、`statuses/user_timeline`、`statuses/mentions`、`favorites/favorites`、`search/statuses`、`users/show`、`account/get_uid`、`comments/show`、`comments/create`、`statuses/update`、`statuses/upload`、`statuses/repost`、`friendships/create`、`friendships/destroy`。
- 微博开放平台对大部分读接口需要单独申请「高级接口权限」，未获权限时会返回 `10014` 等错误码，应用内已翻译成中文提示；`21327/20003/10016` 会提示重新授权。
- **live 模式与演示模式的差异**（有意为之，非缺陷）：
  - 消息中心（评论/赞/@ 聚合）在 live 模式下暂未接入，会提示以微博官方客户端为准；
  - 一次发多张图在 live 模式下只会上传第一张（`statuses/upload` 单图限制），其余图片会提示；
  - 稍后再看、草稿箱、定时队列始终保存在本地；
  - 通知/评论区的"演示数据"角标只在演示模式出现。
- 本次开发环境无法用真实 App Key 联网回归 OAuth 全链路，真实接口路径以开放平台文档与错误码映射为准；离线演示模式已完整回归。

---

## 五、截图

| | |
| --- | --- |
| ![发布器](docs/screenshots/04-composer.jpg) 发布器：九宫格 + 话题 / 提及 / 表情 / 定时发 | ![九宫格](docs/screenshots/10-topic-ninegrid.jpg) 话题页九宫格 |
| ![深色主题](docs/screenshots/09-home-dark.jpg) 深色主题 | ![2013 经典皮肤](docs/screenshots/11-classic-home.jpg) 2013 经典皮肤（水滴背景） |
| ![经典皮肤发布窗](docs/screenshots/12-classic-composer.jpg) 经典皮肤下的发布窗（琥珀色水滴） | ![登录窗](docs/screenshots/21-login-quick.jpg) 登录窗：五个快捷登陆位 |
| ![设置](docs/screenshots/07-settings-light.jpg) 设置：外观与主题 | ![详情](docs/screenshots/05-detail.jpg) 微博详情 |

更多截图（消息中心、灯箱、视频、草稿箱、定时发布、个人主页、热门、OAuth 等，共 25 张）在 `docs/screenshots/`。

---

## 六、目录结构

```
desktop-weibo/
├─ package.json                 版本 2.0.0 / author wenguangjie / electron-builder 打包配置
├─ dist/
│  ├─ 桌面微博-2.0.0-便携版.exe   ← 单文件便携版（约 113 MB）
│  └─ win-unpacked/              解压即用目录
├─ src/
│  ├─ main/
│  │  ├─ main.js                主进程：窗口、托盘、自定义协议 app://、IPC、OAuth 子窗口
│  │  ├─ preload.js             contextBridge 暴露的 window.wb（contextIsolation 开启）
│  │  └─ weibo.js               开放平台 HTTP 封装：call / exchangeCode / profileByToken / uploadStatus
│  ├─ renderer/
│  │  ├─ index.html / login.html
│  │  ├─ css/  base.css · layout.css · components.css · login.css
│  │  └─ js/   app.js（主界面）· modals.js（发布器/详情/灯箱/设置/关于）· live.js（开放平台数据归一化）
│  │            login.js（登录窗）· demo-data.js（30 条演示数据）· icons.js · utils.js
│  └─ assets/
│     ├─ brand/   蓝鸟高清重绘、应用图标、登录插画
│     ├─ demo/    14 张演示照片 + 9 个头像（AI 生成/重绘，虚构内容）
│     └─ legacy/  2013 旧版素材（水滴背景、Default_Final、话题小图标、蓝鸟原图等）
├─ docs/
│  ├─ 旧版对照表.md              ← 旧窗体/资源/文案 与 新版的逐项对照
│  └─ screenshots/               自动截图 + verify-report.json + verify-login.json
├─ legacy/                       ← 2013 原版归档（原 rar、解压包、反编译 C#、原始资源）——请勿公开
├─ scripts/
│  ├─ optimize_assets.py        资源压缩脚本
│  └─ capture-driver.js         自动截图 + 验收驱动（仅开发态 WB_CAPTURE=1 时启用）
└─ README.md
```

---

## 七、开发、验收与重新打包

```powershell
# 从源码启动（开发态）
npm install
npm start

# 重新打包便携版（国内网络建议指定镜像）
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
npm run dist
```

**自动验收**（`scripts/capture-driver.js`，只在 `!app.isPackaged` 且 `WB_CAPTURE=1` 时由主进程加载，普通用户与打包产物不会触发；使用独立的 `WB_USER_DATA` 临时目录，不碰真实数据）：

```powershell
# 主流程：25 项交互断言 + 19 张截图
$env:WB_CAPTURE='1'; $env:WB_CAPTURE_FLOW='main'; $env:WB_START='main'; $env:WB_SEED_DEMO='1'
$env:WB_NO_NOTIFY='1'; $env:WB_USER_DATA="$PWD\.tmp\capture-main"
.\node_modules\electron\dist\electron.exe .

# 登录流程：6 项断言 + 6 张截图
$env:WB_CAPTURE_FLOW='login'; $env:WB_START='login'; $env:WB_SEED_DEMO='0'; $env:WB_USER_DATA="$PWD\.tmp\capture-login"
.\node_modules\electron\dist\electron.exe .
```

最近一次结果（2026-12-25，Electron 45.8.2 / Windows）：

- 主流程 **25 / 25 通过**，登录流程 **6 / 6 通过**，控制台错误 0（见 `docs/screenshots/verify-report.json`、`verify-login.json`）。
- 覆盖：初始数据、点赞、收藏、长文折叠、分页与非法页码、搜索三标签、话题九宫格、发布器（空内容拦截 / 话题按钮 / 3 图 / 发布 / 定时队列）、评论、灯箱、转发、投票、深浅色主题与强调色、2013 经典皮肤、关于页、消息中心、定时页、草稿自动保存与继续编辑、演示视频、5 槽位快捷登陆、OAuth 表单、自动登录记忆。
- 打包产物另行做了启动冒烟（`win-unpacked` 与单文件便携版均正常出窗、`state.json` 正常写入）。

---

## 八、已知限制

1. **未做代码签名**：便携版首次运行可能被 Windows SmartScreen 提示"未知发布者"，点"更多信息 → 仍要运行"即可。
2. **真实接口未做联网回归**：需要你自己的微博开放平台 App Key / Secret；未申请的接口会收到 `10014` 提示。
3. **live 模式功能边界**见第四节；消息中心、多图上传、云端定时均未接入官方接口。
4. **定时发布依赖客户端运行**：到点时如果程序没在托盘里运行，会在下次启动后补发（本地队列）。
5. **仅 Windows x64**：未打 macOS / Linux 包，也没有做自动更新（OTA）。
6. **`legacy/` 目录仅作纪念**：里面是 2013 年的原包、反编译源码与旧配置回执，可能包含当年应用的内嵌凭据，**请不要随项目公开或推到公开仓库**（`.gitignore` 已屏蔽）。

---

## 九、旧版归档（`legacy/`）

| 子目录 | 内容 |
| --- | --- |
| `legacy/original/weibo_wen.rar` | 你给的原压缩包（2013-06-28 ClickOnce 发布包） |
| `legacy/original/unzipped/` | 原包解压内容：`setup.exe`、`WeiBoWinForm.application`、`WeiBoWinForm_1_0_0_3/`（含 `WeiBoWinForm.exe.deploy`、`WeiBoWinForm.exe.config.deploy`、`NetDimension.Weibo.dll.deploy`、`log4net.dll.deploy`、`Resources/` 等） |
| `legacy/decompiled/` | 用 ilspycmd 反编译的 C# 源码：`FrmLogin.cs`、`FrmChat.cs`、`UpdateStatu.cs`、`FrmAbout.cs`、`FrmSetting.cs`、`Program.cs`、`Settings.cs` 等 |
| `legacy/assets/` | 从旧程序集提取的原始资源：`LoginBack.png`、`Default_Final.jpg`、`toolpanel.png`、`ico.ico`、水滴背景、全部按钮小图与嵌入资源 |

新旧逐项对照（窗体、资源、文案、功能）见 [`docs/旧版对照表.md`](docs/旧版对照表.md)。

---

*桌面微博 v0.1.1 `copyrihtt:wenguangjie`（2013）→ 桌面微博 · 文少重制版 v2.0.0（2026）。*