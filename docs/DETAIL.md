# dsh-houdini-vex

**中文** · 在 DeepSeek Harness 侧边栏离线查询 818 个 Houdini VEX 函数，带中英双语说明与示例。

**English** · Offline Houdini VEX reference for DeepSeek Harness: 818 functions, bilingual notes, and at least one example per function.

## 亮点 / Highlights

- 搜索函数名、分类、标签和中英文摘要，支持键盘导航。
- 函数详情包含签名、参数、返回值、说明、相关函数和官方文档链接。
- 每个函数至少一条示例；官方示例与 AI 生成示例分开标注。
- 数据保存在本地 JSON，断网可用，不发送查询内容。
- 中文和英文说明同时保留，详情页可切换英文原文。

## 使用 / Usage

安装后重启 DSH，点击左侧边栏的 **VEX 速查** 图标。输入 `nearpoint`、`点云`、`字符串` 等关键词即可过滤；`/` 或 `Ctrl/Cmd+K` 聚焦搜索框，`↑` `↓` 选择，`Enter` 打开，`Esc` 返回。

After installing, restart DSH and open **VEX Reference** in the sidebar. Search by function name, category, tag, or Chinese/English summary.

## 数据 / Data

- 818 functions, 29 categories
- 818 translated entries
- 823 examples: 21 official, 802 generated
- Bundled at `data/functions.json`; no network requests at runtime

Function descriptions are derived from the public SideFX Houdini documentation. The plugin is unofficial and not affiliated with Side Effects Software. See the repository `NOTICE.md` for attribution and the MIT license for the plugin code.

## 权限 / Permissions

The Host routes are same-origin JSON endpoints and are admitted through DSH's `connection.requestRejection`. The plugin does not write files, run commands, request credentials, or send data to third parties. The browser half reads only the bundled reference data.

## 兼容性 / Compatibility

- DSH `>=0.1.7-rc.1 <0.3.0`
- Developed and verified on DSH 0.2.x, Windows
