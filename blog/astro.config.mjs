import { defineConfig } from 'astro/config';

// Static output only. The blog is copied into the site's dist/blog/ by
// scripts/build_site.py, so `base` must match that public path exactly.
export default defineConfig({
  site: 'https://deathsaves.rip',
  base: '/blog',
  trailingSlash: 'always',
  output: 'static',
  build: {
    format: 'directory',
    // page-nav.js manages external stylesheets; inlined <style> would not be
    // tracked. Keep this off even though Tier 2 is deferred.
    inlineStylesheets: 'never',
  },
  devToolbar: { enabled: false },
});
