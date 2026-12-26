# Dot Calendar

Inspired by [The Life Calendar](https://thelifecalendar.com).

A sleep screen for CrossPoint readers that shows your year, your birthday year or your life as dots. White dots are past, the ring is today, and grey dots are still to come. Light mode turns the colours around.

- **Year:** one dot per day. It works straight after install.
- **Birthday:** one dot per day, from your last birthday to your next one. For 29 February, that is 1 March in other years.
- **Life:** one dot per month, up to an age you choose.
- It updates each time the reader goes to sleep, not while it's asleep. After midnight, the new day appears the next time you use the reader and put it down.
- You can add a daily quote or your own, and show the time left, the percentage, both or neither.
- Year and Life can also show the time that goes to screens and sleep. See below.

## Install

You need a reader with CrossPoint 2.1.0 or later. It's made for the Xteink X3, X4, X4 Classic and X4 Pro, and tested on an X4 Pro.

1. On the reader, open Settings, then Connectivity, and turn on Plugins.
2. Go to Home, then Plugins. Open Plugin Hub and install Dot Calendar.
3. Start File Transfer and open the address it shows in your browser. Under Plugins, pick a calendar and press Save.

Without Plugin Hub, download the ZIP file from the [latest release](https://github.com/booyah-1902/dot-calendar/releases/latest), and copy its `dot-calendar` folder to `/plugins` on the SD card.

## Screen time and sleep

Two optional settings for **Year** and **Life**, both off at first. Turn one on and enter your hours a day. That share of the dots after today is then marked at the end of the calendar: screen time first, then sleep.

- With 4 hours of screens and 8 hours of sleep, half of the dots to come are taken: 12 of 24 hours.
- The time left counts only the grey dots that remain. The percentage counts everything else.
- Pick a kind of dot for each: half filled (vertical or horizontal), empty or grey. **Flip** turns a half-filled dot around.

## What is where

| Folder | What it is |
| --- | --- |
| `dot-calendar.crosspoint-plugin` | The reader plugin and its settings page |
| `service` | The image service. It draws the picture from the web address and stores nothing |
| `service/public` | The home page. Only `/sleep.bmp` starts the image service |

## Privacy

Your settings are sent to the image service in the web address, each time the reader goes to sleep. With **Birthday** and **Life** that includes your birthday, and with a custom quote it includes the quote. If you turn on **Screen time** or **Sleep**, it includes those hours and the kind of dot. The service doesn't log or store them, and tells browsers not to keep a copy. It runs on Cloudflare, which handles the request.

## Run your own service

You need a free Cloudflare account.

```bash
cd service
npm ci
npx wrangler login
npx wrangler pages project create YOUR-NAME --production-branch main --force
npm run deploy
```

Put `YOUR-NAME` in `service/wrangler.jsonc` first. It becomes `YOUR-NAME.pages.dev`. `--force` is needed only once, because Wrangler prefers Workers, whose address shows your account's name.

Then replace the address in `dot-calendar.crosspoint-plugin/device.json` with the one it prints. Keep everything from `/sleep.bmp` on.

## Develop

```bash
cd service
npm test          # no install needed
npm run dev       # the settings page on a pretend reader
npm run page      # the home page and the image service, on localhost:8788
npm run images    # makes the example pictures on the home page again
npm run glyphs    # only when the fonts or letters change; needs npm ci
```

The free plan allows 10 ms of processor time per image. The service prepares the letters and draws practice pictures while it starts, so that the first real one is fast enough too.

## Licence

MIT. The letters in `service/src/glyphs.js` come from two fonts under the SIL Open Font License. The home page uses Instrument Serif and Inter, under the same licence. See `service/THIRD_PARTY_NOTICES.md`.

Not affiliated with Xteink or CrossPoint.
