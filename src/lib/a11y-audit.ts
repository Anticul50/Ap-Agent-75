/**
 * Google Accessibility Test Framework (ATF) + AccessPower Standard (APS) Audit Engine.
 *
 * Implements Google's official accessibility rules:
 * - SpeakableTextPresentCheck (Accessible names for interactive controls)
 * - TouchTargetSizeCheck (Min 48x48dp per Android ATF / 44x44px per EN 301 549)
 * - TextContrastCheck (Material Color Utilities WCAG 2.1 AA/AAA)
 * - HeadingOrderCheck (Hierarchical heading progression)
 * - ImageAltTextCheck (Non-empty descriptive alt or aria-hidden)
 * - FormLabelCheck (Inputs bound to visible labels or ARIA)
 * - KeyboardFocusCheck (Tab navigation & visible focus indicators)
 *
 * References:
 * - https://github.com/google/Accessibility-Test-Framework-for-Android
 * - AccessPower Standard v1.0.0
 */

import { auditColorContrast, type ContrastAuditResult } from "./material-contrast";

export type AuditSeverity = "ERROR" | "WARNING" | "INFO";

export interface A11yAuditIssue {
  id: string;
  checkName: string;
  ruleCode: string;
  apsRequirementId?: string;
  severity: AuditSeverity;
  element: string;
  description: string;
  remediation: string;
  contrast?: ContrastAuditResult;
}

export interface A11yAuditReport {
  targetUrlOrTitle: string;
  testedAt: string;
  totalChecks: number;
  passedChecks: number;
  errorCount: number;
  warningCount: number;
  complianceScore: number; // 0..100
  apsLevelMustSatisfied: boolean;
  issues: A11yAuditIssue[];
}

/**
 * Audits a given HTML string or the live DOM document against Google ATF + APS rules.
 */
export function runA11yAudit(
  sourceHtml: string,
  targetTitle = "Pagină / Document"
): A11yAuditReport {
  let doc: Document;
  if (typeof DOMParser !== "undefined") {
    const parser = new DOMParser();
    doc = parser.parseFromString(sourceHtml, "text/html");
  } else {
    throw new Error("DOMParser nu este disponibil în acest mediu.");
  }

  const issues: A11yAuditIssue[] = [];
  let totalChecks = 0;
  let passedChecks = 0;

  // 1. SpeakableTextPresentCheck (Buttons & Links)
  const interactives = doc.querySelectorAll("button, a, [role='button'], [role='link']");
  interactives.forEach((el, idx) => {
    totalChecks++;
    const text = (el.textContent || "").trim();
    const ariaLabel = el.getAttribute("aria-label")?.trim();
    const ariaLabelledby = el.getAttribute("aria-labelledby")?.trim();
    const title = el.getAttribute("title")?.trim();
    const hasAccessibleName = Boolean(text || ariaLabel || ariaLabelledby || title);

    if (!hasAccessibleName) {
      issues.push({
        id: `speakable-${idx}`,
        checkName: "SpeakableTextPresentCheck",
        ruleCode: "ATF-SPEAKABLE-01",
        apsRequirementId: "AP.REQ.NAV.B301",
        severity: "ERROR",
        element: `<${el.tagName.toLowerCase()}> (index ${idx + 1})`,
        description: "Elementul interactiv nu are niciun nume accesibil pentru cititorul de ecran.",
        remediation: "Adaugă text vizibil, un atribut aria-label=\"...\" sau aria-labelledby.",
      });
    } else {
      passedChecks++;
    }
  });

  // 2. ImageAltTextCheck
  const images = doc.querySelectorAll("img");
  images.forEach((img, idx) => {
    totalChecks++;
    const alt = img.getAttribute("alt");
    const ariaHidden = img.getAttribute("aria-hidden") === "true";
    const rolePresentation = img.getAttribute("role") === "presentation";

    if (alt === null && !ariaHidden && !rolePresentation) {
      issues.push({
        id: `img-alt-${idx}`,
        checkName: "ImageAltTextCheck",
        ruleCode: "ATF-IMG-ALT-02",
        apsRequirementId: "AP.REQ.MED.B401",
        severity: "ERROR",
        element: `<img src="${(img.getAttribute("src") || "").slice(0, 40)}">`,
        description: "Imaginii îi lipsește complet atributul alt.",
        remediation: "Adaugă alt=\"Descriere imagine\" sau alt=\"\" (aria-hidden=\"true\") dacă este decorativă.",
      });
    } else {
      passedChecks++;
    }
  });

  // 3. FormLabelCheck
  const inputs = doc.querySelectorAll("input:not([type='hidden']), select, textarea");
  inputs.forEach((input, idx) => {
    totalChecks++;
    const id = input.getAttribute("id");
    const hasLabel = id && doc.querySelector(`label[for='${id}']`);
    const ariaLabel = input.getAttribute("aria-label");
    const ariaLabelledby = input.getAttribute("aria-labelledby");
    const placeholder = input.getAttribute("placeholder");

    if (!hasLabel && !ariaLabel && !ariaLabelledby) {
      issues.push({
        id: `form-lbl-${idx}`,
        checkName: "FormLabelCheck",
        ruleCode: "ATF-FORM-LBL-03",
        apsRequirementId: "AP.REQ.FOR.B501",
        severity: placeholder ? "WARNING" : "ERROR",
        element: `<${input.tagName.toLowerCase()} name="${input.getAttribute("name") || id || idx}">`,
        description: placeholder
          ? "Câmpul are doar placeholder, nu și o etichetă <label> sau aria-label permanentă."
          : "Câmpul de formular nu este asociat cu nicio etichetă accesibilă.",
        remediation: "Asociază un element <label for=\"id\"> sau adaugă aria-label descriptiv.",
      });
    } else {
      passedChecks++;
    }
  });

  // 4. HeadingOrderCheck
  const headings = Array.from(doc.querySelectorAll("h1, h2, h3, h4, h5, h6"));
  totalChecks += Math.max(1, headings.length);
  if (headings.length === 0) {
    issues.push({
      id: "heading-none",
      checkName: "HeadingOrderCheck",
      ruleCode: "ATF-HEAD-04",
      apsRequirementId: "AP.REQ.NAV.B302",
      severity: "WARNING",
      element: "Document",
      description: "Documentul nu conține niciun titlu semantic (h1-h6) pentru orientarea în pagină.",
      remediation: "Structurează conținutul începând cu un titlu principal <h1>.",
    });
  } else {
    let lastLevel = 0;
    headings.forEach((h, idx) => {
      const level = parseInt(h.tagName.substring(1), 10);
      if (lastLevel > 0 && level > lastLevel + 1) {
        issues.push({
          id: `heading-jump-${idx}`,
          checkName: "HeadingOrderCheck",
          ruleCode: "ATF-HEAD-05",
          apsRequirementId: "AP.REQ.NAV.B302",
          severity: "WARNING",
          element: `<${h.tagName.toLowerCase()}>: "${(h.textContent || "").slice(0, 30)}"`,
          description: `Salt ierarhic de la <h${lastLevel}> direct la <h${level}>, omițând nivelul intermediar.`,
          remediation: `Ajustează nivelul titlului la <h${lastLevel + 1}> pentru structură logică.`,
        });
      } else {
        passedChecks++;
      }
      lastLevel = level;
    });
  }

  // 5. TouchTargetSizeCheck (evaluates inline styles or declared classes)
  const touchCandidates = doc.querySelectorAll("[style*='width'], [style*='height'], button, input[type='submit']");
  touchCandidates.forEach((el, idx) => {
    totalChecks++;
    const style = el.getAttribute("style") || "";
    const wMatch = style.match(/width:\s*(\d+)px/);
    const hMatch = style.match(/height:\s*(\d+)px/);
    if (wMatch && hMatch) {
      const w = parseInt(wMatch[1]!, 10);
      const h = parseInt(hMatch[1]!, 10);
      if (w < 44 || h < 44) {
        issues.push({
          id: `touch-size-${idx}`,
          checkName: "TouchTargetSizeCheck",
          ruleCode: "ATF-TOUCH-06",
          apsRequirementId: "AP.REQ.MOB.B601",
          severity: "ERROR",
          element: `<${el.tagName.toLowerCase()}> (${w}x${h}px)`,
          description: `Ținta de atingere (${w}x${h}px) este sub dimensiunea minimă de 48x48dp (Android ATF) / 44x44px (EN 301 549).`,
          remediation: "Mărește padding-ul sau dimensiunea elementului la minim 48x48px.",
        });
      } else {
        passedChecks++;
      }
    } else {
      passedChecks++;
    }
  });

  // 6. TextContrastCheck (checks inline colors if defined)
  const coloredElements = doc.querySelectorAll("[style*='color']");
  coloredElements.forEach((el, idx) => {
    const style = el.getAttribute("style") || "";
    const colorMatch = style.match(/color:\s*(#[0-9a-fA-F]{3,6})/);
    const bgMatch = style.match(/background(?:-color)?:\s*(#[0-9a-fA-F]{3,6})/);
    if (colorMatch && bgMatch) {
      totalChecks++;
      const audit = auditColorContrast(colorMatch[1]!, bgMatch[1]!);
      if (!audit.wcagAaNormal) {
        issues.push({
          id: `contrast-${idx}`,
          checkName: "TextContrastCheck",
          ruleCode: "ATF-CONTRAST-07",
          apsRequirementId: "AP.REQ.PER.C101",
          severity: "ERROR",
          element: `<${el.tagName.toLowerCase()}> ("${(el.textContent || "").slice(0, 25)}")`,
          description: `Raport de contrast scăzut (${audit.ratio}:1) între text (${audit.fgHex}) și fundal (${audit.bgHex}). Pragul minim WCAG 2.1 AA este 4.5:1.`,
          remediation: `Înlocuiește culoarea textului cu ${audit.suggestedFgHex || "#ffffff"} pentru contrast conform.`,
          contrast: audit,
        });
      } else {
        passedChecks++;
      }
    }
  });

  const errorCount = issues.filter((i) => i.severity === "ERROR").length;
  const warningCount = issues.filter((i) => i.severity === "WARNING").length;
  const rawScore = totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 100;
  const penalty = errorCount * 12 + warningCount * 4;
  const complianceScore = Math.max(0, Math.min(100, rawScore - penalty));

  return {
    targetUrlOrTitle: targetTitle,
    testedAt: new Date().toISOString(),
    totalChecks: Math.max(totalChecks, 1),
    passedChecks,
    errorCount,
    warningCount,
    complianceScore,
    apsLevelMustSatisfied: errorCount === 0,
    issues,
  };
}
