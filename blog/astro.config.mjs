import { defineConfig } from 'astro/config';

// `astro dev` gets a populated .dev-public (see scripts/sync-dev-public.mjs) so
// the shared /styles.css, fonts, and scripts resolve at the root. The build
// uses blog/public only, keeping shared assets out of dist/blog.
const isDev = process.argv.includes('dev');

// Static output only. The blog is copied into the site's dist/blog/ by
// scripts/build_site.py, so `base` must match that public path exactly.
export default defineConfig({
  site: 'https://deathsaves.rip',
  base: '/blog',
  trailingSlash: 'always',
  output: 'static',
  publicDir: isDev ? './.dev-public' : './public',
  build: {
    format: 'directory',
    // page-nav.js manages external stylesheets; inlined <style> would not be
    // tracked. Keep this off even though Tier 2 is deferred.
    inlineStylesheets: 'never',
  },
  devToolbar: { enabled: false },
});
