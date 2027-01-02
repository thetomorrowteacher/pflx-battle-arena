/* SEASON DECKS: one flash deck for each PFLX checkpoint.
   The sets live in /public/decks/season-decks.json (built by scripts/season-decks/build.mjs, never edited by hand).
   A host adds them to the shared Knowledge Decks row (app_data pflx_ba_decks). Battle Arena games, Cipher and
   Helm class games all read that row, so one press serves both apps. Nothing is written until a host presses Add. */
(function (root) {
  'use strict';
  var KEY = 'pflx_ba_decks', URL_JSON = '/public/decks/season-decks.json';

  // Pure: put season sets into the newest cloud list. Other decks are never touched, moved or dropped.
  function mergeDecks(current, incoming, max) {
    var out = current.slice(), added = 0, updated = 0, same = 0;
    incoming.forEach(function (d) {
      var i = out.findIndex(function (x) { return x && x.id === d.id; });
      if (i < 0) { out.push(d); added++; }
      else if (out[i].version === d.version) same++;
      else { out[i] = Object.assign({}, d, { createdAt: out[i].createdAt || d.createdAt }); updated++; }
    });
    if (out.length > max) return { error: 'The library is full (' + max + ' decks). Delete a deck you no longer use, then try again.' };
    return { decks: out, added: added, updated: updated, same: same };
  }
  // Pure: the record the games and Helm read.
  function toRecord(s, now) {
    return { id: s.id, name: s.name, subject: s.subject, source: 'season', version: s.version,
      season: s.season, checkpoint: s.checkpoint, letters: s.letters, cards: s.cards,
      createdBy: 'pflx-season', createdByName: 'PFLX', createdAt: now, updatedAt: now };
  }
  function stateOf(s, list) {
    if (!s.cards.length) return 'waiting';
    var d = list.find(function (x) { return x && x.id === s.id; });
    return !d ? 'new' : d.version === s.version ? 'added' : 'update';
  }
  var api = { mergeDecks: mergeDecks, toRecord: toRecord, stateOf: stateOf };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  var ui = { open: false, sets: null, msg: '', busy: false };

  // A failed read must never look like an empty library, or the save would wipe it.
  async function readCloud() {
    var r = await fetch(SUPABASE_URL + '/rest/v1/app_data?key=eq.' + KEY + '&select=data', { cache: 'no-store', headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY } });
    if (!r.ok) throw new Error('read ' + r.status);
    var rows = await r.json();
    if (!Array.isArray(rows)) throw new Error('read shape');
    // No row can mean "not allowed to see it" (signed out), so it is never treated as an empty library.
    if (!rows.length) throw new Error('read empty');
    if (!rows[0].data || !Array.isArray(rows[0].data.decks)) throw new Error('read shape');
    return rows[0].data;
  }
  async function add(id) {
    if (ui.busy || !ui.sets || !isHostUser(state.player)) return;
    var now = new Date().toISOString();
    var pick = ui.sets.filter(function (s) { return s.cards.length >= 4 && (!id || s.id === id); }).map(function (s) { return toRecord(s, now); });
    if (!pick.length) return;
    ui.busy = true; ui.msg = 'Adding…'; render();
    try {
      var cloud = await readCloud();
      var m = mergeDecks(cloud.decks, pick, baDecks.MAX_DECKS);
      if (m.error) ui.msg = m.error;
      else {
        if (m.added || m.updated) {
          if (!(await supabaseSave(KEY, Object.assign({}, cloud, { decks: m.decks, updatedAt: Date.now() })))) throw new Error('save');
        }
        baDecks.list = m.decks;
        try { localStorage.setItem(KEY, JSON.stringify({ decks: m.decks })); } catch (e) {}
        ui.msg = m.added + ' added, ' + m.updated + ' updated, ' + m.same + ' already up to date.';
      }
    } catch (e) { ui.msg = 'Could not reach the deck library, so nothing was changed. Check your connection and try again.'; }
    ui.busy = false; render();
  }
  async function open() {
    ui.open = true; ui.msg = ''; render();
    if (ui.sets) return;
    try {
      var r = await fetch(URL_JSON, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      ui.sets = (await r.json()).decks;
    } catch (e) { ui.msg = 'Could not load the season decks. Close this and try again.'; }
    render();
  }
  function close() { ui.open = false; render(); }

  function buttonHtml() {
    return isHostUser(state.player) ? '<button class="btn-arena" style="font-size:var(--pflx-fs-label,12px);padding:10px 20px" onclick="baSeason.open()">SEASON DECKS</button>' : '';
  }
  function modalHtml() {
    if (!ui.open || !isHostUser(state.player)) return '';
    var small = 'font-size:var(--pflx-fs-label,12px);', sets = ui.sets || [];
    var ready = sets.filter(function (s) { var t = stateOf(s, baDecks.list); return t === 'new' || t === 'update'; }).length;
    var rows = sets.map(function (s) {
      var t = stateOf(s, baDecks.list);
      var right = t === 'waiting' ? '<span style="' + small + 'color:#ffd740">Waiting for guide</span>'
        : t === 'added' ? '<span style="' + small + 'color:#00e676">✓ In library</span>'
        : '<button class="btn-arena" style="' + small + 'padding:6px 14px" ' + (ui.busy ? 'disabled ' : '') + 'onclick="baSeason.add(\'' + dkEsc(s.id) + '\')">' + (t === 'update' ? 'UPDATE' : 'ADD') + '</button>';
      return '<div style="display:flex;align-items:center;gap:12px;background:rgba(0,0,0,0.3);border:1px solid rgba(255,255,255,0.06);border-radius:8px;padding:10px 12px">' +
        '<div style="flex:1;min-width:0"><div style="font-size:0.8rem;color:#e6f8ff;font-weight:600">' + dkEsc(s.name) + '</div>' +
        '<div style="' + small + 'color:#8a9ab8">' + (s.cards.length ? s.cards.length + ' cards' : 'No cards yet') + (s.note ? ' · ' + dkEsc(s.note) : '') + '</div></div>' + right + '</div>';
    }).join('');
    return '<div style="position:fixed;inset:0;z-index:300;background:rgba(0,0,0,0.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px" onclick="baSeason.close()">' +
      '<div class="glass-panel" role="dialog" aria-modal="true" aria-label="Season decks" style="border-radius:14px;border:1px solid rgba(0,229,255,0.35);width:100%;max-width:720px;max-height:88vh;display:flex;flex-direction:column;padding:22px" onclick="event.stopPropagation()">' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-start"><div style="font-family:Orbitron,monospace;font-size:0.85rem;color:#00e5ff;letter-spacing:0.12em">SEASON DECKS</div>' +
      '<button class="btn-arena" aria-label="Close" style="' + small + 'padding:5px 10px" onclick="baSeason.close()">✕</button></div>' +
      '<div style="' + small + 'color:#8a9ab8;margin:4px 0 14px;line-height:1.6">One deck for each checkpoint. Added decks work in Battle Arena games and Helm class games.</div>' +
      '<div style="overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:6px">' + (rows || (ui.msg ? '' : '<div style="' + small + 'color:#8a9ab8">Loading…</div>')) + '</div>' +
      '<div style="display:flex;align-items:center;gap:12px;margin-top:14px"><div role="status" style="flex:1;' + small + 'color:#e6f8ff">' + dkEsc(ui.msg) + '</div>' +
      (ready ? '<button class="btn-arena btn-arena-gold" style="' + small + 'padding:9px 24px" ' + (ui.busy ? 'disabled ' : '') + 'onclick="baSeason.add()">ADD ALL ' + ready + '</button>' : '') + '</div></div></div>';
  }
  root.baSeason = { open: open, close: close, add: add, buttonHtml: buttonHtml, modalHtml: modalHtml };
})(typeof window !== 'undefined' ? window : this);
