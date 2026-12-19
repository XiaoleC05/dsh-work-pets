# 2.5D 美术契约

适用于 0.7.0，清单 v3（`assets/manifest.json`，`version: 3`，`style: "front-2.5d"`）。
实现位置：`src/shared/iso.js`、`src/shared/scene.js`、`src/client/navigation.js`、`src/client/seat-plan.js`、`src/client/stage-model.js`、`src/client/client-runtime.js`、`scripts/check-assets.mjs`、`scripts/build-client.mjs`。

本文定义渲染器读取的场景数据、寻路图与美术槽。0.6.0 使用正视 2.5D 矢量房间、桌面、设施和角色。生产美术由 `scripts/art/` 离线生成。

## 方向

左侧设茶室、运动区和休息区。中间的六个工位排成两列三排，底部保留候场区和入口。暖灯照亮墙面的胡桃木格、工位的石材桌面和设施陈设。房间、桌子、椅子和前景为原创矢量图形；角色形象取自腾讯 Marvis 吉祥物，见 [素材许可](ART-LICENSE.md)。

清单包含房间底图、透明前景、六张桌子、一张共享椅子和一个物种的九张透明姿态图。清单可以省略美术槽，客户端为缺失的角色动作提供回退图形。

## 坐标与投影

世界坐标以格为单位：`x`、`y` 在地面平面，`z` 向上。当前舞台为 940×700 逻辑像素、世界 14×12 格，投影参数：

```json
{ "mode": "front", "tileWidth": 60, "tileHeight": 52, "originX": 30, "originY": 42, "elevation": 45 }
```

投影公式（实现：`src/shared/iso.js` 的 `projectPoint`）：

```text
sx = originX + x * tileWidth
sy = originY + y * tileHeight - z * elevation
depth = y
```

保留小数，不取整。`depth` 越大越靠近镜头。

当前锚点示例：

| 锚点 | 世界坐标 `(x, y, z)` | 逻辑屏幕 `(sx, sy)` |
|---|---|---|
| 主工位角色脚底 | `(6.55, 2.8, 0)` | `(423, 187.6)` |
| 入口 | `(12.95, 11.15, 0)` | `(807, 621.8)` |
| 主工位桌子中心 | `(6.55, 2.11, 0)` | `(423, 151.7)` |
| 候场位 1 | `(6.04, 11.22, 0)` | `(392.4, 625.4)` |
| 候场位 2 | `(7.56, 11.22, 0)` | `(483.6, 625.4)` |
| 候场位 3 | `(10.26, 11.22, 0)` | `(645.6, 625.4)` |

运行时按容器宽度连续缩放舞台，最大 1 倍。入座名牌贴在桌沿，候场名牌在脚边。窄栏显示等待或选中角色的名字。提示框和详情可查看完整名字。

## 渲染层序

未提供 `stage.art.backdrop` 时，`.wp-stage-layer` 内的层级从低到高为：

1. 占位房间背景（`.wp-stage-frame`）绘制墙面、地面、分区地毯、设施和绿植。
2. 世界对象（`.wp-world-item`）不设置整层 z-index，内部按深度 `1 + round(depth × 4)` 排序：
   - 桌子的深度取占地矩形中心。正视场景使用该点的 `y`，等距场景使用 `x + y`。
   - 角色的静态深度取脚底锚点的深度加 `0.02`。移动时按 WAAPI 进度查路线点并更新深度。
3. 可选前景图（`.wp-stage-foreground`）为 z-index 94。
4. 占位分区标签（`.wp-zone-chip`）为 z-index 96。
5. Tooltip 为 fixed 顶层，z-index 100，不在舞台层叠上下文里。

提供 `stage.art.backdrop` 时：

1. 底图替换房间、分区地毯和入口。候场点和各个设施画在底图中。
2. `stage.art.desks` 中的桌面和显示器参与世界深度排序。角色坐在桌子前面（观众一侧），显示器屏幕朝观众。`stage.art.chair` 是六个工位共用的一张椅子背面图层，同样参与深度排序：椅子在同座角色前面、桌子后面，工位空着时仍显示。仅提供整幅底图的旧清单仍可把桌子和椅子画在底图中。
3. 运行时在每张桌子的显示器屏幕矩形上叠加当前工作内容（`.wp-screen`），深度在桌子之后、角色之前。空位时熄屏。
4. `stage.art.foreground` 以 z-index 94 叠在所有世界对象上方。正式前景为房间前缘。
5. 工位与候场名牌画在世界对象之上，并由所属角色按钮接收点击。名牌与其他静止角色的美术和点击区保持间隔。
6. 正式 SVG 不嵌入文字。缩放达到 0.46 时，设施和候场标识在房间内显示。更小的舞台在下方列出四区名称。正视场景下所有已就位角色都有名牌，舞台宽度达到 420px 时名牌显示第二行当前动作。界面沿用宿主语言。

## 清单结构

`assets/manifest.json` 顶层只允许以下字段；未知字段会被校验拒绝。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `version` | `3` | 是 | 清单版本；客户端与校验器只接受 3 |
| `style` | `"front-2.5d"` | 是 | 渲染模式 |
| `stage` | object | 是 | 舞台尺寸、投影、世界格数与美术槽 |
| `zones` | array | 是 | 分区：`office` / `tea` / `fitness` / `rest` / `standby` |
| `entrance` | `{x, y}` | 是 | 入座、候场与离场动线的入口起点，世界坐标 |
| `seats` | array | 是 | 固定 6 项，顺序为 `main, sub1, sub2, sub3, sub4, sub5` |
| `actors` | object | 是 | 按物种键控（当前只有 `marvis`）：`labelKey`、`tone`、可选 `art` |
| `navigation` | object | 是 | 25 个图节点与 24 条无向边；全部节点从入口可达 |

### `stage`

| 字段 | 类型 | 说明 |
|---|---|---|
| `width`, `height` | 正数 | 逻辑画布尺寸；当前 940×700 |
| `wallHeight`, `slabHeight` | 正数 | 仅占位房间使用：墙高、地板厚度（世界格） |
| `world` | `{columns, rows}` | 正整数，当前 14×12 |
| `projection` | `{mode, tileWidth, tileHeight, originX, originY, elevation}` | 正视投影参数；`tileWidth/tileHeight/elevation` 为正数 |
| `art` | `{backdrop, foreground, chair, desks}` | 可选。背景、前景和椅子为路径或 `null`。桌子为工位 ID 到路径的可选映射 |

### `zones`

每项：`id`（唯一）、`kind`、`labelKey`、`rect`、可选 `labelAt`。

- `rect`：`{x, y, width, depth}`，必须位于世界范围内。
- `labelAt` 为可选的 `{x, y}`。正视房间用它定位设施和候场标识。旧占位场景缺省为分区左上角内缩 0.25 格。
- `standby` 的 `rect` 为 `{x:4.32, y:9.95, width:6.72, depth:1.79}`，`labelAt` 为 `{x:4.62, y:10.05}`。上缘对齐办公区地板下缘，第三排桌子的前缘（`y` 最大 9.92）留在候场区之外。
- 分区是环境与视觉信息，不会伪造角色状态。候场角色仍执行其真实活动（等待/读取/思考等），不会凭空去茶室或跑步机。

### `navigation`

`navigation` 只允许 `nodes` 与 `edges`：

```json
{
  "nodes": [
    { "id": "entrance", "kind": "entrance", "x": 12.95, "y": 11.15 },
    { "id": "foyer-east", "kind": "corridor", "x": 12.1, "y": 11.9 },
    { "id": "foyer-bay-3", "kind": "corridor", "x": 10.26, "y": 11.9 },
    { "id": "standby-3", "kind": "standby", "x": 10.26, "y": 11.22 }
  ],
  "edges": [
    { "from": "entrance", "to": "foyer-east" },
    { "from": "foyer-east", "to": "foyer-bay-3" },
    { "from": "foyer-bay-3", "to": "standby-3" }
  ]
}
```

- 节点字段严格为 `{id, kind, x, y}`；`id` 为小写 kebab-case 且唯一；`kind ∈ entrance / corridor / standby / desk`；坐标有限且在 14×12 内。
- 恰好一个 `kind: "entrance"` 且 id 为 `entrance`，坐标必须等于顶层 `entrance`。
- 每个工位必须有 `desk-<seat.id>` 节点（`kind: "desk"`），其坐标等于 `seats[].cell` 的 `{x,y}`；不允许额外 desk 节点。
- `standby` 节点 0–3 个，按 manifest 顺序派生候场槽位（当前为 `standby-1/2/3`）。候场位不上舞台桌位，不计入六个工位。
- 边字段严格为 `{from, to}`；端点存在、无自环、无同向/反向重复；所有节点必须从 `entrance` 可达。
- 当前节点：1 个入口、15 个走廊节点、3 个候场节点、6 个工位节点，共 25 个；边 24 条（无向）。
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
  "species": "marvis",
  "cell": { "x": 6.55, "y": 2.8 },
  "desk": { "x": 5.4, "y": 2.92, "width": 2.3, "depth": 0.88, "height": 0.89 }
}
```

- `id` 与 `role` 固定：`main/main`，其余 `sub*/sub`。
- `cell` 是角色脚底在地面的锚点；`desk` 是桌面占地矩形与高度（世界格）。
- **0.4.0 起 `species` 仅做工位主题色与根角色默认物种**；角色外观由 persona 决定（见下）。六个 `seats[].species` 必须存在于 `actors`，可以重复（当前全部为 `marvis`）。

### `actors`

按物种键控，每项包含：

- `labelKey`：本地化名称键，例如 `animal_marvis`。
- `tone`：六个 CSS 颜色字符串：`fur`、`furLight`、`furDark`、`belly`、`accent`、`ink`。未提供角色帧图时，占位角色与详情卡头像使用这套色板。
- `art`：`null` 或 `{ "clips": { ... } }`。

### 工位调度与 persona

`src/client/seat-plan.js` 负责纯函数调度；`office-store` 在每次快照时调用并保存 `placements` 与 `personas`：

- `planPlacements(previous, candidates, standbySlots)` → `{seats, standby, standbyOrder, overflow}`。根智能体固定在 `main`；子智能体优先填满 `sub1..sub5`；其余按候选顺序进候场槽；再多名进入 `overflow`。
- 已在座者不换桌；候场者保持原槽位；候场空位由队列顺序补齐；工位空出时由 `standbyOrder` 队首晋升。`overflow` 只含工位与候场位都不够的候选。
- `planPersonas(manifest, activeIds, previous, rootId)`：根角色用主工位物种（`marvis`）；子角色从 `actors` 去掉根物种后的池中按当前活跃使用次数最少、平手按池序分配，池为空时全部使用根物种；已分配角色即使离场、重入或晋升也不换物种。
- 舞台顺序由 `stage-model.js` 的 `buildStageObjects(manifest, plan, items, speciesById)` 生成；离开计划但仍在离场动画中的角色用 `item.placement` 保留旧锚点，与新人同座时同时绘制。

## 可选美术槽

所有路径都相对 `assets/`，使用 `/`，禁止绝对路径、反斜杠、`..`、查询串、URL scheme。扩展名白名单：`.webp`、`.png`、`.gif`、`.apng`、`.avif`、`.jpg`、`.jpeg`、`.svg`。

### 房间与桌面图层

```json
"stage": {
  "art": {
    "backdrop": "stage/backdrop.svg",
    "foreground": "stage/foreground.svg",
    "chair": "stage/chair.svg",
    "desks": { "main": "stage/desks/main.svg" }
  }
}
```

| 槽位 | 建议尺寸 | 内容 |
|---|---|---|
| `backdrop` | 940×700 | 墙、地板、候场区、茶室、运动区、休息区和绿植。 |
| `chair` | 940×700 透明 | 六个工位共用的一张椅子背面，画在画布左上角 84×57 的范围内。 |
| `desks.<seatId>` | 940×700 透明 | 对应工位的桌面、桌腿、显示器和台面物品。支持 `main`、`sub1` 至 `sub5`。 |
| `foreground` | 940×700 透明 | 位于所有桌子和角色上方的边缘，例如房间前沿。 |

对齐要求：

- 角色、候场位和入口按 `seats[].cell`、`standby-1/2/3` 和 `entrance` 的投影锚点对齐。桌子以 `seats[].desk` 的投影为基准。
- 把需要随角色走动改变遮挡关系的物体画到对应桌子图层。整幅前景永久位于所有角色前方。
- 椅子图层按座位定位：盒子水平中心对齐 `seats[].cell` 的投影锚点，盒顶高出座位锚点 34px，深度取锚点深度加 0.3（椅子在角色前面）。运行时只露出画布左上角的椅子区域。入座名牌贴在椅子背面中线。
- 桌子在座位后方：`seats[].desk.y + depth` 不超过 `seats[].cell.y`。显示器位于桌子后缘中线，屏幕矩形由 `deskScreenRect` 给出（76×41，屏幕上沿在桌子后缘上方 20px），运行时在这里叠加图标与当前动作文字。

### 角色姿态

```json
"marvis": {
  "labelKey": "animal_marvis",
  "tone": { "fur": "#b88b67", "furLight": "#e0bea0", "furDark": "#7e5b40", "belly": "#f5e6d6", "accent": "#e07055", "ink": "#3b2b24" },
  "art": {
    "clips": {
      "think": "actors/marvis/think.webp",
      "read": "actors/marvis/read.webp",
      "write": "actors/marvis/write.webp",
      "terminal": "actors/marvis/terminal.webp",
      "net": "actors/marvis/net.webp",
      "work": "actors/marvis/work.webp",
      "wait": "actors/marvis/wait.webp",
      "cheer": "actors/marvis/cheer.webp",
      "fail": "actors/marvis/fail.webp"
    }
  }
}
```

- 动作键只允许：`think`、`read`、`write`、`terminal`、`net`、`work`、`wait`、`cheer`、`fail`。
- 每个物种、每个动作使用一张透明 SVG 姿态。姿态是背身坐姿，头朝左，整体按 0.75 缩放让头顶留在屏幕下沿之下；运行时按座位和候场位交替水平镜像。客户端对持续状态施加对应的 CSS 动作。完成和失败沿用跳起与低落动作。
- SVG 画布为 86×110，舞台展示框为 80×102，等比缩放，座位锚点位于底边中心。角色在前后排之间留出动作空间。位图可采用等比例的 172×220 或 344×440。
- 角色按钮下沿与座位锚点对齐。窄屏触控时，静止角色获得 44×44px 补充触区。触区置于角色、徽章与名牌下方，候场名牌和触区共用横向定位。名册行在触屏上至少高 44px。
- 房间、桌子与角色共用投影。入座名牌贴在椅子背面，候场名牌位于角色脚下；舞台宽度达到 420px 时两者都显示第二行当前动作。空间不足时可用名册查看完整姓名。
- 入场/晋升/离场位移由 WAAPI 按路线关键帧控制；`cheer`/`fail` 只展示约 0.56 秒后自动转入离场。离场阶段使用 `work` 动作帧（标签显示“离场”）；其余阶段展示该角色真实活动对应的动作帧。
- 缺少某个角色动作时，客户端使用内置回退图形。
- SVG 姿态随办公室页签隐藏而暂停，并遵从系统减少动态效果设置。替换素材时优先使用静态 SVG 或静态位图。动画位图由浏览器自行播放。
- 候场和晋升期间动作不变（仍显示真实活动）；persona 决定动作帧目录，候场、晋升、离场、重入都不切换角色物种。

## 资源限制与校验

- `assets/` 目录下除 `manifest.json` 外，每个文件都必须被清单引用；不允许遗留未引用素材。
- `assets/` 总计不超过 3 MiB（3,145,728 字节，含 `manifest.json`）。
- 资源校验检查结构、路径、引用和总大小。浏览器回归解码正式素材，检查尺寸、舞台贴合、遮挡、页签暂停与减少动态效果。
- 构建把被引用素材以内联 data URL 写进 `client.js`。新增素材后必须重新构建并提交生成的 `client.js`。

## 替换步骤

1. 修改 `scripts/art/` 的矢量源文件。保持投影、工位、候场锚点和走廊图一致。
2. 调整 `stage.art` 或 `actors.<species>.art.clips` 可更换路径。生成器重建仓库自带的 SVG。自定义位图可直接替换清单引用。
3. 重新生成素材并验证客户端。

```powershell
npm.cmd run art:generate
npm.cmd run art:check
npm.cmd run build
npm.cmd test
node scripts/local-browser-regression.mjs --require --no-screenshots
```

4. 在 DSH 右栏打开「办公室」。检查角色入座、候场和离场时的图层。缩窄右栏，检查等待提示、Tooltip、详情卡和名册。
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

- `src/shared/iso.js` 实现正视与等距投影。
- `src/shared/scene.js`：清单 v3 校验与美术槽索引。
- `src/client/navigation.js`：走廊图编译、Dijkstra 寻路、路线关键帧与取点。
- `src/client/seat-plan.js`：`planPlacements`、`planPersonas`、`activityOf` 与等待类型。
- `src/client/stage-model.js`：深度、锚点、`buildStageObjects` 新/旧 API 与 z-index。
- `src/client/motion.js`：动作映射、完成/失败/离场过渡判定、同回合结果匹配。
- `src/client/client-runtime.js`：舞台、占位房间、角色、候场区与运动状态机。
- `src/client/office-store.js`：真实快照 + `placements/personas` 纯函数调度。
- `scripts/check-assets.mjs`：只读资源校验。
- `scripts/build-client.mjs`：清单校验、素材内联与客户端打包。
- `scripts/generate-art.mjs`：从矢量源文件重建 18 个运行素材和插件预览。
- `scripts/local-browser-regression.mjs`：可选的本地真实 React 19 冒烟脚本。
