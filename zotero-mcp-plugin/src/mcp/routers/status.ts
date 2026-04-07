import { MCPSettingsService } from "../../modules/mcpSettingsService";
import type { MCPUnifiedResponse } from "../types";

declare let Zotero: any;

export async function handleZoteroStatus(): Promise<MCPUnifiedResponse> {
  try {
    const settings = MCPSettingsService.getAllSettings();
    const libID = Zotero.Libraries.userLibraryID;
    const items = safeCount(() => Zotero.Items.getAll(libID, false, false) || []);
    const collections = safeCount(() => Zotero.Collections.getByLibrary(libID, false) || []);

    return {
      ok: true,
      connected: true,
      zoteroVersion: String(Zotero.version || "unknown"),
      library: {
        items,
        collections,
      },
      capabilities: {
        find: {
          items: true,
          collections: true,
          fulltext: true,
          annotations: true,
          semantic: true,
        },
        list: {
          collections: true,
          collectionItems: true,
          subcollections: true,
        },
        read: {
          metadata: true,
          abstract: true,
          content: true,
          annotations: true,
          notes: true,
          citekey: true,
        },
        write: {
          level: String(settings?.dangerous?.writeLevel || "readonly"),
          enabled: String(settings?.dangerous?.writeLevel || "readonly") !== "readonly",
        },
        task: {
          available: false,
          reason: "Not implemented yet",
        },
      },
      config: {
        timeoutMs: Number(settings?.mcp?.timeoutMs || 10_000),
        contentPageSize: Number(settings?.mcp?.contentPageSize || 4000),
        notePreviewSize: Number(settings?.mcp?.notePreviewSize || 500),
        defaultLimit: Number(settings?.mcp?.defaultLimit || 20),
      },
    };
  } catch (error) {
    return {
      ok: false,
      code: "NOT_AVAILABLE",
      error: `Failed to collect status: ${String(error)}`,
      suggestion: "Check Zotero runtime and plugin preferences.",
    };
  }
}

function safeCount(fn: () => unknown[]): number {
  try {
    const value = fn();
    return Array.isArray(value) ? value.length : 0;
  } catch {
    return 0;
  }
}
