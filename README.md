# dsh-work-pets

DSH 右侧栏 2.5D 等距动物办公室与值班控制台：用真实会话状态驱动六个工位、三个候场位和运营台，并提供项目内的新建与恢复入口。

> 兼容 DSH 0.3.0-rc.3 · 当前版本 0.4.0 · 源码 [XiaoleC05/dsh-work-pets](https://github.com/XiaoleC05/dsh-work-pets) · [变更日志](CHANGELOG.md) · [MIT 许可](LICENSE)

## 版本演进

| 项目 | 0.2.x | 0.3.0 | 0.4.0 |
|---|---|---|---|
| 画面 | 204×160 像素网格，32px 雪碧图 | 960×560 等距 2.5D 舞台，连续缩放 | 同舞台；新增候场区，前景/标签/动态深度 z-index 分层 |
| 空间 | 两行三列平铺 | 六工位 + 办公区/茶室/运动区/休息区/入口 | 22 节点、21 条边的走廊图寻路；最多 9 人上舞台；入口→工位/候场→工位按路线移动 |
| 溢出 | 只显示文本列表 | 列表显示未入座者 | 前 3 位进候场区，工位空出后按等待队列晋升；剩余才进队列 |
| 角色 | 物种绑死工位 | 仍按工位选物种 | 身份绑定 persona；候场、晋升、离场、重入都不换物种与动作素材 |
| 值班台 | 无 | 舞台、详情卡、溢出列表、项目工作台 | 值班概览条、可搜索筛选名册、近期动态、快捷键帮助 |
| 数据 | 回合用 `since` | 投影 v2：`turnId` | 投影 v3：`hostTurn/step/stepCount/callCount/failedCount`；等待类型细分 approval/question/plan-review/other |
| 构建 | 单作用域拼接 | 确定性换行 + 素材校验 | 零依赖静态 ESM 打包器，模块独立作用域；构建后无需手工维护模块列表 |
| 测试 | 86 项 | 114 项 | 控制台、空间调度、投影统计、打包器与浏览器冒烟脚本 |

当前仓库的 2.5D 房间、桌子、候场区和角色仍是**代码生成的占位美术**，不是最终绘制稿；正式美术按要求留给外部交付。`stage.art`、`actors.*.art` 保持 `null`，没有新增美术素材。

## 功能

### 2.5D 舞台与空间调度

- 960×560 等距舞台，12×10 格世界坐标；六个工位、办公区、茶室、运动区、休息区、候场区、入口。
- 主智能体固定在主工位；子智能体按首次出现顺序获得工位。前 5 位入座，第 6–8 位在入口左侧候场区候场，第 9 位起进入队列。
- 工位空出时，等待队列队首晋升；候场区空位由队列顺序补齐，已在座者不换桌。候场和晋升全程沿走廊图路线移动，不再直线穿过桌椅。
- 角色身份绑定不可变物种 persona：根智能体为水豚，子智能体首次出现时按当前使用次数最少、平手按物种顺序分配（依次为猫头鹰、河狸、狐狸、青蛙、小鸭，之后循环）。晋升、离场、重入都不变色。
- 桌子与角色按世界深度计算 z-index；移动中的角色用 WAAPI 跟随路线点更新遮挡；前景图、分区标签、Tooltip 固定在独立层级。
- 动作由真实状态决定：思考、读取、写入、终端、联网、通用忙碌、等待、完成、失败；搜索类工具归入读取动作。
- 等待用户处理时显示橙色 `!` 气泡、等待提醒与等待类型（批准 / 回答 / 计划确认 / 其他）。

### 值班台

- **值班概览条**：显示等待你、进行中、新结果三个数字；错误/加载限定语原地提示；屏读友好，不抢焦点。
- **值班名册**：覆盖所有在岗者（主工位、子工位、候场、队列），固定顺序不随状态跳动；可按等待/进行中筛选、按名称（NFKC + 忽略大小写）搜索；空态与筛选空态可重置。
- **近期动态**：仅在本次页签挂载期间记录开始值班、等待、继续、新一轮、完成/失败/取消/阻止；最新在前，最多保留 30 条、预览 5 条可展开；清空只清显示、不重放历史；根会话切换清空。只使用本机观察时间，不伪装成宿主时间戳。
- **详情卡**：名称、物种头像、状态、等待类型、本轮耗时、待办进度、并行调用数、本回合调用与失败次数、子智能体入口。Esc 关闭并恢复最近触发器焦点。
- **提醒**：子智能体完成/失败/取消/阻止后可关闭结果提醒并可进入会话；主智能体只在等待、阻止或失败时提示。等待与完成提醒只存在于办公室页签挂载期间，不是后台通知。

### 键盘与无障碍

- 舞台演员使用 roving tabindex：方向键在演员间循环移动焦点，Home/End 到首尾，Enter/Space 打开详情。
- 名册同样使用单一 Tab 停靠点；上/下/Home/End 移动，Enter/Space 打开详情；`/` 在名册区域聚焦搜索；搜索框 Esc 先清空搜索。
- 页签内 `?` 打开或关闭快捷键帮助；Esc 关闭帮助并归还 opener 焦点。
- 注册 DSH 原生快捷键 `workPets.focusRoster`：桌面三平台默认 `Ctrl/⌘ + Shift + F`，Web macOS/Windows 默认 `Ctrl/⌘ + Alt + F`（避开宿主 `session.fork` 占用的 Web `primary+shift+KeyF`），不绑定 Web Linux；仅页面区域生效；由 `ctx.shortcuts.register` 管理，若冲突或不可用则优雅隐藏。帮助面板读取 DSH 快捷键 catalog，用户改键后会显示实际键帽。
- 所有新增控件使用 `:focus-visible` 焦点环与文字状态；不读取聊天输入、终端或编辑器的按键；帮助面板/搜索框消费 Esc 时 `preventDefault + stopPropagation`，详情卡忽略已被消费的 Esc。
- `prefers-reduced-motion: reduce` 下停止动画与停留计时，直接落位或离场；隐藏页签/页面不可见时暂停 WAAPI 与 JS watchdog，恢复后从剩余时间继续。
- 窄栏连续缩放（300px 右栏下舞台约 276×161）；极窄时非等待/未选中角色名字胶囊与分区标签隐藏，完整信息仍在 Tooltip、aria-label、名册和详情卡中。深色/浅色主题使用 DSH token，不再强制 `color-scheme:light`。

### 会话与项目

- 选择 DSH 已登记的工作区新建空白会话，或恢复当前项目最近会话。
- 新建与恢复通过 DSH 的工作区和会话导航接口完成，遵循 DSH 的权限检查。
- 真实状态边界：茶室、运动区、休息区只是环境分区，不凭空生成“摸鱼/健身”等角色行为；只有真实活跃智能体会出现在舞台或候场区。

预览（占位美术，实际客户端渲染截图）：

![2.5D 办公室与值班台预览](docs/preview.zh.png)

## 安装

本包在 Workbench 受管目录中（`work-pets`）。唯一安装源是独立仓库 GitHub Releases：tag `work-pets-v0.4.0`，资产 `dsh-work-pets-0.4.0.tgz`。

已安装时在 Workbench 插件管理检查更新到 0.4.0；首次安装可从 Release 下载资产，在 DSH 的 Plugins 页面选择 Add plugin 选中该资产，或调用 `plugin_manager` 的 `install_bundle` 操作。开发时也可选择本目录。

从 0.3.0 升级：`workPets` 投影的 `stateVersion` 由 2 升到 3，DSH 会跳过版本不匹配的旧缓存并从会话日志重建该投影（依据安装版缓存源码；未在用户当前窗口实机重载验证）。

## 配置

- 没有必填的 loader 配置。
- 办公室开关偏好保存在本机 `localStorage` 的 `dsh.work-pets.open`。
- 新控制台的筛选、搜索、展开、帮助面板与值班动态均为内存状态，不写入 localStorage；全局快捷键通过 DSH 快捷键设置改键。

## 开启与提醒

- 默认手动开启。首次安装或偏好为空（`null`）时不会自动打开，也不会抢占右栏焦点；从会话标题栏的门图标手动打开后才记为 `open`。之后在宽屏会话标题栏挂载时，办公室才会按 `open` 恢复并聚焦对应右栏页签。点击门图标或页签关闭后记为 `closed`，不再自动打开。
- 完成/失败提醒只存在于办公室页签挂载期间，不是后台通知。关闭页签或组件卸载后不会保留旧提醒，也不会补发；近期动态同样随页签卸载丢失。
- 同一智能体只保留最新一条完成提醒，最多同时显示 3 条；新一轮开始或智能体重新忙碌时会清除它的旧完成提醒。主智能体不显示“已完成/已取消”等普通结果卡，只保留等待、阻止、出错等需要处理的提示；主智能体卡不显示“进入会话”按钮。子智能体的等待/完成提醒仍可“进入会话”。

## 数据与隐私

- 宿主投影 `workPets`（`src/host/office-projection.js`）的 `STATE_VERSION` 为 3。状态只包含：`turn`、`turnId`、`since`、未完成调用类别表 `calls`、`ended`、`endedAt`、`hostTurn`、`step`、`stepSince`、`stepCount`、`callCount`、`failedCount`。
- `turnId` 仅在 `turn/start` 时递增，`turn/end` 后保留；同毫秒相邻回合可区分，旧数据回退 `since`。
- `callCount` 统计回合内每个 `tool/call` 事件（不存工具名或参数）；`failedCount` 只统计 `surfaceOp === 'append'` 且 `message.isError === true` 的 `tool/result`（含无配对调用的恢复失败结果；压缩替换不重复计数）。
- 宿主的 `pendingInteraction` 只读取 `.kind` 并映射为 approval/question/plan-review/other，不读取 `questions`、`reason`、`displayReason`、`toolName` 等字段。
- 客户端读取当前会话树、活动状态、工具类别、等待类型、工作区名称、会话标题与会话状态。界面不显示项目路径，不读取或存储提示词、消息正文、工具参数或结果正文。
- 宿主投影只读事件白名单字段（`event.type/time/seq/surfaceOp`、`data.turn/step/callId/name`、`data.reason.kind`、`data.message.toolCallId/isError`）；不读 `arguments`、`content`、`stream`、`meta`、`error` 详情等。
- 不发起网络请求，不上传任何数据，不新增埋点。

## 美术交付

`assets/manifest.json` 为 v3：在 0.3 的舞台、分区、六工位、入口、角色色板与美术槽之上，新增 `navigation`（22 节点 / 21 边）与 `standby` 候场节点，新增 `standby` 分区。`seats[].species` 现在只作工位主题色，角色外观由 persona 决定。

正式美术仍通过同样的可选槽接入，不需要改状态、座位或寻路逻辑：

- `stage.art.backdrop`：960×560 完整静态 2.5D 场景（不含角色，含六个工位、候场区与全部设施）。
- `stage.art.foreground`：可选 960×560 透明前景，用于桌面前挡板等。
- `actors.<species>.art.clips.<action>`：每物种、每动作透明动画帧（建议 344×440，动画 WebP/APNG，12–24 fps）；动作键 `think/read/write/terminal/net/work/wait/cheer/fail`。

完整坐标、节点表、对齐、层级、校验与替换步骤见 [docs/ART-CONTRACT.md](docs/ART-CONTRACT.md)。美术素材应原创，不复用或描摹腾讯 Marvis 的角色、图标、界面或商标。

## 开发与验证

```powershell
npm.cmd test
npm.cmd run check
npm.cmd run build
node scripts/local-browser-regression.mjs   # 可选：本机 Edge/Chrome + DSH 安装版 React 19 冒烟，缺环境自动 SKIP
```

- `npm run build` 先运行只读的 `scripts/check-assets.mjs`（校验 manifest v3、素材引用、路径与 3 MiB 预算），再由 `scripts/build-client.mjs` 用零依赖打包器从 `src/client/client-runtime.js` 自动解析模块图并生成 `client.js`；无需手工维护模块列表。
- 打包器只支持受控的具名静态 `import`/`export` 子集：模块各自独立作用域，缺导出、循环依赖、default/namespace/动态 import 等会在构建期带 `文件:行` 报错；不支持 `export const a = 1, b = 2` 多声明符。
- `client.js` 在 LF/CRLF 检出下逐字节一致；`test/build-determinism.test.js` 与 `test/module-bundler.test.js` 覆盖打包确定性与作用域隔离。
- 开发文档见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)，记录模块图、状态机、投影字段与隐私边界。
- 浏览器冒烟脚本可选；本机没有 DSH 安装包或 Edge/Chrome 时自动 `SKIP`，不进入发布包。

## 兼容性

目标环境为 DSH 0.3.0-rc.3、Node.js 22；需要宿主的右侧栏槽位、工作区导航、会话导航、`ctx.shortcuts.register` 与快捷键 catalog 接口。集成测试覆盖槽位、标签页、快捷键注册/清理与投影 schema；浏览器走查使用与宿主同版本的 React 19 与真实客户端产物，未改动用户正在运行的 DSH 窗口。

## 卸载

在 DSH 插件管理器中移除 `dsh-work-pets`，或调用 `plugin_manager` 的 `remove_bundle` 操作并指定该包名。

移除插件后如需清除办公室偏好，可在 DSH 开发者工具控制台运行 `localStorage.removeItem('dsh.work-pets.open')`。

## 设计参考

只借鉴空间与交互方向，不使用其任何图片、角色、商标或界面素材：

- [Marvis 官网](https://marvis.qq.com/)
- [腾讯云开发者社区：腾讯 Marvis 深度体验](https://cloud.tencent.com.cn/developer/article/2672940)
- [上证报：腾讯推出操作系统层级 AI 助手 Marvis](https://m.cnstock.com/commonDetail/718134)

## 许可

代码与代码生成的占位 2.5D 图形、截图采用 MIT 许可。见 [LICENSE](LICENSE)、[素材许可](docs/ART-LICENSE.md) 与 [CHANGELOG.md](CHANGELOG.md)；源码在 [XiaoleC05/dsh-work-pets](https://github.com/XiaoleC05/dsh-work-pets)。
