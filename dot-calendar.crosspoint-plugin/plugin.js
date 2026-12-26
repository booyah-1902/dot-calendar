// The settings page of Dot Calendar, shown at crosspoint.local under Plugins.
CrossPoint.registerPlugin(async (container, api) => {
  const SIZES = ["480x800", "528x792"];
  const SLEEP_SCREEN_CUSTOM = 2; // CrossPoint's number for Sleep Screen > Custom
  const TYPING_PAUSE = 250; // so the preview isn't drawn again for every letter

  // Hours that take dots away. They never share a kind of dot.
  const HOURS = {
    screens: { label: "Screen time", hours: 4, dots: "vertical" },
    sleep: { label: "Sleep", hours: 8, dots: "horizontal" },
  };
  const NAMES = Object.keys(HOURS);
  const outline = (rest = "") => `<circle cx="10" cy="10" r="7.2" fill="none" stroke="currentColor" stroke-width="1.6"${rest}/>`;
  const DOTS = {
    vertical: `${outline()}<path d="M10 2a8 8 0 0 0 0 16z" fill="currentColor"/>`,
    horizontal: `${outline()}<path d="M2 10a8 8 0 0 0 16 0z" fill="currentColor"/>`,
    empty: outline(` opacity="0.7"`),
    grey: `<circle cx="10" cy="10" r="8" fill="currentColor" opacity="0.55"/>`,
  };

  /** The switch for screen time or sleep, with its hours, its four kinds of dots and Flip. */
  const hoursItem = (name, { label, hours, dots }) => `
    <div class="dc-item" data-for="hours">
      <label class="dc-row">${label} <input class="dc-switch" type="checkbox" role="switch" name="${name}"></label>
      <div class="dc-more" data-for="${name}">
        <label class="dc-row dc-low">Hours a day
          <span class="dc-side"><input type="number" name="${name}hours" min="0.5" max="24" step="0.5" value="${hours}"></span>
        </label>
        <div class="dc-choice" role="radiogroup" aria-label="${label} dots">
          ${Object.entries(DOTS).map(([kind, icon]) => {
            const title = kind[0].toUpperCase() + kind.slice(1);
            return `<label title="${title}"><input type="radio" name="${name}dots" value="${kind}" aria-label="${title}"${kind === dots ? " checked" : ""}><span><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">${icon}</svg></span></label>`;
          }).join("")}
        </div>
        <label class="dc-row dc-low" data-for="${name}flip">Flip <input class="dc-check" type="checkbox" name="${name}flip"></label>
      </div>
    </div>`;

  // The first five names are CrossPoint's own. Giving them greys here keeps its green out of this card only.
  container.innerHTML = `
    <style>
      .dc {
        --accent-color: var(--dc-ink); --button-bg: var(--dc-ink); --control-border: var(--dc-edge);
        --font-color: var(--dc-ink); --shadow-sm: 0 0 #0000;
        --dc-ink: #000; --dc-paper: #fff; --dc-edge: #8a8a8a; --dc-line: #e4e4e4; --dc-fill: #efefef;
        display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 48px; align-items: start; color: var(--dc-ink);
      }
      @media (prefers-color-scheme: dark) {
        .dc { --dc-ink: #fff; --dc-paper: #000; --dc-edge: #a0a0a0; --dc-line: #4d4d4d; --dc-fill: #474747; }
      }
      .dc *, .dc *::before { box-sizing: border-box; }
      .dc [hidden] { display: none; }
      .dc-preview {
        display: block; aspect-ratio: 480 / 800; max-height: 800px; border-radius: 4px; background: #000; box-shadow: 0 0 0 1px var(--dc-line);
        height: max(480px, min(100vh - 232px, (100vw - 460px) * 1.5));
      }
      .dc-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 60px; white-space: nowrap; }
      .dc label.dc-row { cursor: pointer; }
      .dc-item { border-bottom: 1px solid var(--dc-line); }
      .dc-more { display: grid; gap: 12px; padding-bottom: 16px; }
      .dc-low { min-height: 44px; }
      .dc-side { flex: 0 1 152px; min-width: 0; }
      .dc-side > * { width: 100%; margin: 0; }

      .dc-choice { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; padding: 3px; border-radius: 10px; background: var(--dc-fill); }
      .dc form > .dc-choice { margin-bottom: 12px; }
      .dc-choice label { position: relative; cursor: pointer; }
      .dc-choice input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
      .dc-choice span { display: grid; place-items: center; min-height: 42px; border-radius: 7px; font-weight: 500; }
      .dc-flipped svg { transform: rotate(180deg); }
      .dc-choice input:checked + span { background: var(--dc-ink); color: var(--dc-paper); }
      .dc-choice input:focus-visible + span { outline: 3px solid var(--dc-ink); outline-offset: 5px; }

      .dc-check, .dc-switch { appearance: none; -webkit-appearance: none; flex: none; position: relative; margin: 0; cursor: pointer; }
      .dc-check { width: 24px; height: 24px; border: 1.5px solid var(--dc-edge); border-radius: 6px; }
      .dc-check:checked { background: var(--dc-ink); border-color: var(--dc-ink); }
      .dc-check:checked::before {
        content: ""; position: absolute; left: 7px; top: 2.5px; width: 7px; height: 12px;
        border: solid var(--dc-paper); border-width: 0 2px 2px 0; transform: rotate(45deg);
      }
      .dc-switch { width: 46px; height: 28px; border: 1.5px solid var(--dc-edge); border-radius: 14px; }
      .dc-switch::before {
        content: ""; position: absolute; left: 3.5px; top: 3.5px; width: 18px; height: 18px;
        border-radius: 50%; background: var(--dc-edge); transition: transform 0.15s;
      }
      .dc-switch:checked { background: var(--dc-ink); border-color: var(--dc-ink); }
      .dc-switch:checked::before { background: var(--dc-paper); transform: translateX(18px); }

      .dc-save {
        width: 100%; min-height: 50px; margin-top: 24px; border: 0; border-radius: 10px;
        background: var(--dc-ink); color: var(--dc-paper); font-size: 16px; font-weight: 600;
      }
      .dc-status { margin: 12px 0 0; color: var(--danger-color); }
      .dc-status:empty { margin: 0; }
      .dc-status.dc-unseen { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); }

      @media (max-width: 799px) {
        .dc { grid-template-columns: minmax(0, 400px); justify-content: center; gap: 28px; }
        .dc-preview { width: min(62vw, 280px); height: auto; margin: 0 auto; }
      }
      @media (prefers-reduced-motion: reduce) { .dc-switch::before { transition: none; } }
      @media (forced-colors: active) {
        .dc-check, .dc-switch { appearance: auto; -webkit-appearance: auto; }
        .dc-check::before, .dc-switch::before { display: none; }
        .dc-choice input:checked + span { outline: 2px solid; outline-offset: -2px; }
      }
    </style>
    <section class="dc" aria-label="Dot Calendar">
      <canvas class="dc-preview" role="img" aria-label="Preview of your sleep screen"></canvas>
      <form novalidate autocomplete="off">
        <div class="dc-choice" role="radiogroup" aria-label="Calendar">
          <label><input type="radio" name="mode" value="year" checked><span>Year</span></label>
          <label><input type="radio" name="mode" value="birthday"><span>Birthday</span></label>
          <label><input type="radio" name="mode" value="life"><span>Life</span></label>
        </div>
        <label class="dc-row dc-item" data-for="birthday">Birthday
          <span class="dc-side"><input type="date" name="birthday" min="1900-01-01"></span>
        </label>
        <label class="dc-row dc-item" data-for="life">Up to age
          <span class="dc-side"><input type="number" name="age" min="1" max="120" value="75"></span>
        </label>
        <label class="dc-row dc-item">Light mode <input class="dc-switch" type="checkbox" role="switch" name="light"></label>
        <div class="dc-item">
          <label class="dc-row">Quote <input class="dc-switch" type="checkbox" role="switch" name="quote"></label>
          <div class="dc-more" data-for="quote">
            <div class="dc-choice" role="radiogroup" aria-label="Which quote">
              <label><input type="radio" name="source" value="daily" checked><span>Daily</span></label>
              <label><input type="radio" name="source" value="custom"><span>Custom</span></label>
            </div>
            <input type="text" name="text" maxlength="40" placeholder="Your quote" aria-label="Your quote" data-for="custom">
          </div>
        </div>
        <label class="dc-row dc-item">Days left <input class="dc-check" type="checkbox" name="days" checked></label>
        <label class="dc-row dc-item">Percentage <input class="dc-check" type="checkbox" name="percent" checked></label>
        ${NAMES.map((name) => hoursItem(name, HOURS[name])).join("")}
        <label class="dc-row">Screen size
          <span class="dc-side"><select name="size">
            ${SIZES.map((size) => `<option value="${size}">${size.replace("x", " × ")}</option>`).join("")}
          </select></span>
        </label>
        <button class="dc-save" type="submit">Save</button>
        <p class="dc-status" role="status"></p>
      </form>
    </section>`;

  const find = (selector) => container.querySelector(selector);
  const form = find("form");
  const fields = form.elements;
  const canvas = find("canvas");
  const button = find("button");
  const status = find("[role=status]");
  form.inert = true; // until the saved settings are in, or an early Save would replace them

  const isLife = () => fields.mode.value === "life";
  const needsBirthday = () => fields.mode.value !== "year";
  const isCustom = () => fields.quote.checked && fields.source.value === "custom";
  const takes = (name) => fields.mode.value !== "birthday" && fields[name].checked;
  const canFlip = (name) => ["vertical", "horizontal"].includes(fields[`${name}dots`].value);
  const dotsOf = (name) => fields[`${name}dots`].value + (canFlip(name) && fields[`${name}flip`].checked ? "-flipped" : "");

  /** Shows the progress of saving on the button. The status repeats it for screen readers only. */
  function progress(label) {
    button.textContent = label;
    status.classList.add("dc-unseen");
    status.textContent = label === "Save" ? "" : label;
  }

  function fail(text, field) {
    progress("Save");
    status.classList.remove("dc-unseen");
    status.textContent = text;
    if (!field) return;
    field.setAttribute("aria-invalid", "true");
    field.focus();
  }

  /** The saved values. They go into the address as they are, so they are encoded here. */
  function settings() {
    const values = {
      mode: fields.mode.value,
      birthday: needsBirthday() ? fields.birthday.value : "",
      age: needsBirthday() ? fields.age.value : "",
      quote: fields.quote.checked ? fields.source.value : "off",
      text: isCustom() ? fields.text.value.trim() : "",
      days: fields.days.checked ? "on" : "off",
      percent: fields.percent.checked ? "on" : "off",
      light: fields.light.checked ? "on" : "off",
      screens: takes("screens") ? fields.screenshours.value : "",
      screendots: takes("screens") ? dotsOf("screens") : "",
      sleep: takes("sleep") ? fields.sleephours.value : "",
      sleepdots: takes("sleep") ? dotsOf("sleep") : "",
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "",
      size: fields.size.value,
    };
    return Object.fromEntries(Object.entries(values).map(([name, value]) => [name, encodeURIComponent(value)]));
  }

  /** What still has to be filled in or changed, with its field, or null. */
  function problem() {
    if (needsBirthday()) {
      const age = Number(fields.age.value);
      if (!fields.birthday.value) return ["Enter your birthday.", fields.birthday];
      const [year, month, day] = fields.birthday.value.split("-").map(Number);
      if (year < 1900 || new Date(year, month - 1, day) > new Date()) return ["Check your birthday.", fields.birthday];
      if (isLife() && (!Number.isInteger(age) || age < 1 || age > 120)) return ["Enter an age from 1 to 120.", fields.age];
      if (isLife() && new Date(year + age, month - 1, day) <= new Date()) return ["Choose an age you haven't reached yet.", fields.age];
    }
    const hours = NAMES.filter(takes).map((name) => fields[`${name}hours`]);
    const wrong = hours.find(({ value }) => !(value >= 0.5 && value <= 24 && Number.isInteger(value * 2)));
    if (wrong) return ["Enter 0.5 to 24 hours, in half hours.", wrong];
    if (hours.reduce((sum, { value }) => sum + Number(value), 0) > 24) return ["That's more than 24 hours a day.", hours[0]];
    if (isCustom()) {
      const text = fields.text.value.trim();
      if (!text) return ["Write your quote, or turn it off.", fields.text];
      if (/[^ -~\u00a0-\u00ac\u00ae-\u0148\u014a-\u017e\u0218-\u021b\u2013\u2014\u2018-\u201a\u201c-\u201e\u2026]/u.test(text)) {
        return ["The quote can only use Latin letters, numbers and common punctuation.", fields.text];
      }
    }
    return null;
  }

  // device.json holds the service's address, so it is written in one place only.
  const file = async (name) => {
    const response = await fetch(api.pluginFile(name));
    return response.ok ? response.json() : null;
  };
  const template = (await file("device.json")).events["sleep.enter"].download.url;
  const address = (values) => template.replace(/\{cfg\.(\w+)\}/g, (_, name) => values[name]);

  function showFields() {
    const show = { birthday: needsBirthday(), life: isLife(), quote: fields.quote.checked, custom: isCustom(), hours: fields.mode.value !== "birthday" };
    for (const name of NAMES) {
      show[name] = fields[name].checked;
      show[`${name}flip`] = canFlip(name);
      find(`[data-for=${name}]`).classList.toggle("dc-flipped", fields[`${name}flip`].checked);
    }
    for (const element of container.querySelectorAll("[data-for]")) element.hidden = !show[element.dataset.for];
  }

  /** Gets the picture for an address from the service. */
  async function picture(url) {
    const day = new Date().toDateString();
    const response = await fetch(url);
    if (!response.ok) throw new Error("picture");
    return { url, day, bytes: new Uint8Array(await response.arrayBuffer()) };
  }

  /** Shows a 2-bit BMP. Not every browser can show one by itself. */
  function paint(bytes) {
    const view = new DataView(bytes.buffer);
    const [start, width, height] = [10, 18, 22].map((at) => view.getUint32(at, true));
    const image = new ImageData(width, height);
    const pixels = new Uint32Array(image.data.buffer);
    for (let y = 0; y < height; y++) {
      const row = start + ((height - 1 - y) * width) / 4; // BMP rows go from the bottom up
      for (let x = 0; x < width; x++) {
        const grey = (bytes[row + (x >> 2)] >> (6 - 2 * (x & 3))) & 3;
        pixels[y * width + x] = 0xff000000 | (grey * 0x555555);
      }
    }
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").putImageData(image, 0, 0);
    canvas.style.background = "none"; // or black shows at the round corners of a light picture
  }

  let shown = null; // the last picture that arrived. Save sends it to the reader.
  let asked = 0;
  async function preview() {
    const values = settings();
    // Without a birthday the service would draw a Year. A life or a year that starts today is all grey dots.
    if (needsBirthday() && !values.birthday) values.birthday = new Date().toLocaleDateString("sv"); // YYYY-MM-DD
    const [width, height] = fields.size.value.split("x");
    canvas.style.aspectRatio = `${width} / ${height}`;
    canvas.style.maxHeight = `${height}px`;
    const turn = ++asked;
    try {
      const next = await picture(address(values));
      if (turn !== asked) return; // something changed in the meantime
      shown = next;
      paint(shown.bytes);
    } catch {
      if (turn === asked && !saving) fail("The preview didn't load. Check that this device is online.");
    }
  }

  const chosen = Object.fromEntries(NAMES.map((name) => [name, HOURS[name].dots]));
  /** Gives screen time or sleep a kind of dot. If the other one has it, they swap. */
  function choose(name, dots) {
    const other = NAMES.find((one) => one !== name);
    if (chosen[other] === dots) chosen[other] = fields[`${other}dots`].value = chosen[name];
    chosen[name] = fields[`${name}dots`].value = dots;
  }

  let saving = false;
  let changes = 0;
  let typing;
  form.addEventListener("input", ({ target }) => {
    changes++;
    const name = NAMES.find((one) => target.name === `${one}dots`);
    if (name) choose(name, target.value);
    if (!saving) progress("Save");
    for (const field of form.querySelectorAll("[aria-invalid]")) field.removeAttribute("aria-invalid");
    showFields();
    clearTimeout(typing);
    typing = setTimeout(preview, ["text", "number", "date"].includes(target.type) ? TYPING_PAUSE : 0);
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (saving) return;
    const wrong = problem();
    if (wrong) return fail(...wrong);
    saving = true;
    progress("Saving...");
    const before = changes;
    const error = await save(settings());
    saving = false;
    if (error) fail(error);
    else progress(changes === before ? "Saved" : "Save");
  });

  /** Saves everything and returns what went wrong, or an empty text. */
  async function save(values) {
    try {
      await api.writeFile(`${api.dir}/config.json`, btoa(JSON.stringify(values)));
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sleepScreen: SLEEP_SCREEN_CUSTOM }),
      });
      if (!response.ok) throw new Error("settings");
    } catch {
      return "Couldn't save. Check that the reader is still connected, then try again.";
    }
    try {
      // Sending the picture from here is much faster than letting the reader download it.
      const url = address(values);
      const fresh = shown?.url === url && shown.day === new Date().toDateString();
      const { bytes } = fresh ? shown : await picture(url);
      await api.writeFile("/sleep.bmp", btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")));
    } catch {
      return "Saved, but the picture couldn't be updated. The reader tries again each time it goes to sleep.";
    }
    return "";
  }

  const [saved, reader] = await Promise.all([
    file("config.json").catch(() => null),
    fetch("/api/status").then((response) => response.json()),
  ]);
  fields.size.value = reader.device === "X3" ? SIZES[1] : SIZES[0];
  if (saved) {
    const value = (name) => decodeURIComponent(saved[name] || "");
    const quote = value("quote");
    fields.mode.value = value("mode") || "year";
    fields.birthday.value = value("birthday");
    fields.age.value = value("age") || "75";
    fields.quote.checked = quote === "daily" || quote === "custom";
    if (fields.quote.checked) fields.source.value = quote;
    fields.text.value = value("text");
    fields.light.checked = value("light") === "on";
    fields.days.checked = value("days") !== "off";
    fields.percent.checked = value("percent") !== "off";
    for (const [name, dots] of [["screens", value("screendots")], ["sleep", value("sleepdots")]]) {
      fields[name].checked = value(name) !== "";
      if (value(name)) fields[`${name}hours`].value = value(name);
      const [kind, flipped] = dots.split("-");
      if (kind in DOTS) choose(name, kind);
      fields[`${name}flip`].checked = Boolean(flipped);
    }
    if (SIZES.includes(value("size"))) fields.size.value = value("size");
  }
  form.inert = false;
  showFields();
  preview();
});
