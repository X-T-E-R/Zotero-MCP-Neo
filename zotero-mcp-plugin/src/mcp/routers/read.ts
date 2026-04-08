import { formatItem } from "../../modules/itemFormatter";
import { formatCollection } from "../../modules/collectionFormatter";
import { SmartAnnotationExtractor } from "../../modules/smartAnnotationExtractor";
import { FulltextService } from "../../modules/fulltextService";
import { MCPSettingsService } from "../../modules/mcpSettingsService";
import { TextFormatter } from "../../modules/textFormatter";
import {
  extractCitekey,
  paginateContent,
  truncateNote,
  withTimeout,
} from "../utils";
import type { MCPUnifiedResponse } from "../types";

declare let Zotero: any;

interface ReadParams {
  key: string;
  sections?: Array<
    "metadata" | "abstract" | "content" | "annotations" | "notes" | "children"
  >;
  page?: number;
  format?: "json" | "text" | "html" | "markdown";
}

export async function handleZoteroRead(
  params: ReadParams,
): Promise<MCPUnifiedResponse> {
  if (!params?.key) {
    return { ok: false, code: "INVALID_PARAMS", error: "key is required" };
  }
  const key = String(params.key).trim();
  const sections =
    params.sections && params.sections.length > 0
      ? params.sections
      : ["metadata", "abstract"];
  const page = Math.max(1, Number(params.page || 1));

  const item = Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID, key);
  if (item) {
    return readItem(item, sections, page, params.format || "json");
  }

  const collection = Zotero.Collections.getByLibraryAndKey(
    Zotero.Libraries.userLibraryID,
    key,
  );
  if (collection) {
    return readCollection(collection, sections);
  }

  return { ok: false, code: "NOT_FOUND", error: `Entity not found: ${key}` };
}

async function readItem(
  item: any,
  sections: string[],
  page: number,
  format: string,
): Promise<MCPUnifiedResponse> {
  const isNote = Boolean(item.isNote?.());
  const isAnnotation = Boolean(item.isAnnotation?.());
  const isRegular = !isNote && !isAnnotation;

  const response: any = {
    ok: true,
    key: item.key,
    entityType: isNote ? "note" : isAnnotation ? "annotation" : "item",
  };

  const sectionResults: Array<Promise<void>> = [];

  if (sections.includes("metadata")) {
    sectionResults.push(
      (async () => {
        if (isNote) {
          response.metadata = {
            key: item.key,
            itemType: "note",
            title: item.getNoteTitle?.() || "Untitled Note",
            dateModified: item.dateModified,
            parentKey: item.parentKey || null,
          };
          return;
        }
        if (isAnnotation) {
          response.metadata = {
            key: item.key,
            itemType: "annotation",
            annotationType: item.annotationType || "unknown",
            annotationText: item.annotationText || "",
            annotationComment: item.annotationComment || "",
            dateModified: item.dateModified,
            parentKey: item.parentKey || null,
          };
          return;
        }
        const metadata = await formatItem(item, [
          "title",
          "creators",
          "date",
          "itemType",
          "DOI",
          "url",
          "publicationTitle",
          "volume",
          "issue",
          "pages",
          "tags",
        ]);
        const attachmentIDs = item.getAttachments?.() || [];
        if (attachmentIDs.length > 0) {
          const allowFileAccess = MCPSettingsService.get("mcp.allowFileAccess") === true;
          const exposeFilePath = MCPSettingsService.get("mcp.exposeFilePath") === true;
          const port = MCPSettingsService.get("mcp.server.port") || 23120;
          metadata.attachments = attachmentIDs.map((id: number) => {
            const att = Zotero.Items.get(id);
            if (!att) return null;
            const info: any = {
              key: att.key,
              filename: att.attachmentFilename || "",
              contentType: att.attachmentContentType || "",
            };
            if (allowFileAccess) {
              info.url = `http://127.0.0.1:${port}/file/${att.key}`;
            }
            if (exposeFilePath) {
              try {
                info.localPath = att.getFilePath?.() || "";
              } catch { /* ignore */ }
            }
            return info;
          }).filter(Boolean);
        }
        response.metadata = metadata;
      })(),
    );
  }

  if (sections.includes("abstract")) {
    sectionResults.push(
      (async () => {
        if (!isRegular) {
          response.abstract = "";
          return;
        }
        try {
          response.abstract = String(item.getField("abstractNote") || "");
        } catch {
          response.abstract = "";
        }
      })(),
    );
  }

  if (sections.includes("content")) {
    sectionResults.push(
      (async () => {
        if (isNote) {
          const rawHtml = String(item.getNote?.() || "");
          let processedText: string;
          if (format === "html") {
            processedText = rawHtml;
          } else if (format === "markdown") {
            processedText = TextFormatter.htmlToText(rawHtml, { convertToMarkdown: true, preserveParagraphs: true, preserveHeadings: true, preserveLists: true });
          } else {
            processedText = TextFormatter.htmlToText(rawHtml, { preserveParagraphs: true });
          }
          const contentPage = paginateContent(processedText, page, 4000);
          response.content = { ...contentPage, source: "note" };
          return;
        }
        if (isAnnotation) {
          const text = item.annotationText || item.annotationComment || "";
          const contentPage = paginateContent(text, page, 4000);
          response.content = { ...contentPage, source: "annotation" };
          return;
        }
        const service = new FulltextService();
        const timed = await withTimeout(async () => service.getItemFulltext(item.key), 10_000);
        if (!timed.ok) {
          response.content = timed;
          return;
        }
        const mergedText = mergeContent(timed.data);
        const contentPage = paginateContent(mergedText, page, 4000);
        response.content = { ...contentPage, source: "pdf" };
      })(),
    );
  }

  if (sections.includes("annotations")) {
    sectionResults.push(
      (async () => {
        if (!isRegular) {
          response.annotations = [];
          return;
        }
        const extractor = new SmartAnnotationExtractor();
        const result = await extractor.getAnnotations({
          itemKey: item.key,
          outputMode: "preview",
          limit: 50,
          offset: 0,
        });
        const annotations = (result.data || []).filter(
          (a: any) => a?.type !== "note",
        );
        response.annotations = annotations;
      })(),
    );
  }

  if (sections.includes("notes")) {
    sectionResults.push(
      (async () => {
        if (!isRegular) {
          response.notes = [];
          return;
        }
        const noteIds = item.getNotes?.(false) || [];
        const notes = (noteIds as number[])
          .map((id) => Zotero.Items.get(id))
          .filter(Boolean)
          .map((note) => {
            const rawHtml = String(note.getNote?.() || "");
            let processedText: string;
            if (format === "html") {
              processedText = rawHtml;
            } else if (format === "markdown") {
              processedText = TextFormatter.htmlToText(rawHtml, { convertToMarkdown: true, preserveParagraphs: true, preserveHeadings: true, preserveLists: true });
            } else {
              processedText = TextFormatter.htmlToText(rawHtml, { preserveParagraphs: true });
            }
            const preview = truncateNote(processedText, 500);
            return {
              key: note.key,
              format: format === "html" ? "html" : format === "markdown" ? "markdown" : "text",
              ...preview,
            };
          });
        response.notes = notes;
      })(),
    );
  }

  await Promise.all(sectionResults);

  if (format === "text") {
    return {
      ok: true,
      key: response.key,
      entityType: response.entityType,
      text: JSON.stringify(response, null, 2),
    };
  }
  return response;
}

async function readCollection(
  collection: any,
  sections: string[],
): Promise<MCPUnifiedResponse> {
  const response: any = {
    ok: true,
    key: collection.key,
    entityType: "collection",
  };

  if (sections.includes("metadata")) {
    response.metadata = formatCollection(collection);
  }

  if (sections.includes("children")) {
    const childItemIds = collection.getChildItems?.(true) || [];
    const childItems = (Zotero.Items.get(childItemIds) || []).map((it: any) => ({
      key: it.key,
      citekey: extractCitekey(String(it.getField("extra") || "")),
      title: String(it.getField("title") || ""),
      year: String(it.getField("date") || "").match(/\d{4}/)?.[0] || "",
    }));
    const childCollectionIds = collection.getChildCollections?.(true, false) || [];
    const childCollections = (Zotero.Collections.get(childCollectionIds) || []).map(
      (sub: any) => ({
        key: sub.key,
        name: sub.name,
      }),
    );
    response.children = {
      items: childItems,
      subcollections: childCollections,
      totalItems: childItemIds.length,
      totalSubcollections: childCollectionIds.length,
    };
  }

  return response;
}

function mergeContent(fulltextResult: any): string {
  const parts: string[] = [];
  const abstract = fulltextResult?.abstract;
  if (abstract) parts.push(String(abstract));

  const attachments = fulltextResult?.fulltext?.attachments || [];
  for (const a of attachments) {
    if (a?.content) parts.push(String(a.content));
  }

  const notes = fulltextResult?.fulltext?.notes || [];
  for (const n of notes) {
    if (n?.content) parts.push(String(n.content));
  }

  if (fulltextResult?.fulltext?.webpage?.content) {
    parts.push(String(fulltextResult.fulltext.webpage.content));
  }

  return parts.join("\n\n");
}
