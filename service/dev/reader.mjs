// A pretend reader for trying the settings page: npm run dev, then open the address it shows.
// It uses CrossPoint's own Plugins page, script and styles, downloaded once into dev/.cache.
// Files the page saves go to dev/.card. DEVICE=X3 pretends to be an X3.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import service from "../src/index.js";

const PORT = Number(process.env.PORT ?? 8799);
const SELF = `http://localhost:${PORT}`;
const PLUGIN = new URL("../../dot-calendar.crosspoint-plugin/", import.meta.url);
const CARD = new URL(".card/", import.meta.url);
const CACHE = new URL(".cache/", import.meta.url);
const FIRMWARE = "https://raw.githubusercontent.com/crosspoint-reader/crosspoint-reader/develop/src/network/html/";
await mkdir(CARD, { recursive: true });
await mkdir(CACHE, { recursive: true });

async function firmwareFile(path) {
  const copy = new URL(path.split("/").pop(), CACHE);
  try {
    return await readFile(copy, "utf8");
  } catch {
    const response = await fetch(FIRMWARE + path);
    if (!response.ok) throw new Error(`Couldn't download ${path}`);
    const text = await response.text();
    await writeFile(copy, text);
    return text;
  }
}

/** CrossPoint's Plugins page with its shared header and footer filled in, as the firmware build does. */
async function pluginsPage() {
  let page = await firmwareFile("PluginsPage.html");
  for (const [mark, part] of page.matchAll(/<!--#include file="(.+?)" -->/g)) page = page.replace(mark, await firmwareFile(part));
  return new Response(page, { headers: { "Content-Type": "text/html", "Set-Cookie": "cpPlugins=1" } });
}

const json = (value) => Response.json(value);
const routes = {
  "GET /": pluginsPage,
  "GET /assets/web.css": async () =>
    new Response(await firmwareFile("assets/web.css"), { headers: { "Content-Type": "text/css" } }),
  "GET /assets/crosspoint-icon.svg": async () =>
    new Response(await firmwareFile("assets/crosspoint-icon.svg"), { headers: { "Content-Type": "image/svg+xml" } }),
  "GET /js/plugin-host.js": async () =>
    new Response(await firmwareFile("js/plugin-host.js"), { headers: { "Content-Type": "text/javascript" } }),
  "GET /sleep.bmp": (request) => service.fetch(request),
  "GET /api/plugins": () => json([{ name: "dot-calendar", dir: "/plugins/dot-calendar", title: "Dot Calendar" }]),
  "GET /api/status": () => json({ device: process.env.DEVICE ?? "X4" }),
  "GET /plugin": async (_request, url) => {
    const name = url.searchParams.get("file");
    if (name === "config.json") return new Response(await readFile(new URL(name, CARD)));
    if (!["plugin.js", "device.json"].includes(name)) return new Response("not found", { status: 404 });
    const text = await readFile(new URL(name, PLUGIN), "utf8");
    const type = name.endsWith(".js") ? "text/javascript" : "application/json";
    return new Response(text.replace(/https:\/\/[^/"]+(?=\/sleep\.bmp)/, SELF), { headers: { "Content-Type": type } });
  },
  "POST /api/plugin-fs": async (request, url) => {
    const path = url.searchParams.get("path");
    if (!["/plugins/dot-calendar/config.json", "/sleep.bmp"].includes(path)) return new Response("", { status: 400 });
    await writeFile(new URL(path.split("/").pop(), CARD), await (await request.formData()).get("file").bytes());
    return json({ ok: true });
  },
  "POST /api/settings": async (request) => {
    await writeFile(new URL("settings.json", CARD), await request.text());
    return new Response("Applied 1 setting(s)");
  },
};

createServer(async (incoming, outgoing) => {
  const url = new URL(incoming.url, SELF);
  let response;
  try {
    const body = incoming.method === "GET" ? undefined : Buffer.concat(await incoming.toArray());
    const request = new Request(url, { method: incoming.method, headers: incoming.headers, body });
    const route = routes[`${incoming.method} ${url.pathname}`];
    response = route ? await route(request, url) : new Response("not found", { status: 404 });
  } catch (error) {
    response = new Response("not found", { status: error.code === "ENOENT" ? 404 : 500 });
  }
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
}).listen(PORT, "127.0.0.1", () => console.log(`Settings page: ${SELF}`));
