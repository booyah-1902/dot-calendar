import { draw, toBmp } from "./draw.js";
import { QUOTES } from "./quotes.js";

const DAY = 86_400_000;

export default {
  /** Answers GET /sleep.bmp. It keeps nothing and logs nothing. */
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== "/sleep.bmp") return new Response("Not found\n", { status: 404 });
    if (request.method !== "GET") return new Response("Only GET\n", { status: 405, headers: { Allow: "GET" } });
    const settings = readSettings(url.searchParams);
    const day = today(settings.zone, request.cf?.timezone);
    return new Response(calendar(settings, day), {
      // The address can hold a birthday, so nobody may keep a copy.
      // The settings page is on the reader's own address, and needs to read the picture to save it.
      headers: { "Content-Type": "image/bmp", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" },
    });
  },
};

/** Reads the settings from the address. Anything missing or wrong becomes the default. */
export function readSettings(query) {
  const get = (name) => {
    const value = query.get(name) ?? "";
    return value.startsWith("{cfg.") ? "" : value; // the reader has no saved settings yet
  };
  const mode = get("mode");
  const quote = get("quote");
  const age = Number(get("age"));
  return {
    mode: mode === "birthday" || mode === "life" ? mode : "year",
    birthday: readDate(get("birthday")),
    age: Number.isInteger(age) && age >= 1 && age <= 120 ? age : 75,
    quote: quote === "daily" || quote === "custom" ? quote : "off",
    text: [...get("text").trim()].slice(0, 40).join(""),
    days: get("days") !== "off",
    percent: get("percent") !== "off",
    light: get("light") === "on",
    screens: { hours: readHours(get("screens")), dots: readDots(get("screendots")) ?? "vertical" },
    sleep: { hours: readHours(get("sleep")), dots: readDots(get("sleepdots")) ?? "horizontal" },
    zone: get("zone"),
    width: get("size") === "528x792" ? 528 : 480,
    height: get("size") === "528x792" ? 792 : 800,
  };
}

/** Hours a day, or 0 when they are missing or wrong. 0 changes nothing in the picture. */
function readHours(text) {
  const hours = /^\d{1,2}(\.\d+)?$/.test(text) ? Number(text) : 0;
  return hours <= 24 ? hours : 0;
}

const readDots = (text) => /^((vertical|horizontal)(-flipped)?|empty|grey)$/.exec(text)?.[0];

function readDate(text) {
  const [, year, month, day] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text)?.map(Number) ?? [];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 ? { year, month, day } : null;
}

/** The date in the first time zone that exists. The second is Cloudflare's guess from the connection. */
export function today(zone, guess, now = Date.now()) {
  for (const timeZone of [zone, guess, "UTC"]) {
    if (!timeZone) continue;
    try {
      const format = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" });
      const [month, day, year] = format.format(now).split("/").map(Number);
      return { year, month, day };
    } catch {
      // Not a time zone. Try the next one.
    }
  }
}

/** The finished image for one day. */
export function calendar(settings, day) {
  const { width, height } = settings;
  const { mode, runs, left, percent } = countDots(settings, day);
  const columns = mode === "life" ? 24 : width === 528 ? 16 : 15;
  const number = Date.UTC(day.year, day.month - 1, day.day) / DAY;
  const quote = { off: "", daily: QUOTES[number % QUOTES.length], custom: settings.text }[settings.quote];
  const text = { left: settings.days ? left : "", percent: settings.percent ? percent : "" };
  return toBmp(draw({ width, height, gap: 0.34, columns, runs, quote, ...text }), width, height, settings.light);
}

/** The dots of one day in order, as [kind, number of dots], and the text below them. Without a birthday it's a year. */
export function countDots(settings, day) {
  const { age, birthday } = settings;
  const mode = birthday ? settings.mode : "year";
  const count =
    mode === "life" ? lifeCount(birthday, age, day) : mode === "birthday" ? birthdayCount(birthday, day) : yearCount(day);
  const { total, current } = count;
  const plain = { mode, ...count, runs: [["past", current], ["ring", 1], ["future", total - current - 1]] };
  return mode === "birthday" ? plain : { ...plain, ...takeHours(count, settings, mode) };
}

/**
 * Turns the last dots into screen time and then sleep, each its share of the dots after today.
 * The time left is then only what remains, and the percentage counts everything else.
 */
function takeHours({ total, current }, { screens, sleep }, mode) {
  const after = total - current - 1;
  const onScreens = Math.round((after * screens.hours) / 24);
  const asleep = Math.min(after - onScreens, Math.round((after * sleep.hours) / 24));
  if (!onScreens && !asleep) return {};
  const free = after - onScreens - asleep;
  const years = Math.ceil(free / 12);
  return {
    runs: [["past", current], ["ring", 1], ["future", free], [screens.dots, onScreens], [sleep.dots, asleep]],
    left: mode === "life" ? `${years} ${years === 1 ? "year" : "years"} left` : `${free}d left`,
    percent: `${Math.floor(((total - free) * 100) / total)}%`,
  };
}

function yearCount({ year, month, day }) {
  const start = Date.UTC(year, 0, 1);
  const total = (Date.UTC(year + 1, 0, 1) - start) / DAY;
  const current = (Date.UTC(year, month - 1, day) - start) / DAY;
  return {
    total,
    current,
    left: `${total - current - 1}d left`,
    percent: `${Math.floor(((current + 1) * 100) / total)}%`,
  };
}

/**
 * One dot per day from the last birthday to the day before the next one. The birthday itself is the first dot.
 * Without a 29 February, Date.UTC gives 1 March, so that is the birthday in those years.
 */
export function birthdayCount(birthday, { year, month, day }) {
  const birthdayIn = (year) => Date.UTC(year, birthday.month - 1, birthday.day) / DAY;
  const now = Date.UTC(year, month - 1, day) / DAY;
  const last = birthdayIn(year) <= now ? year : year - 1;
  const total = birthdayIn(last + 1) - birthdayIn(last);
  const current = now - birthdayIn(last);
  return {
    total,
    current,
    left: `${total - current}d left`,
    percent: `${Math.floor((current * 100) / total)}%`,
  };
}

/** One dot per month since the birthday. After the last month, the last dot stays the ring and the text says 100%. */
function lifeCount(birthday, age, { year, month, day }) {
  const total = age * 12;
  const months = (year - birthday.year) * 12 + month - birthday.month - (day < birthday.day ? 1 : 0);
  const lived = Math.max(0, Math.min(months, total));
  const years = age - Math.floor(lived / 12);
  return {
    total,
    current: Math.min(lived, total - 1),
    left: `${years} ${years === 1 ? "year" : "years"} left`,
    percent: `${Math.floor((lived * 100) / total)}%`,
  };
}

// Practice while the service starts, with every kind of picture. A reader asks once a day, so it nearly always
// meets a service that has just started, and Cloudflare's free plan allows 10 ms per request. Starting may take
// a full second, but the service is refused above that: 500 pictures were too many.
for (let i = 0; i < 120; i++) {
  const mode = ["year", "birthday", "life"][i % 3];
  const size = i % 2 ? "528x792" : "480x800";
  const quote = i % 4 < 2 ? "daily" : "off";
  const dots = ["vertical", "horizontal", "empty", "grey"][i % 4];
  const hours = i % 5 ? "" : `&screens=4&screendots=${dots}&sleep=8&sleepdots=horizontal-flipped`;
  const practice = readSettings(new URLSearchParams(`mode=${mode}&birthday=1990-01-23&size=${size}&quote=${quote}&light=on${hours}`));
  calendar(practice, today("Europe/London", "", i * DAY));
}
