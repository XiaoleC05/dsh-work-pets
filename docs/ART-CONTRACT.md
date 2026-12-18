# 2.5D 美术契约

适用版本：清单 v3（`assets/manifest.json`，`version: 3`，`style: "isometric-2.5d"`）。
实现位置：`src/shared/iso.js`、`src/shared/scene.js`、`src/client/navigation.js`、`src/client/seat-plan.js`、`src/client/stage-model.js`、`src/client/client-runtime.js`、`scripts/check-assets.mjs`、`scripts/build-client.mjs`。

本文定义渲染器读取的场景数据、寻路图与可选美术槽。客户端不使用像素雪碧图，也不使用 `image-rendering: pixelated` 或 `steps()` 帧动画。0.4.0 没有新增任何美术素材。

## 方向

借鉴腾讯 Marvis（马维斯）公开体验中的等距 2.5D 办公室空间气质：45° 等距视角、暖色日光、圆角柔和材质、开放工位与茶室、运动区、休息区、入口。0.4.0 在入口内侧增加候场区，让超过六个工位容量的活跃智能体可见，并在工位空出时沿走廊晋升。只借鉴空间与交互方向；禁止复制或描摹 Marvis 的小黑马角色、红围脖造型、商标、界面截图、图标或任何第三方素材。角色与场景必须原创。

当前仓库**不包含正式美术**：

- `stage.art.backdrop`、`stage.art.foreground` 均为 `null`；
- 六个物种的 `art` 均为 `null`；
- 运行时使用代码生成的 2.5D 等距占位房间、占位桌子、候场区地毯与圆润黏土风占位角色。

正式美术由外部按本契约交付，替换流程见文末。

## 坐标与投影

世界坐标以格为单位：`x`、`y` 在地面平面，`z` 向上。当前舞台为 960×560 逻辑像素、世界 12×10 格，投影参数：

```json
{ "tileWidth": 72, "tileHeight": 36, "originX": 480, "originY": 132, "elevation": 45 }
```

投影公式（实现：`src/shared/iso.js` 的 `projectPoint`）：

```text
sx = originX + (x - y) * tileWidth / 2
sy = originY + (x + y) * tileHeight / 2 - z * elevation
depth = x + y
```

保留小数，不取整。`depth` 越大越靠近镜头。

当前锚点示例：

| 锚点 | 世界坐标 `(x, y, z)` | 逻辑屏幕 `(sx, sy)` |
|---|---|---|
| 主工位角色脚底 | `(1.9, 2.3, 0)` | `(465.6, 207.6)` |
| 入口 | `(11.15, 9.35, 0)` | `(544.8, 501)` |
| 主工位桌子中心 | `(1.9, 2.99, 0)` | `(440.8, 220.0)` |
| 候场位 1 | `(6.2, 8.85, 0)` | `(384.6, 402.9)` |
| 候场位 2 | `(8.1, 8.8, 0)` | `(454.8, 436.2)` |
| 候场位 3 | `(10.0, 8.75, 0)` | `(525.0, 469.5)` |

运行时按容器宽度连续缩放整个逻辑舞台（最大 1 倍），不改变世界坐标或素材比例。窄栏时非等待/未选中的角色名字胶囊自动隐藏，完整名称仍在 `aria-label` 与 Tooltip 中。

## 渲染层序

未提供 `stage.art.backdrop` 时，`.wp-stage-layer` 内的层级从低到高为：

1. 占位房间背景（`.wp-stage-frame`）：墙、地板、分区地毯（含候场区）、固定设施、绿植。
2. 世界对象（`.wp-world-item`）不设置整层 z-index，内部按深度 `1 + round(depth × 4)` 排序：
   - 桌子 SVG（`.wp-desk-svg`）：深度取桌子矩形中心 `x + width / 2 + y + depth / 2`，会盖住同工位角色的下身。
   - 角色按钮（`.wp-actor-button`）：静态深度为锚点 `x + y + 0.02`（候场再 +0.02）；移动中的角色用 WAAPI 进度查路线点，实时更新按钮 z-index，保证走廊穿行时遮挡正确。
3. 分区标签（`.wp-zone-chip`）z-index 96，位于世界对象之上，不随角色深度重排。
4. 可选前景图（`.wp-stage-foreground`）z-index 94，位于世界对象之上、分区标签之下。
5. Tooltip 为 fixed 顶层，z-index 100，不在舞台层叠上下文里。

提供 `stage.art.backdrop` 时：

1. 背景图替换整个占位房间、分区地毯、分区标签、入口标签与占位桌子；角色仍按上述深度绘制。
2. 正式背景必须自行画好六个工位桌面、三个候场位、候场区、设施与区域视觉区分；分区文字若需要保留，应画进背景或前景图。
3. 如提供 `stage.art.foreground`，以 z-index 94 叠在角色之上，用于桌面板、显示器等遮挡；候场区前缘也可作为前景。

## 清单结构

`assets/manifest.json` 顶层只允许以下字段；未知字段会被校验拒绝。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `version` | `3` | 是 | 清单版本；客户端与校验器只接受 3 |
| `style` | `"isometric-2.5d"` | 是 | 渲染模式 |
| `stage` | object | 是 | 舞台尺寸、投影、世界格数与美术槽 |
| `zones` | array | 是 | 分区：`office` / `tea` / `fitness` / `rest` / `standby` |
| `entrance` | `{x, y}` | 是 | 入座、候场与离场动线的入口起点，世界坐标 |
| `seats` | array | 是 | 固定 6 项，顺序为 `main, sub1, sub2, sub3, sub4, sub5` |
| `actors` | object | 是 | 按物种键控：`labelKey`、`tone`、可选 `art` |
| `navigation` | object | 是 | 22 个图节点与 21 条无向边；全部节点从入口可达 |

### `stage`

| 字段 | 类型 | 说明 |
|---|---|---|
| `width`, `height` | 正数 | 逻辑画布尺寸；当前 960×560 |
| `wallHeight`, `slabHeight` | 正数 | 仅占位房间使用：墙高、地板厚度（世界格） |
| `world` | `{columns, rows}` | 正整数，当前 12×10 |
| `projection` | `{tileWidth, tileHeight, originX, originY, elevation}` | 等距投影参数；`tileWidth/tileHeight/elevation` 为正数 |
| `art` | `{backdrop, foreground}` | 可选；每项为 `null` 或 `assets/` 下的相对路径 |

### `zones`

每项：`id`（唯一）、`kind`、`labelKey`、`rect`、可选 `labelAt`。

- `rect`：`{x, y, width, depth}`，必须位于世界范围内。
- `labelAt`：`{x, y}`，可选；占位房间中的分区标签锚点。缺省为分区左上角内缩 0.25 格。
- 0.4.0 的 `standby` 分区：`rect {x:5.65, y:8.5, width:4.7, depth:1.25}`，`labelAt {x:5.78, y:8.63}`，`labelKey: "zone_standby"`。
- 分区是环境与视觉信息，不会伪造角色状态。候场角色仍执行其真实活动（等待/读取/思考等），不会凭空去茶室或跑步机。

### `navigation`

`navigation` 只允许 `nodes` 与 `edges`：

```json
{
  "nodes": [
    { "id": "entrance", "kind": "entrance", "x": 11.15, "y": 9.35 },
    { "id": "standby-1", "kind": "standby", "x": 6.2, "y": 8.85 },
    { "id": "desk-main", "kind": "desk", "x": 1.9, "y": 2.3 }
  ],
  "edges": [
    { "from": "entrance", "to": "foyer-spine-3" },
    { "from": "foyer-spine-1", "to": "standby-1" }
  ]
}
```

- 节点字段严格为 `{id, kind, x, y}`；`id` 为小写 kebab-case 且唯一；`kind ∈ entrance / corridor / standby / desk`；坐标有限且在 12×10 内。
- 恰好一个 `kind: "entrance"` 且 id 为 `entrance`，坐标必须等于顶层 `entrance`。
- 每个工位必须有 `desk-<seat.id>` 节点（`kind: "desk"`），其坐标等于 `seats[].cell` 的 `{x,y}`；不允许额外 desk 节点。
- `standby` 节点 0–3 个，按 manifest 顺序派生候场槽位（当前为 `standby-1/2/3`）。候场位不上舞台桌位，不计入六个工位。
- 边字段严格为 `{from, to}`；端点存在、无自环、无同向/反向重复；所有节点必须从 `entrance` 可达。
- 当前节点：1 个入口、12 个走廊节点、3 个候场节点、6 个工位节点，共 22 个；边 21 条（无向）。
- 权重为两端投影后的逻辑屏幕距离；客户端用 Dijkstra 在走廊图上寻路。角色不得穿桌、穿茶室、穿健身区、穿休息区内部，只能沿图边与工位脚底锚点移动。

`src/client/navigation.js` 的契约：

| 导出 | 说明 |
|---|---|
| `compileNavigation(manifest)` | 生成 `{nodes, adjacency, projection, seats}`；非法节点/边抛 `TypeError` |
| `shortestPath(graph, fromId, toId)` | 返回 `{nodeIds, cost}` 或 `null`；等成本按节点 id 序列字典序稳定打破 |
| `buildRoute(graph, fromId, toId)` | 返回 `{from, to, nodeIds, worldPoints, points, offsets, lengthPx, durationMs}`；`from/to` 是解析后的图节点 id |
| `planTravel(graph, fromPlacement, toPlacement)` | placement 为 `{kind:'entrance'}` / `{kind:'seat',seatId}` / `{kind:'standby',spotId}`；工位追加 `seat.cell` 尾点；未知返回 `null` |
| `routePointAt(route, progress)` | 按累计屏幕弧长取点，progress 夹到 `[0,1]` |
| `routeKeyframes(route, baseNodeId, scale)` | 相对基准点生成 `{offset, transform}` 关键帧；入场/晋升传 `route.to`，离场传 `route.from` |

时长：`lengthPx === 0 ? 0 : clamp(round(lengthPx * 1.5), 520, 1300)` 毫秒。

### `seats`

每项：

```json
{
  "id": "main",
  "role": "main",
  "species": "capybara",
  "cell": { "x": 1.9, "y": 2.3 },
  "desk": { "x": 1.05, "y": 2.66, "width": 1.7, "depth": 0.66, "height": 0.62 }
}
```

- `id` 与 `role` 固定：`main/main`，其余 `sub*/sub`。
- `cell` 是角色脚底在地面的锚点；`desk` 是桌面占地矩形与高度（世界格）。
- **0.4.0 起 `species` 仅做工位主题色与根角色默认物种**；角色外观由 persona 决定（见下）。六个 `seats[].species` 仍必须互不重复且存在于 `actors`。

### `actors`

按物种键控，每项包含：

- `labelKey`：本地化名称键，例如 `animal_capybara`。
- `tone`：六个 CSS 颜色字符串：`fur`、`furLight`、`furDark`、`belly`、`accent`、`ink`。未提供角色帧图时，占位角色与详情卡头像使用这套色板。
- `art`：`null` 或 `{ "clips": { ... } }`。

### 工位调度与 persona

`src/client/seat-plan.js` 负责纯函数调度；`office-store` 在每次快照时调用并保存 `placements` 与 `personas`：

- `planPlacements(previous, candidates, standbySlots)` → `{seats, standby, standbyOrder, overflow}`。根智能体固定在 `main`；子智能体优先填满 `sub1..sub5`；其余按候选顺序进候场槽；再多名进入 `overflow`。
- 已在座者不换桌；候场者保持原槽位；候场空位由队列顺序补齐；工位空出时由 `standbyOrder` 队首晋升。`overflow` 只含工位与候场位都不够的候选。
- `planPersonas(manifest, activeIds, previous, rootId)`：根角色用主工位物种（水豚）；子角色从 `actors` 去掉根物种后的池中，按当前活跃使用次数最少、平手按池序分配；已分配角色即使离场、重入或晋升也不换物种。
- 舞台顺序由 `stage-model.js` 的 `buildStageObjects(manifest, plan, items, speciesById)` 生成；离开计划但仍在离场动画中的角色用 `item.placement` 保留旧锚点，与新人同座时同时绘制。

## 可选美术槽

所有路径都相对 `assets/`，使用 `/`，禁止绝对路径、反斜杠、`..`、查询串、URL scheme。扩展名白名单：`.webp`、`.png`、`.gif`、`.apng`、`.avif`、`.jpg`、`.jpeg`、`.svg`。

### 背景与前景

```json
"stage": {
  "art": {
    "backdrop": "stage/backdrop.webp",
    "foreground": "stage/foreground.webp"
  }
}
```

| 槽位 | 建议尺寸 | 内容 |
|---|---|---|
| `backdrop` | 960×560（2x 源图 1920×1120） | 完整静态场景：墙、地板、候场区、分区、六张桌子、茶室、运动区、休息区、绿植；**不含角色**。 |
| `foreground` | 960×560（同背景透明 PNG/WebP） | 可选；需要盖在角色之上的桌面前挡板、显示器背面、候场区前缘等。 |

对齐要求：

- 背景中的角色位置必须与 `seats[].cell`、`standby-1/2/3` 与 `entrance` 的投影锚点一致；桌子必须覆盖 `seats[].desk` 的投影区域。
- 使用背景后，分区标签、占位桌子与占位房间全部消失，只剩背景、角色与可选前景；候场区与六个工位必须画进背景。
- 若前景留空且背景已画桌子，角色会整体画在背景之上，不会自动被背景中的桌面遮挡。需要“坐在桌后”的遮挡效果时，把桌面/前挡板画进 `foreground`，或继续使用无背景的占位房间。
- 前景图 z-index 94、分区标签 z-index 96；把需要压在最前面的细碎遮挡物放进前景即可。

### 角色动作帧

```json
"capybara": {
  "labelKey": "animal_capybara",
  "tone": { "fur": "#b88b67", "furLight": "#e0bea0", "furDark": "#7e5b40", "belly": "#f5e6d6", "accent": "#e07055", "ink": "#3b2b24" },
  "art": {
    "clips": {
      "think": "actors/capybara/think.webp",
      "read": "actors/capybara/read.webp",
      "write": "actors/capybara/write.webp",
      "terminal": "actors/capybara/terminal.webp",
      "net": "actors/capybara/net.webp",
      "work": "actors/capybara/work.webp",
      "wait": "actors/capybara/wait.webp",
      "cheer": "actors/capybara/cheer.webp",
      "fail": "actors/capybara/fail.webp"
    }
  }
}
```

- 动作键只允许：`think`、`read`、`write`、`terminal`、`net`、`work`、`wait`、`cheer`、`fail`。
- 每个物种、每个动作一个透明动画文件。推荐动画 WebP 或 APNG，12–24 fps、无缝循环、首尾姿势连续、无音频；不支持动画时可由浏览器当作静帧显示。
- 逻辑展示框 86×110 舞台像素（位于角色脚底锚点上方、底边居中），`object-fit: contain`。建议 4x 源图 344×440，2x 为 172×220；保持抗锯齿，不要用像素画放大。
- 画布底部居中为脚底，角色头顶预留名字胶囊空间；正式背景模式下角色整体叠在背景上，前景遮挡由 `foreground` 控制。
- 入场/晋升/离场位移由 WAAPI 按路线关键帧控制；`cheer`/`fail` 只展示约 0.56 秒后自动转入离场。离场阶段使用 `work` 动作帧（标签显示“离场”）；其余阶段展示该角色真实活动对应的动作帧。
- 缺某个动作的帧图时，该动作回退到内置占位角色；正式交付建议六个物种 × 九个动作全部补齐，避免混用画风。
- 候场和晋升期间动作不变（仍显示真实活动）；persona 决定动作帧目录，候场、晋升、离场、重入都不切换角色物种。

## 资源限制与校验

- `assets/` 目录下除 `manifest.json` 外，每个文件都必须被清单引用；不允许遗留未引用素材。
- `assets/` 总计不超过 3 MiB（3,145,728 字节，含 `manifest.json`）。
- 校验只检查结构、路径、存在性、扩展名、引用完整性与总大小，不解析图片像素尺寸；尺寸和画风由 CI 之外的视觉走查确认。
- 构建把被引用素材以内联 data URL 写进 `client.js`。新增素材后必须重新构建并提交生成的 `client.js`。

## 替换步骤

1. 按上述尺寸制作背景、前景与角色动画，放入 `assets/` 下对应子目录；背景需包含候场区与全部工位。
2. 只在 `assets/manifest.json` 中填写 `stage.art` 与 `actors.<species>.art.clips`；不要修改 `navigation`、状态、座位调度或会话逻辑来适配美术。
3. 先校验，再重建客户端：

```powershell
npm.cmd run build:assets
npm.cmd run build:client
npm.cmd test
node scripts/local-browser-regression.mjs
```

4. 在 DSH 右栏或本地预览确认：六个工位与三个候场位角色与背景对齐、晋升与离场沿走廊移动、桌子前后遮挡正确、前景 z-index 94 与分区标签 96 的层级正确、等待提示位于角色上方、Tooltip 与详情卡不遮挡操作、窄栏无横向溢出。
5. 更新 `docs/ART-LICENSE.md`，记录新增素材的来源与许可。

## 状态与动作

客户端只根据宿主会话投影与真实会话状态决定出现、位置、姿态和离场：

| 真实状态 | 画面表现 |
|---|---|
| 已在座且回合进行中、无工具调用 | 入座，`think` |
| 工具类别 `read` / `write` / `terminal` / `net` / `work` | 入座，同名动作 |
| `pendingInteraction` 非空 | `wait`（橙色 `!` 气泡 + 等待提醒 + 等待类型） |
| 活跃但无工位与候场位 | 不生成舞台角色，只进名册队列行与概览 |
| 活跃且有候场位 | 站/坐在候场位，执行真实活动动作；候场仅表示“等待工位” |
| 工位空出，候场队首 | 从候场位沿走廊图晋升至新工位；persona 不变 |
| 新进候场者 | 从入口沿走廊图走到候场位 |
| 新活跃且有工位/候场位 | 从入口沿走廊图入座/候场 |
| 完成 / 失败 | `cheer` / `fail` 约 0.56 秒，然后沿走廊图走向入口离场 |
| 取消 / 阻止 / 其他失去活跃状态 | 直接沿走廊图走向入口离场 |
| 减少动态效果 | 跳过移动与停留计时：直接落位、离场即移除；状态机仍保证入座/晋升/离场最终一致 |
| 隐藏页签或页面不可见 | WAAPI 与停留/watchdog 计时暂停；恢复可见后从剩余时间继续 |

动作时长由当前路线的 `durationMs` 决定；`cheer`/`fail` 停留 560ms。`prefers-reduced-motion: reduce` 下 CSS 动画停止，由状态兜底立即结算。

## 相关文件

- `src/shared/iso.js`：等距投影。
- `src/shared/scene.js`：清单 v3 校验与美术槽索引。
- `src/client/navigation.js`：走廊图编译、Dijkstra 寻路、路线关键帧与取点。
- `src/client/seat-plan.js`：`planPlacements`、`planPersonas`、`activityOf` 与等待类型。
- `src/client/stage-model.js`：深度、锚点、`buildStageObjects` 新/旧 API 与 z-index。
- `src/client/motion.js`：动作映射、完成/失败/离场过渡判定、同回合结果匹配。
- `src/client/client-runtime.js`：舞台、占位房间、角色、候场区与运动状态机。
- `src/client/office-store.js`：真实快照 + `placements/personas` 纯函数调度。
- `scripts/check-assets.mjs`：只读资源校验。
- `scripts/build-client.mjs`：清单校验、素材内联与客户端打包。
- `scripts/local-browser-regression.mjs`：可选的本地真实 React 19 冒烟脚本。
