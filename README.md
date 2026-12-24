# 桌面微博 · Desktop Weibo（2013 → 2026）

把 2013 年用 WinForms 写的「桌面微博 v0.1.1」重新做成了现代桌面客户端，同时保留蓝鸟图标、水滴背景、五格快捷登录位，以及那句写错的 `桌面微博v0.1.1 copyrihtt:wenguangjie`。

> **状态（2026-12-25）**
> - Electron 2.0：已完成（既有成果，源码在 `electron/`）
> - C# / WPF 原生版 **v3.1.0**：已完成，本轮按反馈补齐功能并截图验收
> - C++ 原生版：**尚未开始**（原因见文末与 [`docs/过程记录.md`](docs/过程记录.md)）

## 三端对照

| 版本 | 目录 | 状态 | 技术栈 | 产物 |
|---|---|---|---|---|
| Electron 2.0 | `electron/` | 已完成（既有） | Electron + 原生 CSS | 本地 `dist\桌面微博-2.0.0-便携版.exe`（未入库） |
| **C# 3.1.0** | `csharp/` | **本轮已更新** | .NET 8 + WPF + 自绘卡片 | `csharp/publish/DesktopWeibo.exe`（单文件自包含，71.3 MB） |
| C++ | `cpp/` | 尚未开始 | 计划 Win32 + GDI+ | — |

三端共享 `assets/`（品牌图、演示配图、2013 旧版素材）与 `data/demo.json`（10 个演示账号、30 条微博、25 组评论、10 条热搜）。C# 发布时会把两者打成 `bundle.zip` 内嵌进 exe，首次运行解包到 `%LOCALAPPDATA%\DesktopWeibo\bundle-<版本>`，因此单文件 exe 可以脱离仓库运行。

## C# v3.1.0 新增 / 修改

### 1. 我的关注 · 分组
- 侧边栏新增 **「我的关注」** 入口：展示我关注的博主头像墙、全部关注时间线，以及 5 个分组卡片（组名、简介、成员、微博数、最新一条预览、进入分组按钮）。
- 内置分组：**特别关注 / 互相关注 / 科技数码 / 广州生活 / 美食与猫**；可在 `data/demo.json` 对应的 `AppState.DefaultGroups()` 中扩展。
- 进入分组后只看该组博主的微博，顶部有「分组总览 / 全部关注 / 各分组」chips 可一键切换。
- 首页「关注」筛选也修正为**只包含我已关注的账号 + 自己**，未关注账号（如珠江图书馆）不再混入关注流（28 条）。
- 取消关注某人后，该账号会同时从「全部关注」和所在分组的时间线中隐藏。

### 2. 删除微博
- 自己发的微博卡片右上角直接显示 **「删除」** 按钮（含旧版 `···` 菜单中的「删除微博」），详情弹窗内同样可用。
- 点击后弹确认框；确认后连同**评论、相关互动通知**一起删除，并扣减转发的原微博转发数，持久化到 `state.json`。
- 只能删除自己的微博；别人的微博不显示删除入口，底层也会校验 `AuthorId == 当前用户`。

### 3. AI 自动回复（OpenAI 兼容接口）
入口有三处：
- 右侧栏 **「AI 自动回复」卡片** → 「配置 AI」/「立即回复」（显示当前模型、Host、待回复条数）
- **设置 → AI 自动回复** → 「配置 AI 自动回复」
- **微博详情 → 别人评论下方「✨ AI 回复」**：让 AI 写一条回复填入输入框，可编辑后发送

配置弹窗字段：
- 快捷预设：DeepSeek / OpenAI / 通义千问 / Moonshot / 硅基流动 / Ollama 本地（自动填入 Base URL 与模型）
- **Base URL**（自动拼接 `/chat/completions`；填完整地址也兼容）
- **API Key**（密码框，可勾选「显示」；本地 Ollama 可留空）
- **模型**、**系统提示词（人设）**
- 回复长度（短 40 / 中 80 / 长 140 字）、每轮最多回复（1 / 2 / 3 / 5 条）
- **自动回复**开关：每 12 秒检查一次，自动回复别人在我微博下还没回过的评论
- 「测试连接」：发一条最小请求并显示耗时与模型回复
- 「立即回复待回评论（N）」：一次性把当前待回复全部处理
- 「保存」：校验后写入本机 `state.json`

行为细节：
- 只处理**我发的微博**下、**别人发的**、**尚未被我（手动或 AI）回复过**的评论；跳过自己、跳过 AI 回复、跳过已回复给同一人的评论。
- AI 回复以我的账号发出，带 `replyTo` 和 `IsAi` 标记，评论区显示 **作者 + AI** 标签与 `回复 @xxx`；原评论标记 `RepliedByAi=true`，不会重复回复。
- 每轮自动扫描默认最多 2 条（可调），避免一次刷屏；接口失败时停止本轮并 Toast 中文错误（401 Key 无效 / 404 地址或模型不存在 / 429 频率或额度 / 超时等）。
- 配置随 `state.json` 保存在**运行程序的那台电脑本机**（`%LOCALAPPDATA%\DesktopWeiboCSharp\state.json`）。换电脑后重新填一次同样的 Base URL / Key / 模型即可继续用；Key 只由程序直接发给你填写的 Base URL，不经过第三方。

> **边界说明**：C# 版是离线演示客户端，没有接入微博开放平台，不会读取或发布真实微博。因此 AI 自动回复处理的是本地 `state.json` 里的评论数据（演示账号预置的评论，或后续接入真实数据源后的评论）。它能验证完整的「发现未回评论 → 调大模型 → 写入回复 → 去重」链路；要回复**真实微博**的评论，需要先给客户端接入真实微博 API 数据源（Electron 2.0 已有 OAuth 基础）。

### 4. 其它修正
- 默认数据目录改为 `%LOCALAPPDATA%\DesktopWeiboCSharp`，不再与 Electron 版（`%APPDATA%\desktop-weibo`）共用 `state.json` 互相覆盖。
- 修复登录弹窗「欢迎回来」与五格快捷位重叠的问题（之前未验证到的布局 bug）。
- 版本号升至 **v3.1.0**（标题栏徽标、侧栏、关于页同步）。
- 标题栏、关于页、设置页里删掉「C++ 3.0 已存在」的表述，改为如实描述。

## 运行与构建

直接运行（Windows 10/11 x64，无需安装 .NET）：

```powershell
csharp\publish\DesktopWeibo.exe
```

从源码构建（本机工具链在 `C:\Users\wengu\Tools\dotnet8`，.NET 8 SDK）：

```powershell
$env:DOTNET_ROOT='C:\Users\wengu\Tools\dotnet8'; $env:PATH="C:\Users\wengu\Tools\dotnet8;$env:PATH"
& .\scripts\pack-csharp.ps1          # 生成 csharp\Resources\bundle.zip（assets + data/demo.json）
cd csharp
dotnet publish -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true `
  -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true `
  -p:DebugType=none -p:DebugSymbols=false -o publish
```

截图回归（28 张 → `docs/screenshots/csharp/`）：

```powershell
& .\scripts\shots-csharp.ps1
```

C# 版还支持命令行参数，方便截图/自动化验证：

`--data-dir`、`--theme light|dark|classic`、`--page home|following|hot|messages|profile|favorites|later|drafts|search|group`、`--group <key>`、`--search <词>`、`--open-detail <postId>`、`--open-composer simple|images|schedule`、`--open-modal settings|about|ai`、`--auto-login`、`--login`、`--delete-post <postId>`、`--ai-base <url>`、`--ai-key <key>`、`--ai-model <model>`、`--ai-auto`、`--ai-once`、`--shot <png>`、`--shot-delay <ms>`。

## 截图

`docs/screenshots/csharp/` 共 28 张（1575×1003）：

- `01-home-light` 浅色首页（关注流 28 条，自己的微博带删除）
- `02-search-ninegrid` 九宫格、`03/04` 发微博与定时、`05` 详情与 AI 回复按钮
- `06/07` 深色首页与发布器、`08/09` 经典 2013 皮肤
- `10` 热门、`11` 消息、`12` 个人主页、`13` 草稿、`14` 搜索、`15` 设置、`16` 关于、`17` 登录
- `18` 稍后再看、`19` 收藏、`20` 深色详情
- **`21` 我的关注总览、`22` 科技数码分组时间线、`23` 删除入口**
- **`24/27` AI 自动回复设置（浅色/深色）、`25` 评论 AI 回复按钮**
- **`28` AI 自动回复写入后的详情评论区**

Electron 既有 25 张截图在 `electron/docs/screenshots/`。

## 本轮测试与清理

- 27 张脚本截图全部通过；`28` 用本机 mock OpenAI 服务（`/v1/chat/completions`）实测自动回复：12 条待回评论 → 12 次请求 → 12 条 AI 回复落盘，`pending=0`。
- 删除回归：`--delete-post p12` 后 `posts=29`、`p12` 微博与评论均不存在。
- **未向真实微博发布任何内容**：C# 代码中没有微博 API 调用，本机也没有保存过微博 access token；测试"发布"只写在 `%TEMP%\wbcs_*` 临时数据目录，交付前已全部删除。旧 C# 默认 state（`%APPDATA%\DesktopWeibo\state.json`）也已清除，新默认目录不保留测试数据。若你在真实微博上看到疑似测试帖，请把链接/截图发来，我再帮你核对来源。

## C++ 版为什么没做

上一轮在完成 C# v3.0 的构建、20 张截图与交付说明后，**7200 秒的单轮执行时间预算耗尽**，C++ 版尚未写第一行代码就到达了收尾点；本轮按你的要求优先修改 C# 版，所以 `cpp/` 仍为空。不是技术阻塞：`w64devkit` GCC 16.2、`g++.exe` 已在本机可用。完整说明见 [`docs/过程记录.md`](docs/过程记录.md)。

## 目录结构

```
desktop-weibo/
├─ assets/            # 共享素材：brand / demo / legacy（12 张 2013 旧素材）
├─ data/demo.json     # 10 用户 · 30 微博 · 25 组评论 · 10 热搜
├─ electron/          # Electron 2.0 既有源码、文档、25 张截图（含 docs/旧版对照表.md）
├─ csharp/            # C# WPF v3.1.0 源码、publish/DesktopWeibo.exe
├─ docs/
│  ├─ 过程记录.md
│  └─ screenshots/csharp/  # 28 张
├─ scripts/           # pack-csharp.ps1 · shots-csharp.ps1 · capture-native.ps1
└─ README.md
```

## 获取与版本

- GitHub 仓库（public）：<https://github.com/masterwgj/desktop-weibo>
- C# v3.1.0 Release：<https://github.com/masterwgj/desktop-weibo/releases/tag/csharp-v3.1.0>
  - 资源 `DesktopWeibo-CSharp-v3.1.0-win-x64.zip`（含 `DesktopWeibo.exe` 与 `使用说明.txt`，69.2 MB，SHA-256 `5BCD3E510D58EEA005EA1740B8A40488F658BC48726D3F3AEB40BD0727B49841`）
- Git 标签：`csharp-v3.1.0`；对应提交 `625eed6`（`main` 分支后续仅追加文档提交）。
- 仓库不包含 `legacy/`、`publish/`、`dist/`、`node_modules/`、`csharp/Resources/bundle.zip` 等本地/生成内容。
- Electron 2.0 的本地便携版 exe 仍留在原工程 `new-chat-2\desktop-weibo\dist\`，未上传到 Release。