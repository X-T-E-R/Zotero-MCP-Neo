import { config } from "../../package.json";
import { MCPSettingsService } from "../modules/mcpSettingsService";
import { FluentMessageId } from "../../typings/i10n";

export {
  initLocale,
  reinitLocale,
  refreshPreferencePaneL10nFromDOM,
  getString,
  getLocaleID,
};

/**
 * Effective Fluent requested locales for addon strings (preferences + addon.ftl).
 * `undefined` = let Localization use application default order.
 */
function getEffectiveRequestedLocales(): string[] | undefined {
  try {
    const pref = MCPSettingsService.get("ui.locale") as string;
    if (
      pref === "auto" ||
      pref === undefined ||
      pref === null ||
      pref === ""
    ) {
      return undefined;
    }
    if (pref === "zh-CN") {
      return ["zh-CN", "en-US"];
    }
    if (pref === "en-US") {
      return ["en-US", "zh-CN"];
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Initialize locale data
 */
function initLocale() {
  const locales = getEffectiveRequestedLocales();
  const L10nCtor =
    typeof Localization === "undefined"
      ? ztoolkit.getGlobal("Localization")
      : Localization;
  const resourceIds = [
    `${config.addonRef}-addon.ftl`,
    `${config.addonRef}-preferences.ftl`,
  ];
  const l10n = locales
    ? new (L10nCtor as any)(resourceIds, true, locales)
    : new (L10nCtor as any)(resourceIds, true);
  addon.data.locale = {
    current: l10n,
  };
}

/**
 * Re-run after user changes ui.locale in preferences (same session).
 */
function reinitLocale() {
  initLocale();
}

/**
 * Re-apply Fluent strings to the preferences document (instant UI language switch).
 */
async function refreshPreferencePaneL10nFromDOM(doc: Document): Promise<void> {
  const win = doc.defaultView as any;
  try {
    if (win?.document?.l10n?.translateRoots) {
      await win.document.l10n.translateRoots([doc.body || doc.documentElement]);
      return;
    }
  } catch (e) {
    ztoolkit.log(`[Locale] translateRoots failed: ${e}`, "warn");
  }

  const loc = addon.data.locale?.current;
  if (!loc) return;

  const prefix = `${config.addonRef}-`;
  for (const el of doc.querySelectorAll("[data-l10n-id]")) {
    const rawId = el.getAttribute("data-l10n-id");
    if (!rawId) continue;
    const fullId = `${prefix}${rawId}`;
    try {
      const patterns = loc.formatMessagesSync([{ id: fullId }]);
      const p = patterns[0];
      if (!p) continue;
      if (p.value) {
        el.textContent = p.value;
      }
      if (p.attributes) {
        for (const attr of p.attributes) {
          if (attr.name === "label") {
            el.setAttribute("label", attr.value);
          }
          if (attr.name === "placeholder") {
            (el as HTMLInputElement).setAttribute("placeholder", attr.value);
          }
        }
      }
    } catch {
      /* skip missing keys */
    }
  }
}

/**
 * Get locale string, see https://firefox-source-docs.mozilla.org/l10n/fluent/tutorial.html#fluent-translation-list-ftl
 */
function getString(localString: FluentMessageId): string;
function getString(localString: FluentMessageId, branch: string): string;
function getString(
  localString: FluentMessageId,
  options: { branch?: string | undefined; args?: Record<string, unknown> },
): string;
function getString(...inputs: any[]) {
  if (inputs.length === 1) {
    return _getString(inputs[0]);
  } else if (inputs.length === 2) {
    if (typeof inputs[1] === "string") {
      return _getString(inputs[0], { branch: inputs[1] });
    } else {
      return _getString(inputs[0], inputs[1]);
    }
  } else {
    throw new Error("Invalid arguments");
  }
}

function _getString(
  localeString: FluentMessageId,
  options: { branch?: string | undefined; args?: Record<string, unknown> } = {},
): string {
  const localStringWithPrefix = `${config.addonRef}-${localeString}`;
  const { branch, args } = options;
  const pattern = addon.data.locale?.current.formatMessagesSync([
    { id: localStringWithPrefix, args },
  ])[0];
  if (!pattern) {
    return localStringWithPrefix;
  }
  if (branch && pattern.attributes) {
    for (const attr of pattern.attributes) {
      if (attr.name === branch) {
        return attr.value;
      }
    }
    return pattern.attributes[branch] || localStringWithPrefix;
  } else {
    return pattern.value || localStringWithPrefix;
  }
}

function getLocaleID(id: FluentMessageId) {
  return `${config.addonRef}-${id}`;
}
