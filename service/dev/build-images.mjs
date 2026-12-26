// Makes the example pictures on the home page, with an invented birthday: npm run images
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { calendar, readSettings } from "../src/index.js";

const EXAMPLES = {
  year: "mode=year&light=on",
  "year-dark": "mode=year",
  birthday: "mode=birthday&birthday=1994-11-03",
  life: "mode=life&birthday=1994-11-03&age=80&quote=custom&text=Call%20someone%20you%20love&light=on",
};

function chunk(name, data) {
  const body = Buffer.concat([Buffer.from(name), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

for (const [name, query] of Object.entries(EXAMPLES)) {
  const settings = readSettings(new URLSearchParams(query));
  const { width, height } = settings;
  const bmp = Buffer.from(calendar(settings, { year: 2026, month: 8, day: 20 }));
  const start = bmp.readUInt32LE(10);
  // Both formats keep four pixels in a byte. A PNG starts at the top and puts a 0 before each row.
  const rows = Array.from({ length: height }, (_, y) => {
    const at = start + ((height - 1 - y) * width) / 4;
    return Buffer.concat([Buffer.of(0), bmp.subarray(at, at + width / 4)]);
  });
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([2, 0], 8); // 2 bits, grey
  const png = [Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.concat(rows), { level: 9 })), chunk("IEND", Buffer.alloc(0))];
  writeFileSync(`public/images/${name}.png`, Buffer.concat(png));
}
