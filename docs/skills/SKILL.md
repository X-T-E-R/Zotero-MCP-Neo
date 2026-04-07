# Zotero MCP Neo — Agent Skill

## 适用场景

当用户提到以下关键词时使用本技能：
- `zotero mcp` / `zotero-mcp-neo`
- `zotero_write` / `create_item` / `create_note` / `add_to_collection`
- `trash` / `delete_collection` / `rename_collection`
- "批量整理文献""自动写入 Zotero""安全执行危险操作"
- "搜索文献""读取条目""浏览集合"

## V2 工具全景（仅 6 个统一工具）

| 工具 | 用途 | 安全级别 |
|------|------|----------|
| `zotero_status` | 检查连接、权限、运行时配置 | 只读 |
| `zotero_list` | 按 scope 浏览集合/条目/批注（无需 query） | 只读 |
| `zotero_find` | 按关键词搜索条目/集合/全文/批注 | 只读 |
| `zotero_read` | 按 key 读取单个实体的详细内容（支持分页） | 只读 |
| `zotero_write` | 统一写操作（10 个 action），默认 dryRun=true | **危险** |
| `zotero_task` | [实验性] 异步 AI 任务（暂未实现） | N/A |

## 核心原则

1. 所有 `zotero_write` 调用一律先 `dryRun: true`。
2. 只有在用户明确确认预演结果后，才发起 `dryRun: false`。
3. 执行真实写入后，必须用 `zotero_read` 或 `zotero_list` 做结果复核。
4. 测试写入必须用 `zotero_write(action:"trash")` 清理。
5. 面向用户输出时，必须区分：已执行 / 仅预演 / 已清理。

## 工具使用指南

### 只读工具

**zotero_status** — 首次交互时调用，确认连接和权限：
```json
{}
```
返回中关注 `capabilities.write.enabled` 和 `capabilities.write.permissions`。

**zotero_list** — 浏览库结构：
```json
{"scope": "library"}
{"scope": "collection:<KEY>", "type": "items"}
{"scope": "item:<KEY>", "type": "annotations"}
```

**zotero_find** — 按关键词搜索：
```json
{"query": "neural network", "include": ["abstract", "tags"]}
{"query": "attention", "type": "fulltext"}
{"query": "机器学习", "type": "annotations", "filters": {"colors": ["yellow"]}}
```

**zotero_read** — 按 key 深度读取：
```json
{"key": "<ITEM_KEY>", "sections": ["metadata", "abstract", "notes"]}
{"key": "<ITEM_KEY>", "sections": ["content"], "page": 1}
```
返回中包含 `citekey`（Better BibTeX citation key，如有）。

### 写工具（危险操作）

**zotero_write** — 统一写操作，10 个 action：

| action | 必需 params | 说明 |
|--------|-------------|------|
| `create_item` | `itemType`, `title` | 可选 creators/tags/doi/collectionKeys |
| `create_note` | `note`, `itemKey`/`parentItemKey` | 创建子笔记 |
| `create_collection` | `name` | 可选 parentKey |
| `update_item` | `itemKey`, `fields`/`tags` | 修改条目字段 |
| `update_note` | `noteKey`, `note` | 修改笔记内容 |
| `add_to_collection` | `itemKeys`, `targetCollectionKey` | 添加到集合 |
| `remove_from_collection` | `itemKeys`, `collectionKey` | 从集合移除 |
| `rename_collection` | `collectionKey`, `newName` | 重命名集合 |
| `trash` | `itemKeys` | 移入回收站（可恢复） |
| `delete_collection` | `collectionKey` | 删除集合 |

所有写操作均通过：
```json
{"action": "<action>", "params": {<上表参数>}, "dryRun": true}
```

## 标准执行流程

### Phase 0: 建立上下文
1. 调用 `zotero_status` 确认连接和写权限。
2. 用 `zotero_list` / `zotero_find` 获取目标 `collectionKey` / `itemKey`。
3. 批量修改时，先用 `zotero_read` 抽样查看 1-3 条。

### Phase 1: 预演（必须）
1. 调用 `zotero_write` 并设 `dryRun: true`。
2. 检查返回：`ok` 为 `true`，`dryRun` 为 `true`，`preview` 显示预期变更。
3. 向用户复述影响范围，等待确认。

### Phase 2: 执行（需用户确认）
1. 用户确认后调用 `zotero_write` 并设 `dryRun: false`。
2. 记录回执（新对象 `key`、`trashedCount` / `movedCount` / `removedCount`）。
3. 立即用 `zotero_read` 或 `zotero_list` 复核结果。

### Phase 3: 清理与收尾
1. 测试数据用 `zotero_write(action:"trash", params:{itemKeys:[...]}, dryRun:false)` 清理。
2. 向用户输出标准化简报。

## 响应格式

V2 所有工具返回统一 JSON：
- 成功：`{"ok": true, ...data}`
- 失败：`{"ok": false, "code": "<ERROR_CODE>", "error": "<message>", "suggestion": "..."}`

错误码：`NOT_FOUND` / `PERMISSION_DENIED` / `INVALID_PARAMS` / `TIMEOUT` / `NOT_AVAILABLE`

## 常见故障

| 现象 | 原因 | 解决 |
|------|------|------|
| `PERMISSION_DENIED` | 写操作未在 Zotero 插件设置中启用 | 打开设置调整写入权限 |
| `Unknown action: xxx` | action 名称拼写错误 | 参照上表 10 个合法 action |
| `TIMEOUT` on content | PDF 过大 | 分页读取或减少 sections |
| 搜索返回空 | scope/type 不匹配 | 放宽搜索条件 |

## 输出模板

```markdown
执行状态：已完成 / 已预演未执行

- 工具：zotero_write
- 动作：<action>
- 模式：dryRun=true|false
- 结果：成功/失败
- 影响：<数量与 key 列表>
- 清理：已清理/无需清理/待确认
- 下一步建议：<1 行>
```
