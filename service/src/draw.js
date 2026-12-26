import { INTER, SERIF } from "./glyphs.js";

// The four greys the screen can show, as numbers 0 to 3: 0, 85, 170 and 255.
const DARK = 1;
const LIGHT = 2;
const WHITE = 3;
const SLICES = 16;

/**
 * Draws one calendar. Returns the grey number of every pixel, and for every line of the picture the line
 * that holds its pixels: its own number, the number of an equal line, or -1 when it is empty.
 * Most lines are equal to another one, so drawing and packing them once saves most of the time.
 * `runs` lists the dots in order, as [kind, number of dots]. The kinds are explained at `shades`.
 * An empty `quote`, `left` or `percent` leaves that text out.
 */
export function draw({ width, height, columns, runs, gap, quote, left, percent }) {
  const pixels = new Uint8Array(width * height);
  const lines = new Int16Array(height).fill(-1);
  const side = 38;
  const kinds = runs.flatMap(([kind, number]) => Array(number).fill(kind));
  const total = kinds.length;
  const rows = Math.ceil(total / columns);
  const top = quote ? 88 : side;
  const bottom = left || percent ? 70 : side;
  const free = height - top - bottom;

  // Whole pixels only: dark dots have no smooth edge, so a half pixel would make them octagons.
  const step = Math.floor(Math.min((width - 2 * side) / (columns - gap), free / (rows - gap)));
  const size = Math.round(step * (1 - gap));
  const gridWidth = step * (columns - 1) + size;
  const gridHeight = step * (rows - 1) + size;
  const x0 = Math.floor((width - gridWidth) / 2);
  const y0 = Math.floor(top + (free - gridHeight) / 2);

  const full = {}; // for each kind, the first full row that has nothing else
  for (let row = 0; row < rows; row++) {
    const from = row * columns;
    const to = Math.min(from + columns, total);
    const top = y0 + row * step;
    // The runs are in order, so a row with the same kind at both ends has only that kind.
    const same = to - from === columns && kinds[from] === kinds[to - 1];
    const source = same ? (full[kinds[from]] ??= top) : top;
    for (let y = 0; y < size; y++) lines[top + y] = source + y;
    if (source !== top) continue;
    for (let i = from; i < to; i++) {
      const dot = stamp(kinds[i], size);
      const start = top * width + x0 + (i - from) * step;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) pixels[start + y * width + x] = dot[y * size + x];
      }
    }
  }

  if (quote) {
    const points = Math.max(8, Math.min(27, Math.floor((width - 2 * side) / measure(SERIF, quote, 1))));
    const x = Math.floor((width - measure(SERIF, quote, points)) / 2);
    write(pixels, lines, width, SERIF, quote, points, x, y0 / 2 + 6, WHITE);
  }
  if (left || percent) {
    // The dot is smaller than a pixel. In white it comes out light grey, and in light grey it would almost vanish.
    const parts = [[left, WHITE], [left && percent && " · ", WHITE], [percent, LIGHT]];
    let x = (width - parts.reduce((sum, [text]) => sum + measure(INTER, text, 16), 0)) / 2;
    const y = (y0 + gridHeight + height) / 2 - 2.5;
    for (const [text, grey] of parts) {
      write(pixels, lines, width, INTER, text, 16, x, y, grey);
      x += measure(INTER, text, 16);
    }
  }
  return { pixels, lines };
}

/** One kind of dot in one size. Each is worked out once and kept, because it never changes. */
const STAMPS = new Map();
function stamp(kind, size) {
  const name = kind + size;
  if (!STAMPS.has(name)) STAMPS.set(name, shades(kind, size));
  return STAMPS.get(name);
}

/**
 * The grey number of every pixel of a dot: past, ring (today), future, or one of the kinds for hours that are taken.
 * Those are grey (light grey), empty (a thin light grey outline), and vertical and horizontal: the left or bottom
 * half white, the rest a thin white outline. "-flipped" turns those two by 180 degrees.
 */
function shades(kind, size) {
  const thin = Math.max(1.3, size * 0.09); // thinner than today's ring
  if (kind === "past") return round(size, 0, (part) => Math.round(part * WHITE));
  if (kind === "ring") return round(size, Math.max(1.4, size * 0.15), (part) => Math.round(part * WHITE));
  if (kind === "future") return round(size, 0, (part) => (part >= 0.5 ? DARK : 0));
  if (kind === "grey") return round(size, 0, (part) => Math.round(part * LIGHT));
  if (kind === "empty") return round(size, thin, (part) => Math.round(part * LIGHT));
  if (kind.endsWith("-flipped")) return shades(kind.replace("-flipped", ""), size).reverse();
  const solid = shades("past", size);
  const outline = round(size, thin, (part) => Math.round(part * WHITE));
  const inside = kind === "vertical" ? (i) => i % size : (i) => size - 1 - Math.floor(i / size);
  return solid.map((shade, i) => (inside(i) < size / 2 ? shade : outline[i]));
}

/** One round dot, or a ring when `line` is its thickness. */
function round(size, line, shade) {
  const cover = new Float64Array(size * size);
  const radius = size / 2;
  // Cuts the dot into thin slices and adds up how much of each pixel every slice fills.
  const fill = (r, amount) => {
    for (let slice = 0; slice < size * SLICES; slice++) {
      const half = Math.sqrt(Math.max(0, r * r - ((slice + 0.5) / SLICES - radius) ** 2));
      const row = Math.floor(slice / SLICES) * size;
      for (let x = Math.floor(radius - half); x < radius + half; x++) {
        const inside = Math.min(x + 1, radius + half) - Math.max(x, radius - half);
        cover[row + x] += (inside * amount) / SLICES;
      }
    }
  };
  fill(radius, 1);
  if (line) fill(radius - line, -1);
  return Uint8Array.from(cover, shade);
}

/** The font's glyphs for a text, with their positions in font units. Characters the font lacks are left out. */
function layout(font, text) {
  for (const [letters, joined] of font.ligatures) text = text.replaceAll(letters, joined);
  const glyphs = [];
  let x = 0;
  let before = "";
  for (const letter of text) {
    const glyph = font.glyphs[letter];
    if (!glyph) continue;
    x += font.kerning[before + letter] ?? 0;
    glyphs.push({ x, edges: EDGES.get(glyph) });
    x += glyph[0];
    before = letter;
  }
  return { glyphs, width: x };
}

const measure = (font, text, points) => (layout(font, text).width * points) / font.unitsPerEm;

/** Writes text with its middle at height `middle`. */
function write(pixels, lines, width, font, text, points, x, middle, grey) {
  const scale = points / font.unitsPerEm;
  const ascent = Math.ceil(font.ascender * scale);
  const descent = Math.ceil(-font.descender * scale);
  const baseline = Math.round(middle + (ascent - descent) / 2);
  const above = ascent + 2;
  const rows = above + descent + 2;
  const cover = new Float32Array((width + 2) * rows);

  const { glyphs, width: length } = layout(font, text);
  for (const glyph of glyphs) {
    const at = x + glyph.x * scale;
    const { edges } = glyph;
    for (let i = 0; i < edges.length; i += 4) {
      line(
        cover, width + 2, rows,
        at + edges[i] * scale, above - edges[i + 1] * scale,
        at + edges[i + 2] * scale, above - edges[i + 3] * scale,
      );
    }
  }
  // Only as wide as the text, with room for letters that lean out.
  const first = Math.max(0, Math.floor(x - points));
  const end = Math.min(width, Math.ceil(x + length * scale + points));
  for (let row = 0; row < rows; row++) {
    let sum = 0;
    for (let column = first; column < end; column++) {
      sum += cover[row * (width + 2) + column];
      if (sum < 0.16 && sum > -0.16) continue; // too little for even the darkest grey
      const shade = Math.round(Math.min(1, Math.abs(sum)) * grey);
      const at = (baseline - above + row) * width + column;
      if (!shade || at < 0 || at >= pixels.length) continue;
      pixels[at] = Math.max(pixels[at], shade);
      lines[baseline - above + row] = baseline - above + row;
    }
  }
}

/**
 * Reads a glyph's outline ("M x y L x y Q x y x y ...") as short straight lines.
 * They leave the real curve by `error` font units at most.
 */
function outline(path, error, segment) {
  const parts = path.split(" ");
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  const to = (nextX, nextY) => {
    segment(x, y, nextX, nextY);
    x = nextX;
    y = nextY;
  };
  for (let i = 0; i < parts.length; ) {
    const command = parts[i++];
    if (command === "M") {
      if (x !== startX || y !== startY) to(startX, startY);
      startX = x = +parts[i++];
      startY = y = +parts[i++];
    } else if (command === "L") {
      to(+parts[i++], +parts[i++]);
    } else if (command === "Q") {
      const [cx, cy, ex, ey] = [+parts[i++], +parts[i++], +parts[i++], +parts[i++]];
      const [sx, sy] = [x, y];
      const bend = Math.hypot(sx - 2 * cx + ex, sy - 2 * cy + ey) / 4;
      const pieces = Math.max(1, Math.ceil(Math.sqrt(bend / error)));
      for (let piece = 1; piece <= pieces; piece++) {
        const t = piece / pieces;
        const u = 1 - t;
        to(u * u * sx + 2 * u * t * cx + t * t * ex, u * u * sy + 2 * u * t * cy + t * t * ey);
      }
    }
  }
  if (x !== startX || y !== startY) to(startX, startY);
}

/**
 * Every glyph as its edges: x, y, x, y in font units, four numbers for each. Worked out once, when the
 * service starts, because it would take most of the time of a picture. Flat edges fill nothing.
 */
const EDGES = new Map();
for (const font of [SERIF, INTER]) {
  for (const glyph of Object.values(font.glyphs)) {
    const edges = [];
    outline(glyph[1], font.unitsPerEm / 1000, (x0, y0, x1, y1) => {
      if (y0 !== y1) edges.push(x0, y0, x1, y1);
    });
    EDGES.set(glyph, Float64Array.from(edges));
  }
}

/**
 * Adds one edge of a shape. Each cell holds how much the covered area changes there,
 * so adding up a row from the left gives how much of each pixel is inside the shape.
 */
function line(cover, stride, rows, x0, y0, x1, y1) {
  if (y0 === y1) return;
  const direction = y0 < y1 ? 1 : -1;
  if (direction < 0) [x0, y0, x1, y1] = [x1, y1, x0, y0];
  const slope = (x1 - x0) / (y1 - y0);
  const lastRow = Math.min(rows, Math.ceil(y1));
  for (let row = Math.max(0, Math.floor(y0)); row < lastRow; row++) {
    const from = Math.max(y0, row);
    const until = Math.min(y1, row + 1);
    const a = Math.min(stride - 2, Math.max(0, x0 + (from - y0) * slope));
    const b = Math.min(stride - 2, Math.max(0, x0 + (until - y0) * slope));
    const low = Math.min(a, b);
    const high = Math.max(a, b);
    const amount = direction * (until - from);
    const only = Math.floor(low);
    if (high <= only + 1) {
      // The edge stays inside one pixel here, as almost all do.
      const inside = only + 1 - (low + high) / 2;
      cover[row * stride + only] += amount * inside;
      cover[row * stride + only + 1] += amount * (1 - inside);
      continue;
    }
    // Split the edge at pixel borders. Each piece fills part of its own pixel and all pixels after it.
    for (let cell = only; cell < Math.ceil(high); cell++) {
      const enter = Math.max(low, cell);
      const leave = Math.min(high, cell + 1);
      const share = (amount * (leave - enter)) / (high - low);
      const inside = cell + 1 - (enter + leave) / 2;
      cover[row * stride + cell] += share * inside;
      cover[row * stride + cell + 1] += share * (1 - inside);
    }
  }
}

/**
 * Packs the pixels as a 2-bit BMP. Its four palette greys are the reader's own, so it shows them unchanged.
 * Light mode swaps every grey for its opposite: 0 and 3, 1 and 2. Both screen widths fill whole bytes.
 */
export function toBmp({ pixels, lines }, width, height, light) {
  const header = 14 + 40 + 4 * 4;
  const rowBytes = width / 4;
  const bytes = new Uint8Array(header + rowBytes * height);
  const view = new DataView(bytes.buffer);
  bytes.set([0x42, 0x4d]); // "BM"
  view.setUint32(2, bytes.length, true);
  view.setUint32(10, header, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 2, true);
  view.setUint32(34, rowBytes * height, true);
  view.setUint32(46, 4, true);
  for (let i = 0; i < 4; i++) bytes.fill(i * 85, 54 + i * 4, 57 + i * 4);

  // Four pixels at a time. Black is already there.
  const flip = light ? 0xff : 0;
  if (light) bytes.fill(flip, header);
  const fours = new Uint32Array(pixels.buffer);
  for (let y = 0; y < height; y++) {
    const at = (line) => header + (height - 1 - line) * rowBytes; // BMP rows go from the bottom up
    const to = at(y);
    if (lines[y] < 0) continue;
    if (lines[y] !== y) {
      bytes.copyWithin(to, at(lines[y]), at(lines[y]) + rowBytes);
      continue;
    }
    const from = y * rowBytes;
    for (let x = 0; x < rowBytes; x++) {
      const four = fours[from + x];
      // The multiplication moves the four greys next to each other in the top byte, first pixel first.
      if (four) bytes[to + x] = (Math.imul(four, 0x40100401) >>> 24) ^ flip;
    }
  }
  return bytes;
}
