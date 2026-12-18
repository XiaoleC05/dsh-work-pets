# 架构说明（0.4.0）

本文描述 `dsh-work-pets` 0.4.0 的模块边界、数据流、调度与运动状态机，以及测试与隐私边界。面向维护者；美术交付细节见 [ART-CONTRACT.md](ART-CONTRACT.md)。

## 1. 总览

```text
DSH host events ──► office-projection.js (host, stateVersion 3)
                         │  projection values.workPets
                         ▼
DSH 会话/状态源 ──► office-store.js ──► office 快照 {busy, placements, personas, outcomes, …}
                                           │
                     ┌─────────────────────┼──────────────────────────┐
                     ▼                     ▼                          ▼
            OfficeScene 舞台              DutyBar / DutyRoster      ActivityFeed / ShortcutHelp
       （寻路运动状态机 + ActorNode）    （纯模型 + 受控组件）       （内存观察日志 + 快捷键帮助）
                     │
                     ▼
              buildStageObjects → DeskNode / ActorNode（WAAPI + 动态 z-index）
```

- **宿主端**只有投影模块 `src/host/office-projection.js`，无 UI、无网络。
- **客户端**由 `src/client/client-runtime.js` 作为唯一入口，打包器自动收集可达的具名导入模块，生成单文件 `client.js`。
- **界面美术**保持 `null` 槽位；所有占位房间、桌子、分区、候场位由代码绘制。0.4.0 未新增素材。

## 2. 目录与模块

| 区域 | 文件 | 职责 |
|---|---|---|
| 宿主 | `src/host/office-projection.js` | 事件 → `workPets` 投影 v3；白名单字段；统计、等待类型、缓存 |
| 共享 | `src/shared/iso.js` | 等距投影与矩形/多边形投影 |
| 共享 | `src/shared/scene.js` | manifest v3 严格校验、美术槽与素材引用收集 |
| 客户端-基础 | `session-panel.js`、`agent-tree.js`、`office-controller.js` | 工作区/会话快照、根与子智能体树、右侧栏开关与页签控制器 |
| 客户端-状态 | `seat-plan.js`、`office-store.js`、`motion.js` | 纯动作派生与等待类型；placement/persona 调度；office 快照与提醒；动作映射、完成判定、结果压缩 |
| 客户端-舞台 | `stage-model.js`、`navigation.js`、`office-styles.js` | 深度/z-index、对象构建、Dijkstra 路线与 WAAPI 关键帧、全部 CSS |
| 客户端-交互 | `tooltip.js`、`detail-card.js` | 本地 shared Tooltip；详情卡（等待类型、回合统计、焦点恢复） |
| 客户端-值班台 | `duty-summary.js`、`duty-bar.js`、`roster-model.js`、`duty-keyboard.js`、`duty-roster.js`、`activity-log.js`、`activity-feed.js` | 概览计数；名册排序/筛选/键盘；观察日志 reducer；动态列表 |
| 客户端-快捷键 | `office-shortcuts.js`、`shortcut-help.js` | DSH 命令描述与 resolve 探针；帮助按钮/面板与上下文键位说明 |
| 客户端-入口 | `client-runtime.js` | 舞台/占位渲染、Actor/Desk 组件、运动状态机、console 组装、插件 `apply` |
| 构建/校验 | `scripts/build-client.mjs`、`scripts/lib/module-bundler.mjs`、`scripts/check-assets.mjs`、`scripts/check-syntax.mjs` | 静态 ESM 子集打包、素材/manifest 校验、语法检查 |
| 可选 QA | `scripts/local-browser-regression.mjs` | 本地无头 Edge/Chrome + DSH React 19 的真实产物冒烟（不进发布包） |

### 打包器约束

`scripts/build-client.mjs` 只把 `src/client/client-runtime.js` 可达的具名静态 `import`/`export` 打进 `client.js`：

- 支持 `import { a, b as c } from './x.js'`、`export const/function/class`、`export { a as b }`、跨行与尾逗号。
- 拒绝 default/namespace/副作用导入、裸导入、动态 `import()`、`import.meta`、`export *`、`export let/var`、多声明符 `export const a = 1, b = 2`、循环依赖。
- 每个模块生成独立 factory 作用域（`__wp_define` / `__wp_require`），缺失导出与重复导出在构建期以 `文件:行` 报错。
- React 只由外层 `require('react')` 注入一次，模块内不可导入 React。
- 归一换行后逐字节确定性；LF/CRLF 检出产物一致。当前 0.4.0 为 **23 个模块**，顺序：`motion → session-panel → agent-tree → seat-plan → office-store → tooltip → iso → stage-model → navigation → detail-card → constants → office-controller → office-styles → duty-summary → duty-bar → roster-model → duty-keyboard → duty-roster → activity-log → activity-feed → office-shortcuts → shortcut-help → client-runtime`。
- 构建前 `check-assets.mjs` 校验 manifest v3 与素材预算（3 MiB）；当前 0 个美术引用。

## 3. 投影 v3 与隐私边界

`src/host/office-projection.js`：

- `STATE_VERSION = 3`。state 与 view 都含 `turn/turnId/since/calls/ended/endedAt` 和新增 `hostTurn/step/stepSince/stepCount/callCount/failedCount`；严格 schema 拒绝多余字段与原型键。
- 只读取事件白名单：`event.type/time/seq/surfaceOp`、`data.turn/step`、`data.name`（仅映射为工具类别）、`data.callId`（仅与进行中调用配对）、`data.reason.kind`、`data.message.toolCallId/isError`。不读取 `arguments`、`content`、`stream`、`meta`、`error` 详情、`reason.reason` 等。
- `turn/start` 重置回合统计并读取 `turn`；`turn/end` 保留统计并清 step；`step/*` 管理步骤；回合内每个 `tool/call` 事件 `callCount+1`（不受 32 个开放调用上限与 ID 正则限制）；只有 `surfaceOp === 'append'` 且 `message.isError === true` 的 `tool/result` 才 `failedCount+1`（无配对调用也计；replace/缺少 surfaceOp 不计）。
- 计数遇到 `Number.MAX_SAFE_INTEGER` 饱和；无关事件返回同一 state 引用，view 由 `WeakMap` 按 state 引用缓存。
- `pendingInteraction` 只读取 `.kind` 并映射为 `approval | question | plan-review | other`；没有 `kind` 当 `'other'`；无交互为 `null`。

客户端侧：

- `office-store.js` 只把 `running`、等待布尔与 `waitKind` 短字符串交给 `activityOf`；不把 `pendingInteraction` 富对象带进快照。`signature` 只序列化派生后的 `active`、`placements`、`personas`、`outcomes` 与加载/错误位。
- 快照中 `agent` 仅含 `agent-tree.js` 从公开会话树/subagent catalog 收集的 `id/parentId/depth/ready/createdAt/mode/name/label`；`activity` 仅含派生动作、计数、时间与 `waitKind`；`todos` 仅派生 `{done,total}`。
- `activity-log.js` 只在内存保留最近 30 条观察事件；`tracked` 只存 `present/waiting/turnId/agent` 和公开字段子集；`at` 是 `Date.now()` 的客户端观察时间，不伪装成宿主事件时间。清空只清 `entries`。
- 浏览器 `localStorage` 唯一键为 `dsh.work-pets.open`；其余控制台状态在 React state 内，随页签卸载丢弃。无网络请求、无 `eval`/`new Function`/动态 `import`/`innerHTML`/`console.*`。

## 4. 工位、候场与 persona 调度

`src/client/seat-plan.js`（纯函数）：

1. `activityOf(status, view)`：派生 `{active, action, waiting, parallel, turnId, since, ended, waitKind, callCount, failedCount, hostTurn, step, stepCount, stepSince}`。`action`：waiting → `wait`；running 且投影尚未 active → `preparing`；工具类别映射 `terminal/write/read/net/work`，否则 `think`/`work`。
2. `planPlacements(previous, candidates, standbySlots)`：
   - 根在 `office-store` 单独固定到 `main`，子候选按顺序入六个子工位（`sub1..sub5`）。
   - 上一轮 `standby` 中仍活跃的人保持槽位；队列 = 上一轮 `standbyOrder` 余下 + 上一轮 `overflow` + 新候选（去重、保持顺序）。
   - 空出的工位由队列队首晋升；空出的候场槽由队列顺序补入；队尾剩余进 `overflow`。已在座者不换桌；返回 `{seats, standby, standbyOrder, overflow}`，不修改输入。
   - `standbySlots` 默认由 manifest 的 `navigation.nodes.filter(kind === 'standby')` 顺序派生。
3. `planPersonas(manifest, activeIds, previous, rootId)`：
   - 返回新 `Map<agentId, species>`，保留历史分配；不修改 `previous`。
   - 根用主工位物种（当前 `capybara`）；根切换时调用方传空 Map。
   - 子池为 `actors` 键去掉根物种，按当前活跃使用次数最少、平手按池顺序；已分配子智能体不换。

`office-store` 将结果写入快照：`seats`（兼容旧字段）、`placements`、`personas`、`overflow`（兼容旧字段）；signature 包含它们，只有派生值变化时才通知订阅者。根切换会重置 placements/personas 基础。

## 5. 寻路与舞台对象

- `assets/manifest.json` v3 的 `navigation`：`entrance` + 12 个走廊 + 3 个候场 + 6 个工位 = 22 节点；21 条无向边。校验强制从入口 BFS 全部可达、无自环/重复边、desk 节点坐标等于 `seats[].cell`、standby 槽位由节点派生。
- `compileNavigation` 计算无向边权（两端投影的逻辑屏幕长度）；`shortestPath` 为稠密 Dijkstra，等成本按节点 id 序列稳定打破；`planTravel` 把 placement 解析为图端点，工位若 `seat.cell` 与图节点不一致时在首/尾补点；返回的 `from/to` 是图节点 id。
- 时长 `clamp(round(lengthPx * 1.5), 520, 1300)`；同 placement 为单点零时长；`routePointAt` 按累计屏幕弧长取点；`routeKeyframes` 相对基准点（入场/晋升 `route.to`，离场 `route.from`）生成 WAAPI `translate3d` 关键帧。
- `buildStageObjects(manifest, plan, items, speciesById)`：
  - `items` 为 `id → item` 的 Map；`plan = {seats, standby}`；`speciesById` 为 personas Map。
  - 返回 desk/actor 对象：`key`（`desk:<seat>` / `actor:<id>`）、`depth`、`zIndex = depthZIndex(depth)`、`placement`、`anchor`、`point` 等；按 raw depth → order → key 稳定排序。
  - 不在新 plan 中的离场记录可用 `item.placement` 等锚点提示继续渲染；同座位交接时旧人与新人同时出现。
  - 旧 3 参数调用仍兼容，现有旧测试保留。

## 6. 运动状态机（`client-runtime.js`）

每个有舞台位置的忙碌角色在 `recordsRef` 中有一条记录：

```text
{ agent, activity, todos, species, placement, fromPlacement, phase, route, token }
```

`phase ∈ present | enter | promote | cheer | fail | leave`。记录是命令式 ref；状态变化后 `bumpMotion()` 触发重新渲染，`buildStageObjects` 由当前记录构造舞台对象。

| 快照变化 | 结果 |
|---|---|
| 根首次加载/根切换 | 清空记录、提醒、选中；为所有已放置的忙碌角色建 `present`（无入场动画） |
| 新活跃且有 placement | `enter`：`entrance → placement` 路线；减少动态效果时直接 `present` |
| 新活跃但无 placement（overflow） | 不建记录、不上舞台；仅进名册、概览、活动日志 |
| 忙碌且 placement 改变（候场→工位） | `promote`：`fromPlacement → placement` 路线；persona 保持不变 |
| 忙碌且同 placement | 更新 agent/activity/todos/species，不重启动画 |
| 原离场/停留中又变忙碌 | 取消旧动画，回到 `present` |
| 忙碌 → 不忙碌，结果 done/failed | `cheer` / `fail` 停留 560ms，然后自动 `leave`（沿路线回入口） |
| 忙碌 → 不忙碌，其他结果/无 | 直接 `leave` |
| `leave` 完成 | 从记录删除；若被选中则清空选择 |
| 减少动态效果运行中切换为 reduce | 遍历记录：仍忙碌 → `present`；离场者 → 直接删除 |
| 离开页签/页面隐藏 | `ActorNode` 暂停 WAAPI、清除停留定时器与 watchdog；恢复后从 `currentTime` 继续并重算剩余超时 |
| 动画 API 不可用/抛错/路线为空 | `setTimeout(0)` 兜底完成，状态机直接进入下一阶段 |

每个移动记录分配自增 `token`；`ActorNode` 的 WAAPI `finished` 与 watchdog 都回调 `onMotionDone(id, token)`，`completeMotion` 只在 `record.token === token` 时生效，避免过期回调推进新动画。移动优先用 **按钮自身** 的 WAAPI `transform`（`fill:'both'`），基准位于终点（入场/晋升）或起点（离场）；Tooltip 在移动期间禁用，落位后恢复。

### ActorNode 细节

- 位置：`left/top` 根据 `object.anchor * scale` 计算；缩放变化时仅用 `effect.setKeyframes` 重算路线关键帧，不重启动画；左侧/顶部 React 更新随缩放同步。
- 深度：静态 `style.zIndex = object.zIndex`；动画运行期间 rAF 读取 `effect.getComputedTiming().progress` → `routePointAt` → 屏幕 y → `depthZIndex(depth)` 更新按钮 zIndex；结束状态回到对象静态值。世界项外层不设 z-index/transform。
- 停留（cheer/fail）：CSS 内联动画 `wp-cheer`/`wp-fail` 560ms，由 JS 定时器推进状态机；page 不可见/页签隐藏时暂停计时。
- 无障碍：按钮 `aria-label` 含角色名、动作与等待类型；`data-selected`、`data-action`、`data-phase`、`data-wp-actor-index`；Tooltip 是按钮的 React 兄弟节点。
- 分区 chip 固定在 z-index 96，前景 94，Tooltip 100；`.wp-office-scene` 使用 `color-scheme: inherit` 与 DSH hover/焦点 token。

## 7. 值班台与快捷键

- `summarizeDuty(office, noticeCount)`：遍历 `office.busy`，`waiting=activity.waiting`，`working` 为其余；`recent` 截断为 0–3 的完成提醒数；纯函数。
- `buildRoster(office)`：有 `placements` 时按 `seats main→sub1..5 → standbyOrder → overflow → 剩余 busy` 排；行 `{id, agent, activity, seatId, spotId, placement}`；无视旧 `office.overflow` 与 `placements` 叠加。无 `placements` 的旧快照走兼容分支。`filterRoster` 将查询做 NFKC+trim+lowercase，对名称 `includes`。
- `DutyRoster`：受控过滤/搜索/roving 焦点在组件内；`nameOf` 接收 row；`/` 在名册非输入区聚焦其搜索框；搜索非空时 Esc 清空并消费事件；行离场时焦点按同索引后继/前驱/标题兜底迁移。
- `DutyBar`：`dl` 统计 + 可选加载/错误限定语；屏读 live 区只播报 working/waiting，不重复播报每个数字；有完成提醒时 live 置 `off`，由提醒单独播报，避免同一次结果触发两段 polite 播报。名册 live 区仅在筛选/搜索收窄时开启，未筛选时保持 `off`。
- `activity-log` reducer：首次/根切换只建基线；busy 新出现 → `arrived`/`waiting`；waiting 边沿 → `waiting`/`resumed`；非等待时 `turnId` 双侧存在且变化 → `newTurn`；离开且上次 present、outcome 的 ended 合法 → `outcome`。顺序为 busy 边沿 → outcome，条目最新在前，上限 30。
- `ActivityFeed` 预览 5 条，展开/收起；清空只调用 `clearActivityEntries`（保留 tracked，避免重放 arrived），之后把焦点移到 `h2`。
- `office-shortcuts.js` 生成 DSH `ShortcutCommand`：
  - id `workPets.focusRoster`，`regions:['page']`，`modals:[]`。
  - 默认：桌面三平台 `primary+shift+KeyF`；Web macOS/Windows `primary+alt+KeyF`（避开宿主 `session.fork` 的 Web `primary+shift+KeyF`）；不声明 `web:linux`。
  - `resolve` 在 modal 非空、`context.region` 非 `page`、探针抛错/返回 falsy 时返回 `{status:'pass'}`；否则 `{status:'handled', run}`，焦点只在 registry 调用 `run` 时才移动。
  - `apply` 在 `ctx.effect` 内注册并清理 disposer（函数或 Promise）；`resolveFocus` 只探测当前可见 OfficeScene 登记的可聚焦搜索框。
- `OfficeScene` 订阅 `ctx.shortcuts.catalog`（若提供）并通过 `useSyncExternalStore` 读取本命令的 `keys`；catalog 可用时以实际 `keys` 为准（未绑定或条目缺失就隐藏全局行，不回退静态键）；只有 catalog 完全不可用时才在注册成功后回退静态默认键。
- 快捷键帮助按钮/面板是非模态文档流 section；面板挂载后聚焦自身，Esc 或关闭按钮消费事件并调用 `onClose`，root 负责把焦点还给 opener（若已断开则回帮助按钮；用帮助按钮关闭时归还该按钮）。`?` 从办公室页签根打开/关闭帮助；`/` 由 root 统一聚焦名册搜索（输入控件内不抢），名册自身也支持在名册区域按 `/`。
- 根键盘优先级：帮助打开时 root 在捕获阶段优先消费 Esc（先关帮助并归还 opener）→ 搜索框 Esc 清空（仅非空）→ DetailCard 文档监听关闭详情（忽略 `defaultPrevented`）。输入控件、可编辑区域与 `.xterm` 不处理 `?`；`?` 忽略长按重复；Ctrl/Meta/Alt/组合输入不处理页签快捷键。
- 舞台演员按 logical placement 顺序编号（main → sub1..5 → standby-1..3 → 其他离场/过渡 actor）；方向键/Home/End 移动焦点时更新 `focusedActorId` 与唯一 tab stop；详情关闭归还 trigger 后仍保持该 actor 为 tab stop。演员离场/根切换导致焦点掉到 body 时，按最后索引落到后继演员，无演员则落到场景容器；名册根切换时若原本聚焦行，焦点落到新名册首行/标题。

## 8. 测试与验证

| 层 | 命令 | 覆盖 |
|---|---|---|
| 单元/集成 | `npm.cmd test` | 261 项 node:test：投影 v3 隐私与统计、打包器、导航、placement/persona、stage-model、office-store、详情卡、Tooltip、9 个控制台模块、locale parity、客户端 bundle 与 `apply` 快捷键注册 |
| 静态 | `npm.cmd run check` | 全部 JS/MJS 语法检查（66 个文件） |
| 构建 | `npm.cmd run build` | manifest v3/素材只读校验 + 自动模块图打包 + 生成 `client.js` |
| 本地浏览器 | `node scripts/local-browser-regression.mjs` | 65 项真实 React 19.3.1/真实 `client.js`/CDP 检查：初始 9 演员+6 桌+10 名册、候场/overflow、DutyBar、提醒、详情/焦点、搜索筛选、快捷键/帮助、晋升/补位/离场、reduced motion、无异常；缺环境 SKIP |

浏览器脚本仅在本机运行，从 DSH `app.asar` 只读抽取 React chunk 到内存，用无头浏览器 + 临时 profile 加载 `client.js`；截图写入 `%TEMP%`，不进入仓库。它不是 CI 阻断门禁（默认缺环境 exit 0；`--require` 才要求成功）。

## 9. 已知边界与后续

- 所有正式美术槽保持 `null`；占位渲染不使用任何像素画或帧动画。候场位与路线是代码生成的占位区。
- 本地浏览器冒烟使用 fake 的 DSH ctx 与内存状态，不覆盖真实 DSH 的 slot 容器、主题 CSS 变量、后端投影刷新与真实会话流；真实 DSH 页面未在本次发布中重载验证（不操作用户当前窗口）。
- workspace/session 列表沿用 DSH 公开快照；未按 `useWorkspaceAccess/useSessionAccess` 隐藏按钮（Host 仍做最终鉴权；受限 LiveShare/Peer 可能出现点击后被拒绝）。
- `pendingInteraction.kind` 白名单之外的未知类型在界面显示为“其他”等待；不读取交互详情。
- `tool/result` 对 open-calls 的移除沿用旧行为（按 toolCallId，不区分 surfaceOp），只影响并行/类别跟踪，不影响 `failedCount` 计数。
- 根、子工位、候场与 overflow 完全由当前活跃快照决定；没有后台常驻或跨页签提醒。
