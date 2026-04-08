import { MCPSettingsService } from "../../modules/mcpSettingsService";
import type { MCPUnifiedResponse } from "../types";

declare let Zotero: any;

export async function handleZoteroStatus(): Promise<MCPUnifiedResponse> {
  try {
    const settings = MCPSettingsService.getAllSettings();
    const libID = Zotero.Libraries.userLibraryID;
    // Zotero 7+ may return Promises from getAll/getByLibrary; await both shapes.
    const items = await safeCountAsync(() =>
      Zotero.Items.getAll(libID, false, false),
    );
    const collections = await safeCountAsync(() =>
      Zotero.Collections.getByLibrary(libID, false),
    );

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
          level: String(settings?.dangerous?.writeLevel || "create"),
          enabled: String(settings?.dangerous?.writeLevel || "create") !== "readonly",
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

async function safeCountAsync(fn: () => unknown): Promise<number> {
  try {
    const raw = fn();
    const value =
      raw != null && typeof (raw as Promise<unknown>).then === "function"
        ? await (raw as Promise<unknown>)
        : raw;
    return Array.isArray(value) ? value.length : 0;
  } catch {
    return 0;
  }
}
