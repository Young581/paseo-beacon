import { Platform } from "react-native";

export interface UserActivityEvent {
  kind: "wheel" | "input" | "move" | "focus";
  at: number;
}

interface MinimalEventTarget {
  addEventListener(
    type: string,
    listener: (event?: { clientX?: number; clientY?: number }) => void,
    options?: { passive?: boolean; capture?: boolean },
  ): void;
  removeEventListener(
    type: string,
    listener: (event?: { clientX?: number; clientY?: number }) => void,
    options?: { capture?: boolean },
  ): void;
}

interface MinimalDocument extends MinimalEventTarget {
  visibilityState?: string;
  hasFocus?: () => boolean;
}

interface MinimalWindow extends MinimalEventTarget {}

interface MinimalDomElement {
  style?: {
    overflowAnchor?: string;
    scrollbarGutter?: string;
    overflowY?: string;
  };
  parentElement?: MinimalDomElement | null;
}

interface WebGlobalHost {
  window?: MinimalWindow & {
    getComputedStyle?: (el: MinimalDomElement) => { overflowY?: string };
  };
  document?: MinimalDocument;
}

const listeners = new Set<(event: UserActivityEvent) => void>();
let installed = false;
let lastActivityAt = 0;
let lastMouseX: number | null = null;
let lastMouseY: number | null = null;
let lastMoveEmitAt = 0;
let lastScrollEmitAt = 0;

function getWebGlobals(): WebGlobalHost | null {
  if (Platform.OS !== "web") return null;
  const host = globalThis as unknown as WebGlobalHost;
  if (!host.window || !host.document) return null;
  return host;
}

function emitActivity(kind: UserActivityEvent["kind"]): void {
  const now = Date.now();
  lastActivityAt = now;
  const event: UserActivityEvent = { kind, at: now };
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // Isolate listener failures.
    }
  }
}

function ensureGlobalListeners(): void {
  if (installed) return;
  const host = getWebGlobals();
  if (!host?.window || !host.document) return;
  installed = true;

  const onDirectInput = () => {
    emitActivity("input");
  };

  const onWheel = () => {
    const now = Date.now();
    if (now - lastScrollEmitAt < 120) return;
    lastScrollEmitAt = now;
    emitActivity("wheel");
  };

  const onMouseMove = (event?: { clientX?: number; clientY?: number }) => {
    const now = Date.now();
    const x = typeof event?.clientX === "number" ? event.clientX : null;
    const y = typeof event?.clientY === "number" ? event.clientY : null;
    if (x !== null && y !== null) {
      if (lastMouseX !== null && lastMouseY !== null) {
        const dist = Math.abs(x - lastMouseX) + Math.abs(y - lastMouseY);
        if (dist < 4) return;
      }
      lastMouseX = x;
      lastMouseY = y;
    }
    if (now - lastMoveEmitAt < 150) return;
    lastMoveEmitAt = now;
    emitActivity("move");
  };

  const onFocus = () => {
    emitActivity("focus");
  };

  const onVisibilityChange = () => {
    if (host.document?.visibilityState === "visible") {
      emitActivity("focus");
    }
  };

  const passiveCapture = { passive: true, capture: true };
  host.window.addEventListener("pointerdown", onDirectInput, passiveCapture);
  host.window.addEventListener("mousedown", onDirectInput, passiveCapture);
  host.window.addEventListener("keydown", onDirectInput, passiveCapture);
  host.window.addEventListener("touchstart", onDirectInput, passiveCapture);
  // Capture real user wheel/trackpad scrolling on both window & document (avoid generic `scroll`,
  // which also fires on programmatic chat auto-scroll when an agent finishes replying).
  host.window.addEventListener("wheel", onWheel, passiveCapture);
  host.document.addEventListener("wheel", onWheel, passiveCapture);
  host.window.addEventListener("mousemove", onMouseMove, passiveCapture);
  host.window.addEventListener("focus", onFocus, passiveCapture);
  host.document.addEventListener("visibilitychange", onVisibilityChange, passiveCapture);
}

export function isWindowVisible(): boolean {
  const host = getWebGlobals();
  if (!host?.document) return true;
  return host.document.visibilityState !== "hidden";
}

export function isWindowFocusedAndVisible(): boolean {
  const host = getWebGlobals();
  if (!host?.document) return true;
  const visible = host.document.visibilityState !== "hidden";
  const focused = typeof host.document.hasFocus === "function" ? host.document.hasFocus() : true;
  return visible && focused;
}

export function getLastActivityTimestamp(): number {
  if (Platform.OS !== "web") return Date.now();
  ensureGlobalListeners();
  return lastActivityAt;
}

export function subscribeWindowActivity(
  listener: (event: UserActivityEvent) => void,
): () => void {
  if (Platform.OS !== "web") {
    return () => {};
  }
  ensureGlobalListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Stabilizes a React Native Web ScrollView container (web/Electron only):
 * 1. Reserves permanent vertical scrollbar gutter (`scrollbar-gutter: stable` + `overflow-y: scroll`)
 *    so switching between tall and short project lists or expanding details NEVER shifts layout sideways.
 * 2. Disables Chromium scroll anchoring (`overflow-anchor: none`) so expanding inline accordions
 *    NEVER jumps scrollTop under the cursor.
 */
export function disableScrollAnchoringOnRef(scrollRef: unknown): void {
  if (Platform.OS !== "web" || !scrollRef || typeof scrollRef !== "object") return;
  try {
    const host = getWebGlobals();
    const candidate = scrollRef as {
      getScrollableNode?: () => unknown;
      getInnerViewNode?: () => unknown;
      _scrollNodeRef?: unknown;
      style?: MinimalDomElement["style"];
    };

    let node: MinimalDomElement | null = null;
    if (typeof candidate.getScrollableNode === "function") {
      node = candidate.getScrollableNode() as MinimalDomElement | null;
    }
    if (!node?.style && typeof candidate.getInnerViewNode === "function") {
      const inner = candidate.getInnerViewNode() as MinimalDomElement | null;
      node = inner?.parentElement ?? inner;
    }
    if (!node?.style && candidate._scrollNodeRef) {
      node = candidate._scrollNodeRef as MinimalDomElement | null;
    }
    if (!node?.style && candidate.style) {
      node = candidate as MinimalDomElement;
    }

    if (node?.style) {
      node.style.overflowAnchor = "none";
      node.style.scrollbarGutter = "stable";
      node.style.overflowY = "scroll";
    }

    // Also stabilize any scrollable host wrapper ancestors (e.g. Paseo screen container).
    let ancestor = node?.parentElement ?? null;
    for (let depth = 0; depth < 6 && ancestor; depth++) {
      if (ancestor.style) {
        const computedOverflowY = host?.window?.getComputedStyle?.(ancestor)?.overflowY;
        if (computedOverflowY === "auto" || computedOverflowY === "scroll") {
          ancestor.style.overflowAnchor = "none";
          ancestor.style.scrollbarGutter = "stable";
        }
      }
      ancestor = ancestor.parentElement ?? null;
    }
  } catch {
    // Ignore on non-DOM or custom native refs.
  }
}
