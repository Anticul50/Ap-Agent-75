/**
 * Section 09: Operational UI Intelligence for the active web DOM / Accessibility Tree.
 * Scans ONLY the current AP Agent web interface (honest scope: does not claim control
 * over external Android/desktop apps without OS accessibility permissions).
 */
export interface UiMapNode {
  tag: string;
  role: string;
  name: string;
  disabled: boolean;
}

export interface OperationalUiMap {
  capturedAt: string;
  url: string;
  title: string;
  headings: string[];
  activeDialogs: number;
  interactiveCount: number;
  missingLabels: number;
  controls: UiMapNode[];
}

export function buildOperationalUiMap(root: ParentNode | null = typeof document !== "undefined" ? document : null): OperationalUiMap {
  if (!root || typeof window === "undefined") {
    return {
      capturedAt: new Date().toISOString(),
      url: "",
      title: "",
      headings: [],
      activeDialogs: 0,
      interactiveCount: 0,
      missingLabels: 0,
      controls: [],
    };
  }

  const headings = Array.from(root.querySelectorAll("h1, h2, h3"))
    .map((el) => (el.textContent || "").trim())
    .filter(Boolean)
    .slice(0, 20);

  const activeDialogs = root.querySelectorAll('[role="dialog"], dialog[open]').length;

  const interactiveEls = Array.from(
    root.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [role="link"]')
  );

  let missingLabels = 0;
  const controls: UiMapNode[] = interactiveEls.slice(0, 60).map((el) => {
    const html = el as HTMLElement & { disabled?: boolean; placeholder?: string; labels?: NodeListOf<HTMLLabelElement> | null };
    const ariaLabel = html.getAttribute("aria-label") || "";
    const text = (html.textContent || "").replace(/\s+/g, " ").trim();
    const labelText = html.labels && html.labels.length > 0 ? (html.labels[0]?.textContent || "").trim() : "";
    const name = (ariaLabel || labelText || html.placeholder || text).slice(0, 80);
    if (!name) missingLabels += 1;
    return {
      tag: html.tagName.toLowerCase(),
      role: html.getAttribute("role") || html.tagName.toLowerCase(),
      name,
      disabled: Boolean(html.disabled),
    };
  });

  return {
    capturedAt: new Date().toISOString(),
    url: window.location.pathname,
    title: document.title,
    headings,
    activeDialogs,
    interactiveCount: interactiveEls.length,
    missingLabels,
    controls,
  };
}
