// Copies the letters we need out of the two fonts, so the service doesn't have to read font files.
// Run it only when the fonts or the letters change: npm run glyphs
import { readFileSync, writeFileSync } from "node:fs";
import opentype from "opentype.js";

const FONTS = "node_modules/@expo-google-fonts/";
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i));
const ASCII = range(0x20, 0x7e);
const LATIN = [...ASCII, ...range(0xa0, 0x17f), ...range(0x218, 0x21b), ..."–—‘’‚“”„…"];

function bake(file, letters) {
  const bytes = readFileSync(FONTS + file);
  const font = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  const glyphs = {};
  const add = (letter, glyph) => {
    const path = glyph.path.commands
      .filter(({ type }) => type !== "Z")
      .map(({ type, x1, y1, x, y }) => {
        if (!"MLQ".includes(type)) throw new Error(`${letter}: unexpected curve ${type}`);
        return type === "Q" ? `Q ${x1} ${y1} ${x} ${y}` : `${type} ${x} ${y}`;
      });
    glyphs[letter] = [glyph.advanceWidth, path.join(" ")];
  };
  const known = letters.filter((letter) => font.charToGlyphIndex(letter) > 0);
  for (const letter of known) add(letter, font.charToGlyph(letter));

  const kerning = {};
  for (const a of ASCII) {
    for (const b of ASCII) {
      const value = font.getKerningValue(font.charToGlyph(a), font.charToGlyph(b));
      if (value) kerning[a + b] = value;
    }
  }

  // The joined "fi" and "fl". Each gets its own Unicode character here.
  const ligatures = [];
  if (letters === LATIN) {
    for (const [pair, joined] of [["fi", "ﬁ"], ["fl", "ﬂ"]]) {
      if (font.charToGlyphIndex(joined) > 0) {
        add(joined, font.charToGlyph(joined));
        ligatures.push([pair, joined]);
      }
    }
  }
  const { unitsPerEm, ascender, descender } = font;
  return { unitsPerEm, ascender, descender, ligatures, kerning, glyphs };
}

const serif = bake("libre-baskerville/400Regular_Italic/LibreBaskerville_400Regular_Italic.ttf", LATIN);
const inter = bake("inter/500Medium/Inter_500Medium.ttf", [..."0123456789% ·adefghilnrsty"]);
for (const font of [serif, inter]) {
  // Kerning for letters we don't have is no use.
  for (const pair of Object.keys(font.kerning)) if (![...pair].every((c) => font.glyphs[c])) delete font.kerning[pair];
}
writeFileSync(
  "src/glyphs.js",
  "// Made by dev/build-glyphs.mjs from Libre Baskerville Italic and Inter Medium (SIL Open Font License 1.1).\n" +
    `export const SERIF = ${JSON.stringify(serif)};\nexport const INTER = ${JSON.stringify(inter)};\n`,
);
console.log(Object.keys(serif.glyphs).length, Object.keys(serif.kerning).length, serif.ligatures, Object.keys(inter.kerning).length);
