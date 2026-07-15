import { assert } from "chai";
import { StreamableMCPServer } from "../src/modules/streamableMCPServer";

describe("create_item collection authorization", function () {
  const originalZotero = (globalThis as any).Zotero;
  const originalToolkit = (globalThis as any).ztoolkit;

  afterEach(function () {
    (globalThis as any).Zotero = originalZotero;
    (globalThis as any).ztoolkit = originalToolkit;
  });

  it("rejects a collection outside the dangerous-operation allowlist", async function () {
    installGlobals("ALLOWED1");
    const server = new StreamableMCPServer();

    let error: unknown;
    try {
      await (server as any).callCreateItem({
        dryRun: true,
        itemType: "journalArticle",
        title: "Denied target",
        collectionKeys: ["DENIED1"],
      });
    } catch (caught) {
      error = caught;
    }

    assert.instanceOf(error, Error);
    assert.include((error as Error).message, "DENIED1");
    assert.include((error as Error).message, "allowlist");
  });

  it("validates and reports normalized collection keys during dry-run", async function () {
    installGlobals("ALLOWED1");
    const server = new StreamableMCPServer();

    const result = await (server as any).callCreateItem({
      dryRun: true,
      itemType: "journalArticle",
      title: "Allowed target",
      collectionKeys: [" ALLOWED1 ", "ALLOWED1"],
    });

    assert.isTrue(result.ok);
    assert.deepEqual(result.preview.collectionKeys, ["ALLOWED1"]);
  });

  it("rejects an unfiled item when only a collection is allowlisted", async function () {
    installGlobals("ALLOWED1");
    const server = new StreamableMCPServer();

    let error: unknown;
    try {
      await (server as any).callCreateItem({
        dryRun: true,
        itemType: "journalArticle",
        title: "Unfiled target",
      });
    } catch (caught) {
      error = caught;
    }

    assert.instanceOf(error, Error);
    assert.include((error as Error).message, "without an allowed collection");
  });

  it("allows an unfiled item when the user library is allowlisted", async function () {
    installGlobals("", "1");
    const server = new StreamableMCPServer();

    const result = await (server as any).callCreateItem({
      dryRun: true,
      itemType: "journalArticle",
      title: "Library target",
    });

    assert.isTrue(result.ok);
    assert.deepEqual(result.preview.collectionKeys, []);
  });
});

function installGlobals(
  allowedCollectionKeys: string,
  allowedLibraryIDs = "",
): void {
  const preferences: Record<string, unknown> = {
    "extensions.zotero.zotero-mcp-neo.dangerous.writeLevel": "create",
    "extensions.zotero.zotero-mcp-neo.dangerous.allowedCollectionKeys":
      allowedCollectionKeys,
    "extensions.zotero.zotero-mcp-neo.dangerous.allowedLibraryIDs":
      allowedLibraryIDs,
  };
  (globalThis as any).ztoolkit = { log() {} };
  (globalThis as any).Zotero = {
    Prefs: {
      get(key: string) {
        return preferences[key];
      },
    },
    Libraries: { userLibraryID: 1 },
    Collections: {
      getByLibraryAndKey(_libraryID: number, key: string) {
        return key === "ALLOWED1" ? { id: 11, key } : null;
      },
    },
  };
}
