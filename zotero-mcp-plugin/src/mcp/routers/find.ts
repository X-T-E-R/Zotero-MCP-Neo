import {
  handleSearch,
  handleSearchCollections,
  handleSearchFulltext,
} from "../../modules/apiHandlers";
import { SmartAnnotationExtractor } from "../../modules/smartAnnotationExtractor";
import { parseScope } from "../utils";
import type { MCPUnifiedResponse } from "../types";

declare let Zotero: any;

interface FindParams {
  query: string;
  scope?: string;
  type?: "items" | "collections" | "annotations" | "fulltext";
  include?: string[];
  filters?: Record<string, any>;
  sort?: "relevance" | "date" | "title";
  limit?: number;
  offset?: number;
}

export async function handleZoteroFind(
  params: FindParams,
): Promise<MCPUnifiedResponse> {
  try {
    const query = (params?.query || "").trim();
    if (!query) return invalid("query is required");

    const scope = parseScope(params.scope);
    const type = params.type || "items";
    const limit = sanitizeNum(params.limit, 20, 1, 100);
    const offset = sanitizeNum(params.offset, 0, 0, 10_000);

    if (type === "collections") {
      const q = new URLSearchParams();
      q.set("q", query);
      q.set("limit", String(limit));
      q.set("offset", String(offset));
      const res = await handleSearchCollections(q);
      return parseHttpResult(res, scope.raw, type, limit, offset);
    }

    if (type === "fulltext") {
      const q = new URLSearchParams();
      q.set("q", query);
      q.set("limit", String(limit));
      q.set("maxResults", String(limit));
      q.set("offset", String(offset));
      if (scope.type === "collection" && scope.key) {
        const itemKeys = collectCollectionItemKeys(scope.key);
        if (itemKeys.length > 0) {
          q.set("itemKeys", itemKeys.join(","));
        }
      }
      const res = await handleSearchFulltext(q);
      const parsed = parseHttpResult(res, scope.raw, type, limit, offset);
      if (!parsed.ok) return parsed;

      // fulltext endpoint may return object with nested results
      const raw = parsed.results as any;
      const data = Array.isArray(raw) ? raw : raw?.data?.results || raw?.results || [];
      return {
        ok: true,
        scope: scope.raw,
        type,
        results: data,
        total: Number(raw?.data?.totalResults || raw?.pagination?.total || data.length),
        hasMore: Boolean(raw?.pagination?.hasMore),
      };
    }

    if (type === "annotations") {
      const extractor = new SmartAnnotationExtractor();
      const result = await extractor.searchAnnotations(query, {
        itemKeys: scope.type === "item" && scope.key ? [scope.key] : undefined,
        colors: params.filters?.colors,
        tags: params.filters?.tags,
        limit,
        offset,
        outputMode: "preview",
      });
      const pagination = result.metadata?.pagination;
      return {
        ok: true,
        scope: scope.raw,
        type,
        results: result.data,
        total: pagination?.total ?? result.includedCount,
        hasMore: Boolean(pagination?.hasMore),
      };
    }

    // items search
    const q = new URLSearchParams();
    q.set("q", query);
    q.set("limit", String(limit));
    q.set("offset", String(offset));
    if (params.sort) q.set("sort", params.sort);
    if (scope.type === "collection" && scope.key) q.set("collection", scope.key);
    if (params.filters?.year) q.set("yearRange", String(params.filters.year));
    if (params.filters?.author) q.set("creator", String(params.filters.author));
    if (params.filters?.itemType) q.set("itemType", String(params.filters.itemType));
    if (params.filters?.tags?.length) q.set("tags", params.filters.tags.join(","));
    const res = await handleSearch(q);
    const parsed = parseHttpResult(res, scope.raw, type, limit, offset);
    if (!parsed.ok) return parsed;

    const raw = parsed.results as any;
    const list = Array.isArray(raw) ? raw : raw?.results || [];
    const normalized = normalizeFoundItems(list, params.include);
    const total = Number(raw?.pagination?.total || raw?.total || normalized.length);
    const hasMore = Boolean(raw?.pagination?.hasMore ?? offset + limit < total);
    return {
      ok: true,
      scope: scope.raw,
      type,
      results: normalized,
      total,
      hasMore,
    };
  } catch (error) {
    return {
      ok: false,
      code: "INVALID_PARAMS",
      error: String(error),
      suggestion: "Use valid type/scope and provide a non-empty query.",
    };
  }
}

function normalizeFoundItems(items: any[], include?: string[]): any[] {
  const includeSet = new Set(include || []);
  const wantAbstract = includeSet.has("abstract");
  const wantTags = includeSet.has("tags");
  return (items || []).map((item) => {
    const key = item?.key || item?.itemKey;
    const zoteroItem = key
      ? Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID, key)
      : null;
    const citekey = item?.citekey ?? item?.citationKey ?? null;
    const year =
      item?.year ||
      (typeof item?.date === "string" ? item.date.match(/\d{4}/)?.[0] || "" : "");
    const itemType = item?.itemType || zoteroItem?.itemType || "";
    const date = item?.date || zoteroItem?.getField?.("date") || "";

    const abstract = wantAbstract
      ? item?.abstract ||
        item?.abstractNote ||
        zoteroItem?.getField?.("abstractNote") ||
        null
      : undefined;

    const tags = wantTags
      ? (zoteroItem?.getTags?.() || []).map((t: any) => t?.tag || String(t))
      : undefined;

    const { abstractNote: _drop, filePath: _fp, ...rest } = item || {};
    return {
      ...rest,
      key,
      itemType,
      citekey,
      citationKey: citekey,
      date,
      year,
      ...(wantAbstract ? { abstract } : {}),
      ...(wantTags ? { tags } : {}),
    };
  });
}

function parseHttpResult(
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
      error: extractErrorMessage(res?.body) || `Request failed with ${status}`,
    };
  }
  const body = safeJson<any>(res?.body, []);
  const totalHeader = res?.headers?.["X-Total-Count"] || res?.headers?.["x-total-count"];
  const total = Number(
    totalHeader ||
      body?.pagination?.total ||
      body?.total ||
      (Array.isArray(body) ? body.length : body?.results?.length || 0),
  );
  const hasMore = Boolean(body?.pagination?.hasMore ?? offset + limit < total);
  return {
    ok: true,
    scope,
    type,
    results: body,
    total,
    hasMore,
  };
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

function collectCollectionItemKeys(collectionKey: string): string[] {
  const collection = Zotero.Collections.getByLibraryAndKey(
    Zotero.Libraries.userLibraryID,
    collectionKey,
  );
  if (!collection) return [];
  const ids: number[] = collection.getChildItems(true) || [];
  const items = Zotero.Items.get(ids) || [];
  return items.map((it: any) => it?.key).filter(Boolean);
}
