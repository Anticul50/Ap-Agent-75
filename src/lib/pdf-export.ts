import jsPDF from "jspdf";

export interface AuditReportExportData {
  target: string;
  auditType: string;
  analysis: string;
  evidence: {
    sources: Array<{ title: string; url: string }>;
    metrics: Record<string, any>;
  };
}

export function generateAuditPdfReport(data: AuditReportExportData): void {
  const doc = new jsPDF({
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const maxLineWidth = pageWidth - margin * 2;
  let cursorY = 20;

  // Header background banner
  doc.setFillColor(18, 15, 36);
  doc.rect(0, 0, pageWidth, 32, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("AP AGENT — RAPORT DE AUDIT EXECUTIV", margin, 14);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(190, 160, 255);
  doc.text(
    `Entitate: ${data.target} | Tip: ${data.auditType.toUpperCase()} | Data: ${new Date().toLocaleDateString("ro-RO")}`,
    margin,
    23
  );

  cursorY = 42;
  doc.setTextColor(30, 30, 40);

  // Analysis paragraphs
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("1. Sinteză Critică & Constatări", margin, cursorY);
  cursorY += 7;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);

  const cleanText = data.analysis
    .replace(/```[\s\S]*?```/g, "")
    .replace(/[#*_`]/g, "")
    .trim();

  const lines = doc.splitTextToSize(cleanText || "Fără conținut de analiză generat.", maxLineWidth);
  for (let i = 0; i < lines.length; i++) {
    if (cursorY > pageHeight - 20) {
      doc.addPage();
      cursorY = 20;
    }
    doc.text(lines[i]!, margin, cursorY);
    cursorY += 5;
  }

  cursorY += 6;

  // Sources section
  if (data.evidence?.sources && data.evidence.sources.length > 0) {
    if (cursorY > pageHeight - 35) {
      doc.addPage();
      cursorY = 20;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("2. Surse & Referințe Verificate", margin, cursorY);
    cursorY += 6;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(80, 80, 110);

    for (const src of data.evidence.sources.slice(0, 8)) {
      if (cursorY > pageHeight - 15) {
        doc.addPage();
        cursorY = 20;
      }
      const sLine = `• ${src.title} — ${src.url}`;
      const splitS = doc.splitTextToSize(sLine, maxLineWidth);
      for (const sl of splitS) {
        doc.text(sl, margin, cursorY);
        cursorY += 4.5;
      }
    }
  }

  // Footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8);
    doc.setTextColor(150, 140, 170);
    doc.text(
      `AP Agent Executive Intelligence · Pagina ${p} din ${totalPages}`,
      margin,
      pageHeight - 10
    );
  }

  const safeFileName = `Audit_${data.target.replace(/[^a-zA-Z0-9_-]/g, "_")}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(safeFileName);
}
