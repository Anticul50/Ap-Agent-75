/**
 * Google Material Color Utilities — Contrast & Luminance Engine.
 *
 * Implements WCAG 2.1 & Material Design luminance, contrast ratio calculation,
 * and tonal contrast compliance (AA >= 4.5:1, AAA >= 7.0:1, Large Text >= 3.0:1).
 *
 * Reference: https://github.com/material-foundation/material-color-utilities
 */

export interface RgbColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

export interface ContrastAuditResult {
  fgHex: string;
  bgHex: string;
  ratio: number;
  wcagAaNormal: boolean; // >= 4.5
  wcagAaLarge: boolean; // >= 3.0
  wcagAaaNormal: boolean; // >= 7.0
  wcagAaaLarge: boolean; // >= 4.5
  suggestedFgHex?: string;
}

export function parseHexColor(hex: string): RgbColor {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0]! + clean[0]!, 16);
    const g = parseInt(clean[1]! + clean[1]!, 16);
    const b = parseInt(clean[2]! + clean[2]!, 16);
    return { r, g, b };
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return { r, g, b };
  }
  return { r: 255, g: 255, b: 255 };
}

export function rgbToHex(c: RgbColor): string {
  const clamp = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
  const toHex = (v: number) => clamp(v).toString(16).padStart(2, "0");
  return `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`;
}

/**
 * Calculates WCAG / Material relative luminance.
 * Values: 0.0 (darkest black) to 1.0 (brightest white).
 */
export function calculateRelativeLuminance(color: RgbColor): number {
  const sRgbToLinear = (v: number): number => {
    const norm = v / 255;
    return norm <= 0.04045
      ? norm / 12.92
      : Math.pow((norm + 0.055) / 1.055, 2.4);
  };
  const r = sRgbToLinear(color.r);
  const g = sRgbToLinear(color.g);
  const b = sRgbToLinear(color.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Computes contrast ratio (L1 + 0.05) / (L2 + 0.05) between two colors.
 */
export function calculateContrastRatio(fg: RgbColor, bg: RgbColor): number {
  const l1 = calculateRelativeLuminance(fg);
  const l2 = calculateRelativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  const ratio = (lighter + 0.05) / (darker + 0.05);
  return Number(ratio.toFixed(2));
}

/**
 * Evaluates contrast compliance and offers an optimal high-contrast alternative if failing.
 */
export function auditColorContrast(fgHex: string, bgHex: string): ContrastAuditResult {
  const fg = parseHexColor(fgHex);
  const bg = parseHexColor(bgHex);
  const ratio = calculateContrastRatio(fg, bg);

  const wcagAaNormal = ratio >= 4.5;
  const wcagAaLarge = ratio >= 3.0;
  const wcagAaaNormal = ratio >= 7.0;
  const wcagAaaLarge = ratio >= 4.5;

  let suggestedFgHex: string | undefined;
  if (!wcagAaNormal) {
    const bgLum = calculateRelativeLuminance(bg);
    suggestedFgHex = bgLum > 0.5 ? "#110e24" : "#ffffff";
  }

  return {
    fgHex,
    bgHex,
    ratio,
    wcagAaNormal,
    wcagAaLarge,
    wcagAaaNormal,
    wcagAaaLarge,
    suggestedFgHex,
  };
}
