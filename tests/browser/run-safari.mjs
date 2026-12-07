/* Safari adapter, driven through safaridriver (WebDriver).
 *
 * This is the real Safari app, not a WebKit build, so it exercises Safari's
 * own autoplay policy and media stack. It needs a one-time system setting:
 *
 *     sudo safaridriver --enable
 *
 * or Safari > Settings > Advanced > "Show features for web developers", then
 * Develop > Allow Remote Automation. Safari must be quit and reopened once
 * after that; without the restart, sessions hang for 30 s and then report
 * "The session timed out while connecting to a Safari instance." Pass
 * --restart-safari to let this script do the quit-and-retry for you.
 */

import { spawn, execFile } from "node:child_process";
import { createServer } from "node:net";
import { instrumentSrc, probeSrc, setVolumeSrc } from "./lib/probe.mjs";
import { runFlow } from "./lib/flow.mjs";
import { createReport } from "./lib/report.mjs";

const ELEMENT_KEY = "element-6066-11e4-a52e-4f735466cecf";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class SafariSetupError extends Error {}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function waitForDriver(port, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/status`);
      if (res.ok) return;
    } catch {
      /* not listening yet */
    }
    await sleep(200);
  }
  throw new SafariSetupError("safaridriver did not start listening (is another instance running?)");
}

function quitSafari() {
  return new Promise((resolve) => {
    execFile("osascript", ["-e", 'tell application "Safari" to quit'], () => resolve());
  });
}

async function createSession(port) {
  const res = await fetch(`http://127.0.0.1:${port}/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      capabilities: { alwaysMatch: { browserName: "safari", "safari:automaticInspection": false } },
    }),
  });
  const payload = await res.json().catch(() => ({}));
  const value = payload.value || {};
  if (value.error) {
    if (/Allow remote automation/i.test(value.message)) {
      throw new SafariSetupError(
        "Safari remote automation is off. Run `sudo safaridriver --enable`, or enable\n" +
        "Safari > Settings > Advanced > Show features for web developers, then\n" +
        "Develop > Allow Remote Automation. Quit and reopen Safari afterwards."
      );
    }
    if (/timed out while connecting/i.test(value.message)) {
      throw new SafariSetupError(
        "Safari accepted the connection but never opened an automation session. Quit\n" +
        "Safari and run again, or pass --restart-safari to have this script do it."
      );
    }
    throw new SafariSetupError(value.message);
  }
  return value.sessionId;
}

function webdriver(port, sessionId) {
  const base = `http://127.0.0.1:${port}/session/${sessionId}`;
  return async function call(method, path, body) {
    const res = await fetch(base + path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = await res.json().catch(() => ({}));
    if (payload.value && payload.value.error) {
      throw new Error(`${payload.value.error}: ${payload.value.message}`);
    }
    return payload.value;
  };
}

export async function runSafariEngine(baseUrl, { restartSafari = false } = {}) {
  const report = createReport("safari");
  const port = await freePort();

  const driver = spawn("safaridriver", ["--diagnose", "-p", String(port)], {
    stdio: ["ignore", "ignore", "pipe"],
  });
  let driverLog = "";
  driver.stderr.on("data", (chunk) => {
    driverLog += chunk.toString();
  });

  const stopDriver = () => {
    if (!driver.killed) driver.kill("SIGTERM");
  };

  let sessionId = null;
  try {
    await waitForDriver(port);
    try {
      sessionId = await createSession(port);
    } catch (error) {
      if (!restartSafari || !/timed out while connecting/i.test(error.message)) throw error;
      console.log("safari: session timed out, quitting Safari once and retrying");
      await quitSafari();
      await sleep(3000);
      sessionId = await createSession(port);
    }

    const wd = webdriver(port, sessionId);
    const js = (script, args = []) => wd("POST", "/execute/sync", { script, args });
    const find = async (selector) => (await wd("POST", "/element", { using: "css selector", value: selector }))[ELEMENT_KEY];

    const click = async (selector) => {
      // Safari's scroll-into-view on click is unreliable on these long pages,
      // so place the target first, then let WebDriver deliver a real click.
      await js(
        `const el = document.querySelector(arguments[0]);
         if (el) el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
         return true;`,
        [selector]
      );
      await sleep(350);
      await wd("POST", `/element/${await find(selector)}/click`, {});
    };

    await runFlow({
      baseUrl,
      report,
      adapter: {
        resize: (width, height) => wd("POST", "/window/rect", { width, height, x: 40, y: 40 }),
        navigate: (url) => wd("POST", "/url", { url }),
        click,
        type: async (selector, text) => {
          await wd("POST", `/element/${await find(selector)}/value`, { text });
        },
        back: () => wd("POST", "/back", {}),
        refresh: () => wd("POST", "/refresh", {}),
        instrument: () => js(instrumentSrc),
        probe: () => js(probeSrc),
        setVolume: (level) => js(setVolumeSrc, [level]),
      },
    });
  } catch (error) {
    if (error instanceof SafariSetupError) {
      console.error(`\nsafari: ${error.message}`);
      if (driverLog.trim()) console.error(driverLog.trim().split("\n").slice(-5).join("\n"));
      report.check("safari automation available", false, error.message.split("\n")[0]);
    } else {
      report.check("safari run", false, error.message.split("\n")[0]);
    }
  } finally {
    if (sessionId) {
      await fetch(`http://127.0.0.1:${port}/session/${sessionId}`, { method: "DELETE" }).catch(() => {});
    }
    stopDriver();
  }

  return report;
}
