import { assert } from "chai";
import {
  handleAttachFileWrite,
  parseAttachFileParams,
  type AttachmentWriteDependencies,
} from "../src/mcp/attachmentWrite";

describe("attach_file writes", function () {
  it("defaults to imported storage and dry-run", function () {
    const parsed = parseAttachFileParams({
      itemKey: "ABCD1234",
      filePath: "C:\\workspace\\paper.pdf",
    });

    assert.isTrue(parsed.ok);
    if (!parsed.ok) return;
    assert.equal(parsed.value.mode, "import");
    assert.isTrue(parsed.value.dryRun);
  });

  it("rejects invalid modes and non-boolean dryRun values", function () {
    const badMode = parseAttachFileParams({
      itemKey: "ABCD1234",
      filePath: "C:\\workspace\\paper.pdf",
      mode: "move",
    });
    const badDryRun = parseAttachFileParams({
      itemKey: "ABCD1234",
      filePath: "C:\\workspace\\paper.pdf",
      dryRun: "false",
    });

    assert.isFalse(badMode.ok);
    assert.isFalse(badDryRun.ok);
  });

  it("previews a validated local file without creating an attachment", async function () {
    let created = false;
    const dependencies = makeDependencies({
      createAttachment: async () => {
        created = true;
        return { key: "ATTACH01" };
      },
    });

    const response = (await handleAttachFileWrite(
      {
        itemKey: "ABCD1234",
        filePath: "C:\\workspace\\paper.pdf",
        mode: "link",
      },
      dependencies,
    )) as any;

    assert.isTrue(response.ok);
    assert.isTrue(response.dryRun);
    assert.equal(response.preview.mode, "link");
    assert.equal(response.preview.contentType, "application/pdf");
    assert.isFalse(created);
  });

  it("creates and verifies an imported attachment", async function () {
    let requestedMode = "";
    const dependencies = makeDependencies({
      createAttachment: async (input) => {
        requestedMode = input.mode;
        return { key: "ATTACH01" };
      },
    });

    const response = (await handleAttachFileWrite(
      {
        itemKey: "ABCD1234",
        filePath: "C:\\workspace\\paper.pdf",
        dryRun: false,
      },
      dependencies,
    )) as any;

    assert.isTrue(response.ok);
    assert.equal(response.attachmentKey, "ATTACH01");
    assert.equal(response.mode, "import");
    assert.isTrue(response.verified);
    assert.equal(requestedMode, "import");
  });

  it("reverifies a prior partial attachment without creating a duplicate", async function () {
    let created = false;
    let verifiedKey = "";
    const dependencies = makeDependencies({
      createAttachment: async () => {
        created = true;
        return { key: "DUPLICATE1" };
      },
      verifyAttachment: async (input) => {
        verifiedKey = input.attachmentKey;
        return { ok: true };
      },
    });

    const response = (await handleAttachFileWrite(
      {
        itemKey: "ABCD1234",
        filePath: "C:\\workspace\\paper.pdf",
        mode: "link",
        existingAttachmentKey: "ATTACH01",
        dryRun: false,
      },
      dependencies,
    )) as any;

    assert.isTrue(response.ok);
    assert.equal(response.attachmentKey, "ATTACH01");
    assert.isTrue(response.reverified);
    assert.equal(verifiedKey, "ATTACH01");
    assert.isFalse(created);
  });

  it("reports permission failures before reading the source file", async function () {
    let inspected = false;
    const dependencies = makeDependencies({
      authorize: () => {
        throw new Error("parent is outside the allowlist");
      },
      inspectFile: async () => {
        inspected = true;
        throw new Error("should not run");
      },
    });

    const response = (await handleAttachFileWrite(
      {
        itemKey: "ABCD1234",
        filePath: "C:\\workspace\\paper.pdf",
      },
      dependencies,
    )) as any;

    assert.isFalse(response.ok);
    assert.equal(response.code, "PERMISSION_DENIED");
    assert.isFalse(inspected);
  });

  it("returns the created key when post-write verification fails", async function () {
    const dependencies = makeDependencies({
      verifyAttachment: async () => ({
        ok: false,
        reason: "parent mismatch",
      }),
    });

    const response = (await handleAttachFileWrite(
      {
        itemKey: "ABCD1234",
        filePath: "C:\\workspace\\paper.pdf",
        dryRun: false,
      },
      dependencies,
    )) as any;

    assert.isFalse(response.ok);
    assert.equal(response.code, "NOT_AVAILABLE");
    assert.equal(response.partial.attachmentKey, "ATTACH01");
  });
});

function makeDependencies(
  overrides: Partial<AttachmentWriteDependencies> = {},
): AttachmentWriteDependencies {
  return {
    resolveParent: () => ({
      id: 1,
      key: "ABCD1234",
      libraryID: 1,
      regular: true,
      raw: {},
    }),
    authorize: () => undefined,
    inspectFile: async (filePath, contentType) => ({
      path: filePath,
      fileName: "paper.pdf",
      size: 1024,
      contentType: contentType || "application/pdf",
      raw: {},
    }),
    createAttachment: async () => ({ key: "ATTACH01" }),
    verifyAttachment: async () => ({ ok: true }),
    ...overrides,
  };
}
