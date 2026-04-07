export type ScopeType = "library" | "collection" | "item";

export interface ParsedScope {
  type: ScopeType;
  key?: string;
  raw: string;
}

export interface TimeoutErrorResult<T> {
  ok: false;
  code: "TIMEOUT";
  error: string;
  suggestion?: string;
  partial?: Partial<T>;
}

export interface TimeoutOkResult<T> {
  ok: true;
  data: T;
}

export type TimeoutResult<T> = TimeoutOkResult<T> | TimeoutErrorResult<T>;

export function parseScope(scope?: string): ParsedScope {
  const normalized = (scope || "library").trim();
  if (normalized === "library") {
    return { type: "library", raw: normalized };
  }

  if (normalized.startsWith("collection:")) {
    const key = normalized.slice("collection:".length).trim();
    if (!key) {
      throw new Error("Invalid scope: missing collection key");
    }
    return { type: "collection", key, raw: normalized };
  }

  if (normalized.startsWith("item:")) {
    const key = normalized.slice("item:".length).trim();
    if (!key) {
      throw new Error("Invalid scope: missing item key");
    }
    return { type: "item", key, raw: normalized };
  }

  throw new Error(`Invalid scope: ${normalized}`);
}

export async function withTimeout<T>(
  fn: () => Promise<T>,
  timeoutMs = 10_000,
  partialCollector?: () => Partial<T>,
): Promise<TimeoutResult<T>> {
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<TimeoutResult<T>>((resolve) => {
    timeoutHandle = setTimeout(() => {
      resolve({
        ok: false,
        code: "TIMEOUT",
        error: `Operation timed out after ${timeoutMs}ms`,
        suggestion: "Try requesting fewer sections or a smaller page range.",
        partial: partialCollector?.(),
      });
    }, timeoutMs);
  });

  const runPromise = (async (): Promise<TimeoutResult<T>> => {
    const data = await fn();
    return { ok: true, data };
  })();

  const result = await Promise.race([runPromise, timeoutPromise]);
  if (timeoutHandle) {
    clearTimeout(timeoutHandle);
  }
  return result;
}

export interface ContentPage {
  text: string;
  page: number;
  totalPages: number;
  totalChars: number;
  source?: "pdf" | "note" | "attachment";
  note?: string;
}

export function paginateContent(
  fullText: string,
  page = 1,
  pageSize = 4000,
): ContentPage {
  const text = fullText || "";
  const safePage = Math.max(1, page);
  const safePageSize = Math.max(200, pageSize);
  const totalChars = text.length;
  const totalPages = Math.max(1, Math.ceil(totalChars / safePageSize));

  if (safePage > totalPages) {
    return {
      text: "",
      page: safePage,
      totalPages,
      totalChars,
      note: "Page exceeds total pages.",
    };
  }

  const rawStart = (safePage - 1) * safePageSize;
  const rawEnd = Math.min(rawStart + safePageSize, totalChars);
  const start = safePage === 1 ? rawStart : findBoundary(text, rawStart, -1);
  const end = safePage === totalPages ? rawEnd : findBoundary(text, rawEnd, 1);

  return {
    text: text.slice(start, end),
    page: safePage,
    totalPages,
    totalChars,
  };
}

function findBoundary(text: string, index: number, direction: -1 | 1): number {
  const maxDistance = 200;
  let current = index;
  let steps = 0;
  while (steps < maxDistance && current > 0 && current < text.length) {
    const ch = text[current];
    if (ch === "\n" || ch === "." || ch === "!" || ch === "?" || ch === "。") {
      return current + 1;
    }
    current += direction;
    steps += 1;
  }
  return index;
}

export interface NotePreview {
  preview: string;
  truncated: boolean;
  totalChars: number;
}

export function truncateNote(htmlOrText: string, maxChars = 500): NotePreview {
  const text = stripHtml(htmlOrText || "").trim();
  if (text.length <= maxChars) {
    return { preview: text, truncated: false, totalChars: text.length };
  }
  return {
    preview: text.slice(0, maxChars),
    truncated: true,
    totalChars: text.length,
  };
}

export function extractCitekey(extra: string): string | null {
  if (!extra) return null;

  const citationMatch = extra.match(/^Citation Key:\s*(.+)$/im);
  if (citationMatch?.[1]) {
    return citationMatch[1].trim();
  }

  const bibtexMatch = extra.match(/^bibtex:\s*(.+)$/im);
  if (bibtexMatch?.[1]) {
    return bibtexMatch[1].trim();
  }

  const biblatexMatch = extra.match(/^biblatexcitekey\[(.+)\]\s*$/im);
  if (biblatexMatch?.[1]) {
    return biblatexMatch[1].trim();
  }

  return null;
}

function stripHtml(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n");
}
