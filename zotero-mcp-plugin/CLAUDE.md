---
created: 2026-03-09T02:30
modified: 2026-04-07
---
# Zotero MCP Neo

## Project Overview
A Zotero 7 plugin that embeds a Streamable HTTP MCP server directly inside Zotero, providing AI assistants with full read/write access to the reference library through 6 unified tools.

Fork of [cookjohn/zotero-mcp](https://github.com/cookjohn/zotero-mcp) — redesigned MCP API from 20+ tools to 6 unified tools.

## Tech Stack
- TypeScript
- Zotero Plugin API (Firefox/Gecko-based)
- zotero-plugin-scaffold for building
- SQLite for semantic search index

## Key Directories
- `src/` - TypeScript source code
- `src/mcp/` - V2 tool definitions, routers, utilities
- `src/modules/` - Core Zotero API wrappers (search, content extraction, annotations)
- `addon/` - Plugin assets (manifest, locales, preferences UI)
- `.scaffold/build/` - Build output
- `update.json` - Zotero auto-update manifest

## Build Commands
```bash
npm run build      # Production build
npm run start      # Development with hot reload
```

## Important Patterns

### Preferences
- Prefix: `extensions.zotero.zotero-mcp-neo`
- Defined in `addon/content/preferences.xhtml`
- Accessed via `Zotero.Prefs.get/set`

### Localization
- English: `addon/locale/en-US/preferences.ftl`
- Chinese: `addon/locale/zh-CN/preferences.ftl`

### The 6 Unified Tools
- `zotero_status` — health check
- `zotero_list` — browse collections/items/annotations
- `zotero_find` — keyword search with filters
- `zotero_read` — deep-read with pagination
- `zotero_write` — create/update/delete (dryRun default)
- `zotero_task` — reserved for future async tasks

## Code Style
- Use ztoolkit.log for logging
- Follow existing patterns in codebase
- Chinese comments are acceptable
