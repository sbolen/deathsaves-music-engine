/* Playwright adapter for Chromium, WebKit and Firefox.
 *
 * Both are driven headless. Firefox is launched with its autoplay blocking
 * left on, which is the realistic default and the setting that matters here:
 * the player must earn its AudioContext from a real click.
 */

import { chromium, webkit, firefox } from "playwright";
import { instrumentFn, probeFn, setVolumeFn } from "./lib/probe.mjs";
import { runFlow } from "./lib/flow.mjs";
import { createReport } from "./lib/report.mjs";

const ENGINES = {
  chromium: {
    launcher: chromium,
    options: { headless: true },
  },
  webkit: {
    launcher: webkit,
    options: { headless: true },
  },
  firefox: {
    launcher: firefox,
    options: {
      headless: true,
      firefoxUserPrefs: {
        "media.autoplay.default": 1,
        "media.autoplay.blocking_policy": 2,
      },
    },
  },
};

export async function runPlaywrightEngine(baseUrl, engine) {
  const config = ENGINES[engine];
  if (!config) throw new Error(`unknown engine: ${engine}`);

  const report = createReport(engine);
  const browser = await config.launcher.launch(config.options);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();

  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });

  try {
    await runFlow({
      baseUrl,
      report,
      adapter: {
        errors,
        navigate: (url) => page.goto(url, { waitUntil: "load" }),
        click: (selector) => page.click(selector, { timeout: 15000 }),
        type: (selector, text) => page.fill(selector, text),
        back: () => page.goBack({ waitUntil: "load" }).catch(() => null),
        refresh: () => page.reload({ waitUntil: "load" }),
        resize: (width, height) => page.setViewportSize({ width, height }),
        instrument: () => page.evaluate(instrumentFn),
        probe: () => page.evaluate(probeFn),
        setVolume: (level) => page.evaluate(setVolumeFn, level),
      },
    });
  } finally {
    await browser.close();
  }

  return report;
}
