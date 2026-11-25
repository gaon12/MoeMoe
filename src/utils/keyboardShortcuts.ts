const INTERACTIVE_SELECTOR = [
  "input",
  "textarea",
  "select",
  "button",
  "a[href]",
  "[contenteditable]:not([contenteditable='false'])",
  "[role='button']",
  "[role='tab']",
  "[role='menuitem']",
  "[role='option']",
].join(",");

/**
 * Keyed by `KeyboardEvent.key`, which respects the user's keyboard layout.
 * This is the primary lookup so a Dvorak or AZERTY user gets the shortcut
 * printed on the key they actually pressed.
 */
const SHORTCUTS_BY_KEY: Record<string, GlobalShortcut> = {
  " ": "refresh",
  r: "refresh",
  f: "fullscreen",
  p: "togglePause",
  s: "openSettings",
  arrowleft: "historyBack",
  arrowright: "historyForward",
};

/**
 * Keyed by `KeyboardEvent.code`, which reports the physical key regardless of
 * the active input method. Consulted only when `key` carries no Latin
 * meaning.
 */
const SHORTCUTS_BY_CODE: Record<string, GlobalShortcut> = {
  Space: "refresh",
  KeyR: "refresh",
  KeyF: "fullscreen",
  KeyP: "togglePause",
  KeyS: "openSettings",
  ArrowLeft: "historyBack",
  ArrowRight: "historyForward",
};

const LATIN_SHORTCUT_KEY_PATTERN = /^[a-z]$/i;

function carriesLatinMeaning(key: string): boolean {
  return key === " " || LATIN_SHORTCUT_KEY_PATTERN.test(key);
}

/** Fields where every printable key is text the user is typing. */
const TEXT_ENTRY_SELECTOR = [
  "textarea",
  "select",
  "[contenteditable]:not([contenteditable='false'])",
  "[role='textbox']",
  "[role='combobox']",
  "[role='searchbox']",
].join(",");

/** `<input>` types that are pressed or toggled rather than typed into. */
const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** Widgets that move a selection with the arrow keys. */
const ARROW_NAVIGATION_SELECTOR = [
  "input[type='range']",
  "input[type='radio']",
  "[role='tab']",
  "[role='tablist']",
  "[role='menuitem']",
  "[role='menu']",
  "[role='option']",
  "[role='listbox']",
  "[role='radio']",
  "[role='slider']",
].join(",");

/** Keys every focusable control uses to activate itself. */
const ACTIVATION_KEYS = new Set([" ", "Enter", "Spacebar"]);
const ARROW_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

export function isInteractiveShortcutTarget(target: EventTarget | null) {
  return (
    target instanceof Element && Boolean(target.closest(INTERACTIVE_SELECTOR))
  );
}

/**
 * True when the focused element will act on this key itself, so a global
 * shortcut must leave it alone.
 *
 * Merely having focus is not enough. Clicking a toolbar button leaves it
 * focused, and treating every focused button as "busy" switched all shortcuts
 * off until the user clicked the background again. A button only claims the
 * keys that press it; a text field claims everything; a tab list or slider
 * also claims the arrows it navigates with.
 */
export function targetConsumesKey(
  target: EventTarget | null,
  key: string,
): boolean {
  if (!(target instanceof Element)) {
    return false;
  }

  if (target instanceof HTMLInputElement) {
    if (!NON_TEXT_INPUT_TYPES.has(target.type)) {
      return true;
    }
  } else if (target.closest(TEXT_ENTRY_SELECTOR)) {
    return true;
  }

  if (!target.closest(INTERACTIVE_SELECTOR)) {
    return false;
  }

  if (ACTIVATION_KEYS.has(key)) {
    return true;
  }
  return (
    ARROW_KEYS.has(key) && Boolean(target.closest(ARROW_NAVIGATION_SELECTOR))
  );
}

export function shouldIgnoreGlobalShortcut(
  event: KeyboardEvent,
  isSettingsOpen: boolean,
) {
  return (
    event.defaultPrevented ||
    event.isComposing ||
    event.repeat ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    isSettingsOpen ||
    document.querySelector('[aria-modal="true"]') !== null ||
    targetConsumesKey(event.target, event.key)
  );
}

/**
 * Resolves a keypress to an action.
 *
 * With a Hangul, Kana or other non-Latin input method active, `key` reports
 * the composed character -- `ㄱ` rather than `r` -- so a `key`-only binding
 * silently stops working for exactly the users this interface is translated
 * for. Falling back to the physical `code` restores it.
 *
 * The fallback is deliberately not consulted first. On a non-QWERTY Latin
 * layout `code` names the QWERTY position rather than the printed legend, so
 * preferring it would fire the wrong action for a key the user can read.
 */
export function resolveGlobalShortcut(
  event: Pick<KeyboardEvent, "key" | "code">,
): GlobalShortcut | null {
  const byKey = SHORTCUTS_BY_KEY[event.key.toLowerCase()];
  if (byKey) {
    return byKey;
  }
  if (carriesLatinMeaning(event.key)) {
    return null;
  }
  return SHORTCUTS_BY_CODE[event.code] ?? null;
}

/** Actions the application binds to a bare keypress. */
export type GlobalShortcut =
  | "refresh"
  | "fullscreen"
  | "togglePause"
  | "openSettings"
  | "historyBack"
  | "historyForward";
