import type { MCPUnifiedResponse } from "../types";

interface TaskParams {
  action: "submit" | "status" | "cancel";
  task?: Record<string, unknown>;
  taskId?: string;
}

export async function handleZoteroTask(
  params: TaskParams,
): Promise<MCPUnifiedResponse> {
  const action = params?.action;
  if (!action) {
    return {
      ok: false,
      code: "INVALID_PARAMS",
      error: "action is required",
    };
  }

  if (action === "submit" && !params.task) {
    return {
      ok: false,
      code: "INVALID_PARAMS",
      error: "task is required for submit action",
    };
  }

  if ((action === "status" || action === "cancel") && !params.taskId) {
    return {
      ok: false,
      code: "INVALID_PARAMS",
      error: "taskId is required for status/cancel action",
    };
  }

  return {
    ok: false,
    code: "NOT_AVAILABLE",
    error: "zotero_task is reserved for future async AI workflows and is not available yet.",
    suggestion: "Use zotero_find/zotero_list/zotero_read/zotero_write for now.",
  };
}
