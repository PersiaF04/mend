/* Minimal QR encoder — byte mode, ECC level L, versions 1–5 (104 bytes max).
   Just enough for the /stage/break link; no dependency. */

const DATA_CW = [19, 34, 55, 80, 106];
const EC_CW = [7, 10, 15, 20, 26];

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x >= 256) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

/** Encode text (UTF-8, ≤104 bytes) into a QR module matrix. */
export function qr(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const v = DATA_CW.findIndex((c) => bytes.length <= c - 2) + 1;
  if (!v) throw new Error("QR payload too long");
  const dataCw = DATA_CW[v - 1];

  // Bit stream: byte-mode header + data + terminator + pads.
  const bits: number[] = [];
  const put = (val: number, len: number) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  put(0b0100, 4);
  put(bytes.length, 8);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, dataCw * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = Array.from({ length: dataCw }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let i = bits.length / 8; i < dataCw; i++) data[i] = (i - bits.length / 8) % 2 === 0 ? 0xec : 0x11;

  // Reed–Solomon ECC.
  const gen: number[] = [1];
  for (let i = 0; i < EC_CW[v - 1]; i++) {
    gen.push(0);
    for (let j = gen.length - 1; j >= 0; j--) gen[j] = (j > 0 ? gen[j - 1] : 0) ^ mul(gen[j], EXP[i]);
  }
  const ecc = new Array(EC_CW[v - 1]).fill(0);
  for (const d of data) {
    const f = d ^ ecc.shift()!;
    ecc.push(0);
    for (let i = 0; i < ecc.length; i++) ecc[i] ^= mul(gen[i + 1], f);
  }
  const allBits = [...data, ...ecc].flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> (7 - i)) & 1));

  // Matrix.
  const n = 17 + v * 4;
  const m: (boolean | null)[][] = Array.from({ length: n }, () => Array(n).fill(null));
  const dark = (r: number, c: number, on: boolean) => { if (r >= 0 && r < n && c >= 0 && c < n) m[r][c] = on; };
  const finder = (r: number, c: number) => {
    for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
      const on = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
      dark(r + dr, c + dc, on);
    }
  };
  finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
  for (let i = 8; i < n - 8; i++) { m[6][i] = i % 2 === 0; m[i][6] = i % 2 === 0; }
  m[n - 8][8] = true;

  // Format-info cells reserved now (values written after masking).
  const fmtCells: [number, number][] = [];
  for (let i = 0; i <= 5; i++) fmtCells.push([8, i]);
  fmtCells.push([8, 7], [8, 8], [7, 8]);
  for (let i = 5; i >= 0; i--) fmtCells.push([i, 8]);
  const fmtCells2: [number, number][] = [];
  for (let i = 0; i <= 7; i++) fmtCells2.push([n - 1 - i, 8]);
  for (let i = 0; i <= 6; i++) fmtCells2.push([8, n - 7 + i]);
  for (const [r, c] of [...fmtCells, ...fmtCells2]) m[r][c] = false;

  // Data in the two-column zig-zag, skipping column 6.
  let bit = 0, up = true;
  for (let c = n - 1; c >= 1; c -= 2) {
    if (c === 6) c = 5;
    for (let i = 0; i < n; i++) {
      const r = up ? n - 1 - i : i;
      for (const dc of [0, 1]) {
        const cc = c - dc;
        if (m[r][cc] !== null) continue;
        const b = bit < allBits.length ? allBits[bit++] === 1 : false;
        m[r][cc] = (r + cc) % 2 === 0 ? !b : b; // mask 0
      }
    }
    up = !up;
  }

  // Format info: level L (01) + mask 0 → BCH(15,5), masked.
  let rem = 0b01000 << 10;
  for (let i = 4; i >= 0; i--) if ((rem >> (10 + i)) & 1) rem ^= 0b10100110111 << i;
  const fmt = (0b01000 << 10 | rem) ^ 0b101010000010010;
  fmtCells.forEach(([r, c], i) => { m[r][c] = ((fmt >> i) & 1) === 1; });
  fmtCells2.forEach(([r, c], i) => { m[r][c] = ((fmt >> i) & 1) === 1; });
  return m as boolean[][];
}

/** The matrix as SVG rects — one per dark module, on a quiet-zone pad. */
export function qrPath(m: boolean[][]): string {
  const d: string[] = [];
  m.forEach((row, r) => row.forEach((on, c) => { if (on) d.push(`M${c} ${r}h1v1h-1z`); }));
  return d.join("");
}
