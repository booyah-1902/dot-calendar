import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import service, { birthdayCount, calendar, countDots, readSettings, today } from "../src/index.js";
import { SERIF } from "../src/glyphs.js";
import { QUOTES } from "../src/quotes.js";

const settings = (query = "") => readSettings(new URLSearchParams(query));
const day = (text) => {
  const [year, month, date] = text.split("-").map(Number);
  return { year, month, day: date };
};
const template = JSON.parse(
  readFileSync(new URL("../../dot-calendar.crosspoint-plugin/device.json", import.meta.url), "utf8"),
).events["sleep.enter"].download.url;

/** Reads the BMP back as rows of greys. */
function picture(query, date) {
  const bytes = calendar(settings(query), day(date));
  const view = new DataView(bytes.buffer);
  const [width, height, start] = [view.getInt32(18, true), view.getInt32(22, true), view.getUint32(10, true)];
  const at = (x, y) => {
    const four = bytes[start + ((height - 1 - y) * width) / 4 + (x >> 2)];
    return bytes[54 + 4 * ((four >> (6 - 2 * (x & 3))) & 3)];
  };
  return { bytes, view, width, height, at };
}

/** Finds each dot of the grid and says what kind it is. */
function dots(query, date, { x0, y0, step, size, columns, total }) {
  const { at } = picture(query, date);
  const found = { past: 0, ring: 0, future: 0, other: 0 };
  let ring = -1;
  for (let i = 0; i < total; i++) {
    const left = x0 + (i % columns) * step;
    const top = y0 + Math.floor(i / columns) * step;
    const middle = at(left + (size >> 1), top + (size >> 1));
    const edge = at(left + 1, top + (size >> 1));
    const kind = middle === 255 ? "past" : middle === 85 ? "future" : middle === 0 && edge >= 170 ? "ring" : "other";
    if (kind === "ring") ring = i;
    found[kind]++;
  }
  return { ...found, at: ring };
}

// Measured in the approved pictures in docs/calendar.
const YEAR = { x0: 49, y0: 88, step: 26, size: 17, columns: 15, total: 365 };
const YEAR_X3 = { x0: 52, y0: 99, step: 27, size: 18, columns: 16, total: 365 };
const LIFE = { x0: 39, y0: 89, step: 17, size: 11, columns: 24, total: 900 };
const QUOTE = "quote=custom&text=Fulfil%20your%20Oath";

test("the year has the approved layout on both sizes", () => {
  const expected = { past: 225, ring: 1, future: 139, other: 0, at: 225 };
  assert.deepEqual(dots(QUOTE, "2026-08-14", YEAR), expected);
  assert.deepEqual(dots(`${QUOTE}&size=528x792`, "2026-08-14", YEAR_X3), expected);
});

test("a life has one dot per month", () => {
  const query = `${QUOTE}&mode=life&birthday=1990-06-01`;
  assert.deepEqual(dots(query, "2026-08-14", LIFE), { past: 434, ring: 1, future: 465, other: 0, at: 434 });
  // The month changes on the birthday's day, not on the first.
  const late = `${QUOTE}&mode=life&birthday=1990-06-20`;
  assert.equal(dots(late, "2026-08-19", LIFE).at, 433);
  assert.equal(dots(late, "2026-08-20", LIFE).at, 434);
  // Past the chosen age, the last dot stays the ring.
  assert.equal(dots(query, "2080-01-01", LIFE).at, 899);
});

test("the text after the chosen age no longer changes and says 100%", () => {
  const at = (date) => Buffer.from(picture("mode=life&birthday=1950-01-01", date).bytes);
  assert.ok(!at("2024-12-31").equals(at("2025-01-01")), "99% and 1 year left become 100% and 0 years left");
  assert.ok(at("2025-01-01").equals(at("2040-01-01")));
});

test("the settings page accepts exactly the letters the font has", () => {
  const page = readFileSync(new URL("../../dot-calendar.crosspoint-plugin/plugin.js", import.meta.url), "utf8");
  const refused = new RegExp(/if \(\/(\[\^.*?\])\/u\.test\(text\)\)/.exec(page)[1], "u");
  for (let code = 0x20; code < 0x2100; code++) {
    const letter = String.fromCodePoint(code);
    assert.equal(refused.test(letter), !SERIF.glyphs[letter], code.toString(16));
  }
});

test("first and last day, and a leap year", () => {
  assert.equal(dots(QUOTE, "2026-01-01", YEAR).at, 0);
  assert.equal(dots(QUOTE, "2026-12-31", YEAR).at, 364);
  assert.deepEqual(dots(QUOTE, "2028-12-31", { ...YEAR, total: 366 }), { past: 365, ring: 1, future: 0, other: 0, at: 365 });
});

test("the file is a small 2-bit BMP with the reader's four greys", () => {
  for (const [query, width, height] of [["", 480, 800], ["size=528x792", 528, 792]]) {
    const { bytes, view } = picture(query, "2026-08-14");
    assert.equal(String.fromCharCode(bytes[0], bytes[1]), "BM");
    assert.deepEqual([view.getInt32(18, true), view.getInt32(22, true), view.getUint16(28, true)], [width, height, 2]);
    assert.equal(view.getUint32(2, true), bytes.length);
    assert.equal(bytes.length, 70 + (width * height) / 4);
    assert.deepEqual([0, 1, 2, 3].map((i) => bytes[54 + i * 4]), [0, 85, 170, 255]);
  }
});

test("side margins are even and empty for every choice", () => {
  for (const size of ["480x800", "528x792"]) {
    for (const quote of ["quote=off", `quote=custom&text=${"W".repeat(40)}`]) {
      for (const text of ["", "&days=off", "&percent=off", "&days=off&percent=off"]) {
        for (const mode of ["", "&mode=birthday&birthday=1990-06-01", "&mode=life&birthday=1990-06-01", "&mode=life&birthday=2020-01-01&age=120", "&mode=life&birthday=2020-01-01&age=9"]) {
          const { width, height, at } = picture(`size=${size}&${quote}${text}${mode}`, "2026-08-14");
          let [left, right, top, bottom] = [width, 0, height, 0];
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              if (!at(x, y)) continue;
              [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
            }
          }
          const name = `${size} ${quote} ${text} ${mode}`;
          assert.ok(left >= 30 && Math.abs(left - (width - 1 - right)) <= 2, `${name}: sides ${left}, ${width - 1 - right}`);
          if (text === "&days=off&percent=off" && quote === "quote=off") {
            assert.ok(Math.abs(top - (height - 1 - bottom)) <= 2, `${name}: ${top}, ${height - 1 - bottom}`);
          }
        }
      }
    }
  }
});

/** Finds the dots of a birthday calendar. */
const birthday = (date, on) => dots(`${QUOTE}&mode=birthday&birthday=${date}`, on, { ...YEAR, total: 366 });

test("a birthday year goes from the last birthday to the next", () => {
  // 23 January to 25 December: 336 days past, 29 to go. The 366th dot doesn't exist.
  assert.deepEqual(birthday("1990-01-23", "2026-12-25"), { past: 336, ring: 1, future: 28, other: 1, at: 336 });
  // On the birthday a new grid starts. The day before is the last dot.
  assert.equal(birthday("1990-01-23", "2027-01-22").at, 364);
  assert.deepEqual(birthday("1990-01-23", "2027-01-23"), { past: 0, ring: 1, future: 364, other: 1, at: 0 });
  // A 29 February in between gives one more dot, but only then.
  assert.deepEqual(birthday("1990-01-23", "2028-01-23"), { past: 0, ring: 1, future: 365, other: 0, at: 0 });
  assert.equal(birthday("1990-01-23", "2028-03-01").at, 38);
  assert.deepEqual(birthday("1990-06-01", "2027-06-01"), { past: 0, ring: 1, future: 365, other: 0, at: 0 });
  assert.equal(birthday("1990-01-01", "2026-12-31").at, 364);
  assert.equal(birthday("1990-12-31", "2026-12-31").at, 0);
});

test("a 29 February birthday is on 1 March in other years", () => {
  assert.equal(birthday("2000-02-29", "2027-02-28").at, 364);
  assert.equal(birthday("2000-02-29", "2027-03-01").at, 0);
  assert.equal(birthday("2000-02-29", "2028-02-28").at, 364);
  assert.deepEqual(birthday("2000-02-29", "2028-02-29"), { past: 0, ring: 1, future: 365, other: 0, at: 0 });
  assert.equal(birthday("2000-02-29", "2029-02-28").at, 365);
});

test("the birthday text counts the days until the birthday itself", () => {
  const same = (date, on, left, percent) => {
    const count = birthdayCount(day(date), day(on));
    assert.deepEqual([count.left, count.percent], [left, percent], `${date} on ${on}`);
  };
  same("1990-01-23", "2026-12-25", "29d left", "92%");
  same("1990-01-23", "2027-01-22", "1d left", "99%");
  same("1990-01-23", "2027-01-23", "365d left", "0%");
  same("1990-01-23", "2028-01-23", "366d left", "0%");
  same("2000-02-29", "2027-02-28", "1d left", "99%");
});

test("light mode is the exact opposite of every picture", () => {
  for (const size of ["480x800", "528x792"]) {
    for (const mode of ["year", "birthday", "life"]) {
      for (const quote of ["quote=off", QUOTE]) {
        for (const text of ["", "&days=off", "&percent=off", "&days=off&percent=off"]) {
          const query = `mode=${mode}&birthday=1990-01-23&size=${size}&${quote}${text}`;
          const dark = picture(query, "2026-12-25");
          const light = picture(`${query}&light=on`, "2026-12-25");
          assert.deepEqual(light.bytes.subarray(0, 70), dark.bytes.subarray(0, 70));
          assert.ok(light.bytes.subarray(70).every((four, i) => four === 255 - dark.bytes[70 + i]), query);
          assert.equal(light.at(0, 0), 255);
        }
      }
    }
  }
});

test("the bottom text is one centred group for every choice", () => {
  const birthday = "birthday=1990-06-01";
  for (const size of ["480x800", "528x792"]) {
    for (const mode of ["mode=year", `mode=birthday&${birthday}`, `mode=life&${birthday}`]) {
      for (const quote of ["quote=off", QUOTE]) {
        const text = (days, percent) => {
          const query = `size=${size}&${mode}&${quote}&days=${days}&percent=${percent}`;
          const { width, height, at } = picture(query, "2026-08-14");
          const ink = (y) => Array.from({ length: width }, (_, x) => x).filter((x) => at(x, y));
          // Up from the bottom: the empty edge, then the text, then the gap below the dots.
          let y = height - 1;
          while (!ink(y).length) y--;
          const low = y;
          while (ink(y).length) y--;
          const rows = Array.from({ length: low - y }, (_, i) => y + 1 + i);
          const columns = rows.flatMap(ink);
          const [left, right] = [Math.min(...columns), Math.max(...columns)];
          const white = columns.filter((x) => rows.some((row) => at(x, row) === 255));
          return { query, width, left, right, tall: rows.length, below: height - 1 - low, white };
        };
        const [both, days, percent, none] = [text("on", "on"), text("on", "off"), text("off", "on"), text("off", "off")];
        for (const { query, width, left, right, tall, below } of [both, days, percent]) {
          assert.ok(Math.abs(left - (width - 1 - right)) <= 2, `${query}: ${left}, ${width - 1 - right}`);
          assert.ok(tall >= 11 && tall <= 18, `${query}: the text is ${tall} high`);
          assert.ok(below >= 20, `${query}: ${below} below the text`);
        }
        const wide = ({ left, right }) => right - left;
        assert.ok(wide(both) > wide(days) + wide(percent) + 8, "both, with a gap between them");
        assert.equal(percent.white.length, 0, "the percentage alone is light grey");
        assert.ok(Math.max(...both.white) < both.right - wide(percent), "only the days are white");
        assert.ok(none.below >= 38, "no text");
      }
    }
  }
});

test("one text alone leaves the dots where they are, and no text gives them its space", () => {
  for (const query of ["", "&size=528x792"]) {
    const grid = query ? YEAR_X3 : YEAR;
    for (const text of ["&days=off", "&percent=off"]) assert.equal(dots(QUOTE + query + text, "2026-08-14", grid).other, 0);
    const first = (text) => {
      const { width, height, at } = picture(`quote=off${query}${text}`, "2026-08-14");
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (at(x, y)) return y;
    };
    assert.notEqual(first(""), first("&days=off&percent=off"));
  }
});

/** Reads every dot of a grid as a string: past, today's ring, future, and the kinds for hours that are taken. */
function kinds(query, date, { x0, y0, step, size, columns, total }) {
  const { at } = picture(query, date);
  const [low, high, middle] = [2, size - 3, size >> 1];
  return Array.from({ length: total }, (_, i) => {
    const point = (x, y) => at(x0 + (i % columns) * step + x, y0 + Math.floor(i / columns) * step + y) / 85;
    const [left, right, top, bottom] = [point(low, middle), point(high, middle), point(middle, low), point(middle, high)];
    const row = Array.from({ length: size }, (_, x) => point(x, middle));
    if (point(middle, middle) === 1) return "f";
    if (point(middle, middle) === 2) return "g";
    if (left !== right) return left === 3 ? "v" : "V";
    if (top !== bottom) return bottom === 3 ? "h" : "H";
    if (left === 3) return "p";
    return row.includes(3) ? "r" : row.includes(2) ? "e" : "?"; // both are empty inside, but only today is white
  }).join("").replace(/(.)\1*/g, (run, kind) => kind + run.length + " ").trim();
}
const NO_TEXT = "&days=off&percent=off";
const BORN = "mode=life&birthday=1990-01-23&age=80";

test("hours take their share of the dots after today, with sleep at the end", () => {
  const read = (hours) => {
    // Finds the grid itself: this only checks the order and the numbers.
    const { width, height, at } = picture(`${BORN}${NO_TEXT}${hours}&screendots=grey&sleepdots=empty`, "2026-08-20");
    let y0 = 0;
    while (!Array.from({ length: width }, (_, x) => at(x, y0)).some(Boolean)) y0++;
    let x0 = 0;
    while (!Array.from({ length: height }, (_, y) => at(x0, y)).some(Boolean)) x0++;
    let next = x0;
    const column = (x) => Array.from({ length: height }, (_, y) => at(x, y)).some(Boolean);
    while (column(next)) next++;
    const size = next - x0;
    while (!column(next)) next++;
    return kinds(`${BORN}${NO_TEXT}${hours}&screendots=grey&sleepdots=empty`, "2026-08-20", { columns: 24, total: 960, x0, y0, size, step: next - x0 });
  };
  assert.equal(read(""), "p438 r1 f521");
  assert.equal(read("&screens=4"), "p438 r1 f434 g87");
  assert.equal(read("&screens=4&sleep=8"), "p438 r1 f260 g87 e174");
  assert.equal(read("&sleep=8"), "p438 r1 f347 e174");
  assert.equal(read("&screens=12&sleep=12"), "p438 r1 g261 e260"); // both halves round up, so one gives way
  assert.equal(read("&screens=20&sleep=20"), "p438 r1 g434 e87"); // never more than there is
});

test("the text counts only the dots that remain", () => {
  const count = (query, date) => {
    const { left, percent } = countDots(settings(query), day(date));
    return [left, percent];
  };
  assert.deepEqual(count(BORN, "2026-08-20"), ["44 years left", "45%"]);
  assert.deepEqual(count(`${BORN}&screens=4`, "2026-08-20"), ["37 years left", "54%"]);
  assert.deepEqual(count(`${BORN}&screens=4&sleep=8`, "2026-08-20"), ["22 years left", "72%"]);
  assert.deepEqual(count(`${BORN}&sleep=23.5`, "2026-08-20"), ["1 year left", "98%"]);
  assert.deepEqual(count(`${BORN}&sleep=24`, "2026-08-20"), ["0 years left", "100%"]);
  // 1 July is day 182, so 183 days are left: 31 on screens, 61 asleep.
  assert.deepEqual(count("mode=year", "2026-07-01"), ["183d left", "49%"]);
  assert.deepEqual(count("mode=year&screens=4&sleep=8", "2026-07-01"), ["91d left", "75%"]);
  // On the last day nothing is left to take.
  assert.deepEqual(count("mode=year&screens=4&sleep=8", "2026-12-31"), count("mode=year", "2026-12-31"));
  // Birthday has no such settings.
  assert.deepEqual(count("mode=birthday&birthday=1990-01-23&screens=4", "2026-08-20"), count("mode=birthday&birthday=1990-01-23", "2026-08-20"));
});

test("every kind of dot is told apart, on both sizes and in light mode", () => {
  for (const [size, grid] of [["", YEAR], ["&size=528x792", YEAR_X3]]) {
    const letters = { vertical: "v", "vertical-flipped": "V", horizontal: "h", "horizontal-flipped": "H", empty: "e", grey: "g" };
    for (const [dots, letter] of Object.entries(letters)) {
      const query = `mode=year&${QUOTE}${size}&screens=6&screendots=${dots}`;
      assert.equal(kinds(query, "2026-07-01", grid), `p181 r1 f137 ${letter}46`, query);
      const [dark, light] = [picture(query, "2026-07-01").bytes, picture(`${query}&light=on`, "2026-07-01").bytes];
      assert.ok(light.subarray(70).every((four, i) => four === 255 - dark[70 + i]), query);
    }
    // Missing or unknown kinds become vertical for screens and horizontal for sleep.
    assert.equal(kinds(`mode=year&${QUOTE}${size}&screens=6&sleep=6&screendots=x`, "2026-07-01", grid), "p181 r1 f91 v46 h46");
  }
});

test("without hours nothing changes, and wrong hours count as none", () => {
  for (const mode of ["mode=year", "mode=birthday&birthday=1990-01-23", BORN]) {
    const plain = Buffer.from(picture(mode, "2026-08-20").bytes);
    for (const hours of ["", "0", "-1", "25", "x", "1e1", "NaN", "Infinity", "0x4", "4,5", "%F0%9F%8E%84", "{cfg.screens}"]) {
      const query = `${mode}&screens=${hours}&sleep=${hours}&screendots=grey&sleepdots={cfg.sleepdots}`;
      assert.ok(plain.equals(picture(query, "2026-08-20").bytes), query);
    }
  }
});

test("with the new settings off, the pictures are those of version 1.0.0", () => {
  // Fingerprints made with the code of version 1.0.0 (tag v1.0.0), without a daily quote because those can change.
  const all = createHash("sha256");
  for (const size of ["480x800", "528x792"]) {
    for (const mode of ["year", "birthday", "life"]) {
      for (const light of ["on", "off"]) {
        for (const rest of ["quote=off", QUOTE, "days=off&percent=off"]) {
          for (const date of ["2026-01-01", "2026-08-20", "2028-02-29", "2070-01-23"]) {
            all.update(picture(`mode=${mode}&birthday=1990-01-23&age=80&size=${size}&light=${light}&${rest}`, date).bytes);
          }
        }
      }
    }
  }
  assert.equal(all.digest("hex"), "9bb02ed72ec6c3f0078227ddd2a24d21dc912640fe91e856e0ca64e3caf5faf6");
});

test("names the reader sends before settings are saved give the default Year", () => {
  assert.deepEqual(settings(new URL(template).search), settings());
  assert.deepEqual(settings(encodeURI(new URL(template).search)), settings());
  assert.equal(settings().mode, "year");
  assert.equal(settings().light, false);
  assert.equal(settings().days, true);
  assert.equal(settings().percent, true);
  assert.equal(settings().quote, "off");
});

test("every saved value survives the trip through the address", () => {
  const text = "a&b?c#d+e/f %é {cfg.age} “x”";
  const saved = { mode: "life", birthday: "1990-06-01", age: "80", quote: "custom", text, days: "off", percent: "on", light: "on", screens: "4.5", screendots: "vertical-flipped", sleep: "8", sleepdots: "grey", zone: "America/New_York", size: "528x792" };
  // The reader puts the saved text into the address as it is.
  const address = template.replace(/\{cfg\.(\w+)\}/g, (_, name) => encodeURIComponent(saved[name]));
  assert.ok(!address.includes("{"), "every name in device.json is one the page saves");
  assert.deepEqual(settings(new URL(address).search), {
    mode: "life", light: true, birthday: { year: 1990, month: 6, day: 1 }, age: 80, quote: "custom", text, days: false, percent: true,
    screens: { hours: 4.5, dots: "vertical-flipped" }, sleep: { hours: 8, dots: "grey" },
    zone: "America/New_York", width: 528, height: 792,
  });
});

test("wrong values fall back and never fail", () => {
  for (const query of ["age=-4", "age=x", "age=1e9", "birthday=2020-02-31", "birthday=9999-99-99", "size=9999x9999", "quote=%E0%A4%A", "zone=Mars/Base"]) {
    assert.equal(picture(`mode=life&${query}`, "2026-08-14").width, 480);
  }
  assert.equal([...settings(`quote=custom&text=${"é".repeat(99)}`).text].length, 40);
  picture("quote=custom&text=%F0%9F%8E%84", "2026-08-14"); // letters the font lacks are left out
  for (const mode of ["life", "birthday"]) picture(`mode=${mode}&birthday=2030-01-01`, "2026-08-14"); // not born yet
});

test("the date follows the person's own time zone", () => {
  const moment = Date.UTC(2026, 6, 1, 23, 30);
  assert.deepEqual(today("Europe/London", "", moment), day("2026-07-02"));
  assert.deepEqual(today("America/New_York", "Asia/Tokyo", moment), day("2026-07-01"));
  assert.deepEqual(today("", "Asia/Tokyo", moment), day("2026-07-02"));
  assert.deepEqual(today("Mars/Base", undefined, moment), day("2026-07-01"));
  assert.deepEqual(today("Europe/London", "", Date.UTC(2026, 11, 31, 23, 59)), day("2026-12-31"));
});

test("a new year and a birthday start at midnight where the reader is", (t) => {
  // What the reader gets when it asks at that moment, compared with the picture for the day it should be.
  const asks = async (moment, zone, query, expected) => {
    t.mock.timers.setTime(Date.parse(moment));
    const address = `https://calendar.example/sleep.bmp?${query}&zone=${encodeURIComponent(zone)}`;
    const answer = new Uint8Array(await service.fetch(new Request(address)).arrayBuffer());
    assert.deepEqual(answer, calendar(settings(query), day(expected)), `${moment} in ${zone}`);
  };
  t.mock.timers.enable({ apis: ["Date"] });
  const london = "Europe/London";
  const born = "mode=birthday&birthday=1994-07-09";
  return (async () => {
    for (const look of ["", "&light=on", "&size=528x792", "&quote=daily"]) {
      await asks("2026-12-31T23:59:59Z", london, `mode=year${look}`, "2026-12-31");
      await asks("2027-01-01T00:00:00Z", london, `mode=year${look}`, "2027-01-01");
      await asks("2026-12-31T23:59:59Z", "Asia/Tokyo", `mode=year${look}`, "2027-01-01");
      await asks("2027-01-01T00:00:00Z", "America/New_York", `mode=year${look}`, "2026-12-31");
      // Summer time: midnight in London is 23:00 UTC.
      await asks("2027-07-08T22:59:59Z", london, born + look, "2027-07-08");
      await asks("2027-07-08T23:00:00Z", london, born + look, "2027-07-09");
    }
    // And those days look right: a full grid with the ring last, then an empty one with the ring first.
    assert.equal(dots(QUOTE, "2026-12-31", YEAR).at, 364);
    assert.deepEqual(dots(QUOTE, "2027-01-01", YEAR), { past: 0, ring: 1, future: 364, other: 0, at: 0 });
    assert.equal(birthday("1994-07-09", "2027-07-08").at, 364);
    assert.deepEqual(birthday("1994-07-09", "2027-07-09"), { past: 0, ring: 1, future: 365, other: 0, at: 0 });
  })();
});

test("the home page loads nothing from other sites", () => {
  const read = (name) => readFileSync(new URL(`../public/${name}`, import.meta.url), "utf8");
  const page = read("index.html");
  const loaded = [...page.matchAll(/<(?:link|script|img)\b[^>]*?(?:href|src)="([^"]+)"/g)].map(([, address]) => address);
  loaded.push(...[...read("style.css").matchAll(/url\("([^"]+)"\)/g)].map(([, address]) => address));
  assert.ok(loaded.length > 5);
  for (const address of loaded.filter((address) => !address.includes("/photo-"))) read(address.slice(1));
  assert.deepEqual(JSON.parse(read("_routes.json")).include, ["/sleep.bmp"]); // the rest never starts the service
});

test("daily quotes change each day and fit the font", () => {
  const seen = new Set();
  for (let i = 1; i <= QUOTES.length; i++) {
    seen.add(Buffer.from(calendar(settings("quote=daily&days=off&percent=off&mode=life&birthday=2026-01-01"), { year: 2026, month: 3, day: i })).toString("latin1"));
  }
  assert.ok(seen.size >= QUOTES.length);
  for (const quote of QUOTES) for (const letter of quote) assert.ok(SERIF.glyphs[letter], `${quote}: ${letter}`);
});

test("only GET /sleep.bmp answers, and nothing may be cached", async () => {
  const get = (path, options) => service.fetch(new Request(`https://calendar.example${path}`, options));
  const image = get("/sleep.bmp?mode=year");
  assert.equal(image.status, 200);
  assert.equal(image.headers.get("Content-Type"), "image/bmp");
  assert.equal(image.headers.get("Cache-Control"), "no-store");
  assert.equal(image.headers.get("Access-Control-Allow-Origin"), "*"); // the settings page reads it
  assert.equal(get("/").status, 404);
  assert.equal(get("/sleep.bmp", { method: "POST" }).status, 405);
});

test("the plugin meets Plugin Hub's rules", () => {
  const folder = new URL("../../dot-calendar.crosspoint-plugin/", import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", folder), "utf8"));
  const device = JSON.parse(readFileSync(new URL("device.json", folder), "utf8"));
  assert.equal(manifest.name, "dot-calendar"); // the folder's name without its ending
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(device.version, manifest.version);
  assert.deepEqual([...manifest.files].sort(), readdirSync(folder).sort());
  assert.equal(device.events["sleep.enter"].download.dest, "/sleep.bmp");
});
