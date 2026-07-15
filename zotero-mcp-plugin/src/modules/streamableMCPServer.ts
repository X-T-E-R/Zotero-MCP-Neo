import { MCPSettingsService } from './mcpSettingsService';
import { handleZoteroStatus } from '../mcp/routers/status';
import { handleZoteroList } from '../mcp/routers/list';
import { handleZoteroFind } from '../mcp/routers/find';
import { handleZoteroTask } from '../mcp/routers/task';
import { handleZoteroRead } from '../mcp/routers/read';
import { MCP_TOOLS_V2 } from '../mcp/tools';
import {
  handleAttachFileWrite,
  type AttachmentParentRef,
  type AttachmentSourceRef,
  type AttachmentStorageMode,
} from '../mcp/attachmentWrite';

declare let ztoolkit: any;

export interface MCPRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: any;
}

export interface MCPResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: any;
  error?: {
    code: number;
    message: string;
    data?: any;
  };
}

/**
 * Streamable MCP Server — V2 (modernized)
 *
 * Only exposes the unified zotero_* tool family.
 * All legacy tools (search_library, get_content, …) have been removed.
 */
export class StreamableMCPServer {
  private isInitialized: boolean = false;
  private serverInfo = {
    name: 'zotero-mcp-neo',
    version: '2.0.2',
  };
  private clientSessions: Map<string, { initTime: Date; lastActivity: Date; clientInfo?: any }> = new Map();

  constructor() {}

  // ──────────────────────────────────────────────
  // HTTP entry-point
  // ──────────────────────────────────────────────

  async handleMCPRequest(requestBody: string): Promise<{ status: number; statusText: string; headers: any; body: string }> {
    let parsedRequest: unknown;

    try {
      parsedRequest = JSON.parse(requestBody);
    } catch (error) {
      ztoolkit.log(`[StreamableMCP] Parse error: ${error}`);
      const errorResponse: MCPResponse = {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      };
      return { status: 400, statusText: 'Bad Request', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(errorResponse) };
    }

    try {
      if (Array.isArray(parsedRequest)) {
        const batchError = this.createError(null, -32600, 'Invalid Request: batch requests are not supported');
        return { status: 400, statusText: 'Bad Request', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(batchError) };
      }

      if (!parsedRequest || typeof parsedRequest !== 'object') {
        const invalidRequest = this.createError(null, -32600, 'Invalid Request');
        return { status: 400, statusText: 'Bad Request', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(invalidRequest) };
      }

      const request = parsedRequest as MCPRequest;
      if (typeof request.method !== 'string' || !request.method.trim()) {
        const invalidRequest = this.createError(null, -32600, 'Invalid Request: method is required');
        return { status: 400, statusText: 'Bad Request', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(invalidRequest) };
      }

      ztoolkit.log(`[StreamableMCP] Received: ${request.method}`);

      const response = await this.processRequest(request);

      if (response === null) {
        return { status: 202, statusText: 'Accepted', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: '' };
      }

      const status = this.getHttpStatusForResponse(response);
      return {
        status,
        statusText: status === 400 ? 'Bad Request' : 'OK',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(response),
      };
    } catch (error) {
      ztoolkit.log(`[StreamableMCP] Error handling request: ${error}`);
      const errorResponse: MCPResponse = { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } };
      return { status: 400, statusText: 'Bad Request', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(errorResponse) };
    }
  }

  // ──────────────────────────────────────────────
  // Request routing
  // ──────────────────────────────────────────────

  private async processRequest(request: MCPRequest): Promise<MCPResponse | null> {
    const isNotification = this.isNotificationRequest(request);

    if (isNotification) {
      switch (request.method) {
        case 'initialized':
        case 'notifications/initialized':
          this.isInitialized = true;
          ztoolkit.log('[StreamableMCP] Client initialized (notification)');
          return null;
        default:
          if (request.method.startsWith('notifications/')) {
            ztoolkit.log(`[StreamableMCP] Ignoring unsupported notification: ${request.method}`);
            return null;
          }
          return this.createError(null, -32600, `Invalid Request: id is required for method ${request.method}`);
      }
    }

    try {
      switch (request.method) {
        case 'initialize':
          return this.handleInitialize(request);
        case 'initialized':
        case 'notifications/initialized':
          this.isInitialized = true;
          ztoolkit.log('[StreamableMCP] Client initialized');
          return this.createResponse(request.id ?? null, { success: true });
        case 'tools/list':
          return this.handleToolsList(request);
        case 'tools/call':
          return await this.handleToolCall(request);
        case 'resources/list':
          return this.createResponse(request.id ?? null, { resources: [] });
        case 'prompts/list':
          return this.createResponse(request.id ?? null, { prompts: [] });
        case 'ping':
          return this.createResponse(request.id ?? null, {});
        default:
          return this.createError(request.id ?? null, -32601, `Method not found: ${request.method}`);
      }
    } catch (error) {
      ztoolkit.log(`[StreamableMCP] Error processing ${request.method}: ${error}`);
      return this.createError(request.id ?? null, -32603, 'Internal error');
    }
  }

  private handleInitialize(request: MCPRequest): MCPResponse {
    const clientInfo = request.params?.clientInfo || {};
    const sessionId = 'mcp-session-' + Date.now().toString(36) + '-' + Math.random().toString(36).substr(2, 9);

    this.clientSessions.set(sessionId, {
      initTime: new Date(),
      lastActivity: new Date(),
      clientInfo,
    });

    ztoolkit.log(`[StreamableMCP] Client initialized with session: ${sessionId}, client: ${clientInfo.name || 'unknown'}`);

    return this.createResponse(request.id ?? null, {
      protocolVersion: '2024-11-05',
      capabilities: {
        tools: { listChanged: true },
        logging: {},
        prompts: {},
        resources: {},
      },
      serverInfo: this.serverInfo,
    });
  }

  private getHttpStatusForResponse(response: MCPResponse): number {
    if (!response.error) return 200;
    if (response.error.code === -32600 || response.error.code === -32700) return 400;
    return 200;
  }

  // ──────────────────────────────────────────────
  // tools/list — only modern unified tools
  // ──────────────────────────────────────────────

  private handleToolsList(request: MCPRequest): MCPResponse {
    return this.createResponse(request.id ?? null, { tools: MCP_TOOLS_V2 });
  }

  // ──────────────────────────────────────────────
  // tools/call — only zotero_* family
  // ──────────────────────────────────────────────

  private async handleToolCall(request: MCPRequest): Promise<MCPResponse> {
    const { name, arguments: args } = request.params;

    try {
      let result;

      switch (name) {
        case 'zotero_list':
          result = await handleZoteroList({
            scope: args?.scope,
            type: args?.type,
            include: args?.include,
            limit: args?.limit,
            offset: args?.offset,
          });
          break;

        case 'zotero_find':
          result = await handleZoteroFind({
            query: args?.query,
            scope: args?.scope,
            type: args?.type,
            include: args?.include,
            filters: args?.filters,
            sort: args?.sort,
            limit: args?.limit,
            offset: args?.offset,
          });
          break;

        case 'zotero_status':
          result = await handleZoteroStatus();
          break;

        case 'zotero_read':
          result = await handleZoteroRead({
            key: args?.key,
            sections: args?.sections,
            page: args?.page,
            format: args?.format,
          });
          break;

        case 'zotero_write': {
          const action = String(args?.action || '');
          const p = { ...(args?.params || {}), dryRun: args?.dryRun ?? true };
          switch (action) {
            case 'create_item':
              result = await this.callCreateItem(p);
              break;
            case 'create_note':
              result = await this.callCreateNote(p);
              break;
            case 'attach_file':
              result = await this.callAttachFile(p);
              break;
            case 'create_collection':
              result = await this.callCreateCollection(p);
              break;
            case 'update_item':
              result = await this.callUpdateItem(p);
              break;
            case 'update_note':
              result = await this.callUpdateNote(p);
              break;
            case 'add_to_collection':
              result = await this.callMoveItems({ ...p, mode: 'add' });
              break;
            case 'remove_from_collection':
              result = await this.callRemoveFromCollection(p);
              break;
            case 'rename_collection':
              result = await this.callUpdateCollection({
                collectionKey: p.collectionKey,
                newName: p.newName,
                dryRun: p.dryRun,
              });
              break;
            case 'trash':
              result = await this.callDeleteItems({ itemKeys: p.itemKeys, dryRun: p.dryRun });
              break;
            case 'delete_collection':
              result = await this.callDeleteCollection(p);
              break;
            default:
              result = {
                ok: false,
                code: 'INVALID_PARAMS',
                error: `Unknown zotero_write action: ${action}`,
                suggestion: 'Valid actions: create_item, create_note, attach_file, create_collection, update_item, update_note, add_to_collection, remove_from_collection, rename_collection, trash, delete_collection',
              };
          }
          break;
        }

        case 'zotero_task':
          result = await handleZoteroTask({
            action: args?.action,
            task: args?.task,
            taskId: args?.taskId,
          });
          break;

        default:
          result = {
            ok: false,
            code: 'INVALID_PARAMS',
            error: `Unknown tool: ${name}`,
            suggestion: 'Available tools: zotero_status, zotero_list, zotero_find, zotero_read, zotero_write, zotero_task',
          };
      }

      return this.createResponse(request.id ?? null, {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      });
    } catch (error) {
      ztoolkit.log(`[StreamableMCP] Tool call error for ${name}: ${error}`);
      return this.createError(
        request.id ?? null,
        -32603,
        `Error executing ${name}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  // ──────────────────────────────────────────────
  // Write helpers (used by zotero_write)
  // ──────────────────────────────────────────────

  private getGuardConfig() {
    const writeLevel = String(MCPSettingsService.get('dangerous.writeLevel') || 'readonly');

    let enabled: boolean;
    let allowCreateItem: boolean;
    let allowCreateNote: boolean;
    let allowMoveItems: boolean;
    let allowCollectionEdit: boolean;
    let allowDelete: boolean;

    if (writeLevel === 'custom') {
      enabled = true;
      allowCreateItem = MCPSettingsService.get('dangerous.allowCreateItem') === true;
      allowCreateNote = MCPSettingsService.get('dangerous.allowCreateNote') === true;
      allowMoveItems = MCPSettingsService.get('dangerous.allowMoveItems') === true;
      allowCollectionEdit = MCPSettingsService.get('dangerous.allowCollectionEdit') === true;
      allowDelete = MCPSettingsService.get('dangerous.allowDelete') === true;
    } else {
      enabled = writeLevel !== 'readonly';
      allowCreateItem = writeLevel === 'create' || writeLevel === 'full';
      allowCreateNote = writeLevel === 'create' || writeLevel === 'full';
      allowMoveItems = writeLevel === 'create' || writeLevel === 'full';
      allowCollectionEdit = writeLevel === 'full';
      allowDelete = writeLevel === 'full';
    }

    const allowedCollectionKeysRaw = String(MCPSettingsService.get('dangerous.allowedCollectionKeys') || '');
    const allowedCollectionKeys = new Set(
      allowedCollectionKeysRaw.split(',').map((k: string) => k.trim()).filter(Boolean),
    );
    const allowedLibraryIDsRaw = String(MCPSettingsService.get('dangerous.allowedLibraryIDs') || '');
    const allowedLibraryIDs = new Set(
      allowedLibraryIDsRaw.split(',').map((k: string) => k.trim()).filter(Boolean),
    );

    const accessMode = (allowedCollectionKeys.size > 0 || allowedLibraryIDs.size > 0) ? 'allowlist' : 'full';

    return {
      enabled, accessMode, allowDelete, allowCollectionEdit, allowMoveItems,
      allowCreateItem, allowCreateNote, allowedCollectionKeys, allowedLibraryIDs,
    };
  }

  private ensureDangerousOperationAllowed(
    opType: 'delete' | 'collection_edit' | 'move_items' | 'create_item' | 'create_note' | 'connector_save_items',
  ) {
    const guard = this.getGuardConfig();

    if (!guard.enabled) {
      throw new Error('Dangerous write operations are disabled. Enable in Zotero MCP Neo preferences.');
    }

    const typeCheck: Record<string, boolean> = {
      delete: guard.allowDelete,
      collection_edit: guard.allowCollectionEdit,
      move_items: guard.allowMoveItems,
      create_item: guard.allowCreateItem,
      create_note: guard.allowCreateNote,
      connector_save_items: guard.enabled,
    };

    if (typeCheck[opType] === false) {
      throw new Error(`Operation "${opType}" is not allowed. Enable in preferences.`);
    }

    return guard;
  }

  private enforceAllowlistForItem(guard: ReturnType<typeof this.getGuardConfig>, item: any) {
    if (guard.accessMode !== 'allowlist') return;

    const libraryAllowed = guard.allowedLibraryIDs.has(String(item.libraryID));

    let collectionAllowed = false;
    const collectionIDs = item.getCollections?.() || [];
    if (guard.allowedCollectionKeys.size > 0 && Array.isArray(collectionIDs) && collectionIDs.length > 0) {
      for (const collectionID of collectionIDs) {
        const collection = Zotero.Collections.get(collectionID);
        if (collection && guard.allowedCollectionKeys.has(String(collection.key))) {
          collectionAllowed = true;
          break;
        }
      }
    }

    if (!(libraryAllowed || collectionAllowed)) {
      throw new Error(`Item ${item.key} (library ${item.libraryID}) is not in the dangerous-ops allowlist.`);
    }
  }

  private enforceAllowlistForCollection(guard: ReturnType<typeof this.getGuardConfig>, collectionKey: string) {
    if (guard.accessMode !== 'allowlist') return;
    if (guard.allowedCollectionKeys.size === 0) return;
    if (!guard.allowedCollectionKeys.has(collectionKey)) {
      throw new Error(`Collection ${collectionKey} is not in the dangerous-ops allowlist.`);
    }
  }

  private async callUpdateCollection(args: any): Promise<any> {
    const guard = this.ensureDangerousOperationAllowed('collection_edit');
    const dryRun = Boolean(args?.dryRun);
    const collectionKey = String(args.collectionKey);
    const newName = String(args.newName).trim();
    if (!newName) throw new Error('newName cannot be empty');

    const collection = Zotero.Collections.getByLibraryAndKey(Zotero.Libraries.userLibraryID, collectionKey);
    if (!collection) throw new Error(`Collection ${collectionKey} not found`);

    this.enforceAllowlistForCollection(guard, collectionKey);

    if (dryRun) {
      return { ok: true, dryRun: true, action: 'rename_collection', preview: { key: collectionKey, oldName: collection.name, newName } };
    }

    collection.name = newName;
    await collection.saveTx();
    return { ok: true, dryRun: false, action: 'rename_collection', key: collectionKey, newName };
  }

  private async callMoveItems(args: any): Promise<any> {
    const guard = this.ensureDangerousOperationAllowed('move_items');
    const dryRun = Boolean(args?.dryRun);
    const itemKeys: string[] = args.itemKeys;
    const targetCollectionKey = String(args.targetCollectionKey);
    const mode = args.mode || 'add';

    this.enforceAllowlistForCollection(guard, targetCollectionKey);

    const targetCollection = Zotero.Collections.getByLibraryAndKey(Zotero.Libraries.userLibraryID, targetCollectionKey);
    if (!targetCollection) throw new Error(`Target collection ${targetCollectionKey} not found`);

    const items = itemKeys.map((key: string) => {
      const item = Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID, key);
      if (!item) throw new Error(`Item ${key} not found`);
      return item;
    });

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        action: 'add_to_collection',
        preview: { itemCount: items.length, targetCollection: targetCollectionKey, mode },
      };
    }

    for (const item of items) {
      if (mode === 'replace') {
        const existingCollections = item.getCollections();
        for (const colID of existingCollections) {
          const col = Zotero.Collections.get(colID);
          if (col) col.removeItem(item.id);
        }
      }
      targetCollection.addItem(item.id);
    }
    await targetCollection.saveTx();

    return { ok: true, dryRun: false, action: 'add_to_collection', movedCount: items.length, targetCollection: targetCollectionKey };
  }

  private async callDeleteItems(args: any): Promise<any> {
    this.ensureDangerousOperationAllowed('delete');
    const dryRun = Boolean(args?.dryRun);
    const itemKeys: string[] = args.itemKeys;

    const items = itemKeys.map((key: string) => {
      const item = Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID, key);
      if (!item) throw new Error(`Item ${key} not found`);
      return item;
    });

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        action: 'trash',
        preview: items.map((item: any) => ({ key: item.key, title: item.getField('title') })),
      };
    }

    for (const item of items) {
      item.deleted = true;
      await item.saveTx();
    }

    return { ok: true, dryRun: false, action: 'trash', trashedCount: items.length };
  }

  private async callCreateItem(args: any): Promise<any> {
    const guard = this.ensureDangerousOperationAllowed("create_item");
    const dryRun = Boolean(args?.dryRun);

    const itemType = String(args?.itemType || "").trim();
    const title = String(args?.title || "").trim();
    if (!itemType) {
      return {
        ok: false,
        code: "INVALID_PARAMS",
        error: "itemType is required for create_item",
      };
    }
    if (!title) {
      return {
        ok: false,
        code: "INVALID_PARAMS",
        error: "title is required for create_item",
      };
    }

    if (
      args?.collectionKeys !== undefined &&
      !Array.isArray(args.collectionKeys)
    ) {
      return {
        ok: false,
        code: "INVALID_PARAMS",
        error: "collectionKeys must be an array",
      };
    }
    const collectionKeyValues: unknown[] = Array.isArray(args?.collectionKeys)
      ? args.collectionKeys
      : [];
    const collectionKeys = [
      ...new Set(collectionKeyValues.map((key) => String(key).trim())),
    ];
    if (collectionKeys.some((key) => !key)) {
      return {
        ok: false,
        code: "INVALID_PARAMS",
        error: "collectionKeys cannot contain empty keys",
      };
    }
    const collections = collectionKeys.map((collectionKey) => {
      this.enforceAllowlistForCollection(guard, collectionKey);
      const collection = Zotero.Collections.getByLibraryAndKey(
        Zotero.Libraries.userLibraryID,
        collectionKey,
      );
      if (!collection) throw new Error(`Collection ${collectionKey} not found`);
      return collection;
    });
    if (guard.accessMode === "allowlist") {
      const targetLibraryAllowed = guard.allowedLibraryIDs.has(
        String(Zotero.Libraries.userLibraryID),
      );
      const targetCollectionAllowed = collections.some((collection) =>
        guard.allowedCollectionKeys.has(String(collection.key)),
      );
      if (!(targetLibraryAllowed || targetCollectionAllowed)) {
        throw new Error(
          `Creating an item in library ${Zotero.Libraries.userLibraryID} without an allowed collection is outside the dangerous-ops allowlist.`,
        );
      }
    }

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        action: "create_item",
        preview: { itemType, title, creators: args.creators, collectionKeys },
      };
    }

    const item = new Zotero.Item(itemType as any);
    item.setField("title", title);
    if (args.year) item.setField("date", args.year);
    if (args.doi) item.setField("DOI", args.doi);
    if (args.abstractNote) item.setField("abstractNote", args.abstractNote);
    if (args.publicationTitle)
      item.setField("publicationTitle", args.publicationTitle);
    if (args.url) item.setField("url", args.url);

    if (Array.isArray(args.creators)) {
      item.setCreators(
        args.creators.map((c: any) => ({
          firstName: c.firstName || "",
          lastName: c.lastName || "",
          creatorType: c.creatorType || "author",
        })),
      );
    }

    if (Array.isArray(args.tags)) {
      item.setTags(args.tags.map((tag: any) => String(tag)));
    }

    for (const collection of collections) {
      item.addToCollection(collection.id);
    }

    await item.saveTx();
    return {
      ok: true,
      dryRun: false,
      action: "create_item",
      key: item.key,
      title: args.title,
    };
  }

  private async callAttachFile(args: any): Promise<any> {
    return handleAttachFileWrite(args, {
      resolveParent: (itemKey) => {
        const item = Zotero.Items.getByLibraryAndKey(
          Zotero.Libraries.userLibraryID,
          itemKey,
        );
        if (!item) return null;
        const regular = typeof item.isRegularItem === 'function'
          ? Boolean(item.isRegularItem())
          : !item.isAttachment?.() && !item.isNote?.() && !item.isAnnotation?.();
        return {
          id: item.id,
          key: item.key,
          libraryID: item.libraryID,
          regular: regular && !item.deleted,
          raw: item,
        };
      },
      authorize: (parent) => {
        const guard = this.ensureDangerousOperationAllowed('create_item');
        this.enforceAllowlistForItem(guard, parent.raw);
      },
      inspectFile: async (filePath, contentType) =>
        this.inspectAttachmentSource(filePath, contentType),
      createAttachment: async (input) => this.createAttachment(input),
      verifyAttachment: async (input) => this.verifyAttachment(input),
    });
  }

  private async inspectAttachmentSource(
    filePath: string,
    requestedContentType?: string,
  ): Promise<AttachmentSourceRef> {
    if (!PathUtils.isAbsolute(filePath)) {
      throw new Error('filePath must be an absolute local path');
    }

    const file = Zotero.File.pathToFile(filePath);
    file.normalize();
    if (!file.exists()) throw new Error(`File not found: ${filePath}`);
    if (!file.isFile()) throw new Error('filePath must identify a regular file');
    if (!file.isReadable()) throw new Error('filePath is not readable');
    if (file.leafName.toLowerCase().endsWith('.lnk')) {
      throw new Error('Windows shortcut files cannot be attached');
    }

    const stat = await IOUtils.stat(file.path);
    if (stat.type !== 'regular') {
      throw new Error('filePath must identify a regular file');
    }
    const detectedContentType = requestedContentType
      || await Zotero.MIME.getMIMETypeFromFile(file)
      || 'application/octet-stream';

    return {
      path: file.path,
      fileName: file.leafName,
      size: Number(stat.size || 0),
      contentType: detectedContentType,
      raw: file,
    };
  }

  private async createAttachment(input: {
    mode: AttachmentStorageMode;
    parent: AttachmentParentRef;
    source: AttachmentSourceRef;
    title: string;
    contentType: string;
  }): Promise<{ key: string }> {
    const options = {
      file: input.source.raw as nsIFile,
      parentItemID: input.parent.id,
      title: input.title,
      contentType: input.contentType,
    };
    const attachment = input.mode === 'link'
      ? await Zotero.Attachments.linkFromFile(options)
      : await Zotero.Attachments.importFromFile(options);
    return { key: String(attachment.key || '') };
  }

  private async verifyAttachment(input: {
    attachmentKey: string;
    mode: AttachmentStorageMode;
    parent: AttachmentParentRef;
    source: AttachmentSourceRef;
  }): Promise<{ ok: boolean; reason?: string }> {
    const attachment = Zotero.Items.getByLibraryAndKey(
      input.parent.libraryID,
      input.attachmentKey,
    );
    if (!attachment || !attachment.isAttachment()) {
      return { ok: false, reason: 'created key is not an attachment' };
    }
    if (attachment.parentItemID !== input.parent.id) {
      return { ok: false, reason: 'attachment parent does not match target item' };
    }

    const expectedLinkMode = input.mode === 'link'
      ? Zotero.Attachments.LINK_MODE_LINKED_FILE
      : Zotero.Attachments.LINK_MODE_IMPORTED_FILE;
    if (attachment.attachmentLinkMode !== expectedLinkMode) {
      return { ok: false, reason: 'attachment storage mode does not match request' };
    }

    const storedPath = attachment.getFilePath?.();
    if (!storedPath || !(await IOUtils.exists(storedPath))) {
      return { ok: false, reason: 'attachment file is not accessible' };
    }
    if (input.mode === 'link') {
      const linkedFile = Zotero.File.pathToFile(storedPath);
      linkedFile.normalize();
      if (!linkedFile.equals(input.source.raw as nsIFile)) {
        return { ok: false, reason: 'linked attachment does not point to source file' };
      }
    }
    return { ok: true };
  }

  private async callCreateNote(args: any): Promise<any> {
    this.ensureDangerousOperationAllowed('create_note');
    const dryRun = Boolean(args?.dryRun);
    const parentKey = args.itemKey || args.parentItemKey;
    const noteContent = args.note || '';

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        action: 'create_note',
        preview: { parentKey, noteLength: noteContent.length },
      };
    }

    const note = new Zotero.Item('note');
    note.setNote(noteContent);

    if (parentKey) {
      const parent = Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID, parentKey);
      if (!parent) throw new Error(`Parent item ${parentKey} not found`);
      note.parentItemID = parent.id;
    }

    await note.saveTx();
    return { ok: true, dryRun: false, action: 'create_note', key: note.key, parentKey };
  }

  private async callCreateCollection(args: any): Promise<any> {
    this.ensureDangerousOperationAllowed('collection_edit');
    const dryRun = Boolean(args?.dryRun);
    const name = String(args.name || '').trim();
    if (!name) throw new Error('Collection name is required');

    if (dryRun) {
      return { ok: true, dryRun: true, action: 'create_collection', preview: { name, parentKey: args.parentKey || null } };
    }

    const collection = new Zotero.Collection();
    collection.name = name;
    if (args.parentKey) {
      const parent = Zotero.Collections.getByLibraryAndKey(Zotero.Libraries.userLibraryID, args.parentKey);
      if (parent) collection.parentID = parent.id;
    }
    await collection.saveTx();
    return { ok: true, dryRun: false, action: 'create_collection', key: collection.key, name };
  }

  private async callUpdateItem(args: any): Promise<any> {
    this.ensureDangerousOperationAllowed('create_item');
    const dryRun = Boolean(args?.dryRun);
    const itemKey = String(args.itemKey || args.key);

    const item = Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID, itemKey);
    if (!item) throw new Error(`Item ${itemKey} not found`);

    const guard = this.getGuardConfig();
    this.enforceAllowlistForItem(guard, item);

    if (dryRun) {
      return { ok: true, dryRun: true, action: 'update_item', preview: { key: itemKey, fields: args.fields, tags: args.tags } };
    }

    if (args.fields && typeof args.fields === 'object') {
      for (const [field, value] of Object.entries(args.fields)) {
        item.setField(field as any, value as any);
      }
    }

    if (Array.isArray(args.tags)) {
      item.setTags(args.tags.map((tag: any) => String(tag)));
    }

    await item.saveTx();
    return { ok: true, dryRun: false, action: 'update_item', key: itemKey };
  }

  private async callUpdateNote(args: any): Promise<any> {
    this.ensureDangerousOperationAllowed('create_note');
    const dryRun = Boolean(args?.dryRun);
    const noteKey = String(args.noteKey || args.key);

    const note = Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID, noteKey);
    if (!note || !note.isNote?.()) throw new Error(`Note ${noteKey} not found`);

    if (dryRun) {
      return { ok: true, dryRun: true, action: 'update_note', preview: { key: noteKey, newLength: (args.note || '').length } };
    }

    note.setNote(args.note || '');
    await note.saveTx();
    return { ok: true, dryRun: false, action: 'update_note', key: noteKey };
  }

  private async callDeleteCollection(args: any): Promise<any> {
    const guard = this.ensureDangerousOperationAllowed('collection_edit');
    const dryRun = Boolean(args?.dryRun);
    const collectionKey = String(args.collectionKey || args.key);

    const collection = Zotero.Collections.getByLibraryAndKey(Zotero.Libraries.userLibraryID, collectionKey);
    if (!collection) throw new Error(`Collection ${collectionKey} not found`);
    this.enforceAllowlistForCollection(guard, collectionKey);

    if (dryRun) {
      return { ok: true, dryRun: true, action: 'delete_collection', preview: { key: collectionKey, name: collection.name } };
    }

    await collection.eraseTx();
    return { ok: true, dryRun: false, action: 'delete_collection', key: collectionKey };
  }

  private async callRemoveFromCollection(args: any): Promise<any> {
    const guard = this.ensureDangerousOperationAllowed('move_items');
    const dryRun = Boolean(args?.dryRun);
    const collectionKey = String(args.collectionKey);
    const itemKeys: string[] = args.itemKeys || [];
    this.enforceAllowlistForCollection(guard, collectionKey);

    const collection = Zotero.Collections.getByLibraryAndKey(Zotero.Libraries.userLibraryID, collectionKey);
    if (!collection) throw new Error(`Collection ${collectionKey} not found`);

    const removed: string[] = [];
    const skipped: string[] = [];
    const childItemIDs = new Set((collection.getChildItems?.(true) || []) as number[]);
    for (const key of itemKeys) {
      const item = Zotero.Items.getByLibraryAndKey(Zotero.Libraries.userLibraryID, key);
      if (!item) {
        skipped.push(key);
        continue;
      }
      if (childItemIDs.has(item.id)) {
        if (!dryRun) collection.removeItem(item.id);
        removed.push(key);
      } else {
        skipped.push(key);
      }
    }

    if (!dryRun && removed.length > 0) {
      await collection.saveTx();
    }

    return { ok: true, dryRun, action: 'remove_from_collection', removedCount: removed.length, removed, skipped };
  }

  // ──────────────────────────────────────────────
  // Utility
  // ──────────────────────────────────────────────

  private createResponse(id: string | number | null, result: any): MCPResponse {
    return { jsonrpc: '2.0', id, result };
  }

  private createError(id: string | number | null, code: number, message: string, data?: any): MCPResponse {
    return { jsonrpc: '2.0', id, error: { code, message, data } };
  }

  private isNotificationRequest(request: MCPRequest): boolean {
    return !Object.prototype.hasOwnProperty.call(request, 'id') || request.id === null || request.id === undefined;
  }

  getStatus() {
    return {
      isInitialized: this.isInitialized,
      serverInfo: this.serverInfo,
      protocolVersion: '2024-11-05',
      supportedMethods: [
        'initialize',
        'initialized',
        'notifications/initialized',
        'tools/list',
        'tools/call',
        'resources/list',
        'prompts/list',
        'ping',
      ],
      availableTools: ['zotero_list', 'zotero_find', 'zotero_read', 'zotero_write', 'zotero_status', 'zotero_task'],
      transport: { type: 'streamable-http', keepAliveSupported: false, maxConnections: 100 },
    };
  }
}
