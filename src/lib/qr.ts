/** Cod QR făcut pe dispozitiv (ISO/IEC 18004: octeți UTF-8, corecție M). Întoarce pătrățelele: true = negru. */
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49];

/** Câte module rămân pentru date la o versiune, fără zonele fixe. */
function rawModules(v: number): number {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const a = Math.floor(v / 7) + 2;
    n -= (25 * a - 10) * a - 55;
    if (v >= 7) n -= 36;
  }
  return n;
}
const dataBytes = (v: number) => Math.floor(rawModules(v) / 8) - ECC[v - 1]! * BLOCKS[v - 1]!;

const mul = (x: number, y: number) => {
  let z = 0;
  for (let i = 7; i >= 0; i--) z = ((z << 1) ^ ((z >>> 7) * 0x11d)) ^ (((y >>> i) & 1) * x);
  return z & 0xff;
};
function rsDivisor(degree: number): number[] {
  const r = Array<number>(degree).fill(0);
  r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) r[j] = mul(r[j]!, root) ^ (r[j + 1] ?? 0);
    root = mul(root, 2);
  }
  return r;
}
function rsRemainder(data: number[], div: number[]): number[] {
  const r = div.map(() => 0);
  for (const b of data) {
    const f = b ^ r.shift()!;
    r.push(0);
    div.forEach((c, i) => (r[i]! ^= mul(c, f)));
  }
  return r;
}
function alignment(v: number): number[] {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2;
  const step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
  const out = [6];
  for (let pos = v * 4 + 10; out.length < n; pos -= step) out.splice(1, 0, pos);
  return out;
}
const MASKS: Array<(x: number, y: number) => boolean> = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

export function qrMatrix(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  if (!bytes.length) throw new Error("Scrie ce să conțină codul.");
  let v = 1;
  const bitsFor = (ver: number) => 4 + (ver < 10 ? 8 : 16) + bytes.length * 8;
  while (v <= 40 && bitsFor(v) > dataBytes(v) * 8) v++;
  if (v > 40) throw new Error("Textul e prea lung pentru un cod QR.");

  const bits: number[] = [];
  const put = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  put(4, 4);
  put(bytes.length, v < 10 ? 8 : 16);
  bytes.forEach((b) => put(b, 8));
  const cap = dataBytes(v) * 8;
  put(0, Math.min(4, cap - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));

  // Împărțirea în blocuri cu corecție, apoi amestecarea lor.
  const nb = BLOCKS[v - 1]!;
  const el = ECC[v - 1]!;
  const raw = Math.floor(rawModules(v) / 8);
  const short = nb - (raw % nb);
  const len = Math.floor(raw / nb) - el;
  const div = rsDivisor(el);
  const blocks: Array<{ d: number[]; e: number[] }> = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const d = data.slice(k, (k += len + (i < short ? 0 : 1)));
    blocks.push({ d, e: rsRemainder(d, div) });
  }
  const code: number[] = [];
  for (let i = 0; i <= len; i++) blocks.forEach((b) => i < b.d.length && code.push(b.d[i]!));
  for (let i = 0; i < el; i++) blocks.forEach((b) => code.push(b.e[i]!));

  const size = v * 4 + 17;
  const m = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const fixed = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const set = (x: number, y: number, on: boolean) => {
    m[y]![x] = on;
    fixed[y]![x] = true;
  };
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const)
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        if (cx + dx >= 0 && cx + dx < size && cy + dy >= 0 && cy + dy < size) set(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
  const al = alignment(v);
  al.forEach((x, i) =>
    al.forEach((y, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    })
  );
  const format = (mask: number) => {
    let rem = mask; // corecția M are codul 00
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const f = ((mask << 10) | rem) ^ 0x5412;
    const bit = (i: number) => ((f >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);
  if (v >= 7) {
    let rem = v;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const b = (v << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const on = ((b >>> i) & 1) === 1;
      set(size - 11 + (i % 3), Math.floor(i / 3), on);
      set(Math.floor(i / 3), size - 11 + (i % 3), on);
    }
  }
  let k = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++)
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!fixed[y]![x] && k < code.length * 8) {
          m[y]![x] = ((code[k >>> 3]! >>> (7 - (k & 7))) & 1) === 1;
          k++;
        }
      }
  }

  // Alegem masca pe care telefonul o citește cel mai ușor.
  const penalty = () => {
    let p = 0;
    const lines = [...m, ...m.map((_, x) => m.map((row) => row[x]!))];
    for (const l of lines) {
      let run = 1;
      for (let i = 1; i <= size; i++) {
        if (i < size && l[i] === l[i - 1]) run++;
        else {
          if (run >= 5) p += run - 2;
          run = 1;
        }
      }
      const s = l.map((b) => (b ? 1 : 0)).join("");
      for (let i = 0; i + 11 <= size; i++) if (s.startsWith("10111010000", i) || s.startsWith("00001011101", i)) p += 40;
    }
    let dark = 0;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        if (m[y]![x]) dark++;
        if (x + 1 < size && y + 1 < size && m[y]![x] === m[y]![x + 1] && m[y]![x] === m[y + 1]![x] && m[y]![x] === m[y + 1]![x + 1]) p += 3;
      }
    return p + Math.floor(Math.abs((dark * 20) / (size * size) - 10)) * 10;
  };
  const flip = (mask: number) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y]![x] && MASKS[mask]!(x, y)) m[y]![x] = !m[y]![x];
  };
  let best = 0;
  let low = Infinity;
  for (let i = 0; i < 8; i++) {
    flip(i);
    format(i);
    const p = penalty();
    if (p < low) [low, best] = [p, i];
    flip(i);
  }
  flip(best);
  format(best);
  return m;
}

/** Desen SVG cu marginea albă cerută de cititoare. */
export function qrSvg(text: string): string {
  const m = qrMatrix(text);
  const n = m.length + 8;
  const path = m.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x + 4} ${y + 4}h1v1h-1z`] : []))).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${path}"/></svg>`;
}

const wifiEsc = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
export const wifiText = (name: string, password: string) => `WIFI:T:${password ? "WPA" : "nopass"};S:${wifiEsc(name)};${password ? `P:${wifiEsc(password)};` : ""};`;
