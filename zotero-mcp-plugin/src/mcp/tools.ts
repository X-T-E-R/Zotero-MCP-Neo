import type { MCPToolDefinition } from "./types";

export const MCP_TOOLS_V2: MCPToolDefinition[] = [
  {
    name: "zotero_find",
    description:
      "Search Zotero by keywords. Use type/scope/include to control search target and output fields.",
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: {
        query: { type: "string" },
        scope: { type: "string", default: "library" },
        type: {
          type: "string",
          enum: ["items", "collections", "annotations", "fulltext"],
          default: "items",
        },
        include: {
          type: "array",
          items: {
            type: "string",
            enum: ["abstract", "tags", "notes_preview", "doi", "url"],
          },
        },
        filters: { type: "object" },
        sort: { type: "string", enum: ["relevance", "date", "title"] },
        limit: { type: "number", default: 20 },
        offset: { type: "number", default: 0 },
      },
    },
  },
  {
    name: "zotero_list",
    description:
      "Browse library structure without a query. List collections, items in collection, or item annotations.",
    inputSchema: {
      type: "object",
      properties: {
        scope: { type: "string", default: "library" },
        type: {
          type: "string",
          enum: ["items", "collections", "annotations"],
        },
        include: {
          type: "array",
          items: {
            type: "string",
            enum: ["abstract", "tags", "notes_preview", "doi", "url"],
          },
        },
        limit: { type: "number", default: 20 },
        offset: { type: "number", default: 0 },
      },
    },
  },
  {
    name: "zotero_read",
    description:
      "Read one item/collection/annotation/note by key. Supports sections selection and paginated content.",
    inputSchema: {
      type: "object",
      required: ["key"],
      properties: {
        key: { type: "string" },
        sections: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "metadata",
              "abstract",
              "content",
              "annotations",
              "notes",
              "children",
            ],
          },
        },
        page: { type: "number", default: 1 },
        format: {
          type: "string",
          enum: ["json", "text", "html", "markdown"],
          default: "json",
          description:
            "Output format for notes/annotations: json (default), text (plain text), markdown, html (raw HTML)",
        },
      },
    },
  },
  {
    name: "zotero_write",
    description:
      "Create/update/organize/delete entities. dryRun=true by default for safe preview-first writes.",
    inputSchema: {
      type: "object",
      required: ["action", "params"],
      properties: {
        action: {
          type: "string",
          enum: [
            "create_item",
            "create_note",
            "attach_file",
            "create_collection",
            "update_item",
            "update_note",
            "add_to_collection",
            "remove_from_collection",
            "rename_collection",
            "trash",
            "delete_collection",
          ],
        },
        params: {
          type: "object",
          description:
            'Action parameters. attach_file requires itemKey and absolute filePath; mode is "import" (default) or "link". Pass existingAttachmentKey only to reverify a prior partial write without creating a duplicate.',
        },
        dryRun: { type: "boolean", default: true },
      },
    },
  },
  {
    name: "zotero_status",
    description:
      "Check connection, capabilities, permissions, and runtime settings before using other tools.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "zotero_task",
    description:
      "[EXPERIMENTAL] Submit/status/cancel async AI tasks for summarization and organization.",
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        action: { type: "string", enum: ["submit", "status", "cancel"] },
        task: { type: "object" },
        taskId: { type: "string" },
      },
    },
  },
];
