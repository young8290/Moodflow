# Windows 一期、二期验收记录

范围：Windows 完整版。Android 暂停。自动测试与下面的人工验收分别记账；没有执行的项目保留待验，不能仅按代码或编译结果判通过。

## 可复现的自动验证

| 范围 | 证据 |
|---|---|
| Hub 领域层、原生层、网关、加密与同步协议 | 本机根工作区 649 项通过、7 项明确忽略；全目标严格 Clippy 通过 |
| Hub 前端 | 405 项、静态检查、生产构建与绑定核对通过 |
| 设置程序 | 1,464 项通过、5 项明确忽略；严格 Clippy 通过；通信修复在设置端 PR #2 |
| 便携启动器 | 29 项及 Windows Release CI 通过；适配已随 PR #1 合并 |
| 安装器 | 385 项、Windows/Linux CI、16 项签名策略检查通过；签名证书尚未接入实物 |
| 完整包与安装卸载 | 原生构建 `42696793910` 的 145 文件及逐文件清单通过；同一 run 六阶段及双架构实际 COM 副本、AAP／ARP 权限通过；Setup SHA-256 `75f6892f78ceb057b6156fc5dfc7c9a5b68c106ec165a3653c5a8e3a4d34682e` |
| 三种真实 TSF 宿主 | `42696793910` 普通／AppContainer／LPAC 的令牌、私有 RPC、中文出字、实际编辑回执和同进程换框撤权通过；LPAC 使用明确的三项交互能力 |
| 打包页面 | 同一包经 `42699191085` 核对生产源码后执行十项真实 WebView／原生调用，含后台重复唤起、资料重载、词典、DPAPI 密码库、工作区、离线公式、Buffer 暂存读回、捕获／同步入口；全部通过，冷启动嵌套窗口故障已修复 |
| 完整便携包 | 同一产物制作 144 文件 ZIP，全部内容与已验证构建逐字节一致，无用户资料；原生启动器窗口品牌和响应通过；实际注册／部署操作仍待隔离桌面人工验收 |
| RPC 隔离 | 实际命名管道验证当前用户访问、低完整性拒收；35 项通过；客户端在发送前拒收未验证连接 |
| 捕获与剪贴板 | Windows CI `42665122214` 验证真实合成窗口 WGC、离线 OCR、H.264、敏感剪贴板与较新复制保留 |
| 输入核心 | Rust 1.99.1，Windows 完整工作区 6,425 项通过、0 失败、56 项明确忽略；格式与全目标严格 Clippy 通过 |

安装包、安装／卸载与 TSF 的最终 run、SHA-256 和原始 JSON／阶段报告，统一登记在 [交付清单](../design/xsime-windows-delivery.md)。

`moodflow-package.yml` 的默认路径重新构建全部组件。修复验收夹具时，可手动填写 `reuse_run`：仅接受本仓通过完整构建的 PR 运行；生产文件、完整构建步骤及配套仓固定提交必须一致，下载后再次核对 Setup 哈希。只有文档、CI 编排与明确的测试夹具允许不同。发现生产变更即拒绝复用，须走全构建。

完整包界面作业使用真实发布的核心与 Hub、独立便携目录和合成资料，检查实际 WebView、Tauri 调用、笔记持久化、随包词典、DPAPI 密码库、工作区本地备注与离线公式。仅在隔离 Windows 运行器的子进程环境启用回环 CDP，不改产品设置；不发送在线模型请求，不执行外部文件、不操作剪贴板。报告只保留阶段结果、非密码页截图和应用诊断。夹具代码接入不等于运行通过，须登记实际作业结果。WebView 调试方式参考 [Microsoft WebView2 自动测试说明](https://learn.microsoft.com/microsoft-edge/webview2/how-to/webdriver)。

## 人工桌面验收

使用新的 Windows 测试账户或可恢复 VM、合成资料与独立备份目录，登记 OS、安装包哈希、显示器布局、步骤、实际结果及证据。原始库或已有资料须先独立备份；不要使用真实密码和私人聊天作为测试正文。

| 项目 | 操作与通过条件 | 当前记录 |
|---|---|---|
| 普通输入 | 在记事本、Word、浏览器与企业微信输入五笔、拼音、中英标点及长文；切换方案和输入法后内容完整 | 实包在记事本通过五笔、拼音、中英切换和标点，在 Edge 通过拼音及双输入框切换；Word、企业微信、长文和物理按键待验 |
| Buffer 目标 | 在同应用两个输入框间切换、失焦、切换输入法、打开密码框；旧 Buffer 不向新目标投递。拒收保留正文，未知结果停住，不自动重发 | 三令牌合成 Rich Edit 原始回执通过；第三方真实应用补验待完成 |
| 队列与并击 | 短按发送一块，长按冻结队列；松键、取消、失焦能停止；二三候选与翻页遵循配置。并击不丢键、不吞普通组合键 | 待实际键盘验收 |
| 入口与设置 | 清空、修改并重新注册全局剪贴板、截图、资料库、文字工具快捷键；冲突可见，清空后停止响应 | 实包验证设置页录制、重复提醒、取消和清除，以及四个全局快捷键改绑后的页面导航、注册冲突状态、释放后重新注册和清空失效 |
| 方案与故障 | 预览 Rime ZIP，选择方案并确认；替换源文件后旧预览拒收。对合成损坏用户库显示状态，恢复导出不改原库、不覆盖目标 | 实包通过 Rime 原生导入与词库离线恢复；故障状态与系统文件选择窗口待桌面入口验收 |
| 资料库与文献 | 导入含未知字段的 Markdown，编辑、搜索、导出再导入；两个窗口的旧 revision 拒绝覆盖。断网可本地引用排版，联网 DOI 查询需单独同意 | 待完整桌面往返 |
| 离线翻译 | 断网查中英文词及部分覆盖文本；缺词保留并标明。点击加入 Buffer 后正文待用户发送 | 待桌面验收 |
| 文字与公式 | 未同意不发请求；切模型或地址撤销旧授权，失败保留输入。离线 `\alpha + \beta` 转换；图片超限拒收，结果可预览和编辑后再暂存 | 待真实模型与图片流程 |
| 密码库 | 合成条目验证 15 秒遮蔽、60 秒锁定与剪贴板归属清理；切页面、暂停、锁屏立即锁定；错误恢复短语拒绝，独立备份在新用户下恢复成新库 | 同一 Windows 用户的独立资料目录恢复通过；仍待不同 Windows 用户、桌面及 E 安全评审 |
| 捕获 | 三屏含负坐标与混合 DPI 验证裁剪、标注、贴图、滚动、延时、OCR/二维码、H.264/GIF 和系统声音回环；密码框、锁屏、睡眠、RDP 断开停止，恢复后不自动录制 | 实包通过单显示器区域、单窗口截图、录制、滚动、编辑、密码焦点和实际系统音频回环；多屏、其他音频设备和会话切换待验 |
| 工作区 | 切模块或关窗后 ConPTY 会话继续；明确结束才终止其子进程。第三方 MCP 客户端只能推送，不能读取、搜索、执行或投递；外部正文经审核再入 Buffer | 待第三方客户端与桌面验收 |
| 同步 | 两台设备交替离线修改同一合成条目并同步，败者在冲突区；未下载文件延后而非删除。验证真实 WebDAV 强 ETag；密码库备份默认排除，每次另行勾选且只能加密同步 | 两套独立资料目录和隔离 HTTPS WebDAV 通过；仍待两台设备与自选 WebDAV 账号 |
| 插件 | 来源明确同意后才刷新，安装显示新增能力；撤回后停用并在离线重启后继续限制；本地包不绕过撤回。社区链接由系统浏览器打开 | 公开索引仓已建立，正式公钥及插件上架待配置，待 E 策略评审 |
| 安装与升级 | 全组件、Unicode 空格目录、重装保留、默认卸载保留、明确保留、冲突参数保留、明确删除仅清除自有资料；外部备份保持原样 | 独立 Windows CI 六阶段通过；原始 JSON 已核对 Setup 哈希和全部阶段，无失败、无重启要求 |
| 便携版 | 新目录启动核心、设置与 Hub；升级跳过 userdata/localdata，库仍可打开；退出只停止本目录的程序 | 启动停止重启及双版本真实界面更新通过（见下方记录） |

## 发布所需评审

[AGENTS.md](../../AGENTS.md) 明确要求：“危机词表、禁用词表、提示词的修改至少 2 人评审，其中 1 人是 E”。新增 `hub_templates/prompts/tools.md` 仍需该评审；密码库、同步与市场信任策略还需二期计划要求的 E 安全评审。以上记录不代替签名证书或正式市场密钥的保管、配置与验证。

免费未签名公开测试版 [0.124.1-beta.1](https://github.com/young8290/Moodflow/releases/tag/v0.124.1-beta.1) 已完成全新候选验收。构建 [50518432636](https://github.com/young8290/Moodflow/actions/runs/50518432636) 通过六阶段安装卸载、十项界面和三类 TSF 宿主；[50522015165](https://github.com/young8290/Moodflow/actions/runs/50522015165) 通过便携核心与 Hub 启动、双架构 COM 注册、设置窗口、停止注销和数据保留重启。线上两个发行文件已再次下载并核对 SHA-256。不同版本升级及上表实际桌面、真实账号和签名评审仍需对应的运行材料。

[0.124.1-beta.2](https://github.com/young8290/Moodflow/releases/tag/v0.124.1-beta.2) 新候选已通过上述相同的 Windows 验收。跨版本升级复验 [50962539904](https://github.com/young8290/Moodflow/actions/runs/50962539904) 确认安装版从 beta.1 原地升级后保持自定义资料目录及六个工具模块数据、七个组件产品版本均更新、双架构系统 COM 副本与新版本哈希相同、卸载保留资料。真实设置程序公开更新检查 [50963519128](https://github.com/young8290/Moodflow/actions/runs/50963519128) 确认旧版发现新版及新版已为最新。便携 ZIP 原地跨版本更新 [50964633926](https://github.com/young8290/Moodflow/actions/runs/50964633926) 通过实际启动器 UI、系统文件选择与确认、七个组件版本及启动检查、userdata/localdata 标记保留。原始截图和 JSON 在本机发行证据目录。上表的第三方应用、硬件、外部账号项目继续验收。

beta.2 实际公网 ZIP 的扩展验收 [51007383808](https://github.com/young8290/Moodflow/actions/runs/51007383808) 十五项通过，包含原生 Markdown/BibTeX 往返、旧 revision 拒绝覆盖、密码库密文备份与锁定、加密目录同步及幂等、PowerShell 输出与切页继续运行、明确结束。使用合成独立数据，通过真实 Tauri 调用与终端渲染检查。原始摘要随 beta.2 附件 `hub-ui-smoke.json` 发布。终端空闲提示另有前端修复，进入 beta.3。

[0.124.1-beta.3](https://github.com/young8290/Moodflow/releases/tag/v0.124.1-beta.3) 的 [完整发布验收](https://github.com/young8290/Moodflow/actions/runs/51012575718) 包含从 beta.2 原地升级保留资料、六阶段安装卸载、三类 TSF 与十五项原生运行。四个 Hub 进程同时冷启动收敛为一个，后台重复唤起返回成功。真实 [便携启动、停止、重启](https://github.com/young8290/Moodflow/actions/runs/51016815135) 通过。本机签名前中转与原始记录目录见 [交付清单](../design/xsime-windows-delivery.md)。

真实设置程序的 [公网更新检查](https://github.com/young8290/Moodflow/actions/runs/51021352190) 确认 beta.2 发现 beta.3，beta.3 显示已是最新。使用两个公网 ZIP 的 [便携启动器升级](https://github.com/young8290/Moodflow/actions/runs/51021359341) 通过实际文件选择与确认，七个组件替换完成，核心正常启动，userdata 和 localdata 均保留。两份摘要已附在 beta.3 发布页。

公网 beta.3 ZIP 的 [十六项扩展验收](https://github.com/young8290/Moodflow/actions/runs/51022048278) 验证了本机 MCP HTTP 收件。无凭据及带浏览器来源的请求被拒，认证客户端只看到五个写入工具，推送回执不含消息正文，读取请求被拒。正文可在本机收件会话查看，推送前后 Buffer 内容相同。摘要见发布附件 `public-extended-acceptance.json`。

[0.124.1-beta.4](https://github.com/young8290/Moodflow/releases/tag/v0.124.1-beta.4) [完整候选](https://github.com/young8290/Moodflow/actions/runs/51027506746) 通过六阶段安装与卸载、从 beta.3 原地升级、三类真实 TSF 宿主与十七项界面及原生调用，其中包括合成窗口截图、PNG 导出、离线 OCR 和 MFP 导航打开三个 Buffer 工具页面。独立 [便携运行](https://github.com/young8290/Moodflow/actions/runs/51033504649) 通过。公网包实际 [重复十五项核心功能及截图、MCP](https://github.com/young8290/Moodflow/actions/runs/51035283369)、[设置端更新检查](https://github.com/young8290/Moodflow/actions/runs/51035270587)、[便携启动器原地升级](https://github.com/young8290/Moodflow/actions/runs/51035276171) 全部通过。三份公网复验摘要已附在发布页。

公网 beta.4 的 [十九项扩展验收](https://github.com/young8290/Moodflow/actions/runs/51035981468) 又验证了并击方案原生导入导出、实际应用及旧 revision 拒收，以及 Rime ZIP 预览、内容变化后的旧预览拒收、重新预览并成功导入。文件通过夹具传给真实原生接口，系统文件选择窗口和物理并击另列人工验收。

公网 beta.4 的 [双资料目录验收](https://github.com/young8290/Moodflow/actions/runs/51038096059) 通过全部十项。真实 Hub 交替打开两个独立资料目录，确认离线编辑冲突保留两份正文、恢复为独立笔记、暂缺对象延后下载、删除标记传播且不重复处理。同步默认排除密码库备份，显式勾选后才传输；可用新主密码打开恢复后的新库，错误恢复短语、过期预览和覆盖现有库均被拒绝。运行使用同一 Windows 账户和本地共享文件夹。摘要随 beta.4 发布，文件名为 `windows-data-recovery-acceptance.json`。

公网 beta.4 的 [HTTPS WebDAV 验收](https://github.com/young8290/Moodflow/actions/runs/51039221335) 使用隔离机回环服务和临时系统信任。实包通过 HTTPS 和认证上传加密资料，拒收明文 HTTP、错误登录及弱 ETag。服务返回 412 时本地编辑和远端清单均保留，重试更新后再次运行没有重复上传。初次运行在临时根证书导入时无响应，取消后改用隔离机的非交互证书存储并通过。公开报告为 `webdav-acceptance.json`。

公网 beta.4 的 [捕获复验](https://github.com/young8290/Moodflow/actions/runs/51040842659) 共通过 26 项扩展检查，其中 8 项覆盖单窗口截图和 OCR、二维码识别、取消录制保留空结果、延时后裁剪录制 H.264、裁剪录制 GIF、鼠标裁剪、矩形标注，以及贴图打开后防止误删并在关闭后释放。录制产物核对格式、尺寸、时长和导出字节。使用合成测试窗口，报告随发布页提供，文件名为 `capture-media-acceptance.json`。

公网 beta.4 的 [剪贴板复验](https://github.com/young8290/Moodflow/actions/runs/51087624140) 在隔离桌面写入合成文本和链接，由系统监听器采集，再通过实际 Hub 搜索、收藏、复制、暂存到 Buffer、清空未收藏项与删除指定项。全部 28 项扩展检查通过。报告随发布页提供，文件名为 `clipboard-acceptance.json`。

[0.124.1-beta.5](https://github.com/young8290/Moodflow/releases/tag/v0.124.1-beta.5) 通过 [完整实包构建、安装卸载、beta.4 原地升级、三类 TSF 宿主](https://github.com/young8290/Moodflow/actions/runs/51084073986) 和 [便携启动、停止、注销及重启](https://github.com/young8290/Moodflow/actions/runs/51088516982)。首轮词库检查的输出重定向与捕获界面的等待条件失败，保留原始记录。修正夹具后对同一候选的 [词库四项复验](https://github.com/young8290/Moodflow/actions/runs/51088898365) 和 [Hub 二十四项复验](https://github.com/young8290/Moodflow/actions/runs/51089693588) 通过。词库复验通过实际 CLI 导出和检查、拒绝覆盖既有备份、保留损坏原库、在新库还原并重启读回合成短语。

beta.5 的 [公网扩展验收](https://github.com/young8290/Moodflow/actions/runs/51091125474) 通过 28 项界面与原生检查和 12 项资料恢复与 HTTPS WebDAV 检查。[设置端在线检查](https://github.com/young8290/Moodflow/actions/runs/51091126961) 确认 beta.4 发现 beta.5、beta.5 为当前版本。[便携原地升级](https://github.com/young8290/Moodflow/actions/runs/51091125048) 从公网 beta.4 ZIP 升级到 beta.5，验证组件替换并保留两套数据目录。两个公开发行文件均经无认证重下载核对。

beta.5 的 [长截图与停止录制复验](https://github.com/young8290/Moodflow/actions/runs/51092096666) 通过实包 WGC、系统滚轮、重叠识别和 PNG 导出。合成窗口的 320×240 裁剪区域拼接为 320×528 长图，抽查各拼接边界的像素。GIF 在实际写入帧后提前停止，生成可导出的完整文件并仅登记一个媒体条目。此次共通过 30 项界面与原生检查，另有 12 项资料恢复与 HTTPS WebDAV 检查。

beta.5 的 [录制隐私复验](https://github.com/young8290/Moodflow/actions/runs/51092886019) 在已写入 GIF 帧后切到空的系统密码框，通过 UI Automation 核验焦点。录制被拒绝发布，临时工作目录清理完成，离开密码框后录制也未自动恢复。此次共通过 31 项界面与原生检查，以及 12 项资料恢复与 HTTPS WebDAV 检查。报告为 `capture-privacy-acceptance.json`。

beta.5 的 [系统快捷键复验](https://github.com/young8290/Moodflow/actions/runs/51094739916) 调用设置程序使用的原生设置接口，通过 Windows 发出真实组合键消息，打开剪贴板、捕获、资料库和文字工具页面。重复组合键报告冲突，释放后会重新注册，清空后按键不再导航。测试使用隔离设置，并还原原有快捷键值。此次共通过 33 项界面与原生检查，另有 12 项资料恢复与 HTTPS WebDAV 检查。报告为 `global-tool-hotkeys-acceptance.json`。

beta.5 在 Windows 11 build 26300 的隔离便携资料目录通过系统声音回环。实包录制合成窗口和系统播放的 997 Hz 合成音，导出 H.264 与 48 kHz 双声道 AAC。WebView2 离线解码后在 0.5、1.25、2 秒三处识别同一测试频率。[无音频设备的隔离 CI](https://github.com/young8290/Moodflow/actions/runs/51095613909) 返回 `capture.audio_unavailable` 并清除临时工作目录，未新增媒体记录。该作业通过 34 项界面与原生检查和 12 项资料恢复与 HTTPS WebDAV 检查。报告为 `capture-audio-acceptance.json`。

beta.5 的 Windows 隔离作业使用实际设置 WebView 录制快捷键，核对保存、重复组合提示、Esc 取消和清除。显示器裁剪使用四块合成色，导出 110×101 的 PNG，逐像素核对四色交界，确认越界裁剪被拒且没有新增媒体。首次运行读到了白色背景，调整测试窗口的层级并等待桌面实际绘制后，同一 ZIP 复验通过 36 项界面与原生检查及 12 项资料恢复与 HTTPS WebDAV 检查。[首次作业](https://github.com/young8290/Moodflow/actions/runs/51097566176) · [复验作业](https://github.com/young8290/Moodflow/actions/runs/51098026251) · [公开验收报告](https://github.com/young8290/Moodflow/releases/download/v0.124.1-beta.5/capture-monitor-settings-acceptance.json)

beta.5 在 Windows Server 2022 的系统记事本中通过八项便携与输入验收。测试启动已校验 ZIP，选择实际已注册的 Moodflow 输入法，通过 Windows 键盘事件输入五笔「王」，切换到拼音后输入「你好，」，再切换中英模式追加半角 `abc,`。每个阶段均用 Ctrl+S 保存并从磁盘回读合成文件核对正文。便携停止、双架构注销、保留资料和重启同样通过。[记事本作业](https://github.com/young8290/Moodflow/actions/runs/51099138078) · [公开验收报告](https://github.com/young8290/Moodflow/releases/download/v0.124.1-beta.5/notepad-input-modes-acceptance.json)

同一 beta.5 ZIP 在 Edge 独立资料目录加载本地合成页面，通过 Windows 键盘事件向第一个文本框提交拼音，按 Tab 切到第二框再提交，核对两个框各自保留一份正确正文。DevTools 只读取本地页面的焦点与输入值。记事本、Edge 和便携运行合计十项通过。[实包作业](https://github.com/young8290/Moodflow/actions/runs/51099738002) · [公开验收报告](https://github.com/young8290/Moodflow/releases/download/v0.124.1-beta.5/windows-host-input-acceptance.json)
