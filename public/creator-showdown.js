/* ═══════════════════════════════════════════════════════════════════
   CREATOR SHOWDOWN v2  (Battle Arena · patch 323)
   Timed creative battles across 9 disciplines. The ProtoDev Sprint's words and
   logic live in creator-sprint.js (window.CS_SPRINT), loaded before this file.

   What lives here (loaded after the main Arena script, so it can use
   ESPORTS_MODES, MATERIAL_KITS, DIFF_TIERS, PLAY_MODES, esportsState,
   esportsHostConfig, SFX, ANN, supabaseLoad/Save, arenaPostAward, render):
     - shared match sync: merge by id, read-merge-write, status only moves
       forward, one vote per player, peer reviews stored on the match
     - a clock based on a shared deadline (endsAt), so every device agrees
     - entries: one per player, or one per squad in co-op
     - submission images kept in their own rows so the match list stays small
     - Today's Brief, discipline ranks, streaks (per-player record row)
     - rewards that are actually proposed to PFLX once per match
     - every screen: hub, discipline lobby, waiting room, match, review,
       voting, results
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const KEY = 'pflx_esports_matches';
  const SUB_PREFIX = 'pflx_esports_sub_';
  const REC_PREFIX = 'pflx_cs_record_';
  const RANK = { open: 0, in_progress: 1, compliance_review: 2, judging: 3, completed: 4 };
  const KEEP_DAYS = 14, KEEP_MAX = 150;
  const REVIEW_AUTO_MS = 3 * 60 * 1000;   // review/vote phases advance on their own after this
  const SWAP_WINDOW_MS = 45 * 1000;        // solo: one brief swap in the first 45 s
  const COVER = 'games/covers/creator-showdown-hero.png'; // motif only, no lettering
  // Asset packs: every contestant in a match gets the same pack, and builds with it in Nexus Studio.
  const PACK_URL = '/showdown-packs/neon-harbor/packs.json';
  const NEXUS_URL = 'https://nexusstudio.thetomorrowteacher.org/';
  const NEXUS_ORIGINS = ['https://nexusstudio.thetomorrowteacher.org', 'https://thetomorrowteacher.github.io'];
  const CHALLENGES = [
    { id: 'continue', icon: '📖', name: 'Continue the story', sub: 'Make the next scene, part or level' },
    { id: 'remix', icon: '🎛', name: 'New style', sub: 'Same pack, a brand new style' },
    { id: 'fresh', icon: '✨', name: 'Start fresh', sub: 'Build something new from the pack' },
  ];

  const SP = window.CS_SPRINT;
  const isSprint = (m) => !!(m && SP && m.modeId === SP.MODE);

  // ── small helpers ─────────────────────────────────────────────────
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => { const s = String(u || '').trim(); return /^https?:\/\//i.test(s) ? s : ''; };
  const me = () => (state && state.player) || null;
  const myId = () => (me() && me().id) || '';
  const now = () => Date.now();
  const modeOf = (id) => ESPORTS_MODES.find((m) => m.id === id);
  const fmtClock = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  const dayKey = (t) => { const d = new Date(t || now()); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const sfx = (name) => { try { SFX[name] && SFX[name](); } catch (e) {} };
  const ann = (key, m, force) => { try { ANN.line(key, { voice: (m && m.announcer) || undefined, force: !!force }); } catch (e) {} };
  const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  const avatarHtml = (c) => c && c.image ? `<img src="${esc(c.image)}" alt="">` : esc((c && (c.avatar || (c.brand || c.name || '?').slice(0, 2))) || '?');
  const nameOf = (c) => esc((c && (c.brand || c.name)) || 'Player');
  const tierOf = (id) => DIFF_TIERS.find((d) => d.id === id) || DIFF_TIERS[0];
  const playOf = (id) => PLAY_MODES.find((p) => p.id === id) || PLAY_MODES[0];
  const challengeOf = (id) => CHALLENGES.find((c) => c.id === id) || CHALLENGES[0];

  // ── asset packs ───────────────────────────────────────────────────
  let PACKS = null, packsLoading = null;
  function loadPacks() {
    if (PACKS || packsLoading) return;
    packsLoading = fetch(PACK_URL, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((j) => { PACKS = { set: j, byMode: {}, byId: {} }; (j.packs || []).forEach((pk) => { PACKS.byMode[pk.mode] = pk; PACKS.byId[pk.id] = pk; }); rerender(); })
      .catch(() => { packsLoading = null; });
  }
  const packFor = (modeId) => (PACKS && PACKS.byMode[modeId]) || null;
  const packOfMatch = (m) => (m && m.pack && PACKS && PACKS.byId[m.pack.id]) || null;
  const packBase = () => new URL(PACK_URL, location.href).href.replace(/[^/]*$/, '');
  const packFile = (f) => packBase() + String(f || '').replace(/^\/+/, '');
  function challengeBrief(pk, type, style) {
    const t = (pk.types && pk.types[type]) || pk.types.fresh;
    const fill = (x) => String(x || '').replace(/\{style\}/g, style || 'a new style');
    return { prompt: fill(t.prompt), kit: { label: t.label + ' rules', items: ((pk.rules && pk.rules[type]) || []).map((r, i) => ({ label: 'Rule ' + (i + 1), value: fill(r) })) } };
  }
  const textCache = {};
  function packText(it) {
    if (it.text) return it.text;
    if (!it.file) return '';
    const u = packFile(it.file);
    if (textCache[u] === undefined) { textCache[u] = null; fetch(u).then((r) => r.text()).then((t) => { textCache[u] = t; rerender(); }).catch(() => { textCache[u] = ''; }); }
    return textCache[u] || '';
  }
  const mediaKind = (u, k) => k || (/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(u) ? 'image' : /\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(u) ? 'audio' : /\.(mp4|webm|mov|m4v)(\?|$)/i.test(u) ? 'video' : '');
  function mediaHtml(url, kind, alt) {
    const u = safeUrl(url); const k = mediaKind(u, kind); if (!u || !k) return '';
    if (k === 'image') return `<img class="cs-media" src="${esc(u)}" alt="${esc(alt || '')}" loading="lazy">`;
    if (k === 'audio') return `<audio class="cs-media-a" controls preload="none" src="${esc(u)}"></audio>`;
    if (k === 'video') return `<video class="cs-media" controls preload="metadata" playsinline src="${esc(u)}"></video>`;
    return '';
  }

  // ── plot twists: drop at half time; meeting one earns a bonus ─────
  const TWISTS = {
    beat_lab: ['Flip it: switch to half-time for the last 8 bars', 'Add a sound you recorded with your own voice or hands', 'Drop the drums out completely for 4 bars', 'Sneak in one note from a different key on purpose', 'End on a hard stop, no fade out', 'Layer a second melody that answers the first'],
    pixel_forge: ['Your design must still read in black and white', 'Add a tagline of 4 words or fewer', 'Make a second version for a phone lock screen', 'Hide a small symbol only sharp eyes will spot', 'Use one colour from outside your palette as an accent', 'Everything must line up to a visible grid'],
    cut_room: ['Open on the last shot, then tell how it got there', 'Add a sound effect that lands exactly on a cut', 'One shot must last at least 3 seconds with no cut', 'Add captions for every spoken word', 'End with a title card that asks a question', 'Use one shot twice, with a new meaning the second time'],
    dimension_lab: ['Add a second, smaller version of your model beside it', 'Your model must stand on one point of contact', 'Give it one moving part (show it in two poses)', 'Light it with a single coloured light', 'Add a human figure for scale', 'Cut it open: show a cross-section'],
    game_jam: ['The player can now lose only one way: make it dramatic', 'Add a second button that changes the rules', 'Whatever kills the player now helps them for 3 seconds', 'Your game must be playable with eyes closed for 5 seconds', 'Add a secret the player can find', 'The screen must change colour as the player gets better'],
    code_arena: ['Add one keyboard shortcut and show it on screen', 'It must work on a 375 px wide screen', 'Add a friendly message for when something goes wrong', 'Make it remember one setting after a reload', 'Add a dark mode toggle', 'Explain your trickiest line in a code comment'],
    pitch_arena: ['Your audience changes: pitch it to 12-year-olds', 'Add one number that surprises the judges', 'Your budget just got cut in half: show the new plan', 'Add a slide answering the toughest question a judge would ask', 'Your pitch must open with a story, not a stat', 'Name one competitor and say why you win'],
    form_lab: ['It must fold or pack flat', 'It must be safe for a five-year-old to use', 'Add one feature for a person using only one hand', 'Show how it is made with fewer than 6 parts', 'It must work without electricity', 'Design how it is recycled at end of life'],
  };

  if (SP) TWISTS[SP.MODE] = SP.TWISTS;

  // ── stage lines: the Showdown has a voice ─────────────────────────
  const HYPE = {
    open: ['The stage is set. Doors open when the host says go.', 'Creators are arriving. Warm up those tools.'],
    live: ['Clock is running. Make every minute count.', 'Studios are watching. Build something they remember.'],
    review: ['Pens down. Every entry gets checked against the brief.', 'Time to check the work. Fair calls only.'],
    judging: ['The crowd decides. One vote each, make it count.', 'Look at every entry, then back your favourite.'],
  };
  const hype = (k, m) => { const a = HYPE[k] || ['']; const i = Math.abs(String((m && m.id) || '').split('').reduce((s, ch) => s + ch.charCodeAt(0), 0)) % a.length; return a[i]; };

  // ═══════════════════ ENTRIES (players or squads) ═══════════════════
  function entriesOf(m) {
    const cs = m.contestants || [];
    if (m.playMode !== 'coop') {
      return cs.map((c) => ({ key: c.id, label: c.brand || c.name, members: [c], owner: c, submission: c.submission, team: null }));
    }
    const out = [];
    ['A', 'B'].forEach((t) => {
      const members = cs.filter((c) => (c.team || 'A') === t);
      if (!members.length) return;
      const submitted = members.filter((c) => c.submission).sort((a, b) => a.submission.submittedAt - b.submission.submittedAt);
      const owner = submitted[0] || members[0];
      out.push({ key: 'team:' + t, label: 'Squad ' + t, members, owner, submission: owner.submission || null, team: t });
    });
    return out;
  }
  const myEntry = (m) => entriesOf(m).find((e) => e.members.some((c) => c.id === myId())) || null;
  const statusOf = (e) => (e.owner && e.owner.complianceStatus) || '';

  function tally(m) {
    const t = {};
    const votes = m.votes || {};
    Object.keys(votes).forEach((v) => { const to = votes[v] && votes[v].to; if (to) t[to] = (t[to] || 0) + 1; });
    if (!Object.keys(votes).length) (m.contestants || []).forEach((c) => { if (c.votes) t[c.id] = c.votes; }); // legacy matches
    return t;
  }

  function passRate(m, e) {
    const kit = (m.materialKit && m.materialKit.items) || [];
    const per = ((m.peerReviews || {})[e.key]) || {};
    let pass = 0, total = 0;
    Object.keys(per).forEach((rid) => { const v = per[rid].verdicts || {}; kit.forEach((_, i) => { if (v[i] === 'pass') { pass++; total++; } else if (v[i] === 'fail') total++; }); });
    return { rate: total ? pass / total : 1, reviewers: Object.keys(per).length, per };
  }

  function twistMet(m, e) {
    if (!m.twist) return false;
    if (m.playMode === 'solo') return !!(e.submission && e.submission.twistClaimed);
    if (!(e.submission && e.submission.twistClaimed)) return false;
    const per = ((m.peerReviews || {})[e.key]) || {};
    let yes = 0, no = 0;
    Object.keys(per).forEach((rid) => { const v = per[rid].twist; if (v === 'pass') yes++; else if (v === 'fail') no++; });
    return yes >= no; // claimed and not voted down
  }

  // ═══════════════════ SYNC: merge, never replace ═══════════════════
  function mergeContestant(a, b) {
    if (!a) return b; if (!b) return a;
    const out = Object.assign({}, a, b);
    const sa = a.submission, sb = b.submission;
    out.submission = !sa ? sb : !sb ? sa : ((sb.submittedAt || 0) >= (sa.submittedAt || 0) ? sb : sa);
    if ((a.complianceAt || 0) > (b.complianceAt || 0)) { out.complianceStatus = a.complianceStatus; out.complianceAt = a.complianceAt; }
    out.votes = Math.max(a.votes || 0, b.votes || 0);
    out.team = a.team || b.team;
    return out;
  }
  function mergeStamped(a, b) { // { key: {at,...} } newest per key wins
    const out = Object.assign({}, a || {});
    Object.keys(b || {}).forEach((k) => { if (!out[k] || ((b[k] && b[k].at) || 0) >= ((out[k] && out[k].at) || 0)) out[k] = b[k]; });
    return out;
  }
  function mergeMatch(a, b) {
    if (!a) return b; if (!b) return a;
    const newer = (b.updatedAt || 0) >= (a.updatedAt || 0) ? b : a;
    const older = newer === a ? b : a;
    const out = Object.assign({}, older, newer);
    const ra = RANK[a.status] || 0, rb = RANK[b.status] || 0;
    const ahead = ra >= rb ? a : b;
    out.status = ahead.status;
    if (out.status === 'completed') out.winner = ahead.winner == null ? (newer.winner == null ? null : newer.winner) : ahead.winner;
    ['startedAt', 'endsAt', 'reviewAt', 'judgingAt', 'completedAt'].forEach((k) => { if (ahead[k]) out[k] = ahead[k]; else if (!out[k]) out[k] = a[k] || b[k]; });
    const map = {};
    (older.contestants || []).forEach((c) => { map[c.id] = c; });
    (newer.contestants || []).forEach((c) => { map[c.id] = mergeContestant(map[c.id], c); });
    out.contestants = (newer.contestants || []).map((c) => map[c.id]).concat((older.contestants || []).filter((c) => !(newer.contestants || []).some((x) => x.id === c.id)).map((c) => map[c.id]));
    out.votes = mergeStamped(a.votes, b.votes);
    const pr = {};
    new Set(Object.keys(a.peerReviews || {}).concat(Object.keys(b.peerReviews || {}))).forEach((k) => { pr[k] = mergeStamped((a.peerReviews || {})[k], (b.peerReviews || {})[k]); });
    out.peerReviews = pr;
    if (a.boards || b.boards) { // co-op sprint boards: newest edit per box wins
      const bd = {};
      new Set(Object.keys(a.boards || {}).concat(Object.keys(b.boards || {}))).forEach((k) => { bd[k] = mergeStamped((a.boards || {})[k], (b.boards || {})[k]); });
      out.boards = bd;
    }
    out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0);
    return out;
  }
  function mergeLists(local, incoming) {
    const map = {};
    (local || []).forEach((m) => { if (m && m.id) map[m.id] = m; });
    (incoming || []).forEach((m) => { if (m && m.id) map[m.id] = mergeMatch(map[m.id], m); });
    const cutoff = now() - KEEP_DAYS * 86400000;
    return Object.values(map)
      .filter((m) => (m.updatedAt || m.createdAt || 0) > cutoff)
      .sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0))
      .slice(0, KEEP_MAX);
  }

  const sync = { pushing: null, queued: false, lastPull: 0 };
  function mirrorLocal() { try { localStorage.setItem(KEY, JSON.stringify(esportsState.matches)); } catch (e) {} }

  // Two devices saving in the same instant can overwrite each other. If the shared copy is
  // missing something this player did (joined, entered, voted, wrote on the squad board), send it again.
  function lostInCloud(mine, cloud) {
    if (!mine || !cloud) return false;
    const me = myId(), a = (mine.contestants || []).find((c) => c.id === me), b = (cloud.contestants || []).find((c) => c.id === me);
    if (!a) return false;
    if (!b || (a.submission && !b.submission)) return true;
    const older = (x, y) => !!x && ((y && y.at) || 0) < (x.at || 0);
    if (older((mine.votes || {})[me], (cloud.votes || {})[me])) return true;
    return Object.keys(mine.boards || {}).some((k) => Object.keys(mine.boards[k]).some((f) => older(mine.boards[k][f], ((cloud.boards || {})[k] || {})[f])));
  }
  async function pull() {
    sync.lastPull = now();
    const d = await supabaseLoad(KEY);
    if (!d || !Array.isArray(d.matches)) return false;
    const before = JSON.stringify(esportsState.matches);
    const lost = esportsState.matches.some((m) => lostInCloud(m, d.matches.find((x) => x && x.id === m.id)));
    esportsState.matches = mergeLists(esportsState.matches, d.matches);
    mirrorLocal();
    if (lost && !sync.pushing && !sync.resend) sync.resend = setTimeout(() => { sync.resend = null; push(); }, 300 + Math.random() * 1500);
    const changed = before !== JSON.stringify(esportsState.matches);
    if (changed) { autoAdvance(); if (state.screen === 'esports') rerender(); }
    return changed;
  }
  async function pushNow() {
    const fresh = await supabaseLoad(KEY);
    const merged = mergeLists((fresh && fresh.matches) || [], esportsState.matches);
    esportsState.matches = mergeLists(esportsState.matches, merged);
    mirrorLocal();
    await supabaseSave(KEY, { matches: esportsState.matches, updatedAt: now() });
  }
  function push() { // serialised read-merge-write; a change made mid-flight is pushed right after
    mirrorLocal();
    if (sync.pushing) { sync.queued = true; return sync.pushing; }
    sync.pushing = pushNow().catch(() => {}).then(() => {
      sync.pushing = null;
      if (sync.queued) { sync.queued = false; return push(); }
    });
    return sync.pushing;
  }
  function touch(m) { m.updatedAt = now(); return m; }
  function commit(m) { touch(m); push(); rerender(); }

  // boot: local copy first, then merge the shared row
  try { const saved = localStorage.getItem(KEY); if (saved) esportsState.matches = mergeLists([], JSON.parse(saved)); } catch (e) {}
  pull().catch(() => {});

  // ═══════════════════ submission files (own rows) ═══════════════════
  const subCache = {}; // key -> dataUrl | 'loading' | 'missing'
  function subKey(matchId, playerId) { return SUB_PREFIX + String(matchId).replace(/[^a-z0-9_]/gi, '') + '_' + String(playerId).replace(/[^a-z0-9_]/gi, ''); }
  function fileSrc(file) {
    if (!file) return '';
    if (file.dataUrl) return file.dataUrl; // legacy inline
    if (!file.key) return '';
    const c = subCache[file.key];
    if (c && c !== 'loading' && c !== 'missing') return c;
    if (!c) {
      subCache[file.key] = 'loading';
      supabaseLoad(file.key).then((d) => { subCache[file.key] = (d && d.dataUrl) || 'missing'; if (state.screen === 'esports') rerender(); }).catch(() => { subCache[file.key] = 'missing'; });
    }
    return '';
  }
  function shrinkImage(file) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const max = 1400; let w = img.naturalWidth, h = img.naturalHeight;
        const k = Math.min(1, max / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(cv.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That image could not be read.')); };
      img.src = url;
    });
  }
  const pendingFile = {}; // matchId -> { name, type, isImage, dataUrl }
  const drafts = {};      // matchId -> { link, notes, twist } so a refresh of the screen never loses typing
  window.csSetChallenge = function (id) { esportsState.selectedChallenge = challengeOf(id).id; sfx('click'); rerender(); };
  // (messages use a nexus_ prefix: the Arena's guard drops pflx_* messages from origins outside PFLX)
  // Open Nexus Studio with this match's pack. Only the brief and pack go over; no tokens or player data.
  window.csOpenNexus = function (matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId);
    const pk = isSprint(m) ? { id: SP.PACK_ID, studio: 'world' } : packOfMatch(m); if (!m || !pk) return;
    const payload = { v: 1, match: m.id, mode: m.modeId, modeName: m.modeName, studio: pk.studio, title: m.title, prompt: m.prompt,
      rules: ((m.materialKit && m.materialKit.items) || []).map((it) => it.value), twist: (m.twist && Math.max(0, (m.endsAt || 0) - now()) <= (m.timeMins * 60000) / 2) ? m.twist : '',
      challenge: m.challenge || 'fresh', style: m.style, pack: pk.id, packs: new URL(isSprint(m) ? SP.PACK_URL : PACK_URL, location.href).href, endsAt: m.endsAt || 0, from: location.origin };
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    sfx('click');
    const w = window.open(NEXUS_URL + '#showdown=' + b64, 'pflx-nexus-' + m.id);
    if (!w) alert('Your browser blocked the new tab. Allow pop-ups for the Arena, then press Open in Nexus Studio again.');
  };
  window.addEventListener('message', (ev) => {
    if (NEXUS_ORIGINS.indexOf(ev.origin) < 0) return;
    let d = ev.data; if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return; } }
    if (!d || d.type !== 'nexus_showdown_submit' || !d.match) return;
    const m = esportsState.matches.find((x) => x.id === d.match); const url = safeUrl(d.url);
    if (!m || !url || m.status !== 'in_progress') return;
    const dr = drafts[m.id] = drafts[m.id] || {};
    dr.link = url; dr.kind = mediaKind(url, d.kind); dr.nexus = true;
    if (!dr.notes && d.title) dr.notes = 'Made in Nexus Studio: ' + String(d.title).slice(0, 80);
    try { ev.source && ev.source.postMessage({ type: 'nexus_showdown_received', match: m.id }, ev.origin); } catch (e) {}
    if (isSprint(m)) setSprintStep(m.id, 'demo');
    sfx('keyCollect'); esportsState.activeMatch = m.id; rerender();
  });
  window.csDraft = function (matchId, field, value) { if (field === null) drafts[matchId] = value; else (drafts[matchId] = drafts[matchId] || {})[field] = value; };

  // ═══════════════════ personal record (ranks, streaks) ═══════════════════
  const record = { log: [], loaded: false, playerId: '' };
  function recLocalKey() { return REC_PREFIX + myId(); }
  function loadRecord() {
    const id = myId(); if (!id) return;
    if (record.playerId !== id) { record.log = []; record.loaded = false; record.playerId = id; record.fetchedAt = 0; }
    if (record.fetching || now() - (record.fetchedAt || 0) < 30000) return;
    record.fetching = true;
    try { const raw = localStorage.getItem(recLocalKey()); if (raw) record.log = unionLog(record.log, JSON.parse(raw).log || []); } catch (e) {}
    const before = JSON.stringify(record.log), first = !record.loaded;
    const done = () => { record.fetching = false; record.fetchedAt = now(); record.loaded = true; if ((first || before !== JSON.stringify(record.log)) && state.screen === 'esports') rerender(); };
    supabaseLoad(recLocalKey()).then((d) => { if (d && Array.isArray(d.log)) record.log = unionLog(record.log, d.log); done(); }).catch(done);
  }
  function unionLog(a, b) { const map = {}; (a || []).concat(b || []).forEach((x) => { if (x && x.m) map[x.m] = Object.assign({}, map[x.m] || {}, x); }); return Object.values(map).sort((x, y) => (y.at || 0) - (x.at || 0)).slice(0, 500); }
  async function logResult(entry) {
    record.log = unionLog(record.log, [entry]);
    try { localStorage.setItem(recLocalKey(), JSON.stringify({ log: record.log })); } catch (e) {}
    const fresh = await supabaseLoad(recLocalKey());
    record.log = unionLog(record.log, (fresh && fresh.log) || []);
    await supabaseSave(recLocalKey(), { log: record.log, updatedAt: now() });
  }
  function stats() {
    const log = record.log || [];
    const by = {};
    log.forEach((x) => { const b = by[x.mode] = by[x.mode] || { entries: 0, wins: 0 }; if (x.entered) b.entries++; if (x.won) b.wins++; });
    const days = new Set(log.filter((x) => x.entered).map((x) => x.day));
    let streak = 0; const d = new Date(); if (!days.has(dayKey(d.getTime()))) d.setDate(d.getDate() - 1);
    while (days.has(dayKey(d.getTime()))) { streak++; d.setDate(d.getDate() - 1); }
    let best = null; Object.keys(by).forEach((k) => { if (!best || by[k].entries + by[k].wins * 2 > by[best].entries + by[best].wins * 2) best = k; });
    return { entries: log.filter((x) => x.entered).length, wins: log.filter((x) => x.won).length, streak, by, best, dailyDone: log.some((x) => x.daily === dayKey()) };
  }
  const RANKS = [
    { id: 'rookie', name: 'Rookie', need: (s) => true, next: 'Contender', hint: (s) => (3 - s.entries) + ' more ' + (3 - s.entries === 1 ? 'entry' : 'entries') },
    { id: 'contender', name: 'Contender', need: (s) => s.entries >= 3, next: 'Pro', hint: (s) => Math.max(0, 8 - s.entries) + ' entries or ' + Math.max(0, 2 - s.wins) + ' wins' },
    { id: 'pro', name: 'Pro', need: (s) => s.entries >= 8 || s.wins >= 2, next: 'Legend', hint: (s) => Math.max(0, 15 - s.entries) + ' entries and ' + Math.max(0, 5 - s.wins) + ' wins' },
    { id: 'legend', name: 'Legend', need: (s) => s.entries >= 15 && s.wins >= 5, next: null, hint: () => 'Top rank' },
  ];
  function rankFor(s) {
    s = s || { entries: 0, wins: 0 };
    let r = RANKS[0]; RANKS.forEach((x) => { if (x.need(s)) r = x; });
    const i = RANKS.indexOf(r);
    const pct = i === 0 ? s.entries / 3 : i === 1 ? Math.max(s.entries / 8, s.wins / 2) : i === 2 ? Math.min(s.entries / 15, s.wins / 5) : 1;
    return { rank: r, pct: Math.max(0, Math.min(1, pct)), hint: r.hint(s) };
  }

  // ═══════════════════ Today's Brief (same for everyone today) ═══════════════════
  function seeded(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
  function withRandom(rng, fn) { const orig = Math.random; Math.random = rng; try { return fn(); } finally { Math.random = orig; } }
  function dailyBrief() {
    const key = dayKey();
    const seed = Number(key.replace(/-/g, ''));
    const rng = seeded(seed * 2654435761);
    const modes = ESPORTS_MODES.filter((m) => m.daily !== false && isModeEnabled(m.id)); // an hour-long sprint is not a daily
    if (!modes.length) return null;
    const mode = modes[Math.floor(rng() * modes.length)];
    const prompt = mode.prompts[Math.floor(rng() * mode.prompts.length)];
    const kitDef = MATERIAL_KITS[mode.id];
    const kit = kitDef ? withRandom(rng, () => ({ label: kitDef.label, ...kitDef.generate() })) : null;
    const twistList = TWISTS[mode.id] || [];
    const twist = twistList.length ? twistList[Math.floor(rng() * twistList.length)] : null;
    const pk = packFor(mode.id);
    if (pk) {
      const challenge = CHALLENGES[Math.floor(rng() * CHALLENGES.length)].id;
      const style = pk.styles[Math.floor(rng() * pk.styles.length)];
      const cb = challengeBrief(pk, challenge, style);
      return { key, mode, prompt: cb.prompt, kit: cb.kit, twist, challenge, style, pack: pk };
    }
    return { key, mode, prompt, kit, twist };
  }

  // ═══════════════════ MATCH LIFECYCLE ═══════════════════
  function pickTwist(modeId) { const l = TWISTS[modeId] || []; return l.length ? l[Math.floor(Math.random() * l.length)] : null; }
  function newContestant(team) {
    const p = me() || {};
    return { id: p.id, name: p.name, brand: p.brand, avatar: p.avatarText, image: p.image, submission: null, votes: 0, team: team || undefined, joinedAt: now() };
  }
  function buildMatch(opts) {
    const mode = opts.mode, diffId = opts.diff, playMode = opts.play;
    const tier = mode.tiers.find((t) => t.diff === diffId) || mode.tiers[0];
    const cfg = esportsHostConfig[mode.id] || {};
    const mins = getEsportsTimer(mode.id, diffId);
    const baseXC = getEsportsBaseXc(mode.id);
    const pk = opts.noPack ? null : packFor(mode.id);
    const challenge = pk ? (opts.challenge || esportsState.selectedChallenge || 'continue') : null;
    const style = pk ? (opts.style || pk.styles[Math.floor(Math.random() * pk.styles.length)]) : null;
    const cb = pk ? challengeBrief(pk, challenge, style) : null;
    const sp = SP && mode.id === SP.MODE ? SP.spin() : null;
    return {
      spin: sp,
      pack: pk ? { id: pk.id, set: pk.set, name: pk.name } : null, challenge, style,
      v: 2, id: nextMatchId(), modeId: mode.id, modeName: mode.name, modeIcon: mode.icon, modeColor: mode.color, pathway: mode.pathway,
      difficulty: diffId, playMode, title: (opts.title || '').trim() || mode.name + (playMode === 'solo' ? ' Practice' : ' Battle'),
      prompt: opts.prompt || (sp && SP.promptOf(sp)) || (cb && cb.prompt) || getRandomPrompt(mode), materialKit: opts.kit || (sp && SP.kit()) || (cb && cb.kit) || generateMaterialKit(mode.id),
      twist: opts.twist === undefined ? pickTwist(mode.id) : opts.twist,
      swapsLeft: playMode === 'solo' && !opts.daily ? 1 : 0, daily: opts.daily || null,
      tools: tier.tools, timeMins: mins, timeLeft: mins * 60, xcMult: getEsportsXcMult(mode.id, diffId), baseXC,
      status: 'open', contestants: [newContestant(playMode === 'coop' ? 'A' : null)],
      maxContestants: playMode === 'solo' ? 1 : (playMode === 'coop' ? (cfg.maxContestantsCoop || 10) : (cfg.maxContestantsMulti || 8)),
      hostId: myId(), createdAt: now(), updatedAt: now(), winner: null, votes: {}, peerReviews: {},
      badges: { winnerBadges: cfg.winnerBadges || ['arena_champion'], participationBadges: cfg.participationBadges || ['positive_participant'] },
      participationXC: cfg.participationXC || 100, winnerXC: cfg.winnerXC || baseXC,
      bgMusic: cfg.bgMusic || '', coverImage: cfg.coverImage || '', announcer: cfg.announcer || '',
    };
  }
  function open(m) {
    esportsState.matches = [m].concat(esportsState.matches.filter((x) => x.id !== m.id));
    esportsState.activeMatch = m.id;
    esportsState.view = 'match';
  }

  window.esportsCreateMatch = function (title) {
    const mode = esportsState.selectedMode; if (!mode || !me()) return;
    const m = buildMatch({ mode, diff: esportsState.selectedDiff, play: esportsState.selectedPlay, title });
    drafts._title = '';
    open(m); sfx('modeSelect'); commit(m);
  };
  window.csStartDaily = function () {
    const b = dailyBrief(); if (!b || !me()) return;
    const m = buildMatch({ mode: b.mode, diff: 'cadet', play: 'solo', prompt: b.prompt, kit: b.kit, twist: b.twist, daily: b.key, title: "Today's Brief", challenge: b.challenge, style: b.style, noPack: !b.pack });
    esportsState.selectedMode = b.mode;
    open(m); sfx('modeSelect'); commit(m);
  };
  window.csRematch = function (matchId) {
    const old = esportsState.matches.find((x) => x.id === matchId); const mode = old && modeOf(old.modeId); if (!mode) return;
    esportsState.selectedMode = mode; esportsState.selectedDiff = old.difficulty; esportsState.selectedPlay = old.playMode;
    const m = buildMatch({ mode, diff: old.difficulty, play: old.playMode, title: old.title, challenge: old.challenge || undefined });
    open(m); sfx('modeSelect'); commit(m);
  };
  window.esportsJoinMatch = function (matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId);
    if (!m || m.status !== 'open' || !me()) return;
    if (!m.contestants.find((c) => c.id === myId())) {
      if (m.contestants.length >= m.maxContestants) { alert('This battle is full. Try another or open your own.'); return; }
      let team = null;
      if (m.playMode === 'coop') { const a = m.contestants.filter((c) => (c.team || 'A') === 'A').length, b = m.contestants.filter((c) => c.team === 'B').length; team = a <= b ? 'A' : 'B'; }
      m.contestants.push(newContestant(team));
    }
    esportsState.selectedMode = modeOf(m.modeId);
    esportsState.activeMatch = m.id; esportsState.view = 'match';
    sfx('click'); commit(m);
  };
  window.csLeaveMatch = function (matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId);
    if (m && m.status === 'open' && m.hostId !== myId()) { m.contestants = m.contestants.filter((c) => c.id !== myId()); commit(m); }
    window.esportsGoHub();
  };
  window.csSwitchTeam = function (matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m || m.status !== 'open') return;
    const c = m.contestants.find((x) => x.id === myId()); if (!c) return;
    c.team = c.team === 'B' ? 'A' : 'B'; sfx('click'); commit(m);
  };

  // Start: 3-2-1 overlay, then the shared deadline begins
  window.esportsStartMatch = function (matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m || m.status !== 'open') return;
    if (m.playMode !== 'solo' && m.hostId !== myId()) return;
    if (m.playMode === 'coop' && entriesOf(m).length < 2) { alert('Co-op needs both squads. Ask someone to switch to Squad B.'); return; }
    if (m.playMode === 'multiplayer' && m.contestants.length < 2) { alert('A battle needs at least 2 creators. Share the room and wait for someone to join.'); return; }
    try { stopLobbyMusic(); } catch (e) {}
    countdown(() => {
      const fresh = esportsState.matches.find((x) => x.id === matchId); if (!fresh || fresh.status !== 'open') return;
      fresh.status = 'in_progress'; fresh.startedAt = now(); fresh.endsAt = now() + fresh.timeMins * 60000;
      sfx('battleStart'); ann('battleStart', fresh);
      commit(fresh);
    });
  };
  function countdown(done) {
    const old = document.getElementById('cs-countdown'); if (old) old.remove();
    const el = document.createElement('div'); el.id = 'cs-countdown'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'assertive');
    document.body.appendChild(el);
    let n = 3;
    const step = () => {
      if (n === 0) { el.innerHTML = '<span class="csc-go">GO</span>'; setTimeout(() => el.remove(), reducedMotion() ? 200 : 650); done(); return; }
      el.innerHTML = '<span class="csc-num" style="animation:' + (reducedMotion() ? 'none' : 'cscPop .9s ease-out') + '">' + n + '</span><span class="csc-sub">Brief unlocks in</span>';
      sfx('timerTick'); n--; setTimeout(step, 1000);
    };
    step();
  }

  window.csSwapBrief = function (matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m || m.playMode !== 'solo' || !(m.swapsLeft > 0)) return;
    if (m.status === 'in_progress' && now() - (m.startedAt || 0) > SWAP_WINDOW_MS) return;
    const mode = modeOf(m.modeId); const pk = packOfMatch(m);
    if (isSprint(m)) { m.spin = SP.spin(m.spin); m.prompt = SP.promptOf(m.spin); reelShown[m.id] = 0; }
    else if (pk) { // same pack, another challenge type (and a new style)
      const others = CHALLENGES.filter((c) => c.id !== m.challenge); m.challenge = others[Math.floor(Math.random() * others.length)].id;
      const styles = pk.styles.filter((x) => x !== m.style); m.style = styles[Math.floor(Math.random() * styles.length)] || m.style;
      const cb = challengeBrief(pk, m.challenge, m.style); m.prompt = cb.prompt; m.materialKit = cb.kit;
    } else {
      let p = m.prompt, guard = 0;
      while (p === m.prompt && guard++ < 10) p = getRandomPrompt(mode);
      m.prompt = p; m.materialKit = generateMaterialKit(m.modeId);
    }
    m.twist = pickTwist(m.modeId); m.swapsLeft = 0;
    delete checks[m.id]; saveChecks();
    sfx('keyCollect'); commit(m);
  };

  // self-checks for the brief (kept per device)
  let checks = {}; try { checks = JSON.parse(localStorage.getItem('pflx_cs_checks') || '{}') || {}; } catch (e) { checks = {}; }
  function saveChecks() { try { localStorage.setItem('pflx_cs_checks', JSON.stringify(checks)); } catch (e) {} }
  window.csToggleCheck = function (matchId, i) {
    checks[matchId] = checks[matchId] || {}; checks[matchId][i] = !checks[matchId][i]; saveChecks(); sfx('click');
    const box = document.querySelector('[data-cs-check="' + i + '"]');
    if (box) { box.classList.toggle('done', !!checks[matchId][i]); box.setAttribute('aria-pressed', checks[matchId][i] ? 'true' : 'false'); }
    updateSubmitGate(matchId);
  };
  function checksDone(m) { const n = (m.materialKit && m.materialKit.items.length) || 0; const c = checks[m.id] || {}; let k = 0; for (let i = 0; i < n; i++) if (c[i]) k++; return { done: k, total: n }; }
  function updateSubmitGate(matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m) return;
    const g = checksDone(m); const btn = document.getElementById('cs-submit');
    const note = document.getElementById('cs-submit-note');
    const cnt = document.getElementById('cs-rule-count'); if (cnt) cnt.textContent = g.done + '/' + g.total;
    if (btn) btn.disabled = !!submitBlock(m);
    if (note) note.textContent = submitNote(m);
  }
  // what still stops this entry, in words ('' when it can go)
  function submitBlock(m) {
    if (isSprint(m)) { const x = SP.missing(boardOf(m, myEntry(m))); if (x) return 'Add ' + x.need + ' in ' + x.stepName + '.'; }
    const g = checksDone(m);
    return g.done < g.total ? 'Tick off ' + (g.total - g.done) + ' more brief ' + (g.total - g.done === 1 ? 'rule' : 'rules') + ' to submit.' : '';
  }
  const submitNote = (m) => submitBlock(m) || 'All rules ticked. Ready when you are.';

  // file picker
  window.handleSubmissionFileUpload = async function (matchId, input) {
    const file = input && input.files && input.files[0]; if (!file) return;
    const isImage = /^image\//.test(file.type);
    try {
      if (isImage) {
        if (file.size > 20 * 1024 * 1024) throw new Error('Pick an image under 20 MB.');
        pendingFile[matchId] = { name: file.name, type: 'image/jpeg', isImage: true, dataUrl: await shrinkImage(file) };
      } else {
        if (file.size > 1.5 * 1024 * 1024) throw new Error('Files other than images must be under 1.5 MB. Share bigger files (video, PSD, ZIP) as a link instead.');
        const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('That file could not be read.')); r.readAsDataURL(file); });
        pendingFile[matchId] = { name: file.name, type: file.type, isImage: false, dataUrl };
      }
      sfx('click');
    } catch (e) { alert(e.message); }
    rerender();
  };
  window.clearSubmissionFile = function (matchId) { delete pendingFile[matchId]; rerender(); };

  window.esportsSubmit = async function (matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m || m.status !== 'in_progress') return;
    if (submitBlock(m)) { sfx('loginError'); updateSubmitGate(matchId); return; }
    const link = safeUrl((document.getElementById('cs-link') || {}).value);
    const rawLink = ((document.getElementById('cs-link') || {}).value || '').trim();
    const notes = ((document.getElementById('cs-notes') || {}).value || '').trim().slice(0, 600);
    const twistClaimed = !!((document.getElementById('cs-twist-claim') || {}).checked);
    if (rawLink && !link) { alert('Links must start with https:// so judges can open them.'); return; }
    const file = pendingFile[matchId] || null;
    if (!link && !file) { sfx('loginError'); alert('Add a link to your work or upload a file, so judges can see it.'); return; }
    if (isSprint(m) && !link) { sfx('loginError'); alert('Add a link to your demo, so people can try it.'); return; }
    const c = m.contestants.find((x) => x.id === myId()); if (!c) return;
    const btn = document.getElementById('cs-submit'); if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
    let fileRef = null;
    if (file) {
      const key = subKey(m.id, c.id);
      const ok = await supabaseSave(key, { dataUrl: file.dataUrl, name: file.name, at: now() });
      if (!ok) { alert('Your file did not upload. Check your connection and try again, or share a link instead.'); if (btn) { btn.disabled = false; btn.textContent = 'Submit entry'; } return; }
      subCache[key] = file.dataUrl;
      fileRef = { name: file.name, type: file.type, isImage: file.isImage, key };
    }
    const dk = (drafts[matchId] || {}).kind; const fromNexus = !!(drafts[matchId] || {}).nexus && link === safeUrl((drafts[matchId] || {}).link);
    c.submission = { link, notes, file: fileRef, twistClaimed, kind: fromNexus ? (dk || '') : '', nexus: fromNexus, submittedAt: now(), secsLeft: Math.max(0, Math.round(((m.endsAt || now()) - now()) / 1000)) };
    if (isSprint(m)) c.submission.board = SP.cleanBoard(boardOf(m, myEntry(m), true));
    delete pendingFile[matchId]; delete drafts[matchId];
    sfx('correct');
    if (m.playMode === 'solo') { finishMatch(m, c.id); return; }
    touch(m); autoAdvance(); push(); rerender();
  };

  function finishMatch(m, winnerId) {
    m.status = 'completed'; m.winner = winnerId || null; m.completedAt = now();
    esportsState.view = 'results';
    touch(m); push();
    if (winnerId && winnerId === myId()) { sfx('victory'); ann(m.playMode === 'solo' ? 'congrats' : 'win', m, true); }
    rerender();
  }

  window.esportsEndSubmissions = function (matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m || m.status !== 'in_progress') return;
    if (m.playMode !== 'solo' && m.hostId !== myId()) return;
    m.endsAt = Math.min(m.endsAt || now(), now());
    autoAdvance(true);
  };

  // Any device may move a match on when its condition is met; status only moves forward, so this is safe to repeat.
  function autoAdvance(force) {
    let moved = false;
    esportsState.matches.forEach((m) => {
      if (!m.v) return;
      const t = now();
      if (m.status === 'in_progress') {
        const es = entriesOf(m);
        const allIn = m.playMode !== 'solo' && es.length > 0 && es.every((e) => e.submission);
        if (t >= (m.endsAt || Infinity) || allIn) {
          if (m.playMode === 'solo') { const c = m.contestants[0]; m.status = 'completed'; m.winner = c && c.submission ? c.id : null; m.completedAt = t; }
          else if (!es.some((e) => e.submission)) { m.status = 'completed'; m.winner = null; m.completedAt = t; }
          else { m.status = 'compliance_review'; m.reviewAt = t; }
          touch(m); moved = true;
          if (m.id === esportsState.activeMatch) { sfx('timeout'); ann('timeout', m, true); }
        }
      } else if (m.status === 'compliance_review' && t - (m.reviewAt || t) > autoMs(m)) {
        entriesOf(m).forEach((e) => { if (e.submission && !statusOf(e)) { e.owner.complianceStatus = passRate(m, e).rate >= 0.5 ? 'approved' : 'flagged'; e.owner.complianceAt = t; } });
        m.status = 'judging'; m.judgingAt = t; touch(m); moved = true;
      } else if (m.status === 'judging') {
        const voters = votersOf(m); const votes = m.votes || {};
        const allVoted = voters.length > 0 && voters.every((id) => votes[id]);
        if (allVoted || t - (m.judgingAt || t) > autoMs(m)) { decide(m); moved = true; }
      }
    });
    if (moved || force) { push(); rerender(); }
  }
  // demos take longer to open than pictures, so a sprint gets a minute per entry
  const autoMs = (m) => isSprint(m) ? SP.phaseMs(entriesOf(m).filter((e) => e.submission).length, REVIEW_AUTO_MS) : REVIEW_AUTO_MS;
  function votersOf(m) {
    // everyone who can vote for at least one entry that is not their own
    const es = entriesOf(m).filter((e) => e.submission && statusOf(e) !== 'disqualified');
    return (m.contestants || []).filter((c) => es.some((e) => !e.members.some((x) => x.id === c.id))).map((c) => c.id);
  }
  function decide(m) {
    const t = tally(m);
    const es = entriesOf(m).filter((e) => e.submission && statusOf(e) !== 'disqualified');
    es.sort((a, b) => (t[b.key] || 0) - (t[a.key] || 0) || passRate(m, b).rate - passRate(m, a).rate || a.submission.submittedAt - b.submission.submittedAt);
    m.status = 'completed'; m.winner = es.length ? es[0].key : null; m.completedAt = now();
    touch(m);
    if (m.id === esportsState.activeMatch) { esportsState.view = 'results'; const mine = myEntry(m); if (mine && mine.key === m.winner) { sfx('victory'); ann('win', m, true); } else ann('congrats', m, true); }
  }
  window.esportsFinalizeMatch = function (matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m || m.status !== 'judging' || m.hostId !== myId()) return;
    decide(m); push(); rerender();
  };

  // review
  window.csPeerVerdict = function (matchId, entryKey, item, verdict) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m || m.status !== 'compliance_review') return;
    const e = entriesOf(m).find((x) => x.key === entryKey); if (!e || e.members.some((c) => c.id === myId())) return;
    m.peerReviews = m.peerReviews || {}; const per = m.peerReviews[entryKey] = m.peerReviews[entryKey] || {};
    const mine = Object.assign({ verdicts: {} }, per[myId()] || {}); mine.verdicts = Object.assign({}, mine.verdicts);
    if (item === 'twist') mine.twist = verdict; else mine.verdicts[item] = verdict;
    mine.at = now(); per[myId()] = mine;
    sfx('click'); commit(m);
  };
  window.csHostDecision = function (matchId, entryKey, decision) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m || m.hostId !== myId()) return;
    const e = entriesOf(m).find((x) => x.key === entryKey); if (!e) return;
    if (decision === 'disqualified' && !confirm('Disqualify ' + e.label + '? Their entry will not be voted on and earns nothing.')) return;
    e.owner.complianceStatus = decision; e.owner.complianceAt = now();
    sfx('click'); commit(m);
  };
  window.csApproveRest = function (matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m || m.hostId !== myId()) return;
    entriesOf(m).forEach((e) => { if (e.submission && !statusOf(e)) { e.owner.complianceStatus = 'approved'; e.owner.complianceAt = now(); } });
    sfx('correct'); commit(m);
  };
  window.advanceToJudging = function (matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m || m.hostId !== myId() || m.status !== 'compliance_review') return;
    entriesOf(m).forEach((e) => { if (e.submission && !statusOf(e)) { e.owner.complianceStatus = 'approved'; e.owner.complianceAt = now(); } });
    m.status = 'judging'; m.judgingAt = now(); sfx('voteCall'); ann('vote', m); commit(m);
  };

  // voting: one vote per player, can change it, must open every entry first
  const viewed = {}; // matchId -> Set(entryKey)
  window.csViewEntry = function (matchId, entryKey) {
    (viewed[matchId] = viewed[matchId] || new Set()).add(entryKey); sfx('click'); rerender();
  };
  window.esportsVote = function (matchId, entryKey) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m || m.status !== 'judging') return;
    const e = entriesOf(m).find((x) => x.key === entryKey);
    if (!e || e.members.some((c) => c.id === myId()) || statusOf(e) === 'disqualified') return;
    if (!m.contestants.some((c) => c.id === myId())) return;
    const others = entriesOf(m).filter((x) => x.submission && statusOf(x) !== 'disqualified' && !x.members.some((c) => c.id === myId()));
    const seen = viewed[m.id] || new Set();
    if (!others.every((x) => seen.has(x.key))) { sfx('loginError'); alert('Open every entry before you vote.'); return; }
    m.votes = m.votes || {}; m.votes[myId()] = { to: entryKey, at: now() };
    sfx('correct'); touch(m); autoAdvance(); push(); rerender();
  };

  // rewards: proposed to PFLX once per match per player
  function rewardFor(m, e) {
    if (!e || !e.submission || statusOf(e) === 'disqualified') return { part: 0, win: 0, twist: 0, daily: 0, total: 0, won: false };
    const mult = m.xcMult || 1;
    const won = m.playMode !== 'solo' && m.winner === e.key;
    const part = Math.round((m.participationXC || 100) * mult);
    const win = won ? Math.round((m.winnerXC || m.baseXC || 0) * mult) : 0;
    const twist = twistMet(m, e) ? Math.round((m.participationXC || 100) * 0.5 * mult) : 0;
    const daily = m.daily ? Math.round(part * 0.25) : 0;
    return { part, win, twist, daily, total: part + win + twist + daily, won };
  }
  let awarded = {}; try { awarded = JSON.parse(localStorage.getItem('pflx_cs_awarded') || '{}') || {}; } catch (e) { awarded = {}; }
  function settle(m) {
    if (!m || m.status !== 'completed' || !m.v || !me()) return;
    const k = m.id + ':' + myId(); if (awarded[k]) return;
    loadRecord();
    if (!record.loaded) return; // wait for this player's record so another device's award isn't repeated
    if (!m.contestants.some((c) => c.id === myId())) return;
    if ((record.log || []).some((x) => x.m === m.id)) { awarded[k] = 1; return; }
    awarded[k] = now(); try { localStorage.setItem('pflx_cs_awarded', JSON.stringify(awarded)); } catch (e) {}
    const e = myEntry(m); const r = rewardFor(m, e);
    if (r.total > 0) {
      const badgeId = r.won ? ((m.badges && m.badges.winnerBadges) || [])[0] : null;
      const b = badgeId ? (PFLX_BADGES.find((x) => x.id === badgeId) || { id: badgeId, name: 'Battle Arena Champion' }) : null;
      if (window.parent !== window) arenaPostAward(myId(), { xc: r.total, reason: 'arena.showdown.' + m.modeId + (r.won ? '.win' : '.entry'), badge: b ? { id: b.id, name: b.name, category: b.type || 'primary' } : null });
      else { me().xc = (me().xc || 0) + r.total; try { exoSyncFromAward(myId(), r.total); } catch (er) {} }
    }
    logResult({ m: m.id, mode: m.modeId, at: now(), day: dayKey(m.completedAt || now()), entered: !!(e && e.submission && statusOf(e) !== 'disqualified'), won: r.won, xc: r.total, daily: m.daily || null }).catch(() => {});
  }

  // ═══════════════════ NAVIGATION ═══════════════════
  window.esportsGoHub = function () {
    esportsState.view = 'hub'; esportsState.selectedMode = null; esportsState.activeMatch = null;
    try { stopLobbyMusic(); } catch (e) {}
    sfx('navigate'); rerender(); window.scrollTo(0, 0);
  };
  window.esportsSelectMode = function (modeId) {
    esportsState.selectedMode = modeOf(modeId); esportsState.view = 'lobby';
    esportsState.selectedDiff = esportsState.selectedDiff || 'cadet'; esportsState.selectedPlay = esportsState.selectedPlay || 'solo';
    sfx('modeSelect'); try { startLobbyMusic(modeId); } catch (e) {}
    rerender(); window.scrollTo(0, 0);
  };
  window.csOpenMatch = function (matchId) { esportsState.activeMatch = matchId; esportsState.view = 'match'; sfx('click'); rerender(); window.scrollTo(0, 0); };
  window.saveEsportsState = function () { push(); };

  // keep the active match's view in step with its status
  function viewFor(m) {
    if (!m) return 'hub';
    if (m.status === 'compliance_review') return 'compliance_review';
    if (m.status === 'judging') return 'judging';
    if (m.status === 'completed') return 'results';
    return 'match';
  }

  // ═══════════════════ RENDER ═══════════════════
  let rerenderQueued = false;
  function rerender() {
    if (state.screen !== 'esports' || rerenderQueued) return;
    // don't wipe what a player is typing; the clock still updates in place
    const a = document.activeElement;
    if (a && (a.id === 'cs-link' || a.id === 'cs-notes' || a.id === 'esports-match-title' || a.hasAttribute('data-cs-box'))) {
      // wait a moment after leaving the box: a click on a button, or the next box, must land first
      rerenderQueued = true; a.addEventListener('blur', () => setTimeout(() => { rerenderQueued = false; rerender(); }, 250), { once: true }); return;
    }
    render();
  }

  function phaseRail(m) {
    const steps = m.playMode === 'solo' ? [['open', 'Brief'], ['in_progress', 'Create'], ['completed', 'Results']]
      : [['open', 'Lobby'], ['in_progress', 'Create'], ['compliance_review', 'Check'], ['judging', 'Vote'], ['completed', 'Results']];
    const cur = RANK[m.status] || 0;
    return '<ol class="cs-rail" aria-label="Battle phases">' + steps.map(([s, label]) => {
      const r = RANK[s]; const st = r < cur ? 'done' : r === cur ? 'now' : '';
      return `<li class="${st}"${st === 'now' ? ' aria-current="step"' : ''}><span class="cs-rail-dot"></span>${label}</li>`;
    }).join('') + '</ol>';
  }

  function topBar(m, opts) {
    const left = m.status === 'in_progress' ? Math.max(0, (m.endsAt || now()) - now()) : m.timeMins * 60000;
    const pct = m.status === 'in_progress' ? Math.max(0, Math.min(100, left / (m.timeMins * 60000) * 100)) : 100;
    const col = pct > 50 ? 'var(--pflx-green)' : pct > 20 ? 'var(--pflx-gold)' : 'var(--pflx-red)';
    return `<div class="cs-top" style="--acc:${esc(m.modeColor)}">
      <button type="button" class="cs-back" onclick="${opts && opts.leave ? `csLeaveMatch('${m.id}')` : 'esportsGoHub()'}">← Showdown</button>
      <div class="cs-top-mode"><span class="cs-top-icon" aria-hidden="true">${esc(m.modeIcon)}</span><div><div class="cs-top-name">${esc(m.daily ? "Today's Brief · " + m.modeName : m.modeName)}</div><div class="cs-top-sub">${esc(tierOf(m.difficulty).name)} · ${esc(playOf(m.playMode).name)}</div></div></div>
      ${phaseRail(m)}
      <div class="cs-clock${m.status === 'in_progress' && left <= 60000 ? ' urgent' : ''}" role="timer" aria-label="Time left"><div class="cs-clock-val" id="cs-clock" style="color:${col}">${fmtClock(left)}</div><div class="cs-clock-lbl">${m.status === 'in_progress' ? 'left' : m.status === 'open' ? 'on the clock' : 'time up'}</div></div>
      <div class="cs-bar"><div class="cs-bar-fill" id="cs-bar" style="width:${pct}%;background:${col}"></div></div>
    </div>`;
  }

  function hub() {
    loadRecord();
    const s = stats();
    const b = dailyBrief();
    const p = me();
    const live = esportsState.matches.filter((m) => m.v && m.playMode !== 'solo' && (m.status === 'open' || m.status === 'in_progress') && isModeEnabled(m.modeId));
    const mine = esportsState.matches.filter((m) => m.v && m.status !== 'completed' && m.contestants.some((c) => c.id === myId()) && !(m.playMode === 'solo' && m.status === 'open' && now() - m.createdAt > 3600000));
    const recent = esportsState.matches.filter((m) => m.status === 'completed' && m.contestants.some((c) => c.id === myId())).slice(0, 5);
    const bestMode = s.best && modeOf(s.best);

    const liveRows = live.slice(0, 6).map((m) => {
      const joined = m.contestants.some((c) => c.id === myId());
      const full = m.contestants.length >= m.maxContestants;
      const left = m.status === 'in_progress' ? fmtClock((m.endsAt || 0) - now()) + ' left' : 'Waiting to start';
      const action = joined ? `<button type="button" class="cs-btn cs-btn-ghost" onclick="csOpenMatch('${m.id}')">Open</button>`
        : m.status === 'open' && !full ? `<button type="button" class="cs-btn" onclick="esportsJoinMatch('${m.id}')">Join</button>`
        : `<span class="cs-chip">${m.status === 'open' ? 'Full' : 'In progress'}</span>`;
      return `<div class="cs-live-row" style="--acc:${esc(m.modeColor)}"><span class="cs-live-icon" aria-hidden="true">${esc(m.modeIcon)}</span>
        <div class="cs-live-info"><div class="cs-live-title">${esc(m.title)}</div><div class="cs-live-meta">${esc(m.modeName)} · ${esc(playOf(m.playMode).name)} · ${m.contestants.length}/${m.maxContestants} · ${esc(left)}</div></div>${action}</div>`;
    }).join('');

    const mineRows = mine.slice(0, 3).map((m) => `<button type="button" class="cs-resume" onclick="csOpenMatch('${m.id}')" style="--acc:${esc(m.modeColor)}"><span aria-hidden="true">${esc(m.modeIcon)}</span> Back to <b>${esc(m.title)}</b> <span class="cs-chip">${esc({ open: 'Lobby', in_progress: 'Creating', compliance_review: 'Check', judging: 'Vote' }[m.status] || '')}</span></button>`).join('');

    const feature = ESPORTS_MODES.find((m) => isSprint({ modeId: m.id }) && isModeEnabled(m.id));
    const cards = ESPORTS_MODES.filter((m) => m !== feature && isModeEnabled(m.id)).map((m) => {
      const st = s.by[m.id] || { entries: 0, wins: 0 };
      const r = rankFor(st);
      return `<button type="button" class="cs-disc" onclick="esportsSelectMode('${m.id}')" style="--acc:${esc(m.color)}">
        ${isHostUser(p) ? `<span class="cs-disc-edit" role="button" tabindex="0" aria-label="Edit ${esc(m.name)} settings" onclick="event.stopPropagation();openModeSettings('${m.id}')" onkeydown="if(event.key==='Enter'){event.stopPropagation();openModeSettings('${m.id}')}">⚙</span>` : ''}
        <span class="cs-disc-icon" aria-hidden="true">${esc(m.icon)}</span>
        <span class="cs-disc-name">${esc(m.name)}</span>
        <span class="cs-disc-path">${esc(m.pathway)}</span>
        <span class="cs-disc-desc">${esc(m.desc)}</span>
        <span class="cs-disc-rank"><span class="cs-rank cs-rank-${r.rank.id}">${r.rank.name}</span><span class="cs-disc-rec">${st.entries} ${st.entries === 1 ? 'entry' : 'entries'} · ${st.wins} ${st.wins === 1 ? 'win' : 'wins'}</span></span>
        <span class="cs-prog" aria-hidden="true"><span style="width:${Math.round(r.pct * 100)}%"></span></span>
        <span class="cs-disc-next">${r.rank.next ? esc(r.hint) + ' to ' + r.rank.next : 'Top rank reached'}</span>
      </button>`;
    }).join('');

    const recentRows = recent.map((m) => {
      const e = myEntry(m); const r = rewardFor(m, e);
      const res = !e || !e.submission ? 'No entry' : m.playMode === 'solo' ? 'Completed' : (m.winner === e.key ? 'Won' : 'Entered');
      return `<button type="button" class="cs-recent" onclick="csOpenMatch('${m.id}')"><span aria-hidden="true">${esc(m.modeIcon)}</span><span class="cs-recent-t">${esc(m.title)}</span><span class="cs-chip ${res === 'Won' ? 'gold' : ''}">${res}</span><span class="cs-recent-xc">${r.total ? '+' + r.total + ' XC' : ''}</span></button>`;
    }).join('');

    return `<div class="cs-wrap">
      <button type="button" class="cs-back" onclick="goHome()">← Arena</button>
      <section class="cs-hero" style="background-image:linear-gradient(90deg,rgba(7,6,15,.9) 0%,rgba(7,6,15,.55) 45%,rgba(7,6,15,0) 70%),url('${COVER}')">
        <div class="cs-hero-kick">PFLX Battle Arena</div>
        <h2 class="cs-hero-title">Creator Showdown</h2>
        <p class="cs-hero-sub">Get a brief. Beat the clock. Let the room decide.</p>
        <div class="cs-stats" aria-label="Your Showdown record">
          <div class="cs-stat"><b>${s.entries}</b><span>Entries</span></div>
          <div class="cs-stat"><b>${s.wins}</b><span>Wins</span></div>
          <div class="cs-stat"><b>${s.streak}${s.streak ? ' 🔥' : ''}</b><span>Day streak</span></div>
          <div class="cs-stat"><b>${bestMode ? esc(bestMode.icon) : '—'}</b><span>${bestMode ? esc(bestMode.name) : 'Best discipline'}</span></div>
        </div>
      </section>
      ${mineRows ? `<div class="cs-resume-row">${mineRows}</div>` : ''}
      <div class="cs-split">
        ${b ? `<section class="cs-daily" style="--acc:${esc(b.mode.color)}" aria-labelledby="cs-daily-h">
          <div class="cs-sec-kick">Today's Brief · ${esc(b.mode.icon)} ${esc(b.mode.name)}${b.pack ? ' · ' + esc(challengeOf(b.challenge).name) : ''}</div>
          <h3 id="cs-daily-h" class="cs-daily-prompt">${esc(b.prompt)}</h3>
          ${b.pack ? `<p class="cs-daily-pack">🎒 ${esc(b.pack.name)} · ${esc(b.pack.soFar)}</p>` : `<div class="cs-daily-kit">${(b.kit ? b.kit.items : []).map((it) => `<span class="cs-chip"><b>${esc(it.label)}</b> ${esc(it.value)}</span>`).join('')}</div>`}
          <div class="cs-daily-foot"><span>Same brief for every creator today · ${getEsportsTimer(b.mode.id, 'cadet')} min · +25% XC</span>
            ${s.dailyDone ? '<span class="cs-chip gold">Done today ✓</span>' : `<button type="button" class="cs-btn cs-btn-gold" onclick="csStartDaily()">Take today's brief</button>`}</div>
        </section>` : ''}
        <section class="cs-live" aria-labelledby="cs-live-h">
          <div class="cs-sec-head"><h3 id="cs-live-h" class="cs-sec-title"><span class="cs-live-dot" aria-hidden="true"></span>Live battles</h3><span class="cs-sec-note">Updates by itself</span></div>
          ${liveRows || '<div class="cs-empty">No open battles right now. Pick a discipline below and open one; it shows up here for everyone.</div>'}
        </section>
      </div>
      ${feature ? sprintFeature(feature, s.by[feature.id], isHostUser(p)) : ''}
      <div class="cs-sec-head"><h3 class="cs-sec-title">Disciplines</h3><span class="cs-sec-note">Rank up in each by entering and winning</span></div>
      <div class="cs-discs">${cards}</div>
      ${recentRows ? `<div class="cs-sec-head"><h3 class="cs-sec-title">Your recent battles</h3></div><div class="cs-recents">${recentRows}</div>` : ''}
    </div>`;
  }

  function lobby() {
    const mode = esportsState.selectedMode; if (!mode) return hub();
    const s = stats(); const st = s.by[mode.id] || { entries: 0, wins: 0 }; const r = rankFor(st);
    const diff = esportsState.selectedDiff || 'cadet', play = esportsState.selectedPlay || 'solo';
    const tier = mode.tiers.find((t) => t.diff === diff) || mode.tiers[0];
    const mins = getEsportsTimer(mode.id, diff), mult = getEsportsXcMult(mode.id, diff);
    const cfg = esportsHostConfig[mode.id] || {};
    const part = Math.round((cfg.participationXC || 100) * mult), win = Math.round((cfg.winnerXC || getEsportsBaseXc(mode.id)) * mult);
    const openHere = esportsState.matches.filter((m) => m.v && m.modeId === mode.id && m.status === 'open' && m.playMode !== 'solo');
    const pk = packFor(mode.id), chal = esportsState.selectedChallenge || 'continue';
    const seg = (items, cur, fn) => items.map((x) => `<button type="button" class="cs-seg${x.id === cur ? ' on' : ''}" aria-pressed="${x.id === cur}" onclick="${fn}('${x.id}')">${x.html}</button>`).join('');
    const diffs = DIFF_TIERS.map((d) => ({ id: d.id, html: `<span class="cs-seg-t" style="${d.id === diff ? 'color:' + d.color : ''}">${esc(d.icon)} ${esc(d.name)}</span><span class="cs-seg-s">${getEsportsTimer(mode.id, d.id)} min · ${getEsportsXcMult(mode.id, d.id)}× XC</span>` }));
    const plays = PLAY_MODES.map((p) => ({ id: p.id, html: `<span class="cs-seg-t">${esc(p.icon)} ${esc(p.name)}</span><span class="cs-seg-s">${esc({ solo: 'Practice on your own', multiplayer: 'Free-for-all, 2 to 8', coop: 'Two squads, one entry each' }[p.id])}</span>` }));
    const launch = { solo: 'Start practice', multiplayer: 'Open a battle room', coop: 'Open a squad battle' }[play];
    const openRows = openHere.map((m) => `<div class="cs-live-row" style="--acc:${esc(m.modeColor)}"><div class="cs-live-info"><div class="cs-live-title">${esc(m.title)}</div><div class="cs-live-meta">${esc(playOf(m.playMode).name)} · ${esc(tierOf(m.difficulty).name)} · ${m.timeMins} min · ${m.contestants.length}/${m.maxContestants}</div></div>${m.contestants.some((c) => c.id === myId()) ? `<button type="button" class="cs-btn cs-btn-ghost" onclick="csOpenMatch('${m.id}')">Open</button>` : `<button type="button" class="cs-btn" onclick="esportsJoinMatch('${m.id}')">Join</button>`}</div>`).join('');
    return `<div class="cs-wrap" style="--acc:${esc(mode.color)}">
      <button type="button" class="cs-back" onclick="esportsGoHub()">← Showdown</button>
      <section class="cs-mode-hero"${cfg.coverImage ? ` style="background-image:linear-gradient(90deg,rgba(7,6,15,.95),rgba(7,6,15,.55)),url('${esc(cfg.coverImage)}')"` : ''}>
        <span class="cs-mode-icon" aria-hidden="true">${esc(mode.icon)}</span>
        <div class="cs-mode-text"><h2 class="cs-mode-name">${esc(mode.name)}</h2><p>${esc(mode.desc)}</p></div>
        <div class="cs-mode-rank"><span class="cs-rank cs-rank-${r.rank.id}">${r.rank.name}</span><span class="cs-prog"><span style="width:${Math.round(r.pct * 100)}%"></span></span><span class="cs-disc-next">${r.rank.next ? esc(r.hint) + ' to ' + r.rank.next : 'Top rank'}</span></div>
      </section>
      <div class="cs-lobby">
        <div class="cs-lobby-main">
          <h3 class="cs-step">1 · Pick your level</h3><div class="cs-segs">${seg(diffs, diff, 'esportsSetDiff')}</div>
          <h3 class="cs-step">2 · Pick how to play</h3><div class="cs-segs">${seg(plays, play, 'esportsSetPlay')}</div>
          ${pk ? `<h3 class="cs-step">3 · Pick the challenge</h3><div class="cs-segs">${seg(CHALLENGES.map((c) => ({ id: c.id, html: `<span class="cs-seg-t">${esc(c.icon)} ${esc(c.name)}</span><span class="cs-seg-s">${esc(c.sub)}</span>` })), chal, 'csSetChallenge')}</div>
          <div class="cs-packcard"><div class="cs-sec-kick">🎒 Everyone gets the same pack</div><div class="cs-packcard-n">${esc(pk.name)}</div>
            <p class="cs-packcard-p">${esc(chal === 'continue' ? 'The story so far: ' + pk.soFar : pk.world)}</p>
            <div class="cs-packcard-thumbs">${packThumbs(pk, 6)}</div>
            <p class="cs-sum-note">${chal === 'remix' ? 'You get a style when the brief opens.' : 'The full brief opens when the clock starts.'} Build with the pack in Nexus Studio${pk.studio ? ' (' + esc({ sound: 'Sound', art: 'Art', video: 'Video', world: '3D & Games', design: 'Design' }[pk.studio] || pk.studio) + ')' : ''}.</p></div>` : ''}
          ${isSprint({ modeId: mode.id }) ? sprintPlan(mins) : ''}
          ${play !== 'solo' ? `<label class="cs-field"><span>Room name (optional)</span><input id="esports-match-title" type="text" maxlength="40" value="${esc(drafts._title || '')}" oninput="csDraft('_title',null,this.value)" placeholder="${esc(mode.name)} Battle"></label>` : ''}
        </div>
        <aside class="cs-lobby-side">
          <div class="cs-sum-row"><span>Clock</span><b>${mins} min</b></div>
          <div class="cs-sum-row"><span>Tools</span><b>${esc(tier.tools.join(', '))}</b></div>
          <div class="cs-sum-row"><span>For entering</span><b>+${part} XC</b></div>
          ${play !== 'solo' ? `<div class="cs-sum-row"><span>For winning</span><b>+${win} XC</b></div>` : ''}
          <div class="cs-sum-row"><span>Plot twist met</span><b>+${Math.round(part * 0.5)} XC</b></div>
          <p class="cs-sum-note">${play === 'solo' ? 'You get a sealed brief. Start the clock to open it. You can swap it once in the first 45 seconds.' : 'The brief stays sealed until the host starts the clock. Then everyone builds, checks each other\u2019s work against the brief, and votes.'}</p>
          <button type="button" class="cs-btn cs-btn-gold cs-btn-big" onclick="esportsCreateMatch((document.getElementById('esports-match-title')||{}).value||'')">${launch}</button>
          ${isHostUser(me()) ? renderSchedulePanel(mode.id) : ''}
        </aside>
      </div>
      ${openRows ? `<div class="cs-sec-head"><h3 class="cs-sec-title"><span class="cs-live-dot" aria-hidden="true"></span>Open rooms in ${esc(mode.name)}</h3></div>${openRows}` : ''}
    </div>`;
  }

  function people(m) {
    if (m.playMode === 'coop') {
      return ['A', 'B'].map((t) => { const mem = m.contestants.filter((c) => (c.team || 'A') === t); const e = entriesOf(m).find((x) => x.team === t);
        return `<div class="cs-squad"><div class="cs-squad-h">Squad ${t}${e && e.submission ? ' <span class="cs-chip green">Submitted</span>' : ''}</div>${mem.map((c) => `<div class="cs-person"><span class="cs-av">${avatarHtml(c)}</span>${nameOf(c)}${c.id === myId() ? ' <small>(you)</small>' : ''}</div>`).join('') || '<div class="cs-empty-s">Nobody yet</div>'}</div>`; }).join('');
    }
    return m.contestants.map((c) => `<div class="cs-person${c.submission ? ' in' : ''}"><span class="cs-av">${avatarHtml(c)}</span>${nameOf(c)}${c.id === myId() ? ' <small>(you)</small>' : ''}${c.id === m.hostId && m.playMode !== 'solo' ? ' <span class="cs-chip">Host</span>' : ''}${c.submission ? ' <span class="cs-chip green">In ✓</span>' : ''}</div>`).join('');
  }

  function waitingRoom(m) {
    const isHost = m.hostId === myId();
    const solo = m.playMode === 'solo';
    const mine = m.contestants.find((c) => c.id === myId());
    return `<div class="cs-wrap cs-match" style="--acc:${esc(m.modeColor)}">
      ${topBar(m, { leave: !solo && !isHost })}
      <div class="cs-sealed">
        <div class="cs-seal" aria-hidden="true">🔒</div>
        <div class="cs-sec-kick">${esc(m.title)}</div>
        <h3 class="cs-sealed-h">${isSprint(m) ? 'The spinner is ready' : 'Your brief is sealed'}</h3>
        <p class="cs-sealed-p">${solo ? 'When you start, the brief opens and the ' + m.timeMins + '-minute clock begins. Halfway through, a plot twist drops for bonus XC.' : esc(hype('open', m)) + ' The brief opens for everyone at the same moment.'}</p>
        <div class="cs-tools-row"><span>Tools:</span> ${m.tools.map((t) => `<span class="cs-chip">${esc(t)}</span>`).join('')}</div>
        ${m.pack ? `<div class="cs-tools-row"><span>Challenge:</span> <span class="cs-chip">${esc(challengeOf(m.challenge).icon)} ${esc(challengeOf(m.challenge).name)}</span> <span class="cs-chip">🎒 ${esc(m.pack.name)}</span></div>` : ''}
        ${solo || isHost ? `<button type="button" class="cs-btn cs-btn-gold cs-btn-big" onclick="esportsStartMatch('${m.id}')">Start the clock</button>` : '<div class="cs-wait"><span class="cs-spin" aria-hidden="true"></span>Waiting for the host to start…</div>'}
        ${m.playMode === 'coop' && mine ? `<button type="button" class="cs-btn cs-btn-ghost" onclick="csSwitchTeam('${m.id}')">Switch to Squad ${mine.team === 'B' ? 'A' : 'B'}</button>` : ''}
      </div>
      ${solo ? '' : `<section class="cs-panel"><h3 class="cs-panel-h">${m.playMode === 'coop' ? 'Squads' : 'Creators'} (${m.contestants.length}/${m.maxContestants})</h3><div class="cs-people${m.playMode === 'coop' ? ' two' : ''}">${people(m)}</div>
        <p class="cs-sum-note">Others can join from Live battles on the Showdown home${m.playMode === 'coop' ? '. Each squad sends one entry.' : '.'}</p></section>`}
    </div>`;
  }

  function matchView(m) {
    if (m.status === 'open') return waitingRoom(m);
    const kit = (m.materialKit && m.materialKit.items) || [];
    const c = checks[m.id] || {};
    const left = Math.max(0, (m.endsAt || now()) - now());
    const half = (m.timeMins * 60000) / 2;
    const twistOpen = m.twist && left <= half;
    const e = myEntry(m);
    const isHost = m.hostId === myId();
    const g = checksDone(m);
    const canSwap = m.playMode === 'solo' && m.swapsLeft > 0 && now() - (m.startedAt || 0) <= SWAP_WINDOW_MS;
    const f = pendingFile[m.id];
    const dr = drafts[m.id] || {};
    let entry;
    if (!e) entry = `<section class="cs-panel"><h3 class="cs-panel-h">Watching</h3><p class="cs-sum-note">You're not in this battle. You can watch it here.</p></section>`;
    else if (e.submission) {
      const sub = e.submission;
      entry = `<section class="cs-panel cs-done"><h3 class="cs-panel-h">✓ ${m.playMode === 'coop' ? 'Your squad is in' : 'You\u2019re in'}</h3>
        ${sub.file && sub.file.isImage ? (fileSrc(sub.file) ? `<img class="cs-shot" src="${esc(fileSrc(sub.file))}" alt="Your entry">` : '<div class="cs-shot-ph">Loading image…</div>') : ''}
        ${sub.link ? mediaHtml(sub.link, sub.kind, 'Your entry') : ''}
        ${sub.link ? `<a class="cs-link" href="${esc(sub.link)}" target="_blank" rel="noopener">Open your link ↗</a>` : ''}
        ${sub.notes ? `<p class="cs-notes">${esc(sub.notes)}</p>` : ''}
        <p class="cs-sum-note">${m.playMode === 'solo' ? '' : 'Checking starts when everyone is in or the clock runs out.'}</p></section>`;
    } else {
      const pkm = packOfMatch(m);
      entry = `<section class="cs-panel cs-entry" aria-labelledby="cs-entry-h"><h3 id="cs-entry-h" class="cs-panel-h">Your entry${m.playMode === 'coop' ? ' (one per squad)' : ''}</h3>
        ${pkm || dr.nexus ? `<div class="cs-nexus${dr.nexus ? ' got' : ''}">${dr.nexus ? `<div class="cs-nexus-got">✓ Your Nexus Studio export arrived.</div>${mediaHtml(dr.link, dr.kind, 'Your entry')}`
          : `<button type="button" class="cs-btn cs-btn-gold cs-btn-big" onclick="csOpenNexus('${m.id}')">Open in Nexus Studio</button><p class="cs-sum-note">The pack loads in Nexus Studio by itself. When you're done, export and pick <b>Submit to Showdown</b>; it lands here.</p>`}</div>` : ''}
        <label class="cs-field"><span>Link to your work</span><input id="cs-link" type="url" inputmode="url" value="${esc(dr.link || '')}" oninput="csDraft('${m.id}','link',this.value)" placeholder="https://…  (${esc(modeOf(m.modeId) ? modeOf(m.modeId).submissionLabel : 'Share link')})"></label>
        <div class="cs-file${f ? ' has' : ''}">
          ${f ? `${f.isImage ? `<img src="${esc(f.dataUrl)}" alt="">` : '<span class="cs-file-ic" aria-hidden="true">📄</span>'}<span class="cs-file-n">${esc(f.name)}</span><button type="button" class="cs-btn cs-btn-ghost" onclick="clearSubmissionFile('${m.id}')">Remove</button>`
          : `<span class="cs-file-ic" aria-hidden="true">📎</span><span>Or upload a screenshot or file<br><small>Images are resized for judging. Other files up to 1.5 MB.</small></span>`}
          <input type="file" aria-label="Upload a file" accept="image/*,.pdf,.zip,.mp3,.wav,.txt,.json" onchange="handleSubmissionFileUpload('${m.id}',this)">
        </div>
        <label class="cs-field"><span>Notes for the judges (optional)</span><textarea id="cs-notes" maxlength="600" rows="3" oninput="csDraft('${m.id}','notes',this.value)" placeholder="What should people notice?">${esc(dr.notes || '')}</textarea></label>
        ${twistOpen ? `<label class="cs-twist-claim"><input type="checkbox" id="cs-twist-claim" ${dr.twist ? 'checked' : ''} onchange="csDraft('${m.id}','twist',this.checked)"> I met the plot twist</label>` : ''}
        <div class="cs-submit-row"><span id="cs-submit-note" class="cs-sum-note" aria-live="polite">${esc(submitNote(m))}</span>
          <button type="button" id="cs-submit" class="cs-btn cs-btn-gold cs-btn-big" ${submitBlock(m) ? 'disabled' : ''} onclick="esportsSubmit('${m.id}')">Submit entry</button></div>
        <details class="cs-rec"><summary>Record your process (optional, stays on this device)</summary>${renderRecordingControls(m.id)}</details>
      </section>`;
    }
    if (isSprint(m)) return sprintView(m, { e, entry, kit, checks: c, g, canSwap, twistOpen, half, isHost });
    return `<div class="cs-wrap cs-match" style="--acc:${esc(m.modeColor)}">
      ${topBar(m)}
      <p class="cs-hype">${esc(hype('live', m))}</p>
      <div class="cs-match-grid">
        <div>
          <section class="cs-brief" aria-labelledby="cs-brief-h">
            <div class="cs-sec-kick">The brief${canSwap ? ` · <button type="button" class="cs-linkbtn" onclick="csSwapBrief('${m.id}')">Swap it (once)</button>` : ''}</div>
            <h3 id="cs-brief-h" class="cs-brief-prompt">${esc(m.prompt)}</h3>
            ${kit.length ? `<div class="cs-rules-h">${esc((m.materialKit && m.materialKit.label) || 'Rules')} · tick each one as you meet it (<span id="cs-rule-count">${g.done}/${g.total}</span>)</div>
            <div class="cs-rules">${kit.map((it, i) => `<button type="button" class="cs-rule${c[i] ? ' done' : ''}" data-cs-check="${i}" aria-pressed="${c[i] ? 'true' : 'false'}" onclick="csToggleCheck('${m.id}',${i})"><span class="cs-rule-box" aria-hidden="true"></span><span><b>${esc(it.label)}</b>${esc(it.value)}</span></button>`).join('')}</div>` : ''}
            ${m.twist ? (twistOpen ? `<div class="cs-twist open" role="status"><div class="cs-twist-k">⚡ Plot twist · bonus XC</div><div class="cs-twist-t">${esc(m.twist)}</div></div>`
              : `<div class="cs-twist"><div class="cs-twist-k">🔒 Plot twist</div><div class="cs-twist-t">Drops at ${fmtClock(half)} on the clock. Meet it for bonus XC.</div></div>`) : ''}
            <div class="cs-tools-row"><span>Tools:</span> ${m.tools.map((t) => `<span class="cs-chip">${esc(t)}</span>`).join('')}</div>
          </section>
          ${packPanel(m)}
          ${m.playMode !== 'solo' ? `<section class="cs-panel"><h3 class="cs-panel-h">${m.playMode === 'coop' ? 'Squads' : 'Creators'}</h3><div class="cs-people${m.playMode === 'coop' ? ' two' : ''}">${people(m)}</div></section>` : ''}
        </div>
        <div>${entry}
          ${SP && e && !e.submission ? coachPanel(m, anyCoach, {}) : ''}
          ${(isHost || m.playMode === 'solo') ? `<button type="button" class="cs-btn cs-btn-red" onclick="if(confirm('${m.playMode === 'solo' ? 'End this practice now?' : 'Stop the clock for everyone and start checking?'}'))esportsEndSubmissions('${m.id}')">${m.playMode === 'solo' ? 'End practice' : 'Stop the clock'}</button>` : ''}
        </div>
      </div>
    </div>`;
  }

  // ═══════════════════ PROTODEV SPRINT (a quick BrandBuilder) ═══════════════════
  // The board is what a player writes on the way: who, problem, idea, brand.
  // Alone it stays on this device until they submit. In co-op it is shared with the squad on the match.
  let sprintLocal = {}; try { sprintLocal = JSON.parse(localStorage.getItem('pflx_cs_sprint') || '{}') || {}; } catch (e) { sprintLocal = {}; }
  function saveSprintLocal() {
    const keys = Object.keys(sprintLocal).sort((a, b) => (sprintLocal[b].at || 0) - (sprintLocal[a].at || 0));
    keys.slice(20).forEach((k) => delete sprintLocal[k]);
    try { localStorage.setItem('pflx_cs_sprint', JSON.stringify(sprintLocal)); } catch (e) {}
  }
  const sprintKey = (id) => id + ':' + myId();
  const sprintMine = (id) => sprintLocal[sprintKey(id)] || (sprintLocal[sprintKey(id)] = { board: {}, step: 'discover', at: now() });
  function setSprintStep(id, step) { const x = sprintMine(id); x.step = step; x.at = now(); saveSprintLocal(); }
  function boardOf(m, e, live) {
    if (!e) return {};
    if (!live && e.submission && e.submission.board) return e.submission.board;
    if (m.playMode === 'coop') { const src = (m.boards || {})[e.key] || {}, out = {}; Object.keys(src).forEach((k) => { out[k] = src[k].v; }); return out; }
    return e.members.some((c) => c.id === myId()) ? sprintMine(m.id).board : {};
  }
  let boardPush = null;
  window.csBoard = function (matchId, field, value) {
    const m = esportsState.matches.find((x) => x.id === matchId); const e = m && myEntry(m); if (!e || m.status !== 'in_progress') return;
    if (m.playMode === 'coop') {
      m.boards = m.boards || {}; (m.boards[e.key] = m.boards[e.key] || {})[field] = { v: value, at: now() }; touch(m); mirrorLocal();
      clearTimeout(boardPush); boardPush = setTimeout(push, 1200);
    } else { const x = sprintMine(matchId); x.board[field] = value; x.at = now(); saveSprintLocal(); }
    document.querySelectorAll('[data-cs-live="' + field + '"]').forEach((el) => { el.textContent = value.trim() || el.getAttribute('data-empty') || ''; });
  };
  window.csSprintStep = function (matchId, step) {
    setSprintStep(matchId, step); sfx('click');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    rerender();
    setTimeout(() => { const h = document.getElementById('cs-sp-h'); if (h) { h.focus({ preventScroll: true }); h.scrollIntoView({ block: 'nearest' }); } }, 30);
  };

  function pitchCard(b, live) {
    const t = (id, empty) => `<span${live ? ` data-cs-live="${id}" data-empty="${esc(empty)}"` : ''}>${esc(b[id] || (live ? empty : ''))}</span>`;
    const row = (k, id, empty) => b[id] || live ? `<div class="cs-pitch-row"><dt>${k}</dt><dd>${t(id, empty)}</dd></div>` : '';
    return `<div class="cs-pitch"><div class="cs-pitch-n">${t('name', 'No name yet')}</div>${b.slogan || live ? `<div class="cs-pitch-s">${t('slogan', 'Slogan')}</div>` : ''}
      <dl>${row('For', 'who', '…')}${row('Problem', 'problem', '…')}${row('How we know', 'proof', '…')}${row('What if', 'whatif', '…')}</dl></div>`;
  }
  function spinChips(m) {
    const t = SP.topicOf(m.spin), i = SP.interestOf(m.spin);
    return `<div class="cs-spin-chips"><span class="cs-spin-chip"><span aria-hidden="true">${t.icon}</span> ${esc(t.name)} <small>SDG ${t.sdg}</small></span><span class="cs-spin-x" aria-hidden="true">×</span><span class="cs-spin-chip"><span aria-hidden="true">${i.icon}</span> ${esc(i.name)}</span></div>`;
  }
  function sprintFeature(mode, st, host) {
    st = st || { entries: 0, wins: 0 }; const r = rankFor(st);
    return `<section class="cs-feature" style="--acc:${esc(mode.color)}" aria-labelledby="cs-feature-h">
      <img class="cs-feature-art" src="${SP.ART}" alt="ProtoDev" loading="lazy">
      <div class="cs-feature-b"><div class="cs-sec-kick">New challenge · quick BrandBuilder</div>
        <h3 id="cs-feature-h" class="cs-mode-name">${esc(mode.name)}</h3><p>${esc(mode.desc)}</p>
        <div class="cs-tools-row">${SP.STEPS.map((s) => `<span class="cs-chip"><span aria-hidden="true">${s.icon}</span> ${esc(s.name)}</span>`).join('')}</div>
        <div class="cs-feature-foot"><button type="button" class="cs-btn cs-btn-gold cs-btn-big" onclick="esportsSelectMode('${mode.id}')">Enter the sprint</button>
          <span class="cs-rank cs-rank-${r.rank.id}">${r.rank.name}</span><span class="cs-disc-rec">${st.entries} ${st.entries === 1 ? 'entry' : 'entries'} · ${st.wins} ${st.wins === 1 ? 'win' : 'wins'}</span>
          ${host ? `<button type="button" class="cs-btn cs-btn-ghost" onclick="openModeSettings('${mode.id}')">Settings</button>` : ''}</div>
      </div></section>`;
  }
  function sprintPlan(mins) {
    const p = SP.plan(mins * 60000);
    return `<h3 class="cs-step">How the sprint runs</h3><ol class="cs-plan">${SP.STEPS.map((s, i) => `<li><span class="cs-plan-ic" aria-hidden="true">${s.icon}</span><span><b>${esc(s.name)}</b>${esc(s.goal)}</span><span class="cs-chip">${p[i].mins} min</span></li>`).join('')}</ol>`;
  }

  // ProtoDev: questions on screen at every step; the AI chat (X-Bot's ProtoDev X-Gem) opens once the idea is the player's own
  function coachPanel(m, step, b) {
    const making = !isSprint(m) || step.id === 'build' || step.id === 'demo';
    const canChat = making && (!isSprint(m) || SP.stepDone('ideate', b));
    const c = coachState[m.id] || '', p = packState[m.id] || '';
    return `<section class="cs-panel cs-coach" aria-labelledby="cs-coach-h"><div class="cs-coach-top"><img src="${SP.ICON}" alt=""><h3 id="cs-coach-h" class="cs-panel-h">ProtoDev asks</h3></div>
      <ul>${step.asks.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>
      ${canChat ? `<button type="button" class="cs-btn" onclick="csAskProtoDev('${m.id}')">Ask ProtoDev</button>` : making ? '<p class="cs-sum-note">Finish Ideate to open the ProtoDev chat. Your idea comes first.</p>' : ''}
      <p class="cs-sum-note" role="status">${c === 'open' ? 'ProtoDev is open in X-Bot. Read the message, then press send.' : c === 'out' ? "X-Bot isn't here right now. Use the questions above, or the challenge pack." : ''}</p>
      ${canChat ? `<div class="cs-cpack"><h4 class="cs-rules-h">Challenge pack</h4><p class="cs-sum-note">Allowed to use another AI? Give it this pack. It has no names in it.</p>
        <div class="cs-cpack-row"><button type="button" class="cs-btn cs-btn-ghost" onclick="csPack('${m.id}','file')">Download .md</button><button type="button" class="cs-btn cs-btn-ghost" onclick="csPack('${m.id}','copy')">Copy text</button></div>
        <p class="cs-sum-note" role="status" id="cs-cpack-s">${esc(p)}</p></div>` : ''}</section>`;
  }
  const anyCoach = { id: 'any', asks: SP ? SP.ANY_STEPS.map((s) => s.asks[0]) : [] };
  const packState = {};
  function copyText(t) { // the old way too: some embedded browsers block the clipboard API
    const old = () => { const a = document.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;top:0;opacity:0'; document.body.appendChild(a); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} a.remove(); return ok; };
    return navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t).then(() => true, old) : Promise.resolve(old());
  }
  window.csPack = function (matchId, how) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m) return; sfx('click');
    const text = SP.matchPack(m, m.twist && (m.endsAt || 0) - now() <= m.timeMins * 30000);
    const say = (t) => { packState[matchId] = t; const el = document.getElementById('cs-cpack-s'); if (el) el.textContent = t; };
    if (how === 'copy') { copyText(text).then((ok) => say(ok ? 'Copied. Paste it into your AI chat.' : "Copy didn't work. Try the download.")); return; }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), a = document.createElement('a');
    a.href = url; a.download = SP.packName(m); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    say('Downloaded. Add the file to your AI chat. If it will not take it, use Copy text.');
  };
  const coachState = {}; let coachWait = null;
  window.csAskProtoDev = function (matchId) {
    const m = esportsState.matches.find((x) => x.id === matchId); if (!m) return; sfx('click');
    const fail = () => { coachWait = null; coachState[matchId] = 'out'; rerender(); };
    if (window.parent === window) { fail(); return; }
    if (coachWait) clearTimeout(coachWait.t);
    coachWait = { matchId, t: setTimeout(fail, 4000) };
    try { window.parent.postMessage(JSON.stringify({ type: 'pflx_open_xgem', gem: SP.GEM_ID, draft: SP.coachDraft(m, boardOf(m, myEntry(m)), (m.endsAt || 0) - now()) }), '*'); } catch (e) { clearTimeout(coachWait.t); fail(); }
  };
  window.addEventListener('message', (ev) => {
    if (!coachWait || ev.source !== window.parent) return;
    let d = ev.data; if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { return; } }
    if (!d || d.type !== 'pflx_open_xgem_result') return;
    clearTimeout(coachWait.t); coachState[coachWait.matchId] = d.ok ? 'open' : 'out'; coachWait = null; rerender();
  });

  function sprintView(m, o) {
    const total = m.timeMins * 60000, left = Math.max(0, (m.endsAt || now()) - now());
    const b = boardOf(m, o.e), plan = SP.plan(total), paceId = SP.stepAt(total, left);
    const playing = o.e && !o.e.submission;
    const stepId = playing ? sprintMine(m.id).step : paceId;
    const step = SP.STEPS.find((s) => s.id === stepId) || SP.STEPS[0], i = SP.STEPS.indexOf(step), next = SP.STEPS[i + 1];
    if (now() - (m.startedAt || 0) < 8000 && !reelShown[m.id]) { reelShown[m.id] = 1; setTimeout(() => showReel(m), 0); }
    const tabs = SP.STEPS.map((s, n) => `<li><button type="button" class="cs-sp-tab${s === step ? ' on' : ''}${SP.stepDone(s.id, b) ? ' done' : ''}" ${s === step ? 'aria-current="step"' : ''} onclick="csSprintStep('${m.id}','${s.id}')">
        <span class="cs-sp-ic" aria-hidden="true">${SP.stepDone(s.id, b) ? '✓' : s.icon}</span><span class="cs-sp-n">${esc(s.name)}</span><span class="cs-sp-t">${s.id === paceId ? '<b>Clock is here</b>' : 'until ' + fmtClock(plan[n].to)}</span></button></li>`).join('');
    const boxes = step.fields.map((f) => `<label class="cs-field"><span>${esc(f.label)}</span><input type="text" id="cs-b-${f.id}" data-cs-box maxlength="${SP.maxOf(f)}" autocomplete="off" value="${esc(b[f.id] || '')}" placeholder="${esc(f.ph)}" oninput="csBoard('${m.id}','${f.id}',this.value)"></label>`).join('');
    const build = step.id === 'build' ? `<div class="cs-nexus"><button type="button" class="cs-btn cs-btn-gold cs-btn-big" onclick="csOpenNexus('${m.id}')">Open in Nexus Studio</button>
        <p class="cs-sum-note">When it works, export and pick <b>Submit to Showdown</b>. It lands in Demo.</p></div>
        <p class="cs-sum-note">Using another tool? Build there, then paste the link in Demo.</p>` : '';
    const rules = step.id === 'demo' ? `<div class="cs-rules-h">Sprint rules · tick each one (<span id="cs-rule-count">${o.g.done}/${o.g.total}</span>)</div>
        <div class="cs-rules">${o.kit.map((it, n) => `<button type="button" class="cs-rule${o.checks[n] ? ' done' : ''}" data-cs-check="${n}" aria-pressed="${o.checks[n] ? 'true' : 'false'}" onclick="csToggleCheck('${m.id}',${n})"><span class="cs-rule-box" aria-hidden="true"></span><span><b>${esc(it.label)}</b>${esc(it.value)}</span></button>`).join('')}</div>` : '';
    const twist = !m.twist ? '' : o.twistOpen ? `<div class="cs-twist open" role="status"><div class="cs-twist-k">⚡ Plot twist · bonus XC</div><div class="cs-twist-t">${esc(m.twist)}</div></div>`
      : `<div class="cs-twist"><div class="cs-twist-k">🔒 Plot twist</div><div class="cs-twist-t">Drops at ${fmtClock(o.half)} on the clock. Meet it for bonus XC.</div></div>`;
    const main = !playing ? o.entry : `<section class="cs-panel cs-sp-main" aria-labelledby="cs-sp-h">
        <div class="cs-sec-kick">Step ${i + 1} of ${SP.STEPS.length} · ${esc(step.name)}</div><h3 id="cs-sp-h" tabindex="-1" class="cs-sp-goal">${esc(step.goal)}</h3><p class="cs-sum-note">${esc(step.tip)}</p>
        ${boxes}${build}${rules}
        ${next ? `<div class="cs-submit-row"><button type="button" class="cs-btn cs-btn-big" onclick="csSprintStep('${m.id}','${next.id}')">Next: ${esc(next.name)}</button></div>` : ''}</section>${step.id === 'demo' ? o.entry : ''}`;
    return `<div class="cs-wrap cs-match" style="--acc:${esc(m.modeColor)}">
      ${topBar(m)}
      <section class="cs-brief" aria-labelledby="cs-brief-h"><div class="cs-sec-kick">The brief${o.canSwap ? ` · <button type="button" class="cs-linkbtn" onclick="csSwapBrief('${m.id}')">Spin again (once)</button>` : ''}</div>
        ${spinChips(m)}<h3 id="cs-brief-h" class="cs-brief-prompt">${esc(m.prompt)}</h3>${twist}</section>
      ${playing ? `<ol class="cs-sp-tabs" aria-label="Sprint steps">${tabs}</ol>` : ''}
      <div class="cs-match-grid"><div>${main}</div>
        <div>${playing ? coachPanel(m, step, b) : ''}
          ${playing ? `<section class="cs-panel"><h3 class="cs-panel-h">Your pitch${m.playMode === 'coop' ? ' (shared with your squad)' : ''}</h3>${pitchCard(b, true)}</section>` : ''}
          ${m.playMode !== 'solo' ? `<section class="cs-panel"><h3 class="cs-panel-h">${m.playMode === 'coop' ? 'Squads' : 'Creators'}</h3><div class="cs-people${m.playMode === 'coop' ? ' two' : ''}">${people(m)}</div></section>` : ''}
          ${(o.isHost || m.playMode === 'solo') ? `<button type="button" class="cs-btn cs-btn-red" onclick="if(confirm('${m.playMode === 'solo' ? 'End this practice now?' : 'Stop the clock for everyone and start checking?'}'))esportsEndSubmissions('${m.id}')">${m.playMode === 'solo' ? 'End practice' : 'Stop the clock'}</button>` : ''}
        </div></div>
    </div>`;
  }
  function sprintTick(m, left, f) { // a soft cue when the clock moves on to the next step
    const id = SP.stepAt(m.timeMins * 60000, left);
    if (!f.pace) { f.pace = id; return; }
    if (f.pace !== id) { f.pace = id; sfx('timerTick'); rerender(); }
  }

  // the spinner: both reels land on the match's own brief, so every device shows the same one
  const reelShown = {};
  function showReel(m) {
    const old = document.getElementById('cs-reel'); if (old) old.remove();
    const t = SP.topicOf(m.spin), i = SP.interestOf(m.spin), calm = reducedMotion();
    const strip = (list, hit) => { const a = []; for (let n = 0; n < 16; n++) a.push(list[(n * 7 + 3) % list.length]); a.push(hit); return a.map((x) => `<div>${x.icon} ${esc(x.name)}</div>`).join(''); };
    const el = document.createElement('div'); el.id = 'cs-reel'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Your brief: ' + t.name + ' and ' + i.name);
    el.innerHTML = `<div class="cs-reel-box"><div class="cs-sec-kick">Build for</div><div class="cs-reels"><div class="cs-reel"><div class="cs-reel-in${calm ? ' calm' : ''}">${strip(SP.TOPICS, t)}</div></div><span class="cs-spin-x" aria-hidden="true">×</span><div class="cs-reel"><div class="cs-reel-in two${calm ? ' calm' : ''}">${strip(SP.INTERESTS, i)}</div></div></div>
      <button type="button" class="cs-btn cs-btn-gold cs-btn-big">Start with Discover</button></div>`;
    document.body.appendChild(el);
    const shut = () => { clearTimeout(tm); el.remove(); };
    const btn = el.querySelector('button'); btn.onclick = () => { sfx('click'); shut(); }; btn.focus({ preventScroll: true });
    el.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') shut(); else if (ev.key === 'Tab') { ev.preventDefault(); btn.focus(); } });
    if (!calm) setTimeout(() => { if (el.isConnected) sfx('keyCollect'); }, 2900);
    const tm = setTimeout(shut, 8000); // never leave anyone stuck behind it while the clock runs
  }

  function entryPreview(e, big) {
    const s = e.submission || {};
    const src = s.file && s.file.isImage ? fileSrc(s.file) : '';
    return `${s.board ? pitchCard(s.board) : ''}${s.file && s.file.isImage ? (src ? `<img class="cs-shot${big ? '' : ' sm'}" src="${esc(src)}" alt="Entry from ${esc(e.label)}">` : '<div class="cs-shot-ph">Loading image…</div>') : ''}
      ${s.file && !s.file.isImage ? `<div class="cs-filechip">📄 ${esc(s.file.name)}${fileSrc(s.file) ? ` · <a href="${esc(fileSrc(s.file))}" download="${esc(s.file.name)}">Download</a>` : ''}</div>` : ''}
      ${s.link ? mediaHtml(s.link, s.kind, 'Entry from ' + e.label) : ''}
      ${s.link ? `<a class="cs-link" href="${esc(s.link)}" target="_blank" rel="noopener">Open ${mediaKind(s.link, s.kind) ? 'full size' : 'link'} ↗</a>` : ''}
      ${s.notes ? `<p class="cs-notes">${esc(s.notes)}</p>` : ''}`;
  }

  function packThumbs(pk, max) {
    return pk.items.filter((it) => it.kind === 'image' || it.kind === 'audio' || it.kind === 'video' || it.kind === 'nexus-kit' || it.kind === 'nexus-scene' || it.kind === 'text').slice(0, max).map((it) => {
      const ic = { audio: '🎵', video: '🎬', 'nexus-kit': '🧊', 'nexus-scene': '🧊', text: '📄' }[it.kind];
      return it.kind === 'image' ? `<img src="${esc(packFile(it.file))}" alt="${esc(it.name)}" title="${esc(it.name)}" loading="lazy">` : `<span class="cs-thumb-ic" title="${esc(it.name)}">${ic}<small>${esc(it.name)}</small></span>`;
    }).join('');
  }
  function packItem(it) {
    const name = `<div class="cs-pi-n">${esc(it.name)}${it.start ? ' <span class="cs-chip gold">Story so far</span>' : ''}</div>`;
    if (it.kind === 'image') return `<figure class="cs-pi">${name}<img src="${esc(packFile(it.file))}" alt="${esc(it.name)}" loading="lazy"><a href="${esc(packFile(it.file))}" download>Download</a></figure>`;
    if (it.kind === 'audio') return `<figure class="cs-pi wide">${name}<audio controls preload="none" src="${esc(packFile(it.file))}"></audio><a href="${esc(packFile(it.file))}" download>Download</a></figure>`;
    if (it.kind === 'video') return `<figure class="cs-pi wide">${name}<video controls preload="metadata" playsinline src="${esc(packFile(it.file))}"></video><a href="${esc(packFile(it.file))}" download>Download</a></figure>`;
    if (it.kind === 'text') { const t = packText(it); return `<figure class="cs-pi wide">${name}<pre class="cs-pi-text">${esc(t || 'Loading…')}</pre>${it.file ? `<a href="${esc(packFile(it.file))}" download>Download</a>` : ''}</figure>`; }
    if (it.kind === 'palette') return `<figure class="cs-pi">${name}<div class="cs-pi-pal">${(it.colors || []).map((c) => `<span style="background:${esc(c)}" title="${esc(c)}"></span>`).join('')}</div></figure>`;
    if (it.kind === 'nexus-kit') return `<figure class="cs-pi wide">${name}<div class="cs-pi-kit">${(it.assets || []).map((a) => `<span class="cs-chip">${esc(a)}</span>`).join('')}</div><small>Built into Nexus Studio's 3D library.</small></figure>`;
    if (it.kind === 'nexus-scene') return `<figure class="cs-pi wide">${name}<div class="cs-pi-kit">${(it.place || []).map((a) => `<span class="cs-chip">${esc(a[0])}</span>`).join('')}</div><small>Opens already placed in Nexus Studio.</small></figure>`;
    return '';
  }
  function packPanel(m) {
    const pk = packOfMatch(m); if (!pk) return m.pack ? '<section class="cs-panel"><div class="cs-empty-s">Loading the asset pack…</div></section>' : '';
    const ch = challengeOf(m.challenge);
    const items = pk.items.filter((it) => m.challenge === 'continue' || !it.start || it.kind !== 'nexus-scene');
    return `<section class="cs-panel cs-pack" aria-labelledby="cs-pack-h">
      <div class="cs-sec-kick">${esc(ch.icon)} ${esc(ch.name)}${m.challenge === 'remix' && m.style ? ' · Style: ' + esc(m.style) : ''}</div>
      <h3 id="cs-pack-h" class="cs-panel-h">🎒 ${esc(pk.name)}</h3>
      <p class="cs-pack-story">${esc(m.challenge === 'continue' ? 'The story so far: ' + pk.soFar : pk.world)}</p>
      <details class="cs-pack-det"${m.challenge === 'continue' ? ' open' : ''}><summary>See every asset (${items.length})</summary><div class="cs-pi-grid">${items.map(packItem).join('')}</div></details>
      <p class="cs-sum-note">Everyone in this battle has exactly these assets. Add your own drawing, recording or code on top.</p>
    </section>`;
  }

  function review(m) {
    const isHost = m.hostId === myId();
    const kit = (m.materialKit && m.materialKit.items) || [];
    const es = entriesOf(m).filter((e) => e.submission);
    const autoIn = Math.max(0, autoMs(m) - (now() - (m.reviewAt || now())));
    const cards = es.map((e) => {
      const own = e.members.some((c) => c.id === myId());
      const pr = passRate(m, e); const mine = (pr.per[myId()] || { verdicts: {} });
      const st = statusOf(e);
      const badge = st === 'approved' ? '<span class="cs-chip green">Approved</span>' : st === 'disqualified' ? '<span class="cs-chip red">Disqualified</span>' : st === 'flagged' ? '<span class="cs-chip gold">Flagged</span>'
        : pr.reviewers ? `<span class="cs-chip">${Math.round(pr.rate * 100)}% pass · ${pr.reviewers} ${pr.reviewers === 1 ? 'check' : 'checks'}</span>` : '<span class="cs-chip">Not checked yet</span>';
      const vbtn = (i, v, label) => `<button type="button" class="cs-vb ${v}${(i === 'twist' ? mine.twist : mine.verdicts[i]) === v ? ' on' : ''}" aria-pressed="${(i === 'twist' ? mine.twist : mine.verdicts[i]) === v}" onclick="csPeerVerdict('${m.id}','${e.key}','${i}','${v}')">${label}</button>`;
      return `<article class="cs-card${st === 'disqualified' ? ' dq' : ''}">
        <header class="cs-card-h"><div class="cs-person"><span class="cs-av">${avatarHtml(e.members[0])}</span>${esc(e.label)}${own ? ' <small>(you)</small>' : ''}</div>${badge}</header>
        ${entryPreview(e, true)}
        ${!own && kit.length ? `<div class="cs-checklist"><div class="cs-rules-h">Does it meet the brief?</div>${kit.map((it, i) => `<div class="cs-crow"><span><b>${esc(it.label)}</b> ${esc(it.value)}</span><span class="cs-vbs">${vbtn(i, 'pass', 'Yes')}${vbtn(i, 'fail', 'No')}</span></div>`).join('')}
          ${m.twist && e.submission.twistClaimed ? `<div class="cs-crow twist"><span><b>⚡ Twist claimed</b> ${esc(m.twist)}</span><span class="cs-vbs">${vbtn('twist', 'pass', 'Yes')}${vbtn('twist', 'fail', 'No')}</span></div>` : ''}</div>` : ''}
        ${own ? '<p class="cs-sum-note">Others are checking your entry.</p>' : ''}
        ${isHost && !own ? `<div class="cs-host-row">${['approved', 'flagged', 'disqualified'].map((d) => `<button type="button" class="cs-hb ${d}${st === d ? ' on' : ''}" onclick="csHostDecision('${m.id}','${e.key}','${d}')">${{ approved: 'Approve', flagged: 'Flag', disqualified: 'Disqualify' }[d]}</button>`).join('')}</div>` : ''}
      </article>`;
    }).join('');
    return `<div class="cs-wrap cs-match" style="--acc:${esc(m.modeColor)}">
      ${topBar(m)}
      <div class="cs-phase-h"><h2>Check the work</h2><p>${esc(hype('review', m))} The brief was: <b>${esc(m.prompt)}</b></p>
        <p class="cs-sum-note">${isHost ? 'Approve, flag or disqualify each entry, then open voting.' : 'Mark each rule Yes or No. The host makes the final call.'} Moves to voting by itself in <span id="cs-auto">${fmtClock(autoIn)}</span>.</p></div>
      <div class="cs-cards">${cards}</div>
      ${isHost ? `<div class="cs-bottom"><button type="button" class="cs-btn cs-btn-ghost" onclick="csApproveRest('${m.id}')">Approve the rest</button><button type="button" class="cs-btn cs-btn-gold cs-btn-big" onclick="advanceToJudging('${m.id}')">Open voting</button></div>` : ''}
    </div>`;
  }

  function judging(m) {
    const isHost = m.hostId === myId();
    const es = entriesOf(m).filter((e) => e.submission);
    const seen = viewed[m.id] || new Set();
    const voteable = es.filter((e) => statusOf(e) !== 'disqualified' && !e.members.some((c) => c.id === myId()));
    const allSeen = voteable.every((e) => seen.has(e.key));
    const myVote = (m.votes || {})[myId()];
    const voters = votersOf(m); const cast = voters.filter((id) => (m.votes || {})[id]).length;
    const autoIn = Math.max(0, autoMs(m) - (now() - (m.judgingAt || now())));
    const inMatch = m.contestants.some((c) => c.id === myId());
    const cards = es.map((e) => {
      const own = e.members.some((c) => c.id === myId()); const dq = statusOf(e) === 'disqualified';
      const isSeen = own || seen.has(e.key);
      const chosen = myVote && myVote.to === e.key;
      return `<article class="cs-card${dq ? ' dq' : ''}${chosen ? ' chosen' : ''}">
        <header class="cs-card-h"><div class="cs-person"><span class="cs-av">${avatarHtml(e.members[0])}</span>${esc(e.label)}${own ? ' <small>(you)</small>' : ''}</div>${dq ? '<span class="cs-chip red">Disqualified</span>' : statusOf(e) === 'flagged' ? '<span class="cs-chip gold">Flagged</span>' : ''}</header>
        ${isSeen || own ? entryPreview(e, true) : `<button type="button" class="cs-reveal" onclick="csViewEntry('${m.id}','${e.key}')">Open this entry</button>`}
        ${!own && !dq && inMatch ? `<button type="button" class="cs-btn ${chosen ? 'cs-btn-gold' : ''} cs-vote" ${allSeen ? '' : 'disabled'} onclick="esportsVote('${m.id}','${e.key}')">${chosen ? '★ Your vote' : 'Vote for this'}</button>` : ''}
      </article>`;
    }).join('');
    return `<div class="cs-wrap cs-match" style="--acc:${esc(m.modeColor)}">
      ${topBar(m)}
      <div class="cs-phase-h"><h2>Vote</h2><p>${esc(isSprint(m) ? 'Try every demo. Who solved a real problem best?' : hype('judging', m))}</p>
        <p class="cs-sum-note" aria-live="polite">${inMatch ? (allSeen ? (myVote ? 'Vote in. You can change it until voting closes.' : 'You\u2019ve seen every entry. Pick your favourite.') : 'Open every entry to unlock voting (' + voteable.filter((e) => seen.has(e.key)).length + '/' + voteable.length + ').') : 'You\u2019re watching.'} ${cast}/${voters.length} votes in · closes by itself in <span id="cs-auto">${fmtClock(autoIn)}</span>.</p></div>
      <div class="cs-cards">${cards}</div>
      ${isHost ? `<div class="cs-bottom"><button type="button" class="cs-btn cs-btn-gold cs-btn-big" onclick="esportsFinalizeMatch('${m.id}')">Close voting and crown the winner</button></div>` : ''}
    </div>`;
  }

  function results(m) {
    settle(m);
    const t = tally(m);
    const es = entriesOf(m);
    const ranked = es.filter((e) => e.submission && statusOf(e) !== 'disqualified').sort((a, b) => (a.key === m.winner ? -1 : b.key === m.winner ? 1 : (t[b.key] || 0) - (t[a.key] || 0)));
    const mine = myEntry(m); const r = rewardFor(m, mine);
    const solo = m.playMode === 'solo';
    const st = stats().by[m.modeId] || { entries: 0, wins: 0 }; const rk = rankFor(st);
    const won = mine && m.winner === mine.key;
    const title = !mine ? 'Battle over' : !mine.submission ? 'No entry this time' : solo ? 'Practice complete' : won ? 'You won!' : 'Battle complete';
    const winnerE = es.find((e) => e.key === m.winner);
    const podium = !solo && ranked.length ? `<div class="cs-podium">${ranked.slice(0, 3).map((e, i) => `<div class="cs-pod p${i + 1}${e.key === (mine && mine.key) ? ' me' : ''}"><span class="cs-av big">${avatarHtml(e.members[0])}</span><div class="cs-pod-n">${esc(e.label)}</div><div class="cs-pod-v">${t[e.key] || 0} ${(t[e.key] || 0) === 1 ? 'vote' : 'votes'}</div><div class="cs-pod-b">${i + 1}</div></div>`).join('')}</div>` : '';
    const lines = [['For entering', r.part], ['Winner bonus', r.win], ['Plot twist', r.twist], ["Today's Brief", r.daily]].filter((x) => x[1] > 0);
    return `<div class="cs-wrap cs-match cs-results" style="--acc:${esc(m.modeColor)}">
      ${topBar(m)}
      <div class="cs-res-head ${won ? 'win' : ''}">
        <div class="cs-res-trophy" aria-hidden="true">${!mine || !mine.submission ? '⏱️' : won ? '🏆' : solo ? '⭐' : '🎖️'}</div>
        <h2 class="cs-res-title">${title}</h2>
        <p class="cs-res-sub">${esc(m.title)} · ${esc(m.modeName)}${!solo && winnerE ? ' · Winner: <b>' + esc(winnerE.label) + '</b>' : ''}</p>
      </div>
      ${podium}
      ${mine ? `<section class="cs-panel cs-rewards"><h3 class="cs-panel-h">Your rewards</h3>
        ${lines.length ? lines.map(([l, v]) => `<div class="cs-sum-row"><span>${l}</span><b>+${v} XC</b></div>`).join('') + `<div class="cs-sum-row total"><span>Total${window.parent !== window ? ' (sent to PFLX)' : ''}</span><b>+${r.total} XC</b></div>`
          : `<p class="cs-sum-note">${!mine.submission ? 'Submit work before the clock runs out to earn XC.' : 'This entry was disqualified, so it earns nothing.'}</p>`}
        ${r.won ? `<p class="cs-sum-note">Winner badge proposed: ${esc(((m.badges && m.badges.winnerBadges) || [])[0] || '')}</p>` : ''}
        <div class="cs-rank-line"><span class="cs-rank cs-rank-${rk.rank.id}">${rk.rank.name}</span> in ${esc(m.modeName)}<span class="cs-prog"><span style="width:${Math.round(rk.pct * 100)}%"></span></span><span class="cs-disc-next">${rk.rank.next ? esc(rk.hint) + ' to ' + rk.rank.next : 'Top rank'}</span></div>
      </section>` : ''}
      ${mine && mine.submission ? `<section class="cs-panel"><h3 class="cs-panel-h">${solo ? 'Your entry' : 'Entries'}</h3><div class="cs-cards">${(solo ? [mine] : ranked).map((e) => `<article class="cs-card"><header class="cs-card-h"><div class="cs-person"><span class="cs-av">${avatarHtml(e.members[0])}</span>${esc(e.label)}</div>${e.key === m.winner && !solo ? '<span class="cs-chip gold">Winner</span>' : ''}</header>${entryPreview(e)}</article>`).join('')}</div></section>` : ''}
      <div class="cs-bottom"><button type="button" class="cs-btn cs-btn-ghost" onclick="esportsGoHub()">Back to Showdown</button>${m.daily ? '' : `<button type="button" class="cs-btn cs-btn-gold cs-btn-big" onclick="csRematch('${m.id}')">${solo ? 'New brief' : 'Run it back'}</button>`}</div>
    </div>`;
  }

  function legacyNotice(m) {
    return `<div class="cs-wrap"><button type="button" class="cs-back" onclick="esportsGoHub()">← Showdown</button><div class="cs-empty">This battle was made with an older version of Creator Showdown and can't be reopened. Start a new one from the Showdown home.</div></div>`;
  }

  window.renderEsportsScreen = function () {
    ensureCss(); loadPacks();
    if (esportsState.view === 'lobby') return lobby();
    if (esportsState.view === 'hub' || !esportsState.activeMatch) { esportsState.view = esportsState.view === 'lobby' ? 'lobby' : 'hub'; return hub(); }
    const m = esportsState.matches.find((x) => x.id === esportsState.activeMatch);
    if (!m) return hub();
    if (!m.v && m.status !== 'completed') return legacyNotice(m);
    esportsState.view = viewFor(m);
    if (m.status === 'compliance_review') return review(m);
    if (m.status === 'judging') return judging(m);
    if (m.status === 'completed') return m.v ? results(m) : legacyNotice(m);
    return matchView(m);
  };
  // keep the old names working for anything else that calls them
  window.renderEsportsHub = hub;
  window.renderEsportsLobby = lobby;

  // ═══════════════════ CLOCK + POLLING ═══════════════════
  const fired = {}; // matchId -> {key:true}
  setInterval(() => {
    if (state.screen !== 'esports') return;
    const m = esportsState.activeMatch && esportsState.matches.find((x) => x.id === esportsState.activeMatch);
    if (m && m.v) {
      if (m.status === 'in_progress') {
        const left = (m.endsAt || 0) - now();
        const el = document.getElementById('cs-clock'), bar = document.getElementById('cs-bar');
        const pct = Math.max(0, Math.min(100, left / (m.timeMins * 60000) * 100));
        const col = pct > 50 ? 'var(--pflx-green)' : pct > 20 ? 'var(--pflx-gold)' : 'var(--pflx-red)';
        if (el) { el.textContent = fmtClock(left); el.style.color = col; el.parentElement.classList.toggle('urgent', left <= 60000); }
        if (bar) { bar.style.width = pct + '%'; bar.style.background = col; }
        const f = fired[m.id] = fired[m.id] || {};
        const half = m.timeMins * 30000;
        if (m.twist && left <= half && !f.twist && now() - (m.startedAt || 0) > 1500) { f.twist = 1; sfx('sabotageAlert'); rerender(); }
        if (isSprint(m)) sprintTick(m, left, f);
        if (left <= 30000 && left > 25000 && m.timeMins >= 1 && !f.hurry) { f.hurry = 1; ann('hurry', m); }
        const sec = Math.ceil(left / 1000);
        if (sec >= 1 && sec <= 5 && !f['c' + sec]) { f['c' + sec] = 1; try { ANN.count(sec, { voice: m.announcer || undefined }); } catch (e) {} }
        if (m.playMode === 'solo' && m.swapsLeft > 0 && !f.swapGone && now() - (m.startedAt || 0) > SWAP_WINDOW_MS) { f.swapGone = 1; rerender(); }
        if (left <= 0) autoAdvance();
      } else if (m.status === 'compliance_review' || m.status === 'judging') {
        const base = m.status === 'judging' ? m.judgingAt : m.reviewAt;
        const a = document.getElementById('cs-auto'); if (a) a.textContent = fmtClock(autoMs(m) - (now() - (base || now())));
        if (now() - (base || now()) > autoMs(m)) autoAdvance();
      }
    }
  }, 500);

  setInterval(() => {
    if (document.hidden || state.screen !== 'esports') return;
    const inMatch = esportsState.view !== 'hub' && esportsState.view !== 'lobby';
    const m = inMatch && esportsState.matches.find((x) => x.id === esportsState.activeMatch);
    const busy = m && m.playMode !== 'solo' && m.status !== 'completed';
    if (now() - sync.lastPull >= (busy ? 3500 : 15000)) pull().catch(() => {});
  }, 1000);

  // ═══════════════════ STYLE ═══════════════════
  function ensureCss() {
    if (document.getElementById('cs-v2-css')) return;
    const st = document.createElement('style'); st.id = 'cs-v2-css';
    st.textContent = `
.cs-wrap{max-width:1120px;margin:0 auto;padding:20px 20px 120px;position:relative;z-index:10;--acc:var(--pflx-cyan)}
.cs-back{background:none;border:1px solid rgba(255,255,255,.14);color:#cfd8e3;border-radius:10px;padding:10px 14px;min-height:44px;font:600 13px 'Inter',system-ui,sans-serif;cursor:pointer;margin-bottom:14px}
.cs-back:hover,.cs-back:focus-visible{border-color:var(--acc);color:#fff}
.cs-btn{background:rgba(0,229,255,.1);border:1px solid rgba(0,229,255,.45);color:#e8fdff;border-radius:10px;padding:10px 16px;min-height:44px;font:700 12px 'Orbitron',monospace;letter-spacing:.06em;text-transform:uppercase;cursor:pointer;white-space:nowrap}
.cs-btn:hover:not(:disabled),.cs-btn:focus-visible{background:rgba(0,229,255,.2)}
.cs-btn:disabled{opacity:.45;cursor:not-allowed}
.cs-btn-gold{background:linear-gradient(180deg,#ffcf5a,#ff9f1c);border-color:#ffb347;color:#1a0d08}
.cs-btn-gold:hover:not(:disabled){filter:brightness(1.08);background:linear-gradient(180deg,#ffd774,#ffab33)}
.cs-btn-ghost{background:transparent;border-color:rgba(255,255,255,.2);color:#dfe6ee}
.cs-btn-red{background:transparent;border-color:rgba(255,23,68,.5);color:#ff8a9f;margin-top:12px;width:100%}
.cs-btn-big{padding:14px 22px;font-size:13px}
.cs-linkbtn{background:none;border:0;color:var(--acc);text-decoration:underline;font:inherit;cursor:pointer;padding:6px 2px;min-height:32px}
.cs-chip{display:inline-flex;align-items:center;gap:6px;font:600 12px 'Inter',system-ui,sans-serif;padding:4px 9px;border-radius:999px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:#cfd8e3}
.cs-chip b{color:var(--acc);font-weight:700}
.cs-chip.gold{background:rgba(255,179,71,.14);border-color:rgba(255,179,71,.5);color:#ffcf8a}
.cs-chip.green{background:rgba(0,230,118,.12);border-color:rgba(0,230,118,.45);color:#7dffb7}
.cs-chip.red{background:rgba(255,23,68,.12);border-color:rgba(255,23,68,.5);color:#ff8a9f}
.cs-hero{border-radius:18px;padding:34px 32px;min-height:230px;background-color:#07060f;background-size:auto 100%;background-repeat:no-repeat;background-position:right center;border:1px solid rgba(255,179,71,.25);display:flex;flex-direction:column;justify-content:center;margin-bottom:16px}
.cs-hero-kick,.cs-sec-kick{font:700 12px 'Orbitron',monospace;letter-spacing:.14em;text-transform:uppercase;color:#9aa4c0}
.cs-hero-title{font:900 clamp(28px,5vw,46px)/1.05 'Orbitron',monospace;color:#f3eaff;margin:8px 0 6px;text-transform:uppercase;text-shadow:0 0 18px rgba(255,170,60,.35)}
.cs-hero-sub{color:#ffb347;font:600 15px 'Inter',system-ui,sans-serif;margin:0 0 18px}
.cs-stats{display:flex;gap:10px;flex-wrap:wrap}
.cs-stat{background:rgba(10,8,20,.72);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:10px 14px;min-width:96px}
.cs-stat b{display:block;font:800 20px 'Orbitron',monospace;color:#fff}
.cs-stat span{font-size:12px;color:#a9b3c7}
.cs-resume-row{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px}
.cs-resume{display:flex;align-items:center;gap:8px;background:rgba(10,14,23,.85);border:1px solid var(--acc);border-radius:12px;color:#e6edf5;padding:10px 14px;min-height:44px;cursor:pointer;font:500 13px 'Inter',system-ui,sans-serif}
.cs-split{display:grid;grid-template-columns:1.25fr 1fr;gap:16px;margin-bottom:26px}
.cs-daily,.cs-live,.cs-panel,.cs-brief,.cs-sealed,.cs-lobby-side,.cs-mode-hero{background:rgba(10,14,23,.86);border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:20px}
.cs-daily{border-color:color-mix(in srgb,var(--acc) 55%,transparent);box-shadow:inset 0 0 0 1px rgba(255,255,255,.02),0 0 30px color-mix(in srgb,var(--acc) 12%,transparent)}
.cs-daily-prompt{font:700 20px/1.35 'Inter',system-ui,sans-serif;color:#fff;margin:10px 0 12px}
.cs-daily-kit{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
.cs-daily-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;color:#a9b3c7;font-size:13px}
.cs-sec-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:6px 0 12px}
.cs-sec-title{font:700 14px 'Orbitron',monospace;letter-spacing:.08em;text-transform:uppercase;color:#e8fdff;margin:0;display:flex;align-items:center;gap:8px}
.cs-sec-note{font-size:12px;color:#8a94a8}
.cs-live-dot{width:8px;height:8px;border-radius:50%;background:#ff1744;box-shadow:0 0 8px #ff1744;display:inline-block}
.cs-live-row{display:flex;align-items:center;gap:12px;padding:10px 12px;border:1px solid rgba(255,255,255,.08);border-left:3px solid var(--acc);border-radius:12px;margin-bottom:8px;background:rgba(255,255,255,.02)}
.cs-live-icon{font-size:22px}
.cs-live-info{flex:1;min-width:0}
.cs-live-title{font:700 14px 'Inter',system-ui,sans-serif;color:#fff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-live-meta{font-size:12px;color:#97a1b5;margin-top:2px}
.cs-empty{color:#a9b3c7;font-size:14px;line-height:1.5;padding:16px;border:1px dashed rgba(255,255,255,.15);border-radius:12px}
.cs-empty-s{color:#7f8aa0;font-size:13px}
.cs-discs{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px;margin-bottom:26px}
.cs-disc{position:relative;text-align:left;display:flex;flex-direction:column;gap:4px;background:rgba(10,14,23,.86);border:1px solid rgba(255,255,255,.1);border-top:3px solid var(--acc);border-radius:16px;padding:18px;color:#dfe6ee;cursor:pointer;transition:transform .2s,border-color .2s,box-shadow .2s;font-family:'Inter',system-ui,sans-serif}
.cs-disc:hover,.cs-disc:focus-visible{transform:translateY(-3px);border-color:var(--acc);box-shadow:0 10px 30px color-mix(in srgb,var(--acc) 18%,transparent)}
.cs-disc-edit{position:absolute;top:10px;right:10px;width:36px;height:36px;display:flex;align-items:center;justify-content:center;border-radius:10px;background:rgba(255,255,255,.06);color:#cfd8e3}
.cs-disc-icon{font-size:30px;margin-bottom:6px}
.cs-disc-name{font:800 15px 'Orbitron',monospace;letter-spacing:.06em;text-transform:uppercase;color:var(--acc)}
.cs-disc-path{font-size:12px;color:#8a94a8;text-transform:uppercase;letter-spacing:.08em}
.cs-disc-desc{font-size:13px;color:#b8c1d1;line-height:1.45;margin:6px 0 10px;flex:1}
.cs-disc-rank{display:flex;align-items:center;justify-content:space-between;gap:8px}
.cs-disc-rec{font-size:12px;color:#97a1b5}
.cs-disc-next{font-size:12px;color:#8a94a8}
.cs-rank{font:700 12px 'Orbitron',monospace;letter-spacing:.08em;text-transform:uppercase;padding:3px 8px;border-radius:6px;border:1px solid}
.cs-rank-rookie{color:#9fb3c8;border-color:rgba(159,179,200,.4)}
.cs-rank-contender{color:#00e5ff;border-color:rgba(0,229,255,.45)}
.cs-rank-pro{color:#b388ff;border-color:rgba(179,136,255,.5)}
.cs-rank-legend{color:#ffcf5a;border-color:rgba(255,207,90,.6);box-shadow:0 0 12px rgba(255,207,90,.25)}
.cs-prog{display:block;height:6px;border-radius:3px;background:rgba(255,255,255,.07);overflow:hidden;margin:8px 0 4px}
.cs-prog span{display:block;height:100%;background:var(--acc);border-radius:3px}
.cs-recents{display:grid;gap:8px}
.cs-recent{display:flex;align-items:center;gap:10px;background:rgba(10,14,23,.8);border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:10px 14px;min-height:44px;color:#dfe6ee;cursor:pointer;font:500 13px 'Inter',system-ui,sans-serif;text-align:left}
.cs-recent-t{flex:1}
.cs-recent-xc{font:700 12px 'Orbitron',monospace;color:#ffcf5a;min-width:70px;text-align:right}
.cs-mode-hero{display:flex;align-items:center;gap:18px;flex-wrap:wrap;border-left:4px solid var(--acc);background-size:cover;background-position:center;margin-bottom:18px}
.cs-mode-icon{font-size:44px;filter:drop-shadow(0 0 12px var(--acc))}
.cs-mode-text{flex:1;min-width:220px}
.cs-mode-name{font:800 24px 'Orbitron',monospace;letter-spacing:.06em;text-transform:uppercase;color:var(--acc);margin:0 0 4px}
.cs-mode-text p{margin:0;color:#c3ccdb;font-size:14px}
.cs-mode-rank{min-width:220px}
.cs-lobby{display:grid;grid-template-columns:1.4fr 1fr;gap:18px;margin-bottom:22px;align-items:start}
.cs-step{font:700 13px 'Orbitron',monospace;letter-spacing:.08em;text-transform:uppercase;color:#e8fdff;margin:4px 0 10px}
.cs-segs{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:20px}
.cs-seg{display:flex;flex-direction:column;align-items:flex-start;gap:4px;text-align:left;background:rgba(10,14,23,.86);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:12px 14px;min-height:64px;color:#dfe6ee;cursor:pointer;font-family:'Inter',system-ui,sans-serif}
.cs-seg.on{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc) inset,0 0 18px color-mix(in srgb,var(--acc) 18%,transparent)}
.cs-seg-t{font:700 13px 'Orbitron',monospace;letter-spacing:.04em;text-transform:uppercase}
.cs-seg-s{font-size:12px;color:#97a1b5}
.cs-field{display:flex;flex-direction:column;gap:6px;margin-bottom:12px}
.cs-field span{font-size:13px;font-weight:600;color:#cfd8e3}
.cs-field input,.cs-field textarea{background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:12px;color:#fff;font:15px 'Inter',system-ui,sans-serif;min-height:44px;width:100%;box-sizing:border-box}
.cs-field input:focus,.cs-field textarea:focus{outline:2px solid var(--acc);outline-offset:1px;border-color:transparent}
.cs-sum-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid rgba(255,255,255,.07);font-size:14px;color:#a9b3c7}
.cs-sum-row b{color:#fff;text-align:right}
.cs-sum-row.total b{color:#ffcf5a;font:800 16px 'Orbitron',monospace}
.cs-sum-note{font-size:13px;color:#97a1b5;line-height:1.5;margin:10px 0}
.cs-lobby-side .cs-btn-big{width:100%;margin-top:6px}
.cs-top{position:sticky;top:0;z-index:20;display:grid;grid-template-columns:auto auto 1fr auto;align-items:center;gap:14px;background:rgba(7,10,18,.94);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.1);border-bottom:2px solid var(--acc);border-radius:14px;padding:10px 14px 14px;margin-bottom:14px}
.cs-top .cs-back{margin:0}
.cs-top-mode{display:flex;align-items:center;gap:10px;min-width:0}
.cs-top-icon{font-size:26px}
.cs-top-name{font:800 14px 'Orbitron',monospace;letter-spacing:.06em;text-transform:uppercase;color:var(--acc)}
.cs-top-sub{font-size:12px;color:#97a1b5}
.cs-rail{display:flex;gap:4px;list-style:none;margin:0;padding:0;justify-content:center;flex-wrap:wrap}
.cs-rail li{display:flex;align-items:center;gap:6px;font:600 12px 'Inter',system-ui,sans-serif;color:#6f7a8f;padding:4px 8px;border-radius:999px}
.cs-rail li.done{color:#9fb3c8}
.cs-rail li.now{color:#fff;background:color-mix(in srgb,var(--acc) 22%,transparent)}
.cs-rail-dot{width:8px;height:8px;border-radius:50%;background:currentColor}
.cs-clock{text-align:right}
.cs-clock-val{font:900 30px/1 'Orbitron',monospace;font-variant-numeric:tabular-nums}
.cs-clock-lbl{font-size:12px;color:#8a94a8;text-transform:uppercase;letter-spacing:.1em}
.cs-clock.urgent .cs-clock-val{animation:csPulse 1s ease-in-out infinite}
.cs-bar{grid-column:1/-1;height:5px;border-radius:3px;background:rgba(255,255,255,.07);overflow:hidden}
.cs-bar-fill{height:100%;transition:width .5s linear}
.cs-hype{color:#a9b3c7;font-size:14px;margin:0 0 12px;font-style:italic}
.cs-match-grid{display:grid;grid-template-columns:1.25fr 1fr;gap:16px;align-items:start}
.cs-brief{border-color:color-mix(in srgb,var(--acc) 45%,transparent);margin-bottom:16px}
.cs-brief-prompt{font:700 22px/1.35 'Inter',system-ui,sans-serif;color:#fff;margin:8px 0 16px}
.cs-rules-h{font-size:13px;font-weight:600;color:#cfd8e3;margin-bottom:8px}
.cs-rules{display:grid;gap:8px;margin-bottom:14px}
.cs-rule{display:flex;align-items:flex-start;gap:12px;text-align:left;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:12px;min-height:48px;color:#dfe6ee;cursor:pointer;font:14px/1.4 'Inter',system-ui,sans-serif}
.cs-rule b{display:block;font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:var(--acc);margin-bottom:2px}
.cs-rule-box{flex:none;width:22px;height:22px;border-radius:6px;border:2px solid rgba(255,255,255,.35);margin-top:2px;display:flex;align-items:center;justify-content:center}
.cs-rule.done{border-color:rgba(0,230,118,.5);background:rgba(0,230,118,.07)}
.cs-rule.done .cs-rule-box{background:#00e676;border-color:#00e676}
.cs-rule.done .cs-rule-box::after{content:'✓';color:#04140a;font-weight:900;font-size:14px}
.cs-twist{border:1px dashed rgba(255,179,71,.45);border-radius:12px;padding:12px 14px;margin-bottom:14px;background:rgba(255,179,71,.04)}
.cs-twist.open{border-style:solid;background:rgba(255,179,71,.12);animation:csTwist .6s ease-out}
.cs-twist-k{font:700 12px 'Orbitron',monospace;letter-spacing:.1em;text-transform:uppercase;color:#ffb347;margin-bottom:4px}
.cs-twist-t{color:#ffe2b8;font-size:15px;line-height:1.4}
.cs-tools-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:13px;color:#97a1b5}
.cs-panel{margin-bottom:16px}
.cs-panel-h{font:700 13px 'Orbitron',monospace;letter-spacing:.08em;text-transform:uppercase;color:#e8fdff;margin:0 0 12px}
.cs-file{position:relative;display:flex;align-items:center;gap:12px;border:1px dashed rgba(255,255,255,.22);border-radius:12px;padding:14px;margin-bottom:12px;color:#b8c1d1;font-size:14px;min-height:56px}
.cs-file small{color:#8a94a8;font-size:12px}
.cs-file.has{border-style:solid;border-color:rgba(0,230,118,.45)}
.cs-file img{width:64px;height:64px;object-fit:cover;border-radius:8px}
.cs-file-ic{font-size:24px}
.cs-file-n{flex:1;word-break:break-all}
.cs-file input[type=file]{position:absolute;inset:0;opacity:0;cursor:pointer}
.cs-file.has input[type=file]{display:none}
.cs-file .cs-btn{position:relative;z-index:1}
.cs-twist-claim{display:flex;align-items:center;gap:10px;font-size:14px;color:#ffe2b8;margin:4px 0 12px;min-height:44px;cursor:pointer}
.cs-twist-claim input{width:20px;height:20px;accent-color:#ffb347}
.cs-submit-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.cs-rec{margin-top:12px;font-size:13px;color:#97a1b5}
.cs-rec summary{cursor:pointer;min-height:36px;display:flex;align-items:center}
.cs-done{border-color:rgba(0,230,118,.4)}
.cs-shot{display:block;width:100%;max-height:420px;object-fit:contain;border-radius:10px;background:#05070c;border:1px solid rgba(255,255,255,.08);margin:6px 0 10px}
.cs-shot.sm{max-height:220px}
.cs-shot-ph{height:120px;border-radius:10px;background:rgba(255,255,255,.04);display:flex;align-items:center;justify-content:center;color:#8a94a8;font-size:13px;margin:6px 0 10px}
.cs-link{display:inline-flex;align-items:center;min-height:36px;color:var(--pflx-cyan);font-weight:600;font-size:14px}
.cs-notes{color:#c3ccdb;font-size:14px;line-height:1.5;margin:6px 0;white-space:pre-wrap;word-break:break-word}
.cs-filechip{font-size:13px;color:#cfd8e3;margin:6px 0}
.cs-filechip a{color:var(--pflx-cyan)}
.cs-people{display:grid;gap:8px}
.cs-people.two{grid-template-columns:1fr 1fr}
.cs-person{display:flex;align-items:center;gap:8px;font:600 14px 'Inter',system-ui,sans-serif;color:#e6edf5;flex-wrap:wrap}
.cs-person small{color:#8a94a8;font-weight:500}
.cs-person.in{color:#bfffd9}
.cs-av{width:32px;height:32px;border-radius:50%;background:rgba(0,229,255,.12);border:1px solid rgba(0,229,255,.3);display:inline-flex;align-items:center;justify-content:center;font:700 12px 'Orbitron',monospace;color:#bff7ff;overflow:hidden;flex:none}
.cs-av img{width:100%;height:100%;object-fit:cover}
.cs-av.big{width:56px;height:56px;font-size:16px}
.cs-squad{border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:12px;display:grid;gap:8px;align-content:start}
.cs-squad-h{font:700 12px 'Orbitron',monospace;letter-spacing:.1em;text-transform:uppercase;color:var(--acc);display:flex;align-items:center;gap:8px}
.cs-sealed{text-align:center;padding:36px 24px;margin-bottom:16px;border-color:color-mix(in srgb,var(--acc) 45%,transparent)}
.cs-seal{font-size:44px;margin-bottom:6px}
.cs-sealed-h{font:800 22px 'Orbitron',monospace;letter-spacing:.04em;text-transform:uppercase;color:#fff;margin:8px 0}
.cs-sealed-p{color:#b8c1d1;font-size:15px;line-height:1.5;max-width:560px;margin:0 auto 14px}
.cs-sealed .cs-tools-row{justify-content:center;margin-bottom:18px}
.cs-sealed .cs-btn{margin:4px}
.cs-wait{display:inline-flex;align-items:center;gap:10px;color:#cfd8e3;font-size:14px;padding:12px}
.cs-spin{width:16px;height:16px;border-radius:50%;border:2px solid rgba(255,255,255,.2);border-top-color:var(--acc);animation:csSpin 1s linear infinite}
.cs-phase-h{margin:4px 0 16px}
.cs-phase-h h2{font:800 22px 'Orbitron',monospace;letter-spacing:.06em;text-transform:uppercase;color:var(--acc);margin:0 0 6px}
.cs-phase-h p{color:#c3ccdb;font-size:14px;line-height:1.5;margin:0 0 4px}
.cs-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}
.cs-card{background:rgba(10,14,23,.88);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:6px}
.cs-card.dq{opacity:.5}
.cs-card.chosen{border-color:#ffb347;box-shadow:0 0 0 1px #ffb347 inset}
.cs-card-h{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.cs-checklist{border-top:1px solid rgba(255,255,255,.08);padding-top:10px;margin-top:6px}
.cs-crow{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 0;font-size:13px;color:#c3ccdb}
.cs-crow b{color:var(--acc);font-size:12px;text-transform:uppercase;letter-spacing:.06em}
.cs-crow.twist b{color:#ffb347}
.cs-vbs{display:flex;gap:6px;flex:none}
.cs-vb{min-width:52px;min-height:40px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:transparent;color:#cfd8e3;font:700 12px 'Inter',system-ui,sans-serif;cursor:pointer}
.cs-vb.pass.on{background:rgba(0,230,118,.18);border-color:#00e676;color:#7dffb7}
.cs-vb.fail.on{background:rgba(255,23,68,.18);border-color:#ff1744;color:#ff8a9f}
.cs-host-row{display:flex;gap:6px;flex-wrap:wrap;border-top:1px solid rgba(255,255,255,.08);padding-top:10px;margin-top:4px}
.cs-hb{flex:1;min-height:40px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:transparent;color:#cfd8e3;font:700 12px 'Inter',system-ui,sans-serif;cursor:pointer}
.cs-hb.approved.on{background:rgba(0,230,118,.18);border-color:#00e676;color:#7dffb7}
.cs-hb.flagged.on{background:rgba(255,179,71,.18);border-color:#ffb347;color:#ffcf8a}
.cs-hb.disqualified.on{background:rgba(255,23,68,.18);border-color:#ff1744;color:#ff8a9f}
.cs-reveal{min-height:140px;border-radius:10px;border:1px dashed rgba(255,255,255,.22);background:rgba(255,255,255,.03);color:#dfe6ee;font:700 13px 'Orbitron',monospace;letter-spacing:.06em;text-transform:uppercase;cursor:pointer}
.cs-reveal:hover,.cs-reveal:focus-visible{border-color:var(--acc);color:#fff}
.cs-vote{margin-top:6px}
.cs-bottom{position:sticky;bottom:12px;display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin-top:18px;padding:12px;background:rgba(7,10,18,.9);border:1px solid rgba(255,255,255,.1);border-radius:14px;backdrop-filter:blur(6px);z-index:15}
.cs-res-head{text-align:center;margin:10px 0 18px}
.cs-res-trophy{font-size:56px;animation:csRise .7s ease-out}
.cs-res-title{font:900 clamp(24px,4vw,34px) 'Orbitron',monospace;letter-spacing:.04em;text-transform:uppercase;color:#fff;margin:8px 0 6px}
.cs-res-head.win .cs-res-title{color:#ffcf5a;text-shadow:0 0 24px rgba(255,207,90,.4)}
.cs-res-sub{color:#b8c1d1;font-size:14px;margin:0}
.cs-podium{display:flex;justify-content:center;align-items:flex-end;gap:12px;margin:0 0 22px}
.cs-pod{display:flex;flex-direction:column;align-items:center;gap:6px;width:150px}
.cs-pod-n{font:700 14px 'Inter',system-ui,sans-serif;color:#fff;text-align:center}
.cs-pod-v{font-size:12px;color:#97a1b5}
.cs-pod-b{width:100%;border-radius:10px 10px 0 0;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-bottom:0;font:900 22px 'Orbitron',monospace;color:#cfd8e3;display:flex;align-items:flex-start;justify-content:center;padding-top:10px}
.cs-pod.p1{order:2}.cs-pod.p1 .cs-pod-b{height:110px;background:linear-gradient(180deg,rgba(255,207,90,.28),rgba(255,207,90,.06));border-color:rgba(255,207,90,.5);color:#ffcf5a}
.cs-pod.p2{order:1}.cs-pod.p2 .cs-pod-b{height:80px}
.cs-pod.p3{order:3}.cs-pod.p3 .cs-pod-b{height:60px}
.cs-pod.me .cs-pod-n{color:var(--pflx-cyan)}
.cs-rewards{max-width:560px;margin:0 auto 16px}
.cs-rank-line{display:grid;grid-template-columns:auto 1fr;gap:4px 10px;align-items:center;margin-top:14px;font-size:13px;color:#c3ccdb}
.cs-rank-line .cs-prog,.cs-rank-line .cs-disc-next{grid-column:1/-1}
#cs-countdown{position:fixed;inset:0;z-index:2147480000;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(3,5,10,.82);pointer-events:none}
#cs-countdown .csc-num,#cs-countdown .csc-go{font:900 140px/1 'Orbitron',monospace;color:#ffcf5a;text-shadow:0 0 40px rgba(255,179,71,.6)}
#cs-countdown .csc-go{color:#00e676;text-shadow:0 0 40px rgba(0,230,118,.6)}
#cs-countdown .csc-sub{font:700 14px 'Orbitron',monospace;letter-spacing:.2em;text-transform:uppercase;color:#cfd8e3;margin-top:14px;order:-1}
@keyframes cscPop{0%{transform:scale(1.6);opacity:0}30%{opacity:1}100%{transform:scale(1);opacity:1}}
@keyframes csPulse{50%{opacity:.55}}
@keyframes csTwist{0%{transform:translateY(-6px);opacity:0}100%{transform:none;opacity:1}}
@keyframes csRise{0%{transform:translateY(14px) scale(.8);opacity:0}100%{transform:none;opacity:1}}
@keyframes csSpin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){.cs-disc,.cs-bar-fill{transition:none}.cs-clock.urgent .cs-clock-val,.cs-twist.open,.cs-res-trophy,.cs-spin{animation:none}}
@media (max-width:900px){.cs-split,.cs-lobby,.cs-match-grid{grid-template-columns:1fr}.cs-top{grid-template-columns:1fr auto}.cs-top .cs-back{grid-column:1/-1;justify-self:start}.cs-rail{grid-column:1/-1;order:5;justify-content:flex-start}}
.cs-packcard{margin-top:18px;padding:16px 18px;border-radius:14px;border:1px solid color-mix(in srgb,var(--acc,#25e4ff) 40%,transparent);background:rgba(255,255,255,.03)}
.cs-packcard-n{font:700 17px/1.3 'Orbitron',sans-serif;color:#fff;margin:4px 0 6px}
.cs-packcard-p,.cs-pack-story,.cs-daily-pack{font:500 14px/1.5 'Inter',system-ui,sans-serif;color:#c9d3e2;margin:0 0 10px}
.cs-packcard-thumbs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px}
.cs-packcard-thumbs img{width:64px;height:64px;object-fit:cover;border-radius:10px;background:#0b1024;border:1px solid rgba(255,255,255,.1)}
.cs-thumb-ic{width:64px;height:64px;border-radius:10px;background:#0b1024;border:1px solid rgba(255,255,255,.1);display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:22px;text-align:center;overflow:hidden}
.cs-thumb-ic small{font:500 10px/1.1 'Inter',sans-serif;color:#9aa6ba;padding:2px 3px;max-height:24px;overflow:hidden}
.cs-pack-det summary{cursor:pointer;font:700 13px 'Inter',sans-serif;color:var(--acc,#25e4ff);padding:6px 0;min-height:32px}
.cs-pi-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:8px}
.cs-pi{margin:0;padding:10px;border-radius:12px;background:#0b1024;border:1px solid rgba(255,255,255,.08);display:flex;flex-direction:column;gap:6px;min-width:0}
.cs-pi.wide{grid-column:1/-1}
.cs-pi img{width:100%;max-height:160px;object-fit:contain;border-radius:8px;background:repeating-conic-gradient(#141a30 0 25%,#0f1428 0 50%) 0 0/16px 16px}
.cs-pi video{width:100%;max-height:240px;border-radius:8px;background:#000}
.cs-pi audio{width:100%}
.cs-pi a,.cs-pi small{font:600 12px 'Inter',sans-serif;color:#9aa6ba}
.cs-pi a{color:var(--acc,#25e4ff)}
.cs-pi-n{font:700 13px/1.3 'Inter',sans-serif;color:#eaf2ff}
.cs-pi-text{margin:0;max-height:220px;overflow:auto;white-space:pre-wrap;font:500 12px/1.5 ui-monospace,Menlo,monospace;color:#c9d3e2;background:#060912;padding:10px;border-radius:8px}
.cs-pi-pal{display:flex;gap:4px}.cs-pi-pal span{flex:1;height:28px;border-radius:6px;border:1px solid rgba(255,255,255,.15)}
.cs-pi-kit{display:flex;flex-wrap:wrap;gap:6px}
.cs-nexus{margin:0 0 14px;padding:14px;border-radius:12px;background:rgba(37,228,255,.06);border:1px dashed rgba(37,228,255,.4)}
.cs-nexus.got{border-style:solid;border-color:rgba(57,255,136,.5);background:rgba(57,255,136,.06)}
.cs-nexus-got{font:700 14px 'Inter',sans-serif;color:#39ff88;margin-bottom:8px}
.cs-media{display:block;width:100%;max-height:340px;object-fit:contain;border-radius:10px;background:#000;margin:8px 0}
.cs-media-a{display:block;width:100%;margin:8px 0}
.cs-feature{display:grid;grid-template-columns:220px 1fr;background:rgba(10,14,23,.86);border:1px solid color-mix(in srgb,var(--acc) 55%,transparent);border-radius:16px;overflow:hidden;margin-bottom:26px}
.cs-feature-art{width:100%;height:100%;min-height:220px;object-fit:cover;object-position:50% 15%;display:block}
.cs-feature-b{padding:20px 24px;display:flex;flex-direction:column;justify-content:center;gap:8px}
.cs-feature-b p{margin:0;color:#c3ccdb;font-size:14px}
.cs-feature-foot{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:6px}
.cs-plan{list-style:none;margin:0 0 20px;padding:0;display:grid;gap:8px}
.cs-plan li{display:flex;align-items:center;gap:12px;padding:10px 14px;border:1px solid rgba(255,255,255,.1);border-radius:12px;background:rgba(10,14,23,.86);font-size:14px;color:#c3ccdb}
.cs-plan li>span:nth-child(2){flex:1}
.cs-plan b{display:block;color:#fff}
.cs-plan-ic{font-size:22px}
.cs-spin-chips{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:10px 0 4px}
.cs-spin-chip{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:12px;border:1px solid var(--acc);background:color-mix(in srgb,var(--acc) 14%,transparent);color:#fff;font:700 16px 'Orbitron',monospace}
.cs-spin-chip small{font:600 12px 'Inter',system-ui,sans-serif;color:#cfd8e3}
.cs-spin-x{color:#cfd8e3;font:700 20px 'Inter',system-ui,sans-serif}
.cs-sp-tabs{list-style:none;margin:0 0 16px;padding:0;display:grid;grid-template-columns:repeat(5,1fr);gap:8px}
.cs-sp-tab{width:100%;height:100%;display:grid;grid-template-columns:auto 1fr;column-gap:10px;align-items:center;text-align:left;padding:10px 12px;min-height:56px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(10,14,23,.86);color:#dfe6ee;cursor:pointer;font:500 12px 'Inter',system-ui,sans-serif}
.cs-sp-tab:hover,.cs-sp-tab:focus-visible{border-color:var(--acc)}
.cs-sp-tab.on{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc) inset}
.cs-sp-ic{grid-row:1/3;font-size:20px}
.cs-sp-tab.done .cs-sp-ic{color:#00e676;font-weight:900}
.cs-sp-n{font:700 13px 'Orbitron',monospace;text-transform:uppercase}
.cs-sp-t{color:#97a1b5}.cs-sp-t b{color:#ffcf5a}
.cs-sp-goal{font:700 22px/1.35 'Inter',system-ui,sans-serif;color:#fff;margin:8px 0 0;outline:none}
.cs-coach-top{display:flex;align-items:center;gap:12px;margin-bottom:10px}
.cs-coach-top img{width:48px;height:48px;border-radius:12px}
.cs-coach-top .cs-panel-h{margin:0}
.cs-coach ul{margin:0 0 12px;padding-left:20px;color:#dfe6ee;font-size:14px;line-height:1.5}
.cs-coach li{margin-bottom:6px}
.cs-cpack{border-top:1px solid rgba(255,255,255,.1);margin-top:12px;padding-top:12px}
.cs-cpack-row{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
.cs-pitch{border:1px solid color-mix(in srgb,var(--acc) 40%,transparent);border-radius:12px;padding:14px 16px;background:color-mix(in srgb,var(--acc) 7%,transparent);margin-bottom:10px;overflow-wrap:anywhere}
.cs-pitch-n{font:800 18px 'Orbitron',monospace;color:#fff}
.cs-pitch-s{color:#ffcf8a;font-size:14px;margin-top:2px}
.cs-pitch dl{margin:10px 0 0}
.cs-pitch-row{margin-top:8px}
.cs-pitch dt{font-size:12px;color:#97a1b5}
.cs-pitch dd{margin:0;color:#dfe6ee;font-size:14px;line-height:1.45}
#cs-reel{position:fixed;inset:0;z-index:2147480001;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(3,5,10,.9)}
.cs-reel-box{text-align:center;display:flex;flex-direction:column;align-items:center;gap:22px;width:100%}
.cs-reels{display:flex;align-items:center;justify-content:center;gap:16px;flex-wrap:wrap}
.cs-reel{width:min(340px,86vw);height:84px;overflow:hidden;border:2px solid #4c8dff;border-radius:16px;background:#0a0f24}
.cs-reel-in{transform:translateY(-1280px);animation:csReel 2.2s cubic-bezier(.12,.7,.1,1)}
.cs-reel-in.two{animation-duration:2.9s}.cs-reel-in.calm{animation:none}
.cs-reel-in div{height:80px;display:flex;align-items:center;justify-content:center;gap:10px;font:800 24px 'Orbitron',monospace;color:#fff}
@keyframes csReel{from{transform:translateY(0)}}
@media (max-width:900px){.cs-feature{grid-template-columns:130px 1fr}.cs-sp-tabs{display:flex;overflow-x:auto;padding-bottom:6px}.cs-sp-tabs li{flex:0 0 150px}}
@media (max-width:640px){.cs-feature{grid-template-columns:1fr}.cs-feature-art{height:180px;min-height:0}.cs-feature-b{padding:18px}.cs-reel-in div{font-size:20px}}
@media (max-width:640px){.cs-wrap{padding:12px 12px 120px}.cs-hero{padding:22px 18px;background-position:70% center}.cs-segs{grid-template-columns:1fr}.cs-stat{min-width:0;flex:1 1 40%}.cs-people.two{grid-template-columns:1fr}.cs-cards{grid-template-columns:1fr}.cs-brief-prompt{font-size:19px}.cs-clock-val{font-size:24px}.cs-pod{width:30%}.cs-submit-row .cs-btn{width:100%}#cs-countdown .csc-num,#cs-countdown .csc-go{font-size:100px}}
`;
    document.head.appendChild(st);
  }

  if (state.screen === 'esports') render();
})();
