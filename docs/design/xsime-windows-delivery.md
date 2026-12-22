# XSIME Windows 完整版交付清单

范围：Windows 一期、二期；Android 应用源码暂停。本表区分实现、自动运行证据和人工验收，不把未执行的检查登记为通过。
需求依据：[一期计划](xsime-feature-port-plan.md)、[二期计划](xsime-extended-plan.md)、[Buffer](buffer.md) 和 ADR 0057。

## 实现范围

| 模块 | 已实现 | 运行验证与剩余边界 |
|---|---|---|
| Buffer W1–W4 | 输入目标和修订号、绑定授权、实际编辑回执、拒收／未知保留、英文与退格、长按冻结队列、取消和节奏 | 纯逻辑与协调器回归通过；真实 TSF 出字、实际投递、一次性回执和换框撤权通过；物理键盘及第三方应用待验 |
| 候选与并击 | 候选矩阵、统一导航、图形化键位编辑、复制及 JSON 导入导出、revision 冲突保护 | 核心和前端回归通过；实际组合键与长按待验 |
| 剪贴板 | 全局入口、搜索、收藏、删除、复制、显式暂存；采集默认关闭 | 公网包通过 Windows 剪贴板采集和管理；系统快捷键改绑打开页面、冲突、重新注册与清空失效通过 |
| 导入与恢复 W7／W9／W10 | Rime ZIP 预览确认与源哈希复验、安装逐文件数据清单、用户库异常提示、只读恢复导出 | 公网包预览、源变化拒收及确认导入通过；beta.5 实包验证词库离线导出、检查和还原；故障提示与系统文件选择待桌面验收 |
| 资料库与文献 | Markdown 未知字段保留、笔记和资源、全文搜索、revision、CSL JSON／BibTeX、七种引用格式、明确同意后的 Crossref DOI 查询 | 原生保存重载、Markdown 与 BibTeX 导入导出、revision 冲突通过；10,000 文件搜索指标及公开 DOI 冒烟通过；系统文件选择待验 |
| 离线词典 | CC-CEDICT 125,394 条、繁简中英文反查、缺词提示、有界查询、明确暂存 Buffer | 完整包 Windows CI 返回 China；索引、源哈希、署名和 CC BY-SA 4.0 随包验证 |
| 密码库 | Argon2id／XChaCha20-Poly1305／DPAPI、自动锁定、限时显露、TOTP、敏感剪贴板、独立新密钥加密备份 | 公网包由加密备份恢复到独立资料目录并重新解锁通过；18 组 TOTP、隔离系统剪贴板测试通过；E 安全评审与不同 Windows 用户恢复待验 |
| 捕获 | WGC／DXGI、区域／延时／滚动、标注、钉图、OCR／二维码、H.264／GIF、可选系统声音回环 | 公网包通过单显示器像素裁剪、单窗口 WGC、滚动拼接、OCR／二维码、编辑、录制导出和系统声音回环；多屏 DPI、RDP、锁屏睡眠待验 |
| 工作区 | AI 聊天、本地备注、只写外部收件、只写 MCP 接口、DPAPI、ConPTY 与 Job 限制、OSC52 拒收 | 发布包本地备注、PowerShell 运行及切页继续、MCP HTTP 只写收件通过；第三方 MCP 客户端及在线模型待验 |
| 同步 | 文件夹／HTTPS WebDAV、强 ETag 与 CAS、端到端加密、冲突副本、删除标记；独立加密密码备份每次另选 | 公网包通过双资料目录的离线冲突、延迟下载、删除传播和备份选入，以及隔离 HTTPS WebDAV 认证、强 ETag 和重试；两台设备与自选账号待验 |
| 文字与公式 | 生成、改写、问答、翻译、作诗、图片提示词、LaTeX、文献来源；精确模型、逐次同意、撤销、隐私和危机闸门 | 真实包离线公式与默认不联网通过；网关、图片规整及来源校验通过；收费模型与实际图片流程待验 |
| 插件与社区 | Ed25519 签名目录、明确公钥、能力确认、到期／回退／撤回保护、离线重启限制、系统浏览器社区入口 | 回归通过；公开索引仓已建立，正式市场公钥及插件上架、E 信任策略评审待完成 |
| 安装与签名接入 | 全组件 Moodflow 品牌和版本、来源许可、x64／x86 TSF、静态 CRT、签名流水线；默认卸载保留、显式删除且保留优先 | 原生完整构建、145 文件清单和六阶段安装卸载通过；尚无商业签名证书 |

外部文字一律经用户审核后明确暂存 Buffer，暂存不授予目标投递权限。真实账号、原始库和用户桌面不作为自动测试材料。

## Windows 公开测试版

[0.124.1-beta.5](https://github.com/young8290/Moodflow/releases/tag/v0.124.1-beta.5) 已发布，源码 `1a27f4c1e45bc8df77367ac6bb6640d4883a8187`。`backup inspect` 现可在服务退出后读取恢复包清单。[完整构建](https://github.com/young8290/Moodflow/actions/runs/51084073986) 通过六阶段安装与卸载、从 beta.4 原地升级保留自定义资料目录和三类 TSF 宿主。[同包界面复验](https://github.com/young8290/Moodflow/actions/runs/51089693588) 通过 24 项，[词库恢复复验](https://github.com/young8290/Moodflow/actions/runs/51088898365) 通过 4 项，[便携启动停止与重启](https://github.com/young8290/Moodflow/actions/runs/51088516982) 通过。发布脚本将复验报告同时绑定原始构建编号和 ZIP 内的二进制哈希。

| 公开发行资产 | 字节 | SHA-256 |
|---|---:|---|
| `Moodflow-Setup-0.124.1-beta.5.exe` | 49,614,345 | `ab1aa73d20642e623ee4e2eed5da9941dfd2e04e46ba72f035418bbf050a3e18` |
| `Moodflow-Portable-0.124.1-beta.5.zip` | 58,026,651 | `8b6947a3d1bea8feb980d0605f6282e5132bb62acc20c501286f30dce2f9c20b` |

签名前中转包和验收原始报告位于 `dist/public-0.124.1-beta.5-51084073986/`。两份公开下载与构建哈希一致。[公网扩展验收](https://github.com/young8290/Moodflow/actions/runs/51091125474)、[设置端发现新版](https://github.com/young8290/Moodflow/actions/runs/51091126961) 和 [便携启动器从 beta.4 原地升级](https://github.com/young8290/Moodflow/actions/runs/51091125048) 均通过。公开测试版未签名。

同一公开 ZIP 新增设置页快捷键录制、单显示器精确裁剪、系统记事本五笔／拼音／中英输入和 Edge 双文本框拼音的运行证据。[捕获与设置报告](https://github.com/young8290/Moodflow/releases/download/v0.124.1-beta.5/capture-monitor-settings-acceptance.json) · [记事本与 Edge 报告](https://github.com/young8290/Moodflow/releases/download/v0.124.1-beta.5/windows-host-input-acceptance.json)

[0.124.1-beta.4](https://github.com/young8290/Moodflow/releases/tag/v0.124.1-beta.4) 已发布，源码 `66bbdc3a7d524e3720dc59a0507b6bf961dd9fdd`。Buffer 浮窗可直达资料库、离线词典、文字与公式。截图兼容修复按运行环境探测可选 WGC 属性。早期实包在隔离 Windows 上出现窗口捕获失败，修复后 [51027506746](https://github.com/young8290/Moodflow/actions/runs/51027506746) 通过实际截图、PNG 导出与离线 OCR，十七项界面与原生验收均通过。六阶段安装卸载、从 beta.3 原地升级保留资料、三类真实 TSF 宿主及 [便携运行](https://github.com/young8290/Moodflow/actions/runs/51033504649) 同时通过。可选属性的系统版本要求见 [Microsoft WGC 文档](https://learn.microsoft.com/en-us/uwp/api/windows.graphics.capture.graphicscapturesession.includesecondarywindows?view=winrt-26100)。

| 最新公开发行资产 | 字节 | SHA-256 |
|---|---|---|
| `Moodflow-Setup-0.124.1-beta.4.exe` | 49,614,891 | `9d6ae4ddf83dea1e98f17f3c760c065fbf91abbfa30f3d7aeb70fb392ef37861` |
| `Moodflow-Portable-0.124.1-beta.4.zip` | 58,026,866 | `b627a84cd02c1b87517800bb204e9ace16d0ae6a23f214c8641e332c8bfb87ed` |

签名前中转包、原始验收记录和已复核 SHA-256 的公网下载保存在 `dist/public-0.124.1-beta.4-51027506746/`。主仓 [输入法 CI](https://github.com/young8290/Moodflow/actions/runs/51027507960) 与 [Hub CI](https://github.com/young8290/Moodflow/actions/runs/51027507797) 均通过。

[0.124.1-beta.3](https://github.com/young8290/Moodflow/releases/tag/v0.124.1-beta.3) 已发布，源码 `2e3da19bf407caba49025717d650c509e79a9cc2`。终端空闲状态提示以及 Windows Hub 多进程冷启动竞态已修复。初次候选 [51007771891](https://github.com/young8290/Moodflow/actions/runs/51007771891) 捕获到两个 Hub 同时初始化。重建后的 [51012575718](https://github.com/young8290/Moodflow/actions/runs/51012575718) 通过四路冷启动唯一实例、后台唤起、十五项运行验收、六阶段安装卸载、从 beta.2 保留用户资料升级及三类真实 TSF 宿主。[便携运行验收](https://github.com/young8290/Moodflow/actions/runs/51016815135) 通过注册、设置、停止注销及保留数据重启。无认证公网下载的字节与验证通过的产物一致。

| 公开发行资产 | 字节 | SHA-256 |
|---|---|---|
| `Moodflow-Setup-0.124.1-beta.3.exe` | 49,612,439 | `c47c3fb4d02f7f596f68d5aa0aa598122fd2f82eb925aaa90c6d906b3f4b0235` |
| `Moodflow-Portable-0.124.1-beta.3.zip` | 58,024,884 | `068457fdf62e89dadf309ca977c28ed6ab92f1e5153a7712ab6cb0f917590f8e` |

签名前中转包和原始验收记录在 `dist/public-0.124.1-beta.3-51012575718/`。主仓 [输入法 CI](https://github.com/young8290/Moodflow/actions/runs/51012575443) 及 [Hub CI](https://github.com/young8290/Moodflow/actions/runs/51012575536) 通过。

[0.124.1-beta.2](https://github.com/young8290/Moodflow/releases/tag/v0.124.1-beta.2) 已发布，源码 `a39d3750f46d4e6f767149e9a7ef0fdbf3c4c2db`，设置端 `1c95a0af6d931e31803e6b83daa230d89d6f2e5f`。构建 [50958590037](https://github.com/young8290/Moodflow/actions/runs/50958590037) 的安装包、六阶段安装卸载、十项原生界面和三类 TSF 宿主成功。其初次跨版本验收因以隐藏窗口方式启动 quiet 向导而超时，保留失败记录；改为正常窗口方式重验同一 SHA-256 安装包 [50962539904](https://github.com/young8290/Moodflow/actions/runs/50962539904)，四项全部通过，无需重启。便携验收 [50961903200](https://github.com/young8290/Moodflow/actions/runs/50961903200) 全部通过。设置程序 [50958547196](https://github.com/young8290/moodflow-setting/actions/runs/50958547196) 1,466 项通过、5 项明确忽略；公开客户端在线检查 [50963519128](https://github.com/young8290/Moodflow/actions/runs/50963519128) 验证 beta.1 发现 beta.2、beta.2 已是最新。

| 公开发行资产 | 字节 | SHA-256 |
|---|---:|---|
| `Moodflow-Setup-0.124.1-beta.2.exe` | 49,613,162 | `d1e06218909ffc734697c88b6797ea4d895b4110aad3ddccb3c74829507438e6` |
| `Moodflow-Portable-0.124.1-beta.2.zip` | 58,020,620 | `fc0e5a6a2f55fac1533a7fdc071e2d5987a26b50ca1b7e00ac336c8f151f7ce5` |

两个资产的 GitHub 上传摘要及公网重新下载结果均匹配；原始报告和中转包位于 `dist/public-0.124.1-beta.2-50958590037/`。实际便携启动器 ZIP 升级 [50964633926](https://github.com/young8290/Moodflow/actions/runs/50964633926) 使用两个公网 ZIP 完成 UI 文件选择与确认，全部组件替换，升级后核心启动，userdata/localdata 保留。公开插件目录 [moodflow-plugins](https://github.com/young8290/moodflow-plugins) 已建立，初始审核流程 [50959359615](https://github.com/young8290/moodflow-plugins/actions/runs/50959359615) 通过，正式市场签名密钥及首批插件待配置。

公网 beta.2 ZIP 的扩展验收 [51007383808](https://github.com/young8290/Moodflow/actions/runs/51007383808) 十五项通过，新增 Markdown 导入导出与冲突、BibTeX 导入导出、密码库加密备份、加密文件夹同步（同意拒收、第二次运行不重复传输）、PowerShell 实际输出、切页存活和结束。早期终端夹具在精简环境下输入后未观察到输出；修订后通过。另发现终端空闲错误提示缺陷，在 `21f9ed1b` 修复，已通过前端测试、静态检查、生产构建。修复纳入 beta.3 候选。

[0.124.1-beta.1](https://github.com/young8290/Moodflow/releases/tag/v0.124.1-beta.1) 已公开发布。源码固定为 `4328cdb9eb82bf21b8be8fdce4ae51bea4b5546d`。构建及安装、界面、三类 TSF 宿主验收见 [50518432636](https://github.com/young8290/Moodflow/actions/runs/50518432636)，实际便携启动/停止/重启验收见 [50522015165](https://github.com/young8290/Moodflow/actions/runs/50522015165)。GitHub 上传摘要和发布后未认证的公网下载均与实测产物一致。

| 公开发行资产 | 字节 | SHA-256 |
|---|---:|---|
| `Moodflow-Setup-0.124.1-beta.1.exe` | 49,598,229 | `e42e97a4a553bfa0dd408b4b8f901a4218a6e64e715bf2dc01b24b6d697d405c` |
| `Moodflow-Portable-0.124.1-beta.1.zip` | 58,014,977 | `7e43faa85266af7b1d69a16b70c3002f0e2337ed24eb162202b18e0455b42395` |

发布页附带 `latest.json`、`distribution.json`、`acceptance.json`、发布说明以及两份 SHA-256 校验文件。签名前的中转包与原始验收记录保存在本机 `dist/public-0.124.1-beta.1-50518432636/`。设置端 CI [50518115544](https://github.com/young8290/moodflow-setting/actions/runs/50518115544) 1,465 项通过、5 项明确忽略。本版本为未签名公开测试版；不同版本间升级继续验收。

## 历史开发包与启动修复

完整构建：[42696793910](https://github.com/young8290/Moodflow/actions/runs/42696793910)，源码 `8d80978`，PR 合并树 `40941197`。构建、安装卸载、界面和三类真实 TSF 作业全部通过。
本机交付目录：`dist/Windows-Full-0.124.1-beta-dev.40941197/`。

| 开发产物 | 字节 | SHA-256 |
|---|---:|---|
| `Moodflow-Setup-0.124.1-beta-dev.40941197.exe` | 49,451,481 | `75f6892f78ceb057b6156fc5dfc7c9a5b68c106ec165a3653c5a8e3a4d34682e` |
| `Moodflow-Portable-0.124.1-beta-dev.40941197.zip` | 57,943,171 | `aa7aad035c17e7306098ad3caea8c69351e90d93e71b6e63e180d05262e28c86` |

两者附标准 `.sha256`。安装包只读验证 145 个文件、全部自有组件和逐文件数据清单；便携包使用同一验证产物及现有打包函数生成，144 个文件逐字节比对一致，不含 userdata、localdata 或私有凭据。设置、便携启动器、核心、Hub、捕获助手和双架构 DLL 的产品身份与版本统一。本机未运行安装器或注册 TSF。

冷启动故障已修复：单实例 WM_COPYDATA 回调曾在首次 WebView 的 COM 消息泵中嵌套创建窗口，且把核心 `--background` 唤起错误地转成打开小组件。`e59048b`／`8d80978` 修正后台请求策略，并用有界队列将显式二次请求排在首次创建之后；同一 CI 环境原先稳定失败，修复后基本八项和补强十项均通过。逻辑与 rustfmt 分开提交。旧 `b39e846e`／`4c659044` 包仅用于故障复现。

## 已核对的运行证据

| 验证 | 实际结果 |
|---|---|
| 输入核心 | Rust 1.99.1，Windows 全工作区 6,425 通过、0 失败、56 明确忽略；格式和全目标严格 Clippy 通过 |
| Hub 根工作区 | 后台唤起策略新增回归后 649 通过、0 失败、7 明确忽略；最终队列版本完整回归和严格 Clippy 通过 |
| 前端 | 405 项、静态检查、生产构建和原生绑定核对通过 |
| 设置端／便携端／安装器 | 分别 1,464／29／385 项；设置端 5 项明确忽略；相应严格 Clippy、Windows 构建和安装器 Linux 构建通过；16 项签名策略通过 |
| 最新完整包三种 TSF 身份 | `42696793910` 真实 TSF 作业通过，原始报告 ZIP SHA-256 `12cac9fe68ecfd9b21058d505dbc23d76f40a4714db93f2fd9f1b6b90f5fe7d2`；逐项核对 token、private-rpc、ready、delivered、switched、finish、passed |
| 安装与实际 COM 副本 | 同一 run 六阶段通过，无失败和重启要求；x64／x86 实际注册 DLL 哈希匹配，AAP 与 ARP 读执行权限设为强制断言并通过；原始报告 ZIP SHA-256 `0cac39bd571fbe578c73ac58a8bdb6d6e9dc957fc43a4c1761713caebb68d7a2` |
| 完整包实际页面与原生调用 | [42699191085](https://github.com/young8290/Moodflow/actions/runs/42699191085) 比较生产源码和构建定义后复验同一包，十项全通过：资料保存／重载、词典、DPAPI 密码库、工作区备注、离线公式、明确暂存 Buffer 往返、捕获／同步入口、后台二次唤起；原始 ZIP SHA-256 `f1d5c68390c06acd1fb58d45ad5d09daa82f5975f80534904501379fc633fe2c` |
| 设置与便携原生窗口 | 本机隔离副本的设置窗口标题为 Moodflow 输入法设置；新包便携启动器标题为 Moodflow 输入法便携启动器，均响应正常；打开启动器未自行启动或注册核心 |
| 捕获与剪贴板 | Windows CI `42665122214` 验证专用合成窗口 WGC、离线 OCR、H.264、敏感剪贴板及较新复制保留 |

三种 TSF 身份分别为普通 `0:0`、AppContainer `1:0`、LPAC `1:1`，使用真实注册 DLL、码表引擎和系统 Rich Edit。LPAC 声明 `lpacCom`、`registryRead`、`lpacAppExperience`；AAP-only 文件仍拒收，私有设置 RPC 只允许普通身份。结果不覆盖任意无能力 LPAC 或所有第三方应用。详情见 [宿主说明](../../moodflow_tsf/tests/README-e2e.md)。

安装六阶段：Unicode／空格目录全组件安装、重装保留、默认卸载保留、明确保留、冲突参数保留优先、明确删除仅清自有资料并保留外部备份。核对 Setup 哈希后才执行。

复用产物只用于明确测试夹具变化：必须比较原构建的所有生产文件、完整构建定义和配套固定提交，下载后再次核对哈希。任何生产变化都需重新完整构建，不能仅借旧包的绿色结果。

## 配套仓库与交付门

| 组件 | 固定来源与审阅入口 |
|---|---|
| 主仓 | [Windows PR #109](https://github.com/young8290/Moodflow/pull/109) 已合并；beta.5 固定 `1a27f4c1e45bc8df77367ac6bb6640d4883a8187` |
| 设置程序 | `1c95a0af6d931e31803e6b83daa230d89d6f2e5f`，通信修复、beta 更新发现及限流回退；GPL-3.0 来源和图标许可保留 |
| 便携启动器 | `28f9600c20bfc943cd46102856082fafc18653c5`，[#1](https://github.com/young8290/moodflow-portable/pull/1) 已由维护者合并；MIT 许可保留 |
| 安装器 | `c7d0d0cd50c036f2405e3fb457e9863d1300e87e`，[#2](https://github.com/young8290/wind-installer/pull/2) 已合并；产品身份由清单定义 |

签名接入已完成；用户尚未购买证书，当前为未签名公开测试版。正式市场信任公钥与签名目录待配置。

[AGENTS.md](../../AGENTS.md) 明确要求：“危机词表、禁用词表、提示词的修改至少 2 人评审，其中 1 人是 E（产品书 15 第 5 节）。”新增 `hub_templates/prompts/tools.md` 保留待审；密码库、同步及市场策略另待 E 安全评审。自动测试不替代这些评审。

后续真实应用、物理键盘、多显示器／音频／会话、两设备账号和正式发布条件，统一登记在 [Windows 验收记录](../test/windows-xsime-acceptance.md)。公开测试版按已验证的产物发布；后续修改依维护者要求直接提交 `main`。
