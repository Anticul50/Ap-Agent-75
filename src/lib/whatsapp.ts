/**
 * WhatsApp fără acces la conversații: AP Agent scrie mesajul și deschide WhatsApp cu textul pus,
 * la numărul dat sau cu alegerea contactului. Trimiterea o face utilizatorul, apăsând „Trimite”.
 */

/** Normalizează un număr de telefon pentru wa.me (format internațional, doar cifre). Implicit România. */
export function normalizePhone(raw?: string): string | null {
  if (!raw) return null;
  let d = String(raw).trim();
  const plus = d.startsWith("+");
  d = d.replace(/[^\d]/g, "");
  if (!d) return null;
  if (plus) return d.length >= 8 && d.length <= 15 ? d : null;
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0") && d.length === 10) d = `40${d.slice(1)}`; // 07xx xxx xxx -> 407xxxxxxxx
  else if (d.length === 9 && d.startsWith("7")) d = `40${d}`;
  return d.length >= 8 && d.length <= 15 ? d : null;
}

export function whatsappUrl(text: string, phone?: string): string {
  const p = normalizePhone(phone);
  const t = encodeURIComponent(String(text || "").slice(0, 3500));
  return p ? `https://wa.me/${p}?text=${t}` : `https://wa.me/?text=${t}`;
}
