/* The checks themselves, engine-agnostic.
 *
 * An adapter supplies the handful of primitives (navigate, click, type, run
 * JavaScript) for a particular browser; everything asserted here is shared, so
 * Chromium-family, WebKit, Firefox and Safari are held to the same bar.
 */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* A page can be addressed as /toolkit.html locally and as /toolkit on
 * Cloudflare Pages, which redirects .html to the extensionless form. */
const isPage = (url, page) =>
  url === `/${page}.html` || url === `/${page}` || (page === "index" && url === "/");

export async function runFlow({ adapter, baseUrl, report }) {
  const hasConsole = Array.isArray(adapter.errors);
  const check = (name, ok, detail) => report.check(name, ok, detail);

  try {
    await adapter.resize?.(1280, 900);

    // ---- gesture, hand-off, same-document navigation
    await adapter.navigate(`${baseUrl}/index.html`);
    await sleep(1200);
    await adapter.instrument();
    const first = await adapter.probe();

    await adapter.click("#demo-play");
    await sleep(1800);
    const playing = await adapter.probe();
    check("demo starts on click", playing.demoPressed === "true", `aria-pressed=${playing.demoPressed}`);

    await adapter.click('header a[href="/toolkit.html"]');
    await sleep(2000);
    const nav = await adapter.probe();
    await sleep(1000);
    const navLater = await adapter.probe();

    check("soft nav keeps the document", nav.docId === first.docId, `${first.docId} -> ${nav.docId}`);
    check("soft nav changed page", isPage(nav.url, "toolkit"), nav.url);
    check("audio clock runs after nav",
      navLater.audioTime !== null && navLater.audioTime > nav.audioTime + 0.5,
      `${nav.audioTime?.toFixed(2)} -> ${navLater.audioTime?.toFixed(2)} (${navLater.timeLabel})`);
    check("mini player shows the scene", nav.miniVisible && nav.miniTitle === "Dungeon", nav.miniTitle);
    check("EQ tap built", nav.sources > 0, `sources=${nav.sources}`);
    check("AudioContext running", nav.ctxState === "running", String(nav.ctxState));
    check("analyser sees signal", nav.analyserPeak > 0, `peak=${nav.analyserPeak}`);
    check("meter draws bars", nav.lit > 200, `lit=${nav.lit}px`);
    check("element pinned under routing", nav.volume === 1, `audio.volume=${nav.volume}`);
    check("focus moved to main", nav.mainFocus === true, String(nav.mainFocus));

    // page behaviour re-ran on soft entry
    await adapter.type("#toolkit-search", "ghoul");
    await sleep(1200);
    const searched = await adapter.probe();
    check("toolkit script runs after soft entry", searched.resultCount > 0, `${searched.resultCount} result nodes`);

    // back stays in-document
    await adapter.back();
    await sleep(1500);
    const back = await adapter.probe();
    check("back is also soft", back.docId === first.docId && isPage(back.url, "index"), back.url);
  } catch (error) {
    check("navigation flow", false, error.message.split("\n")[0]);
  }

  // ---- fader routing and persistence
  try {
    await adapter.setVolume(0.35);
    await sleep(600);
    const vol = await adapter.probe();
    const gain = vol.gains[vol.gains.length - 1] ?? -1;
    check("gain carries the fader", Math.abs(gain - 0.35) < 0.02, `gain=${gain}`);

    await adapter.refresh();
    await sleep(2500);
    const reloaded = await adapter.probe();
    check("volume persists across reload", reloaded.volumeInput === "0.35", `input=${reloaded.volumeInput}`);
    check("mini player restored", reloaded.miniVisible === true, `title=${reloaded.miniTitle}`);
    if (hasConsole) check("reload writes no console errors", adapter.errors.length === 0, adapter.errors.slice(0, 1).join(""));

    await adapter.instrument();
    await adapter.click(".mini-player-toggle");
    await sleep(1800);
    const resumed = await adapter.probe();
    check("gesture after reload resumes audio",
      resumed.ctxState === "running" && (resumed.audioTime ?? 0) > 0.2 && resumed.lit > 200,
      `t=${resumed.audioTime?.toFixed(2)} ctx=${resumed.ctxState} lit=${resumed.lit}`);
  } catch (error) {
    check("player flow", false, error.message.split("\n")[0]);
  }

  // ---- every document page stands on its own
  for (const page of ["index", "toolkit", "runner", "campaign", "about", "colophon", "privacy", "encounter"]) {
    try {
      await adapter.navigate(`${baseUrl}/${page}.html`);
      await sleep(900);
      const state = await adapter.probe();
      const ok = isPage(state.url, page) && state.title.length > 0 && state.hasMain;
      check(`standalone ${page}.html`, ok, state.title);
    } catch (error) {
      check(`standalone ${page}.html`, false, error.message.split("\n")[0]);
    }
  }

  // ---- nested legal pages exercise the same partial inliner as root pages
  for (const [path, label] of [
    ["/bot/privacy.html", "bot privacy"],
    ["/bot/terms.html", "bot terms"],
  ]) {
    try {
      await adapter.navigate(`${baseUrl}${path}`);
      await sleep(600);
      const state = await adapter.probe();
      check(`standalone ${label}`, state.url === path && state.title.length > 0 && state.hasMain, state.title);
    } catch (error) {
      check(`standalone ${label}`, false, error.message.split("\n")[0]);
    }
  }

  // ---- the Astro blog is a prefix route, not a .html page. Tier 1 treats the
  // boundary as a normal document load; these checks only prove the pages and
  // chrome stand on their own.
  for (const [path, label] of [
    ["/blog/", "/blog/"],
    ["/blog/how-the-blog-was-built/", "blog post"],
    ["/blog/category/devlog/", "blog category"],
  ]) {
    try {
      await adapter.navigate(`${baseUrl}${path}`);
      await sleep(900);
      const state = await adapter.probe();
      check(`standalone ${label}`, state.url === path && state.title.length > 0 && state.hasMain, state.title);
    } catch (error) {
      check(`standalone ${label}`, false, error.message.split("\n")[0]);
    }
  }

  // ---- the end-of-post scene chip starts the post's scene in the mini player
  try {
    await adapter.navigate(`${baseUrl}/blog/how-the-blog-was-built/`);
    await sleep(900);
    await adapter.instrument();
    await adapter.click("[data-scene-chip]");
    await sleep(2200);
    const state = await adapter.probe();
    check("blog scene chip starts audio",
      state.audioTime !== null && state.audioTime > 0.2,
      `t=${state.audioTime?.toFixed(2)}`);
    check("blog scene chip builds the graph", state.sources > 0, `sources=${state.sources}`);
    check("blog scene chip names the scene",
      Boolean(state.chipTitle) && state.miniTitle === state.chipTitle,
      `${state.miniTitle} (chip ${state.chipTitle})`);
  } catch (error) {
    check("blog scene chip", false, error.message.split("\n")[0]);
  }

  // ---- audio survives the blog boundary (Tier 2 soft navigation)
  try {
    await adapter.navigate(`${baseUrl}/index.html`);
    await sleep(1200);
    await adapter.instrument();
    await adapter.click("#demo-play");
    await sleep(1500);
    const start = await adapter.probe();

    await adapter.click('header a[href="/blog/"]');
    await sleep(2000);
    const blog = await adapter.probe();
    check("blog entry keeps the document", blog.docId === start.docId, `${start.docId} -> ${blog.docId}`);
    check("blog entry changed page", blog.url === "/blog/", blog.url);
    check("blog entry loads its CSS",
      blog.styles.some((href) => href.includes("/blog/_astro/")),
      blog.styles.join(","));
    check("audio clock runs into blog",
      blog.audioTime !== null && blog.audioTime > start.audioTime + 0.5,
      `${start.audioTime?.toFixed(2)} -> ${blog.audioTime?.toFixed(2)}`);

    const leadHref = blog.leadHref;
    await adapter.click(".blog-lead-title a");
    await sleep(1800);
    const post = await adapter.probe();
    check("blog post soft-navigates",
      post.docId === start.docId && Boolean(leadHref) && post.url === leadHref,
      `${post.docId} (${post.url})`);

    await adapter.click("[data-scene-chip]");
    await sleep(1800);
    const chipped = await adapter.probe();
    check("scene chip works after a soft entry",
      chipped.audioTime !== null && chipped.audioTime > 0.5
        && Boolean(chipped.chipTitle) && chipped.miniTitle === chipped.chipTitle,
      `t=${chipped.audioTime?.toFixed(2)} scene=${chipped.miniTitle} chip=${chipped.chipTitle}`);

    await adapter.click('header a[href="/toolkit.html"]');
    await sleep(2000);
    const site = await adapter.probe();
    check("blog exit keeps the document", site.docId === start.docId, `${start.docId} -> ${site.docId}`);
    check("blog CSS removed on exit",
      !site.styles.some((href) => href.includes("/blog/_astro/")),
      site.styles.join(","));
    check("audio clock runs after blog",
      site.audioTime !== null && site.audioTime > chipped.audioTime + 0.5,
      `${chipped.audioTime?.toFixed(2)} -> ${site.audioTime?.toFixed(2)}`);
  } catch (error) {
    check("blog boundary", false, error.message.split("\n")[0]);
  }

  // ---- a direct blog entry can still soft-navigate into the site
  try {
    await adapter.navigate(`${baseUrl}/blog/`);
    await sleep(1200);
    await adapter.instrument();
    const entry = await adapter.probe();
    await adapter.click('header a[href="/toolkit.html"]');
    await sleep(2000);
    const moved = await adapter.probe();
    check("direct blog entry soft-navigates out",
      moved.docId === entry.docId && isPage(moved.url, "toolkit"),
      `${entry.docId} -> ${moved.docId} (${moved.url})`);
  } catch (error) {
    check("direct blog entry", false, error.message.split("\n")[0]);
  }
}
