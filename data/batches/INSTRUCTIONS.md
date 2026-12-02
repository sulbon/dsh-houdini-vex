# VEX 批次翻译与示例生成说明

你要处理 `data/batches/batch_NNN.json`，输出 `data/translated/batch_NNN.json`。

## 输入结构

```json
{"batch_id":"batch_004","count":18,"functions":[
  {"id":"...","name":"...","category":"...","summary_en":"...","signatures":["..."],
   "description_en":["..."],"arguments":[{"name":"...","description_en":"..."}],
   "returns_en":"...","related":["..."],
   "official_examples":[{"title":"...","code":"...","note_en":"..."}]}
]}
```

`signatures` 与 `official_examples.code` 是原文，不要修改。

## 输出结构

UTF-8 明文 JSON，不要 markdown 围栏，不要额外解释：

```json
{"batch_id":"batch_004","functions":[
  {"id":"与输入一致","summary_zh":"一句话中文摘要",
   "description_zh":["与 description_en 等长、逐段对应"],
   "arguments_zh":["与 arguments 等长、逐项对应"],
   "returns_zh":"returns_en 的中文，没有就空字符串",
   "example_notes_zh":["与 official_examples 等长，逐条翻译 note_en，空则空字符串"],
   "generated_examples":[{"title_zh":"标题","code":"VEX 代码","note_zh":"一两句中文说明"}]}
]}
```

## 硬性要求

1. 每个输入函数恰好出现一次，id 完全一致，顺序与输入一致。
2. `description_zh` 长度 = `description_en`；`arguments_zh` 长度 = `arguments`；`example_notes_zh` 长度 = `official_examples`。不得合并或拆分段落。
3. 保留 VEX 技术名词英文：point、prim、vertex、detail、attribute、wrangle、geometry、handle、group、VEX、USD 等。函数名、参数名、代码不翻译。
4. 中文通顺准确，像官方文档，避免机翻腔。
5. 有 `official_examples` 时：`generated_examples` 必须为 `[]`，只翻译官方 note。
6. 没有官方示例时：生成恰好 1 个示例。
   - 合法 VEX，5–15 行，可独立放进 Houdini Wrangle/Snippet；注释里写明上下文（如 `// Detail Wrangle（Run Over: Detail）`）。
   - 必须实际调用该函数，参数类型匹配 signatures。
   - 中文注释解释输入、输出、关键步骤。
   - 不要发明不存在的 VEX 函数或参数；不确定时用该分类里安全的常见写法。
   - 数组声明用 `type name[]` 形式（如 `int values[]`），不要用 `int[] values`（Houdini 19 不支持后者）。
   - 属性写法用真实的 `@name`、`v@P`、`i@id`、`setpointattrib` 等，不要伪造 API。
7. 写完用 Python 检查 JSON 可解析、函数数与各数组长度正确。

最后只回复：`DONE batch_NNN, functions=N, generated=M`。有无法处理的函数时列出 id 和原因。
