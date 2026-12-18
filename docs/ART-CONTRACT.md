# 2.5D 美术契约

适用版本：清单 v2（`assets/manifest.json`，`version: 2`，`style: "isometric-2.5d"`）。
实现位置：`src/shared/iso.js`、`src/shared/scene.js`、`src/client/stage-model.js`、`src/client/client-runtime.js`、`scripts/check-assets.mjs`、`scripts/build-client.mjs`。

本文定义渲染器读取的场景数据与可选美术槽。客户端不读取像素雪碧图，也不使用 `image-rendering: pixelated` 或 `steps()` 帧动画。

## 方向

借鉴腾讯 Marvis（马维斯）公开体验中的等距 2.5D 办公室空间气质：45° 等距视角、暖色日光、圆角柔和材质、开放工位与茶室、运动区、休息区、入口。只借鉴空间与交互方向；禁止复制或描摹 Marvis 的小黑马角色、红围脖造型、商标、界面截图、图标或任何第三方素材。角色与场景必须原创。

当前仓库**不包含正式美术**：

- `stage.art.backdrop`、`stage.art.foreground` 均为 `null`；
- 六个物种的 `art` 均为 `null`；
- 运行时使用代码生成的 2.5D 等距占位房间、占位桌子与圆润黏土风占位角色。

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

运行时按容器宽度连续缩放整个逻辑舞台（最大 1 倍），不改变世界坐标或素材比例。窄栏时非等待/未选中的角色名字胶囊自动隐藏，完整名称仍在 `aria-label` 与 Tooltip 中。

## 渲染层序

未提供 `stage.art.backdrop` 时：

1. 占位房间背景：墙、地板、分区地毯、固定设施、绿植。
2. 分区标签与桌面/角色对象，全部按 `depth` 升序绘制。角色深度为 `cell.x + cell.y + 0.02`；桌子深度为其矩形中心 `x + width / 2 + y + depth / 2`，所以同一工位的桌子会盖住角色下身。
3. 无 `foreground` 时结束。

提供 `stage.art.backdrop` 时：

1. 背景图替换整个占位房间、分区标签与占位桌子。
2. 仅绘制角色（仍按角色间深度排序）。
3. 如提供 `stage.art.foreground`，最后叠加，用于桌面挡板、显示器等需要盖住角色的前景。

## 清单结构

`assets/manifest.json` 顶层只允许以下字段；未知字段会被校验拒绝。

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `version` | `2` | 是 | 清单版本 |
| `style` | `"isometric-2.5d"` | 是 | 渲染模式 |
| `stage` | object | 是 | 舞台尺寸、投影、世界格数与美术槽 |
| `zones` | array | 是 | 至少一个分区：`office` / `tea` / `fitness` / `rest` |
| `entrance` | `{x, y}` | 是 | 入座与离场动线的起点，世界坐标 |
| `seats` | array | 是 | 固定 6 项，顺序为 `main, sub1, sub2, sub3, sub4, sub5` |
| `actors` | object | 是 | 按物种键控：`labelKey`、`tone`、可选 `art` |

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
- 分区是环境与视觉信息，不会伪造角色状态。当前只有真实活跃智能体才会出现在工位上；不会凭空让角色去茶室或跑步机。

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
- `species` 不得重复，且必须在 `actors` 中存在。
- `cell` 是角色脚底在地面的锚点。`desk` 是桌面占地矩形与高度（世界格）。
- 角色与桌子当前都落在世界范围内。

### `actors`

按物种键控，每项包含：

- `labelKey`：本地化名称键，例如 `animal_capybara`。
- `tone`：六个 CSS 颜色字符串：`fur`、`furLight`、`furDark`、`belly`、`accent`、`ink`。未提供角色帧图时，占位角色与详情卡头像使用这套色板。
- `art`：`null` 或 `{ "clips": { ... } }`。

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
| `backdrop` | 960×560（2x 源图 1920×1120） | 完整静态场景：墙、地板、分区、六张桌子、茶室、运动区、休息区、绿植；**不含角色**。 |
| `foreground` | 960×560（同背景透明 PNG/WebP） | 可选；需要盖在角色之上的桌面前挡板、显示器背面等。 |

对齐要求：

- 背景中的角色位置必须与 `seats[].cell` 的投影锚点一致；桌子必须覆盖 `seats[].desk` 的投影区域。
- 不使用占位房间时，分区标签、占位桌子与占位房间全部消失，只剩背景、角色与可选前景。
- 若前景留空且背景已画桌子，角色会整体画在背景之上，不会自动被背景中的桌面遮挡。需要“坐在桌后”的遮挡效果时，把桌面/前挡板画进 `foreground`，或继续使用无背景的占位房间。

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
- `enter` / `leave` 位移与 `cheer` / `fail` 弹跳由客户端缓动控制。`cheer` / `fail` 只展示约 0.56 秒后自动离场；可交付短循环或单次表现良好的动画。`enter` / `leave` 阶段使用 `work` 动作帧（离场时）或当前工作动作帧（入场时）。
- 缺某个动作的帧图时，该动作回退到内置占位角色；正式交付建议六个物种 × 九个动作全部补齐，避免混用画风。

## 资源限制与校验

- `assets/` 目录下除 `manifest.json` 外，每个文件都必须被清单引用；不允许遗留未引用素材。
- `assets/` 总计不超过 3 MiB（3,145,728 字节，含 `manifest.json`）。
- 校验只检查结构、路径、存在性、扩展名、引用完整性与总大小，不解析图片像素尺寸；尺寸和画风由 CI 之外的视觉走查确认。
- 构建把被引用素材以内联 data URL 写进 `client.js`。新增素材后必须重新构建并提交生成的 `client.js`。

## 替换步骤

1. 按上述尺寸制作背景、前景与角色动画，放入 `assets/` 下对应子目录。
2. 只在 `assets/manifest.json` 中填写 `stage.art` 与 `actors.<species>.art.clips`；不要修改状态、座位或会话逻辑来适配美术。
3. 先校验，再重建客户端：

```powershell
npm.cmd run build:assets
npm.cmd run build:client
npm.cmd test
```

4. 在 DSH 右栏或本地预览里确认：六个工位角色与背景桌面对齐、角色位于正确的前后遮挡关系、等待红点/气泡位于角色上方、Tooltip 与详情卡头像不遮挡操作、窄栏无横向溢出。
5. 更新 `docs/ART-LICENSE.md`，记录新增素材的来源与许可。

## 状态与动作

客户端只根据宿主会话投影与真实会话状态决定出现、姿态和离场：

| 真实状态 | 画面动作 |
|---|---|
| 回合进行中且无工具调用 | `think` |
| 工具类别 `read` / `write` / `terminal` / `net` / `work` | 同名动作 |
| `pendingInteraction` 非空 | `wait`（橙色 `!` 气泡 + 等待提醒） |
| 完成 / 失败 | `cheer` / `fail` 约 0.56 秒，然后走向入口离场 |
| 取消 / 阻止 / 其他失去活跃状态 | 直接走向入口离场 |
| 入座 | 从入口沿屏幕位移缓动到工位 |

动作时长与缓动定义在 `src/client/motion.js` 的 `TRANSITION_SPECS`。`prefers-reduced-motion: reduce` 下停用 CSS 动画，由状态兜底定时器推进离场。

## 相关文件

- `src/shared/iso.js`：等距投影。
- `src/shared/scene.js`：清单校验与美术槽索引。
- `src/client/stage-model.js`：角色锚点、位移、深度排序。
- `src/client/motion.js`：轮次结果匹配与连续缓动计划。
- `src/client/client-runtime.js`：2.5D 舞台、占位房间、占位角色与交互。
- `scripts/check-assets.mjs`：只读资源校验。
- `scripts/build-client.mjs`：清单校验、素材内联与客户端打包。
