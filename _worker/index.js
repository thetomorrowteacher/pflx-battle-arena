// Cloudflare Worker for PFLX Battle Arena. Runs only when no static file matches the path.
// Same routes as the old vercel.json rewrites (the app lives in /public).
const FRAME = { 'X-Frame-Options': 'ALLOWALL', 'Content-Security-Policy': 'frame-ancestors *' };
const EXACT = {
  '/': '/public/preview.html',
  '/pad': '/public/pad.html',
  '/pad.html': '/public/pad.html',
  '/creator.html': '/public/creator.html',
  '/xrush': '/public/xrush.html',
  '/creator-sprint.js': '/public/creator-sprint.js',
  '/creator-showdown.js': '/public/creator-showdown.js',
  '/season-decks.js': '/public/season-decks.js'
};
const PREFIX = ['/games/', '/vendor/', '/assets/', '/showdown-packs/'];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let target = EXACT[url.pathname];
    if (!target && PREFIX.some(p => url.pathname.startsWith(p))) target = '/public' + url.pathname;
    if (!target) return env.ASSETS.fetch(request);
    const res = await env.ASSETS.fetch(new Request(new URL(target + url.search, url), request));
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(FRAME)) out.headers.set(k, v);
    if (url.pathname.startsWith('/showdown-packs/')) {
      out.headers.set('Access-Control-Allow-Origin', '*');
      out.headers.set('Cache-Control', 'public, max-age=3600');
    }
    return out;
  }
};
