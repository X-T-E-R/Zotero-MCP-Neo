import type { MCPUnifiedResponse } from "./types";

export type AttachmentStorageMode = "import" | "link";

export interface AttachmentParentRef {
  id: number;
  key: string;
  libraryID: number;
  regular: boolean;
  raw: unknown;
}

export interface AttachmentSourceRef {
  path: string;
  fileName: string;
  size: number;
  contentType: string;
  raw: unknown;
}

export interface AttachmentVerification {
  ok: boolean;
  reason?: string;
}

export interface AttachmentWriteDependencies {
  resolveParent(itemKey: string): AttachmentParentRef | null;
  authorize(parent: AttachmentParentRef): void;
  inspectFile(
    filePath: string,
    contentType?: string,
  ): Promise<AttachmentSourceRef>;
  createAttachment(input: {
    mode: AttachmentStorageMode;
    parent: AttachmentParentRef;
    source: AttachmentSourceRef;
    title: string;
    contentType: string;
  }): Promise<{ key: string }>;
  verifyAttachment(input: {
    attachmentKey: string;
    mode: AttachmentStorageMode;
    parent: AttachmentParentRef;
    source: AttachmentSourceRef;
  }): Promise<AttachmentVerification>;
}

interface ParsedAttachFileParams {
  itemKey: string;
  filePath: string;
  mode: AttachmentStorageMode;
  existingAttachmentKey?: string;
  title?: string;
  contentType?: string;
  dryRun: boolean;
}

type ParseResult =
  | { ok: true; value: ParsedAttachFileParams }
  | { ok: false; response: MCPUnifiedResponse };

export async function handleAttachFileWrite(
  params: unknown,
  dependencies: AttachmentWriteDependencies,
): Promise<MCPUnifiedResponse> {
  const parsed = parseAttachFileParams(params);
  if (!parsed.ok) return parsed.response;

  const {
    itemKey,
    filePath,
    mode,
    existingAttachmentKey,
    contentType,
    dryRun,
  } = parsed.value;
  const parent = dependencies.resolveParent(itemKey);
  if (!parent) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: `Item ${itemKey} not found`,
    };
  }
  if (!parent.regular) {
    return {
      ok: false,
      code: "INVALID_PARAMS",
      error: "attach_file requires an existing bibliographic parent item",
    };
  }

  try {
    dependencies.authorize(parent);
  } catch (error) {
    return {
      ok: false,
      code: "PERMISSION_DENIED",
      error: errorMessage(error),
      suggestion:
        "Enable create-item writes and include the parent item in the configured allowlist.",
    };
  }

  let source: AttachmentSourceRef;
  try {
    source = await dependencies.inspectFile(filePath, contentType);
  } catch (error) {
    return {
      ok: false,
      code: "INVALID_PARAMS",
      error: errorMessage(error),
    };
  }

  const title = parsed.value.title || source.fileName;
  const effectiveContentType = contentType || source.contentType;
  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      action: "attach_file",
      preview: {
        itemKey,
        filePath: source.path,
        fileName: source.fileName,
        size: source.size,
        contentType: effectiveContentType,
        title,
        mode,
        ...(existingAttachmentKey
          ? { existingAttachmentKey, operation: "verify_existing" }
          : { operation: "create" }),
      },
    };
  }

  let attachmentKey = existingAttachmentKey;
  if (!attachmentKey) {
    let created: { key: string };
    try {
      created = await dependencies.createAttachment({
        mode,
        parent,
        source,
        title,
        contentType: effectiveContentType,
      });
    } catch (error) {
      return {
        ok: false,
        code: "NOT_AVAILABLE",
        error: `Failed to attach file: ${errorMessage(error)}`,
      };
    }

    if (!created?.key) {
      return {
        ok: false,
        code: "NOT_AVAILABLE",
        error: "Zotero did not return an attachment key",
      };
    }
    attachmentKey = created.key;
  }

  let verification: AttachmentVerification;
  try {
    verification = await dependencies.verifyAttachment({
      attachmentKey,
      mode,
      parent,
      source,
    });
  } catch (error) {
    verification = { ok: false, reason: errorMessage(error) };
  }

  if (!verification.ok) {
    return {
      ok: false,
      code: "NOT_AVAILABLE",
      error: `Attachment verification failed: ${verification.reason || "unknown reason"}`,
      partial: {
        itemKey,
        attachmentKey,
        mode,
      },
      suggestion:
        "Read the parent item metadata and inspect or trash the attachment.",
    };
  }

  return {
    ok: true,
    dryRun: false,
    action: "attach_file",
    itemKey,
    attachmentKey,
    mode,
    verified: true,
    ...(existingAttachmentKey ? { reverified: true } : {}),
  };
}

export function parseAttachFileParams(params: unknown): ParseResult {
  if (!params || typeof params !== "object" || Array.isArray(params)) {
    return invalid("params must be an object");
  }

  const input = params as Record<string, unknown>;
  const itemKey = readRequiredString(input.itemKey, "itemKey", 128);
  if (!itemKey.ok) return itemKey;

  const filePath = readRequiredString(input.filePath, "filePath", 32_768);
  if (!filePath.ok) return filePath;
  if (filePath.value.includes("\0")) {
    return invalid("filePath cannot contain a NUL character");
  }

  const modeValue = input.mode === undefined ? "import" : input.mode;
  if (modeValue !== "import" && modeValue !== "link") {
    return invalid('mode must be "import" or "link"');
  }

  const existingAttachmentKey = readOptionalString(
    input.existingAttachmentKey,
    "existingAttachmentKey",
    128,
  );
  if (!existingAttachmentKey.ok) return existingAttachmentKey;
  if (
    existingAttachmentKey.value !== undefined &&
    !/^[A-Za-z0-9]+$/.test(existingAttachmentKey.value)
  ) {
    return invalid(
      "existingAttachmentKey must contain only letters and digits",
    );
  }

  const title = readOptionalString(input.title, "title", 1024);
  if (!title.ok) return title;

  const contentType = readOptionalString(input.contentType, "contentType", 255);
  if (!contentType.ok) return contentType;
  if (
    contentType.value !== undefined &&
    !/^[^\s/;]+\/[^\s/;]+$/.test(contentType.value)
  ) {
    return invalid("contentType must be a MIME type such as application/pdf");
  }

  if (input.dryRun !== undefined && typeof input.dryRun !== "boolean") {
    return invalid("dryRun must be a boolean");
  }

  return {
    ok: true,
    value: {
      itemKey: itemKey.value,
      filePath: filePath.value,
      mode: modeValue,
      existingAttachmentKey: existingAttachmentKey.value,
      title: title.value,
      contentType: contentType.value,
      dryRun: input.dryRun !== false,
    },
  };
}

function readRequiredString(
  value: unknown,
  field: string,
  maxLength: number,
): { ok: true; value: string } | { ok: false; response: MCPUnifiedResponse } {
  if (typeof value !== "string") {
    return invalid(`${field} is required and must be a string`);
  }
  const normalized = value.trim();
  if (!normalized) return invalid(`${field} cannot be empty`);
  if (normalized.length > maxLength) {
    return invalid(`${field} must be at most ${maxLength} characters`);
  }
  return { ok: true, value: normalized };
}

function readOptionalString(
  value: unknown,
  field: string,
  maxLength: number,
): { ok: true; value?: string } | { ok: false; response: MCPUnifiedResponse } {
  if (value === undefined) return { ok: true, value: undefined };
  if (typeof value !== "string") return invalid(`${field} must be a string`);
  const normalized = value.trim();
  if (!normalized) return invalid(`${field} cannot be empty`);
  if (normalized.length > maxLength) {
    return invalid(`${field} must be at most ${maxLength} characters`);
  }
  return { ok: true, value: normalized };
}

function invalid(message: string): { ok: false; response: MCPUnifiedResponse } {
  return {
    ok: false,
    response: { ok: false, code: "INVALID_PARAMS", error: message },
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
