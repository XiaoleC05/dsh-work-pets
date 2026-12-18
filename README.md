# dsh-work-pets

DSH 右侧栏 2.5D 等距动物办公室：按真实会话活动显示角色，并提供项目内的新建与恢复入口。

> 兼容 DSH 0.3.0-rc.3 · 当前版本 0.3.0 · 源码 [XiaoleC05/dsh-work-pets](https://github.com/XiaoleC05/dsh-work-pets) · [变更日志](CHANGELOG.md) · [MIT 许可](LICENSE)

## 本轮重构

| 项目 | 0.2.x | 0.3.0 |
|---|---|---|
| 画面 | 204×160 平面像素场景，32px 雪碧图，整数倍放大 | 960×560 等距 2.5D 舞台，12×10 格世界坐标，连续缩放 |
| 空间 | 两行三列工位平铺 | 六个工位 + 办公区、茶室、运动区、休息区、入口 |
| 动效 | `steps()` 跳帧、像素化位移 | 连续缓动入座/离场，`cheer` / `fail` 过渡，减少动态效果 |
| 层次 | 整图背景 + 角色贴图 | 桌子与角色按世界深度排序，桌子可遮挡角色下身 |
| 角色 | 6 物种像素帧图集 | 可选高分辨率动作帧；未提供时使用代码生成的圆润 2.5D 占位角色 |
| 数据 | 回合用 `since` 识别 | 宿主投影新增单调 `turnId`，同毫秒相邻回合可区分 |
| 美术 | 仓库内像素生成脚本 | 不含最终美术；按 [2.5D 美术契约](docs/ART-CONTRACT.md) 用可选背景/前景/角色帧替换 |

当前仓库的 2.5D 房间、桌子和角色是**代码生成的占位美术**，不是最终绘制稿；正式美术按要求留给外部交付，不需要改状态、座位与会话逻辑。

## 功能

- 六个固定工位，主工位和五个子智能体工位；活跃角色从入口缓动入座，结束后停顿再离场。
- 动作由真实状态决定：思考、读取、写入、终端、联网、通用忙碌、等待、完成、失败；搜索类工具归入读取动作。
- 等待用户处理的角色显示橙色 `!` 提示与等待提醒；子智能体完成、失败、取消或阻止后显示可关闭的结果提醒。
- 子智能体可从等待/完成提醒或详情卡直接进入对应会话；主智能体只在等待、阻止或出错时提示。
- 点击角色打开详情卡：名称、物种、状态、本轮耗时、并行调用数、待办进度与子智能体入口。Esc 关闭并恢复焦点。
- 选择 DSH 已登记的工作区新建空白会话，或恢复当前项目最近会话。
- 保留原生右侧栏、键盘操作、`prefers-reduced-motion`、隐藏页暂停动画与中英文界面。
- 窄栏适配：舞台连续缩放；极窄栏下只保留等待中或选中角色的名字胶囊，完整名称仍在 `aria-label` 与 Tooltip 中；分区标签在更窄时隐藏。
- 真实状态边界：茶室、运动区、休息区是环境分区，不凭空产生“摸鱼/健身”等角色行为；只有真实活跃智能体会出现在画面中。

预览（占位美术，实际客户端渲染截图）：

![2.5D 办公室预览](docs/preview.zh.png)

## 安装

本包在 Workbench 受管目录中（`work-pets`）。唯一安装源是独立仓库 GitHub Releases：tag `work-pets-v0.3.0`，资产 `dsh-work-pets-0.3.0.tgz`。

已安装时在 Workbench 插件管理检查更新到 0.3.0；首次安装可从 Release 下载资产，在 DSH 的 Plugins 页面选择 Add plugin 选中该资产，或调用 `plugin_manager` 的 `install_bundle` 操作。开发时也可选择本目录。

## 配置

没有必填的 loader 配置；办公室开关偏好保存在本机 `localStorage` 的 `dsh.work-pets.open`。

## 开启与提醒

- 默认手动开启。首次安装或偏好为空（`null`）时不会自动打开，也不会抢占右栏焦点；从会话标题栏的门图标手动打开后才记为 `open`。之后在宽屏会话标题栏挂载时，办公室才会按 `open` 恢复并聚焦对应右栏页签。点击门图标或页签关闭后记为 `closed`，不再自动打开。
- 完成/失败提醒只存在于办公室页签挂载期间，不是后台通知。关闭页签或组件卸载后不会保留旧提醒，也不会补发。
- 同一智能体只保留最新一条完成提醒，最多同时显示 3 条；新一轮开始或智能体重新忙碌时会清除它的旧完成提醒。主智能体不显示“已完成/已取消”等普通结果卡，只保留等待、阻止、出错等需要处理的提示；主智能体卡不显示“进入会话”按钮。子智能体的等待/完成提醒仍可“进入会话”。
- 角色入场/离场动画约为 0.6–0.8 秒；`cheer`/`fail` 约 0.56 秒后自动进入离场。减少动态效果时跳过动画，由兜底状态推进。

## 数据与状态

- 宿主投影 `workPets`（`src/host/office-projection.js`）只记录：阶段、时间、未完成工具调用的类别、结果与 `turnId`；`STATE_VERSION` 为 2。
- `turnId` 仅在 `turn/start` 时递增，`turn/end` 后保留，用于区分同一毫秒内的相邻回合。`turnId` 缺失时客户端回退到旧的 `since` 比较。
- 客户端读取当前会话树、活动状态、工具类别、等待交互标记、工作区名称、会话标题与会话状态。界面不显示项目路径，不读取提示词、工具参数或结果正文。
- 新建与恢复操作通过 DSH 的工作区和会话导航接口完成，遵循 DSH 的权限检查。
- 插件只在本机 `localStorage` 保存办公室开关偏好 `dsh.work-pets.open`。不发起网络请求，不上传任何数据。

## 美术交付

`assets/manifest.json` 是 v2 形式：舞台、分区、六个工位、入口、角色色板与可选美术槽。当前 `stage.art` 和 `actors.*.art` 为 `null`，因此使用代码占位渲染。

正式美术只需在 `assets/` 放入文件并在清单里填入路径：

- `stage.art.backdrop`：960×560 的完整静态 2.5D 场景（不含角色）。
- `stage.art.foreground`：可选 960×560 透明前景，用于桌面前挡板等遮挡角色下身的元素。
- `actors.<species>.art.clips.<action>`：每物种、每动作的透明动画帧（建议 344×440，动画 WebP/APNG，12–24 fps）；动作键为 `think/read/write/terminal/net/work/wait/cheer/fail`。

完整尺寸、对齐、层序、校验与替换步骤见 [docs/ART-CONTRACT.md](docs/ART-CONTRACT.md)。美术素材应原创，不复用或描摹腾讯 Marvis 的角色、图标、界面或商标。

## 开发与验证

```powershell
npm.cmd test
npm.cmd run check
npm.cmd run build
```

- `npm run build` 先运行只读的 `scripts/check-assets.mjs`（校验 manifest v2、素材引用、路径与 3 MiB 预算），再运行 `scripts/build-client.mjs` 生成 `client.js`。
- 项目不再包含像素绘制器、像素 PNG 素材或 `image-rendering: pixelated` / `steps()` 帧动画。
- 测试覆盖等距投影、清单校验、深度排序、连续缓动与轮次匹配、清单/状态存储、详情卡、Tooltip 与客户端打包不变量。
- 建议在 DSH 右栏与窄栏各检查一次：角色/桌面遮挡、点击详情卡与 Esc 焦点恢复、Tooltip、等待与完成提醒、`prefers-reduced-motion`。可运行 `node scripts/build-client.mjs` 后用本地空壳页加载 `client.js` 做浏览器走查。

## 兼容性

目标环境为 DSH 0.3.0-rc.3、Node.js 22；需要宿主的右侧栏槽位、工作区导航、会话导航接口，以及接受投影 `stateVersion: 2` 后的新 `turnId` 字段。集成测试覆盖槽位、标签页与投影 schema；浏览器走查使用与宿主同版本的 React 19 与真实客户端产物，未改动用户正在运行的 DSH 窗口。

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
