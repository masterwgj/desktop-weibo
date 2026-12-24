# 桌面微博 · Desktop Weibo（2013 → 2026）

把 2013 年用 WinForms 写的「桌面微博 v0.1.1」重新做成现代桌面客户端：**Electron、C# / WPF、C++ / Win32 三个版本都能真实连接微博开放平台**，不是演示壳；同时保留蓝鸟图标、水滴背景、五格快捷登录位、2013 经典皮肤，以及原版那句写错的 `桌面微博v0.1.1 copyrihtt:wenguangjie`。

> **状态（2026-12-25）**：三端真实微博功能均已补齐、构建并通过本地 mock 端到端验收，Release 已发布。
>
> | 版本 | 目录 | 技术栈 | 版本号 | Release 资源 |
> |---|---|---|---|---|
> | Electron 版 | `electron/` | Electron 45 + 原生 HTML/CSS/JS | **v2.1.0** | `DesktopWeibo-Electron-v2.1.0-win-x64.zip`（便携版 exe） |
> | C# 原生版 | `csharp/` | C# / WPF / .NET 8 自包含单文件 | **v3.2.0** | `DesktopWeibo-CSharp-v3.2.0-win-x64.zip`（`DesktopWeibo.exe`） |
> | C++ 原生版 | `cpp/` | C++17 + Win32 + WebView2 + WinHTTP | **v3.2.0** | `DesktopWeibo-CPP-v3.2.0-win-x64.zip` |

## 三端都具备的真实微博功能

三端默认都直连 `https://api.weibo.com`，正式运行时不会读取任何 mock 环境变量：

- **真实登录**：微博开放平台 OAuth 2.0 —— 填 App Key / App Secret / 回调地址，打开授权页（或窗口内授权）拿 code 换 Access Token；也支持直接粘贴已有 Access Token。登录窗保留 2013 年的五个快捷位。
- **关注流**：`statuses/home_timeline`。
- **我的关注 / 分组**：`friendships/groups` 真实分组卡片 → `friendships/groups/timeline` 分组时间线；若开放平台返回 10014 等权限错误，自动降级为 `friendships/groups/members` 取成员，再从关注流里按作者过滤，并明确提示「已降级」；不会假装成功。
- **热门**：`statuses/public_timeline`。
- **消息**：`comments/to_me`（评论我的）+ `statuses/mentions`（@ 提到我），点评论通知可打开原微博详情。
- **我的微博**：`statuses/user_timeline`。
- **收藏 / 稍后再看**：`favorites/favorites`、`favorites/create`、`favorites/destroy`；稍后再看为本机列表。
- **搜索**：`search/statuses`。
- **发微博**：纯文本 `statuses/update`；单图走 `statuses/upload` 真实 multipart 上传。
- **转发 / 评论 / 回复**：`statuses/repost`、`comments/create`、`comments/reply`、`comments/show`。
- **点赞 / 收藏 / 关注**：`attitudes/create|destroy`、`favorites/create|destroy`、`friendships/create|destroy`。
- **删除自己的微博**：只对自己发出的微博显示「删除」（卡片按钮或 `…` 菜单），调用 `statuses/destroy`；别人的微博没有删除入口，底层同样校验作者。
- **AI 自动回复（内嵌，任意电脑可迁移）**：在客户端里填大模型 **Base URL / API Key / 模型**（任意 OpenAI 兼容 `/chat/completions`：DeepSeek、OpenAI、通义千问、Moonshot、硅基流动、本地 Ollama 等）。开启后定时拉取我最近微博的 `comments/show`，跳过自己 / 已回复的评论，调用大模型生成回复，再通过 `comments/reply` 真实发出；详情里还可对单条评论生成 AI 回复草稿。配置保存在本机，换电脑重填即可。
- **旧版痕迹**：蓝鸟、水滴背景、五格快捷位、`copyrihtt:wenguangjie`、2013 经典皮肤（浅色 / 深色 / 经典三主题）。

### 三端差异与已知边界

| 项目 | Electron 2.1.0 | C# 3.2.0 | C++ 3.2.0 |
|---|---|---|---|
| 网络层 | 主进程 Node `https`/`fetch`，Token 用系统安全存储加密 | `HttpClient` 原生调用 | C++ 宿主 WinHTTP（前端在 WebView2 中） |
| 微博分组 10014 降级 | ✅ | ✅ | ✅ |
| 真实消息（评论/@） | ✅ | ✅ | ✅ |
| 发微博 | 文本 + 单图 multipart | 文本 + 单图 multipart | 文本 + 单图 multipart |
| 定时发布 | 本机到点发布（离线/实时均支持） | 本机到点发布 | 本机到点发布 |
| 离线演示模式 | 保留（未登录可逛演示数据） | 保留（登录窗「先逛逛」） | 不提供演示数据，只做真实模式 |
| 额外要求 | 无需安装 | Windows 10/11 x64，单文件自包含 | Windows 10/11 + WebView2 Runtime（系统一般自带）；压缩包需保持 `cpp\build` / `cpp\web` / `assets` 目录结构 |

- 微博开放平台按应用权限开放接口：`10014 / 10023` 表示当前应用没有该接口的高级权限（常见于分组时间线、搜索、写接口），三端都会显示中文错误并尽量降级，不会伪造成功；`21327 / 20003` 表示 Token 过期，需要重新授权。
- AI 自动回复只处理**我发出的微博**下、**别人发的**、**未被回复过**的评论；每轮默认最多回复若干条，避免刷屏。
- 发布 / 评论 / 点赞 / 收藏 / 删除等写操作需要你的开放平台应用具备对应权限；没有权限时不会伪造成功。

## 验证：本地 mock 端到端 + 真实平台使用说明

**为什么用本地 mock 验收**：用户明确要求「测试完清除测试用例，不能留在网上」。因此自动化验收只针对仓库里的 `scripts/mock-weibo-server.mjs`（监听 `127.0.0.1:8899`，模拟微博 v2 API、OAuth2 token、multipart 上传、分组 10014 降级与 OpenAI 兼容接口，数据只在内存，重启即清空），**没有向真实微博账号发布任何测试内容**；测试结束后 mock 已关闭。

三端验收结果：

| 版本 | 验收覆盖 | 证据 |
|---|---|---|
| C++ 3.2.0 | 真实 token 登录、关注流、分组卡片、分组 10014 降级、热门、消息、我的微博、收藏、搜索、发文本、multipart 传图、赞、收藏、评论、转发、删除自己微博（含转发的测试微博）、AI 自动回复真实评论、三主题 | 13 张截图 `docs/screenshots/cpp/` |
| C# 3.2.0 | 启动拉取真实关注流/我的微博/热门/收藏/分组/通知、3 个真实分组、分组 10014 降级、AI 自动回复真实评论（`comments/reply`）、删除自己微博（`statuses/destroy`）、单文件发布版脱离仓库冒烟 | 9 张截图 `docs/screenshots/csharp-live/` |
| Electron 2.1.0 | 经登录窗口 paste Token 真实登录、关注流、分组、分组降级、热门、真实 `comments/to_me` 消息并可打开原微博、AI 设置弹窗保存并自动回复真实评论、详情显示 AI 回复、发文本+multipart 上传、赞/收藏/评论/转发、搜索、我的微博卡片菜单删除测试微博（三条测试微博/转发全部清掉） | 13 张截图 + `verify-live.json`（11 项全过）在 `docs/screenshots/electron-live/` |

验收中修复的真实 bug（均只在 mock 上验证，不触碰真实账号）：

- Electron 主进程 `oauth:profile` 把 token 字符串当对象解构，导致真实 Token 登录必失败；已修复为传完整对象。
- Electron 真实模式下自己发的微博被 `!p.isLive` 误排除，导致真实微博没有删除入口；已修复。
- Electron 路由判断漏掉 `following`，导致「我的关注」打不开；已修复。
- Electron 实时模式缺少真实消息页；已补 `comments/to_me` + `statuses/mentions` 消息视图与详情跳转。
- Electron AI 设置里点「自动回复」开关会重绘表单、清掉刚填的 Base URL/Key；已修复为先保存表单再切换。
- C# 单文件 exe 的图片缓存（`data:image/...`）显示空白；已支持 data URI 解码并重抓截图。
- `pack-csharp.ps1` 在 Windows PowerShell 5.1 下 `$PSScriptRoot` 为空、`dotnet restore -r win-x64` 缺目标；已改为 pwsh 运行并先 restore。

真实使用（无需 mock）：

1. 到 <https://open.weibo.com> 创建「网页应用」，拿到 App Key / App Secret，回调地址填自己的合法地址（或使用默认 `https://api.weibo.com/oauth2/default.html`）。
2. 打开客户端登录窗 → 「开放平台授权」：填 App Key / App Secret，点「打开授权页」完成授权，把回调地址里的 `code` 粘回换取 Access Token；也可以直接粘贴已有 Access Token。
3. 登录后即可使用全部真实功能；AI 回复在设置里填你自己的大模型 Base URL / Key / 模型并开启自动回复。

## 运行与构建

### Electron 2.1.0

```powershell
# 运行源码（原工程含 node_modules）
cd C:\Users\wengu\DoubaoWork\chats\2026-12-25\new-chat-2\desktop-weibo
node_modules\.bin\electron.cmd .

# 构建便携版 exe -> dist\桌面微博-2.1.0-便携版.exe
node_modules\.bin\electron-builder.cmd --win portable --x64
```

仓库中的 `electron/` 为源码（不含 `node_modules`）；`electron/docs/screenshots/` 为 2.0 旧截图。真实链路验收脚本为 `electron/scripts/capture-driver.js` 的 `live` 流程（仅用于 mock）：

```powershell
$env:WB_CAPTURE='1'; $env:WB_CAPTURE_FLOW='live'; $env:WB_START='login'
$env:WB_API_BASE='http://127.0.0.1:8899/2/'; $env:WB_USER_DATA="$env:TEMP\wb-el-live"
node scripts\mock-weibo-server.mjs 8899   # 另开窗口
node_modules\.bin\electron.cmd .
```

### C# 3.2.0

```powershell
$env:DOTNET_ROOT='C:\Users\wengu\Tools\dotnet8'; $env:PATH="C:\Users\wengu\Tools\dotnet8;$env:PATH"
pwsh .\scripts\pack-csharp.ps1          # 生成 csharp\Resources\bundle.zip（assets + data/demo.json）
cd csharp
dotnet restore -r win-x64
dotnet publish -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true `
  -p:IncludeNativeLibrariesForSelfExtract=true -p:EnableCompressionInSingleFile=true `
  -p:DebugType=none -p:DebugSymbols=false --no-restore -o publish
```

CLI 参数：`--data-dir`、`--theme light|dark|classic`、`--page home|following|hot|messages|profile|favorites|later|drafts|search|group`、`--group <key>`、`--search <词>`、`--open-detail <postId>`、`--open-composer simple|images|schedule`、`--open-modal settings|about|ai`、`--auto-login`、`--login`、`--delete-post <postId>`、`--ai-base <url>`、`--ai-key <key>`、`--ai-model <model>`、`--ai-auto`、`--ai-once`、`--shot <png>`、`--shot-delay <ms>`。真实模式测试可加环境变量 `WB_API_BASE=http://127.0.0.1:8899/2/` 指向 mock。

### C++ 3.2.0

```powershell
g++ -std=c++17 -O2 -mwindows -I"C:\Users\wengu\Tools\webview2sdk\pkg\build\native\include" `
  cpp\main.cpp -o cpp\build\DesktopWeiboCPP.exe `
  -lwinhttp -lole32 -loleaut32 -luuid -lshell32 -lshlwapi -lcomdlg32 -lgdi32 -luser32 -ladvapi32
# 并把 C:\Users\wengu\Tools\webview2sdk\pkg\build\native\x64\WebView2Loader.dll 放到 cpp\build\
```

运行 `cpp\build\DesktopWeiboCPP.exe`；页面在 `cpp\web\`（使用 `../../assets` 因此需保持仓库/压缩包目录结构）。CLI：`--web <dir>`、`--shot <png>`、`--shot-delay <ms>`、`--page <route>`、`--theme classic|dark|light`。测试用环境变量：`WB_API_BASE`、`WB_OAUTH_TOKEN_URL`、`WB_OAUTH_AUTHORIZE_URL`、`WB_MOCK_TOKEN`、`WB_MOCK_UID`、`WB_MOCK_AI_BASE`、`WB_MOCK_AI_KEY`、`WB_MOCK_AI_MODEL`、`WB_TEST_ACTIONS`（仅验收脚本传入，正式运行不设置）。

## 仓库结构

```
desktop-weibo/
├─ assets/                 # 共享素材：brand / demo / legacy（2013 旧素材）
├─ data/demo.json          # 离线演示数据
├─ electron/               # Electron 2.1.0 源码（main: ai.js/weibo.js/main.js/preload.js；renderer 现代 UI；scripts/capture-driver.js）
├─ csharp/                 # C# WPF 3.2.0 源码（WeiboLive.cs、LiveUi.cs、AiReply.cs、AiFeatures.cs、PostCard.cs、Modals.cs…）
├─ cpp/                    # C++ 3.2.0 源码：main.cpp（Win32 + WebView2 + WinHTTP）、web/{index.html,style.css,app.js}
├─ scripts/                # mock-weibo-server.mjs · pack-csharp.ps1 · shots-csharp.ps1 · capture-native.ps1
├─ docs/
│  ├─ 过程记录.md
│  └─ screenshots/         # cpp/ 13 张、csharp-live/ 9 张、electron-live/ 13 张 + verify-live.json、csharp/ 3.1 旧图
└─ README.md
```

## 获取与版本

- GitHub 仓库（public）：<https://github.com/masterwgj/desktop-weibo>
- 历史版本：C# v3.1.0 Release <https://github.com/masterwgj/desktop-weibo/releases/tag/csharp-v3.1.0>
- 本轮三个 Release：
  - Electron v2.1.0：<https://github.com/masterwgj/desktop-weibo/releases/tag/electron-v2.1.0> · `DesktopWeibo-Electron-v2.1.0-win-x64.zip`（118,444,358 字节，SHA-256 `3448E0D4148A7336B6AA61AFD1C867D40256F1CAC886A7AEF9F0E3BB04AC4CEC`）
  - C# v3.2.0：<https://github.com/masterwgj/desktop-weibo/releases/tag/csharp-v3.2.0> · `DesktopWeibo-CSharp-v3.2.0-win-x64.zip`（68,908,462 字节，SHA-256 `7415F79D6DB05E53AADFCFEFE09CB868B0F45381D338215907374633A95A5756`）
  - C++ v3.2.0：<https://github.com/masterwgj/desktop-weibo/releases/tag/cpp-v3.2.0> · `DesktopWeibo-CPP-v3.2.0-win-x64.zip`（8,160,129 字节，SHA-256 `6937F2F4E1957B17E6C17869F5039BDAB246D573A8473C8B1444268D288FC26B`）
- 仓库不包含 `legacy/`、`publish/`、`dist/`、`node_modules/`、`csharp/Resources/bundle.zip`、`cpp/build/` 等本地/生成内容；原工程 `legacy/` 含旧版 AppKey/AppSecret，绝不入库。