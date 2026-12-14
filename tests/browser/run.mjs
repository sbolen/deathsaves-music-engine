#!/usr/bin/env node
/* Cross-browser smoke test for the mini player and same-document navigation.
 *
 *   node run.mjs                          # Chromium + WebKit + Firefox (Playwright)
 *   node run.mjs --engines=safari         # real Safari (safaridriver)
 *   node run.mjs --engines=chromium,webkit,firefox,safari --restart-safari
 *
 * Serves a built dist/ on a loopback port and drives the real flows: start a
 * scene from a click, leave the landing, confirm the audio element and its
 * Web Audio graph survive the page change, and check the meter, fader, and
 * persistence. Exits non-zero on any failure.
 */

import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "./lib/server.mjs";
import { runPlaywrightEngine } from "./run-playwright.mjs";
import { runSafariEngine } from "./run-safari.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const match = args.find((arg) => arg.startsWith(`--${name}=`));
  return match ? match.slice(name.length + 3) : fallback;
};

const engines = option("engines", "chromium,webkit,firefox").split(",").filter(Boolean);
const dist = resolve(option("dist", resolve(repo, "dist")));
const external = option("url", null);
const restartSafari = flag("restart-safari") || process.env.RESTART_SAFARI === "1";
const unknown = engines.filter((engine) => !["chromium", "webkit", "firefox", "safari"].includes(engine));
if (unknown.length) {
  console.error(`unknown engine(s): ${unknown.join(", ")}`);
  process.exit(2);
}
if (!external && !existsSync(resolve(dist, "index.html"))) {
  console.error(`no build at ${dist}\nrun \`make dist\` first (the pages are assembled from site/)`);
  process.exit(2);
}

const server = external ? null : await startServer(dist);
if (server) {
  console.log(`serving ${dist}\n         on ${server.url}\n`);
} else {
  console.log(`testing ${external}\n`);
}
const baseUrl = external || server.url;

const reports = [];
for (const engine of engines) {
  if (engine === "safari") {
    reports.push(await runSafariEngine(baseUrl, { restartSafari }));
  } else {
    reports.push(await runPlaywrightEngine(baseUrl, engine));
  }
  console.log("");
}

if (server) await server.close();

const rows = reports.flatMap((report) => report.rows);
const passed = rows.filter((row) => row.ok).length;
const failed = rows.length - passed;
console.log(`${passed}/${rows.length} checks passed across ${engines.join(", ")}`);
if (failed) {
  console.error(`\n${failed} failed:`);
  for (const report of reports) {
    for (const row of report.failures) console.error(`  [${report.engine}] ${row.name} — ${row.detail}`);
  }
}
process.exitCode = failed ? 1 : 0;
