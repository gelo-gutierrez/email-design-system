'use strict';
/* ==========================================================================
   QR code encoder: byte mode, error correction level M, versions 1–10
   (up to 213 bytes, plenty for a local URL). Renders to SVG.
   ========================================================================== */

const QR = (() => {
  // Per version: error-correction codewords per block, then [block count, data codewords per block] groups.
  const BLOCKS = [null,
    [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
    [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]]];
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  // Galois field GF(256), primitive polynomial x^8 + x^4 + x^3 + x^2 + 1
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

  function generator(n) {
    let g = [1];
    for (let i = 0; i < n; i++) {
      const next = new Array(g.length + 1).fill(0);
      for (let j = 0; j < g.length; j++) { next[j] ^= g[j]; next[j + 1] ^= mul(g[j], EXP[i]); }
      g = next;
    }
    return g;
  }
  function ecc(data, n) {
    const gen = generator(n);
    const res = new Array(n).fill(0);
    for (const d of data) {
      const f = d ^ res.shift();
      res.push(0);
      for (let i = 0; i < n; i++) res[i] ^= mul(gen[i + 1], f);
    }
    return res;
  }

  const dataCodewords = (v) => BLOCKS[v].slice(1).reduce((s, [c, d]) => s + c * d, 0);

  function codewords(bytes) {
    let ver = 1;
    while (ver <= 10 && 4 + (ver < 10 ? 8 : 16) + bytes.length * 8 > dataCodewords(ver) * 8) ver++;
    if (ver > 10) throw new Error('Text too long for a QR code');
    const cap = dataCodewords(ver) * 8;
    const bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(0b0100, 4);
    put(bytes.length, ver < 10 ? 8 : 16);
    bytes.forEach((b) => put(b, 8));
    put(0, Math.min(4, cap - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
    for (let pad = 0xec; data.length < cap / 8; pad ^= 0xec ^ 0x11) data.push(pad);

    const [ecLen, ...groups] = BLOCKS[ver];
    const blocks = [];
    let k = 0;
    groups.forEach(([count, len]) => {
      for (let i = 0; i < count; i++) { const d = data.slice(k, k + len); k += len; blocks.push({ d, e: ecc(d, ecLen) }); }
    });
    const out = [];
    const maxD = Math.max(...blocks.map((b) => b.d.length));
    for (let i = 0; i < maxD; i++) blocks.forEach((b) => { if (i < b.d.length) out.push(b.d[i]); });
    for (let i = 0; i < ecLen; i++) blocks.forEach((b) => out.push(b.e[i]));
    return { ver, out };
  }

  const MASKS = [
    (x, y) => (x + y) % 2 === 0,
    (x, y) => y % 2 === 0,
    (x, y) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];

  // Format information cells for level M and a mask: [x, y, dark]
  function formatCells(size, mask) {
    const data = mask; // level M = 0b00
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    const b = (i) => ((bits >>> i) & 1) === 1;
    const cells = [];
    for (let i = 0; i <= 5; i++) cells.push([8, i, b(i)]);
    cells.push([8, 7, b(6)], [8, 8, b(7)], [7, 8, b(8)]);
    for (let i = 9; i < 15; i++) cells.push([14 - i, 8, b(i)]);
    for (let i = 0; i < 8; i++) cells.push([size - 1 - i, 8, b(i)]);
    for (let i = 8; i < 15; i++) cells.push([8, size - 15 + i, b(i)]);
    cells.push([8, size - 8, true]);
    return cells;
  }

  function penalty(m) {
    const n = m.length;
    let p = 0;
    const lines = [];
    for (let a = 0; a < n; a++) { lines.push(m[a]); lines.push(m.map((row) => row[a])); }
    const F1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], F2 = F1.slice().reverse();
    lines.forEach((line) => {
      let run = 1;
      for (let b = 1; b <= n; b++) {
        if (b < n && line[b] === line[b - 1]) run++;
        else { if (run >= 5) p += run - 2; run = 1; }
      }
      for (let b = 0; b + 11 <= n; b++) {
        if (F1.every((v, i) => +line[b + i] === v) || F2.every((v, i) => +line[b + i] === v)) p += 40;
      }
    });
    for (let y = 0; y < n - 1; y++) {
      for (let x = 0; x < n - 1; x++) {
        const c = m[y][x];
        if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
      }
    }
    const dark = m.reduce((s, row) => s + row.filter(Boolean).length, 0);
    const total = n * n;
    p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return p;
  }

  /** encode(text) -> 2D array of booleans (true = dark), without quiet zone */
  function encode(text) {
    const { ver, out } = codewords(Array.from(new TextEncoder().encode(text)));
    const size = ver * 4 + 17;
    const mods = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => { if (x >= 0 && y >= 0 && x < size && y < size) { mods[y][x] = dark; fn[y][x] = true; } };

    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    [[3, 3], [size - 4, 3], [3, size - 4]].forEach(([cx, cy]) => {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          set(cx + dx, cy + dy, d !== 2 && d !== 4);
        }
      }
    });
    const pos = ALIGN[ver];
    const last = pos.length - 1;
    pos.forEach((px, i) => pos.forEach((py, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    formatCells(size, 0).forEach(([x, y, d]) => set(x, y, d)); // reserve the format area
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const bits = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const dark = ((bits >>> i) & 1) === 1;
        const a = size - 11 + (i % 3), b = Math.floor(i / 3);
        set(a, b, dark);
        set(b, a, dark);
      }
    }

    // Data, in the zigzag order from the bottom-right corner
    let i = 0;
    const total = out.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!fn[y][x] && i < total) { mods[y][x] = ((out[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
        }
      }
    }

    // Try every mask and keep the one with the lowest penalty
    let best = null, bestScore = Infinity;
    MASKS.forEach((fnMask, mask) => {
      const t = mods.map((row, y) => row.map((v, x) => (fn[y][x] ? v : v !== fnMask(x, y))));
      formatCells(size, mask).forEach(([x, y, d]) => { t[y][x] = d; });
      const score = penalty(t);
      if (score < bestScore) { bestScore = score; best = t; }
    });
    return best;
  }

  function svg(text, { size = 200, margin = 4, color = '#1d1d1f' } = {}) {
    const m = encode(text);
    const n = m.length + margin * 2;
    let d = '';
    m.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + margin} ${y + margin}h1v1h-1z`; }));
    return `<svg viewBox="0 0 ${n} ${n}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="${color}"/></svg>`;
  }

  return { encode, svg };
})();
