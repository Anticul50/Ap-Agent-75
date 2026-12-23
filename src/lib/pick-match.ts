/** Găsirea unui element după numele rostit. Întoarce toate potrivirile: la mai multe, cine cheamă întreabă, nu ghicește. */
const norm = (s: string) =>
  String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function match<T>(items: T[], query: string, nameOf: (x: T) => string, fits: (name: string, q: string) => boolean): T[] {
  const q = norm(query);
  if (!q) return [];
  const exact = items.filter((x) => norm(nameOf(x)) === q);
  return exact.length ? exact : items.filter((x) => fits(norm(nameOf(x)), q));
}

/** Persoane: doar cuvinte întregi. „Ana” găsește „Ana Pop”, nu „Mariana”. */
export function matchPeople<T>(items: T[], query: string, nameOf: (x: T) => string): T[] {
  return match(items, query, nameOf, (name, q) => {
    const words = name.split(" ");
    return q.split(" ").every((w) => words.includes(w));
  });
}

/** Mementouri și evenimente: și bucăți de titlu („dentist” găsește „Programare dentist”). */
export function matchTitles<T extends { id: string; title: string }>(items: T[], query: string, id?: string): T[] {
  const byId = id ? items.filter((x) => x.id === id) : [];
  return byId.length ? byId : match(items, query, (x) => x.title, (name, q) => name.includes(q));
}
