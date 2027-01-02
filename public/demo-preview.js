/* PREVIEW BRANCH ONLY. NEVER MERGE.
 * One made-up player. Everything is kept in this browser. Nothing reads or writes PFLX data:
 * the page's Content-Security-Policy also blocks every connection to another site. */
(function () {
  var BASE = 'https://hyxiagexyptzvetqjmnj.supabase.co', DB = 'demo_db_';
  var who = { id: 'demo-nova', brand: 'Nova Demo', name: 'Nova Demo', role: 'Student' };
  var real = window.fetch.bind(window);
  function json(x, s) { return new Response(JSON.stringify(x), { status: s || 200, headers: { 'Content-Type': 'application/json' } }); }
  window.fetch = async function (input, init) {
    var url = typeof input === 'string' ? input : (input && (input.url || input.href)) || '';
    if (url.indexOf(BASE) !== 0) return real(input, init);
    var isReq = input instanceof Request, method = ((init && init.method) || (isReq && input.method) || 'GET').toUpperCase();
    if (url.indexOf('/functions/v1/pflx-auth') > 0) return json({ ok: true, token: 'demo', player: who });
    if (url.indexOf('/functions/') > 0) return json({ ok: false });
    if (url.indexOf('/rest/v1/app_data') < 0) return json([]);
    if (method === 'GET') {
      var k = new URL(url).searchParams.get('key') || '', m = /^eq\.(.+)$/.exec(k), v = m && localStorage.getItem(DB + m[1]);
      return json(v ? [{ key: m[1], data: JSON.parse(v) }] : []);
    }
    if (method === 'POST') {
      var b = (init && init.body) || (isReq ? await input.text() : '[]');
      [].concat(JSON.parse(b)).forEach(function (x) { if (x && x.key) localStorage.setItem(DB + x.key, JSON.stringify(x.data)); });
      return new Response('', { status: 201 });
    }
    return json([]);
  };
  addEventListener('DOMContentLoaded', function () {
    var d = document.createElement('div');
    d.textContent = 'Draft to try. Made-up player. Nothing is saved to PFLX.';
    d.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:99999;background:#ffc845;color:#111;font:600 13px Inter,sans-serif;padding:6px 14px;border-radius:99px;pointer-events:none;max-width:92vw;text-align:center';
    document.body.appendChild(d);
    // Go straight to Creator Showdown after the made-up sign-in.
    var n = 0, iv = setInterval(function () {
      if (++n > 80) return clearInterval(iv);
      try { if (state.player && state.player.brand === who.brand && state.screen === 'home') { clearInterval(iv); state.screen = 'esports'; render(); } } catch (e) {}
    }, 150);
  });
})();
