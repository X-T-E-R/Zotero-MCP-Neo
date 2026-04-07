# Zotero MCP Neo — 设计思路

> 本文档记录了 Zotero MCP Neo 的设计决策和架构思考。

---

## 背景

原版 [cookjohn/zotero-mcp](https://github.com/cookjohn/zotero-mcp) 是一个优秀的开源项目，实现了 Zotero 与 AI 助手的集成。它提供了丰富的功能：搜索、内容提取、批注分析、集合管理、语义搜索、写操作等。

在实际使用中，我们发现了一些可以优化的方向，于是在原项目基础上进行了 MCP API 层的重构。

## 设计目标

### 1. 工具合并：从 20+ 到 6

原版为每个功能提供了独立的 MCP 工具（`search_library`、`get_item_details`、`get_content`、`search_annotations` 等），共 20+ 个。AI 模型需要在多个工具中选择，增加了决策复杂度。

Neo 将所有功能合并为 6 个语义清晰的工具：

| 工具 | 设计意图 |
|------|----------|
| `zotero_status` | 让 AI 首先了解自身能力边界 |
| `zotero_find` | "我要搜索" → 一个入口 |
| `zotero_list` | "我要浏览" → 一个入口 |
| `zotero_read` | "我要深入看某个东西" → 一个入口 |
| `zotero_write` | "我要修改" → 一个入口，内含 10 个 action |
| `zotero_task` | 预留异步任务接口 |

### 2. 显式参数替代隐式 mode

原版使用 `mode` 参数（`minimal` / `preview` / `standard` / `complete`）控制返回数据量。这导致：
- AI 不确定该用哪个 mode
- 不同 mode 的输出结构不一致
- 响应大小不可预测

Neo 改为显式参数：
- `sections`: 精确控制返回哪些数据段（metadata / abstract / content / annotations / notes / children）
- `include`: 控制列表中的附加字段（abstract / tags / notes_preview / doi / url）
- `page`: 内容分页，解决大 PDF 的问题

### 3. 零冗余响应

原版的 `applyGlobalAIInstructions` 会在每个响应中附加 AI 使用说明，单次调用可达 10–89 KB。

Neo 只返回纯数据，统一格式：
```json
{"ok": true, "items": [...], "total": 42}
{"ok": false, "code": "NOT_FOUND", "error": "Item not found"}
```

### 4. 写操作安全：dryRun 优先

所有 `zotero_write` 操作默认 `dryRun: true`：
1. AI 先发起预演，获得变更预览
2. 用户确认后，AI 再发起 `dryRun: false` 真正执行
3. 分层权限：readonly → create → full → custom，用户在插件设置中控制

### 5. 超时保护

PDF 文本提取等耗时操作包裹在 10 秒超时中。超时不会报错，而是返回已提取的部分结果（`partial: true`），让 AI 能够继续工作。

## 架构

```
AI 客户端
    │
    │  Streamable HTTP POST /mcp
    ▼
┌─────────────────────────────────────┐
│         httpServer.ts               │ ← 端口监听、路由
│              │                      │
│    streamableMCPServer.ts           │ ← MCP 协议处理
│              │                      │
│    ┌─────────┼─────────┐           │
│    │         │         │           │
│  routers/  tools.ts  utils.ts     │ ← V2 工具层
│  ├ find.ts                         │
│  ├ list.ts                         │
│  ├ read.ts                         │
│  ├ status.ts                       │
│  └ task.ts                         │
│              │                      │
│    ┌─────────┼─────────┐           │
│    │         │         │           │
│  searchEngine  pdfProcessor       │
│  annotationSvc  fulltextSvc       │ ← 核心服务层
│  contentExtractor  semantic/      │
└─────────────────────────────────────┘
           │
           ▼
     Zotero 内部 API
```

## 与原项目的关系

Neo 是原项目的 Fork，核心变更集中在 **MCP 工具层**（`src/mcp/` 目录）和 **协议处理器**（`streamableMCPServer.ts`）。

以下模块直接继承自原项目，仅做了少量适配：
- `searchEngine.ts` — 搜索引擎
- `pdfProcessor.ts` / `pdfService.ts` — PDF 文本提取
- `annotationService.ts` — 批注处理
- `fulltextService.ts` — 全文数据库
- `semantic/` — 语义搜索（向量索引）
- `clientConfigGenerator.ts` — 客户端配置生成
- `httpServer.ts` — HTTP 服务器
- `itemFormatter.ts` — 条目格式化

感谢原作者 [cookjohn](https://github.com/cookjohn) 的优秀工作。
