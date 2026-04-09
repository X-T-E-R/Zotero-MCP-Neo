<p align="center">
  <img src="assets/banner.png" alt="Zotero MCP Neo — Search, Read, Write — Safely" width="600" />
</p>

<p align="center">
  <b>Search, Read, Write — Safely.</b><br/>
  用自然语言驱动你的文献工作流。
</p>

<p align="center">
  <a href="./README.md"><b>English documentation</b></a>
</p>

<p align="center">
  <a href="https://linux.do/">Linux.do 社区讨论</a>
</p>

<p align="center">
  <a href="https://github.com/X-T-E-R/Zotero-MCP-Neo/releases"><img src="https://img.shields.io/github/v/release/X-T-E-R/Zotero-MCP-Neo?label=release" alt="Release" /></a>
  <img src="https://img.shields.io/badge/Zotero-7%2F8%2F9-green" alt="Zotero 7 8 9" />
  <img src="https://img.shields.io/badge/MCP-Streamable_HTTP-blue" alt="MCP" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-yellow" alt="MIT License" /></a>
</p>

---

**Zotero 7+** 插件（清单兼容 **Zotero 7 / 8 / 9**），在 Zotero 内部嵌入 **Streamable HTTP MCP 服务器**，让 AI 助手通过 **6 个统一工具** 完整访问你的文献库（读写均支持）。

> 基于优秀的 [cookjohn/zotero-mcp](https://github.com/cookjohn/zotero-mcp) 项目。插件架构、搜索引擎、PDF 处理、批注提取、语义搜索等核心模块均源于此。Neo 在此基础上**将 MCP API 合并为 6 个统一工具，并引入 dryRun 优先的写入安全模型**。详见 [设计思路](./docs/DESIGN.md)。

---

## 截图展示

| | |
|:---|:---|
| **6 个统一工具** | ![6 个统一工具](assets/image-20260407204652920.png) |
| **文献库结构浏览** | ![文献库结构浏览](assets/image-20260407205457042.png) |
| **写操作** | ![写操作](assets/image-20260407205712682.png) |
| **论文导入** | ![论文检索与导入](assets/image-20260407210312444.png) |
| **设置页** | ![设置页](assets/image-20260408124249270.png) |
| **粗读文献库** | ![粗读文献库](assets/image-20260408124806672.png) |
| **精读文献** | ![精读文献](assets/image-20260408125254812.png) |

---

## Neo 有什么不同？

| | 原版 | Neo |
|---|---|---|
| 工具数量 | 20+ 个独立工具 | **6 个统一工具**（`find` / `list` / `read` / `write` / `status` / `task`） |
| 输出控制 | `mode` 参数 | 显式 `sections` / `include` / `page` |
| 响应 | 每次附带 AI 指令包装 | 纯数据返回 |
| 写入安全 | 直接执行 | **dryRun 优先** + 分层权限 |

其他所有功能——搜索引擎、PDF 提取、批注处理、语义搜索、客户端配置生成器——均继承自原项目。

---

## 快速上手

### 1. 安装插件

1. 前往 [Releases](https://github.com/X-T-E-R/Zotero-MCP-Neo/releases) 下载最新 `.xpi` 文件
2. Zotero → `工具` → `附加组件` → 齿轮图标 → `从文件安装附加组件...`
3. 重启 Zotero

安装后，可使用 Zotero **附加组件自带的更新检查**获取新版本（插件在 `manifest` 中配置了 `update_url`，由 GitHub 上的 `update.json` 提供更新信息）。

### 2. 启用服务器

Zotero → `编辑` → `设置` → `Zotero MCP Neo`：
- 勾选 **启用服务器**
- 默认端口：`23120`

**写入权限：** 默认级别为 **可创建**（新建条目/笔记、整理合集等）。若需要 **移动、删除或大范围修改**，请在同一设置页打开 **写入权限**，改为 **完全写入** 或 **自定义**。



### 3. 连接 AI

需要**同时完成** MCP 连接（让工具可用）与 Agent Skill（让模型按安全流程使用工具）。建议按顺序做：

#### 第 1 步：配置 MCP 连接

将以下配置添加到你的 AI 客户端：

```json
{
  "mcpServers": {
    "zotero-mcp-neo": {
      "transport": "streamable_http",
      "url": "http://127.0.0.1:23120/mcp"
    }
  }
}
```

**各客户端的配置位置**

| 客户端 | 配置位置 |
|---|---|
| **Cursor IDE** | `.cursor/mcp.json`（项目）或 `~/.cursor/mcp.json`（全局） |
| **Claude Desktop** | `claude_desktop_config.json`（[位置说明](https://modelcontextprotocol.io/quickstart/user)） |
| **Claude Code** | `claude mcp add --transport http zotero-mcp-neo http://127.0.0.1:23120/mcp` |
| **Cherry Studio** | 设置 → MCP Servers → 从 JSON 导入 |
| **Gemini CLI** | `~/.gemini/settings.json` |
| **Chatbox** | 设置 → MCP 服务器配置 |
| **Trae AI** | Ctrl+U → AI Management → MCP |
| **Cline (VS Code)** | MCP Servers → Advanced Settings |
| **Continue.dev** | `~/.continue/config.json` |
| **Codex CLI** | `codex mcp add zotero-mcp-neo http://127.0.0.1:23120/mcp -t http` |
| **Qwen Code** | `qwen mcp add zotero-mcp-neo http://127.0.0.1:23120/mcp -t http` |

插件内置**配置生成器**——打开插件设置，选择客户端，点击「生成配置」。

#### 第 2 步：安装 Agent Skill（推荐）

Agent Skill 会教你的 AI **如何安全地使用这些工具**（例如写操作先 dryRun）。

**方式 A — 通过插件安装（推荐）**

Zotero → `编辑` → `设置` → `Zotero MCP Neo` → **Agent Skills** → 选择目标 IDE（Cursor / Claude Code / Codex）→ **安装到 IDE**（也可导出到剪贴板或文件）。

**方式 B — 手动复制文件**

将 [`docs/skills/SKILL.md`](./docs/skills/SKILL.md) 复制到 IDE 的 skill 目录（不存在则先创建）：

```bash
# Cursor
mkdir -p ~/.cursor/skills/zotero-mcp-neo
cp docs/skills/SKILL.md ~/.cursor/skills/zotero-mcp-neo/

# Claude Code
mkdir -p ~/.claude/skills/zotero-mcp-neo
cp docs/skills/SKILL.md ~/.claude/skills/zotero-mcp-neo/

# Codex CLI
mkdir -p ~/.codex/skills/zotero-mcp-neo
cp docs/skills/SKILL.md ~/.codex/skills/zotero-mcp-neo/
```

**方式 C — 直接粘贴内容**

打开 [`docs/skills/SKILL.md`](./docs/skills/SKILL.md)，复制全文，粘贴到 AI 代理的系统提示或规则文件中。

---

## 6 个统一工具

| 工具 | 用途 | 示例 |
|---|---|---|
| `zotero_status` | 检查连接、权限、运行时配置 | `{}` |
| `zotero_list` | 浏览集合、条目、批注 | `{scope: "collection:ABC123"}` |
| `zotero_find` | 按关键词搜索，支持类型/范围/过滤器 | `{query: "attention", type: "fulltext"}` |
| `zotero_read` | 深度读取单个实体，内容分页 | `{key: "XYZ789", sections: ["content"], page: 1}` |
| `zotero_write` | 创建/更新/整理/删除（默认 dryRun） | `{action: "create_item", params: {...}, dryRun: true}` |
| `zotero_task` | [实验性] 异步 AI 任务 | 预留未来使用 |

### 设计亮点

- **citekey**：自动包含 Better BibTeX 引用键
- **分页**：PDF 文本按页返回（默认每页 4000 字符）
- **超时保护**：10 秒超时 + 部分结果回退
- **dryRun**：所有写操作默认预览模式
- **统一响应**：`{ok: true, ...}` 或 `{ok: false, code: "...", error: "..."}`

> 完整 API 参考和写操作详情 → 见 [`docs/skills/SKILL.md`](./docs/skills/SKILL.md)

---

## 使用示例

```
"帮我搜索关于 transformer 的文献"           → zotero_find
"列出我的所有集合"                           → zotero_list
"读取这篇论文的全文，第 2 页"                → zotero_read
"把这几篇文献加入'综述'集合，先预览"         → zotero_write (dryRun)
"确认执行"                                   → zotero_write (dryRun=false)
```

---

## 功能特性

- **智能搜索** — 标题、作者、年份、标签、全文、语义搜索，支持相关性评分
- **内容提取** — PDF 全文、笔记、摘要、网页快照，分页输出
- **批注分析** — 按颜色、标签、关键词搜索 PDF 标注
- **集合管理** — 浏览和搜索集合层级
- **语义搜索** — 支持 OpenAI、Ollama、Gemini、阿里云百炼、智谱 AI、硅基流动、Voyage AI 等
- **安全写操作** — dryRun 预览 + 分层权限
- **Agent Skills** — 可导出的 SKILL.md，支持 Cursor、Claude Code、Codex

---

## 插件设置

- **界面语言**：设置页顶部可覆盖插件 UI 语言（自动 / English / 简体中文），避免 Zotero 自动语言识别错误
- **服务器**：启用/禁用、端口、远程访问、PDF 下载、文件路径
- **写入权限**：分层控制（只读 / 可创建 / 完全写入 / 自定义）、集合限制 — 默认为 **可创建**；需要删除、移动等操作时请改为 **完全写入** 或 **自定义**
- **响应调优**：默认条数、分页大小、笔记预览、工具超时
- **语义搜索**：服务商预设、模型、维度、速率限制、费用追踪、自动索引
- **Agent Skills**：导出/安装 SKILL.md 到 IDE
- **客户端配置**：内置 12+ AI 客户端配置生成器

---

## 开发指南

### 前置要求

- **Zotero** 7.0+（含 8.x / 9.x，与 `manifest` 一致）· **Node.js** 18+ · **npm** · **Git**

版本与发布流程见 [docs/development/versioning.md](./docs/development/versioning.md)。

### 构建

```bash
git clone https://github.com/X-T-E-R/Zotero-MCP-Neo.git
cd Zotero-MCP-Neo/zotero-mcp-plugin
npm install
npm run build       # → .scaffold/build/
npm run start       # 开发模式，热重载
```

### 架构

```
AI 客户端 ↔ Streamable HTTP ↔ Zotero 插件（集成 MCP 服务器）
                                    │
                      ┌─────────────┼─────────────┐
                      │             │             │
                 src/mcp/      src/modules/   addon/
                 (V2 工具层)   (核心服务)     (界面与国际化)
```

> 完整架构图和设计思路见 [docs/DESIGN.md](./docs/DESIGN.md)。

### 贡献代码

Fork → 特性分支 → 提交 → 推送 → Pull Request

---

## 故障排除

| 问题 | 解决方案 |
|---|---|
| 服务器无法启动 | 检查端口 23120 是否被占用 |
| AI 客户端无法连接 | 确保 Zotero 正在运行且服务器已启用 |
| 工具未出现 | 添加配置后重启 AI 客户端 |
| 超时错误 | 在"响应调优"中增加超时时间 |
| 语义搜索不工作 | 先配置 Embedding API 并构建索引 |
| 写操作被拒绝 | 在插件设置中调整写入权限 |

---

## 许可证

[MIT License](./LICENSE)

## 致谢

- **[cookjohn/zotero-mcp](https://github.com/cookjohn/zotero-mcp)** — 本项目基于此优秀项目。插件架构、搜索引擎、PDF 处理、批注提取、语义搜索等核心模块均源于此。
- **[Zotero](https://www.zotero.org/)** — 开源文献管理工具。
- **[Model Context Protocol](https://modelcontextprotocol.io/)** — AI 工具集成协议。
- **[zotero-plugin-template](https://github.com/windingwind/zotero-plugin-template)** — 插件构建脚手架。
