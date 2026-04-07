export type MCPToolName =
  | "zotero_find"
  | "zotero_list"
  | "zotero_read"
  | "zotero_write"
  | "zotero_status"
  | "zotero_task";

export interface MCPError {
  code: string;
  message: string;
  suggestion?: string;
}

export interface MCPSuccessResponse<T = unknown> {
  ok: true;
  data?: T;
  [key: string]: unknown;
}

export interface MCPFailureResponse {
  ok: false;
  error: string;
  code:
    | "NOT_FOUND"
    | "TIMEOUT"
    | "PERMISSION_DENIED"
    | "INVALID_PARAMS"
    | "EXTRACTION_ERROR"
    | "SCOPE_ERROR"
    | "TASK_NOT_FOUND"
    | "NOT_AVAILABLE";
  suggestion?: string;
  partial?: unknown;
  [key: string]: unknown;
}

export type MCPUnifiedResponse<T = unknown> =
  | MCPSuccessResponse<T>
  | MCPFailureResponse;

export interface MCPToolDefinition {
  name: MCPToolName;
  description: string;
  inputSchema: Record<string, unknown>;
}
