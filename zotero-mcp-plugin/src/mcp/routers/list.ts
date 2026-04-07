import {
  handleGetCollectionItems,
  handleGetCollections,
  handleGetSubcollections,
} from "../../modules/apiHandlers";
import { SmartAnnotationExtractor } from "../../modules/smartAnnotationExtractor";
import { parseScope } from "../utils";
import type { MCPUnifiedResponse } from "../types";

declare let Zotero: any;

interface ListParams {
  scope?: string;
  type?: "items" | "collections" | "annotations";
  include?: string[];
  limit?: number;
  offset?: number;
}

export async function handleZoteroList(
  params: ListParams = {},
): Promise<MCPUnifiedResponse> {
  try {
    const scope = parseScope(params.scope);
    const type = params.type;
    const limit = sanitizeNum(params.limit, 20, 1, 100);
    const offset = sanitizeNum(params.offset, 0, 0, 10_000);

    if (scope.type === "library") {
      if (type && type !== "collections") {
        return invalid("For library scope, type must be collections");
      }
      const query = new URLSearchParams();
      query.set("limit", String(limit));
      query.set("offset", String(offset));
      const res = await handleGetCollections(query);
      return parseListHttpResult(res, scope.raw, "collections", limit, offset);
    }

    if (scope.type === "collection") {
      if (!type || type === "items") {
        const query = new URLSearchParams();
        query.set("limit", String(limit));
        query.set("offset", String(offset));
        const fields = buildItemFields(params.include);
        query.set("fields", fields.join(","));
        const res = await handleGetCollectionItems({ 1: scope.key! }, query);
        const parsed = parseListHttpResult(res, scope.raw, "items", limit, offset);
        if (!parsed.ok) return parsed;

        return {
          ...parsed,
          results: normalizeItems(parsed.results as any[]),
        };
      }

      if (type === "collections") {
        const query = new URLSearchParams();
        query.set("limit", String(limit));
        query.set("offset", String(offset));
        const res = await handleGetSubcollections({ 1: scope.key! }, query);
        return parseListHttpResult(res, scope.raw, "collections", limit, offset);
      }

      return invalid("For collection scope, type must be items or collections");
    }

    if (scope.type === "item") {
      if (type && type !== "annotations") {
        return invalid("For item scope, type must be annotations");
      }
      const extractor = new SmartAnnotationExtractor();
      const result = await extractor.getAnnotations({
        itemKey: scope.key,
        limit,
        offset,
        outputMode: "preview",
      });
      const pagination = result.metadata?.pagination;
      return {
        ok: true,
        scope: scope.raw,
        type: "annotations",
        results: result.data,
        total: pagination?.total ?? result.includedCount,
        hasMore: Boolean(pagination?.hasMore),
      };
    }

    return invalid("Unsupported scope");
  } catch (error) {
    return {
      ok: false,
      code: "INVALID_PARAMS",
      error: String(error),
      suggestion: "Use scope=library|collection:<key>|item:<key> with valid type.",
    };
  }
}

function parseListHttpResult(
  res: any,
  scope: string,
  type: string,
  limit: number,
  offset: number,
): MCPUnifiedResponse {
  const status = Number(res?.status || 500);
  if (status >= 400) {
    return {
      ok: false,
      code: status === 404 ? "NOT_FOUND" : "INVALID_PARAMS",
      error: extractErrorMessage(res?.body) || `List request failed with ${status}`,
    };
  }
  const rawBody = res?.body;
  const results = safeJson(rawBody, []);
  const totalHeader = res?.headers?.["X-Total-Count"] || res?.headers?.["x-total-count"];
  const total = Number(totalHeader || (Array.isArray(results) ? results.length : 0));
  return {
    ok: true,
    scope,
    type,
    results,
    total,
    hasMore: offset + limit < total,
  };
}

function buildItemFields(include?: string[]): string[] {
  const fields = new Set<string>([
    "title",
    "creators",
    "date",
    "itemType",
    "DOI",
    "citationKey",
  ]);
  for (const key of include || []) {
    if (key === "abstract") fields.add("abstractNote");
    if (key === "tags") fields.add("tags");
    if (key === "url") fields.add("url");
    if (key === "doi") fields.add("DOI");
  }
  return Array.from(fields);
}

function normalizeItems(items: any[]): any[] {
  return (items || []).map((item) => {
    const year =
      typeof item?.date === "string" ? item.date.match(/\d{4}/)?.[0] || "" : "";
    const key = item?.key || item?.itemKey;
    const zoteroItem = key
      ? Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID, key)
      : null;
    const citekey = item?.citekey ?? item?.citationKey ?? null;
    const itemType = item?.itemType || zoteroItem?.itemType || "";
    const abstract = item?.abstractNote || item?.abstract || undefined;
    const { abstractNote: _drop, ...rest } = item || {};
    return {
      ...rest,
      key,
      itemType,
      citekey,
      citationKey: citekey,
      year,
      ...(abstract !== undefined ? { abstract } : {}),
      title: item?.title || zoteroItem?.getField?.("title") || "",
    };
  });
}

function safeJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function sanitizeNum(value: any, fallback: number, min: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

function extractErrorMessage(body: string): string | undefined {
  const parsed = safeJson<Record<string, any>>(body, {} as Record<string, any>);
  return parsed?.error || parsed?.message;
}

function invalid(message: string): MCPUnifiedResponse {
  return { ok: false, code: "INVALID_PARAMS", error: message };
}
