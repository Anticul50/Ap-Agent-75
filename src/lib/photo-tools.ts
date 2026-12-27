/** Poze pe dispozitiv: mai multe într-un PDF, sau făcute mai mici. Nu pleacă nicăieri. */
async function toJpeg(file: Blob, maxSide: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error(`Nu pot deschide ${(file as File).name || "poza"}. Folosește poze JPG, PNG sau WebP.`);
  });
  const k = Math.min(1, maxSide / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff"; // PNG-urile transparente ar ieși negre
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", quality));
  if (!blob) throw new Error("Telefonul nu a putut prelucra poza. Încearcă cu una mai mică.");
  return { blob, width: c.width, height: c.height };
}

export async function photosToPdf(files: Blob[], title: string): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(title, { showInWindowTitleBar: true });
  pdf.setLanguage("ro-RO");
  pdf.setCreator("AP Agent");
  for (const f of files) {
    const { blob, width, height } = await toJpeg(f, 2400, 0.85);
    const img = await pdf.embedJpg(await blob.arrayBuffer());
    const [w, h] = width > height ? [841.89, 595.28] : [595.28, 841.89]; // A4, după cum e poza
    const k = Math.min((w - 40) / width, (h - 40) / height);
    pdf.addPage([w, h]).drawImage(img, { x: (w - width * k) / 2, y: (h - height * k) / 2, width: width * k, height: height * k });
  }
  return new Blob([(await pdf.save()) as BlobPart], { type: "application/pdf" });
}

export const shrinkPhoto = async (f: File, maxSide: number): Promise<File> => {
  const { blob } = await toJpeg(f, maxSide, 0.8);
  // O poză deja mică ar putea crește: atunci rămâne cea de la început.
  return blob.size < f.size ? new File([blob], `${f.name.replace(/\.[^.]+$/, "")}-mic.jpg`, { type: "image/jpeg" }) : f;
};
