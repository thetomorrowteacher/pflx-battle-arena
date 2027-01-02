// BATTLE ARENA -- ProtoDev Sprint: logic and wiring. Usage: node tests/test_protodev_sprint.js
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
const SP = require('../public/creator-sprint.js');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(l, c, x) { if (c) { pass++; console.log('PASS: ' + l); } else { fail++; console.log('FAIL: ' + l + (x !== undefined ? '  -> ' + JSON.stringify(x) : '')); } }

check('step shares add up to the whole clock', Math.abs(SP.STEPS.reduce((a, s) => a + s.share, 0) - 1) < 1e-9);
const H = 3600000, p = SP.plan(H);
check('60 min plan: Discover is 15 min and the last step ends at zero', p[0].mins === 15 && p[0].to === 45 * 60000 && p[4].to === 0, p);
check('stepAt follows the clock', ['discover', 'ideate', 'brand', 'build', 'demo', 'demo'].join() === [H, 44 * 60000, 38 * 60000, 20 * 60000, 60000, 0].map((l) => SP.stepAt(H, l)).join());
let same = 0; for (let i = 0; i < 500; i++) { const a = SP.spin(), b = SP.spin(a); if (a.topic === b.topic || a.interest === b.interest) same++; }
check('spinning again always changes both words', same === 0, same);
check('every brief reads as one short line', SP.TOPICS.every((t) => SP.INTERESTS.every((i) => SP.promptOf({ topic: t.id, interest: i.id }).length < 110)));
const full = { who: 'a', problem: 'b', proof: 'c', worst: 'd', whatif: 'e', name: 'f', slogan: 'g' };
check('missing() names the first gap, then nothing', SP.missing({}).step === 'discover' && SP.missing(Object.assign({}, full, { whatif: ' ' })).step === 'ideate' && SP.missing(full) === null);
const long = SP.cleanBoard({ who: 'x'.repeat(900), name: 'n'.repeat(900), evil: 'no' });
check('board is trimmed to its limits and known boxes only', long.who.length === 140 && long.name.length === 40 && !('evil' in long));
const d = SP.coachDraft({ prompt: SP.promptOf(SP.spin()) }, Object.fromEntries(SP.FIELDS.map((f) => [f.id, 'x'.repeat(500)])), 20 * 60000);
check('ProtoDev draft is one line, fits X-Bot, and asks for questions', !/\n/.test(d) && d.length < 1200 && /question/.test(d), d.length);
check('checking time grows with the demos, never under the base', SP.phaseMs(2, 180000) === 180000 && SP.phaseMs(8, 180000) === 480000);
const words = JSON.stringify([SP.STEPS, SP.TOPICS, SP.INTERESTS, SP.RULES, SP.TWISTS]);
check('no gambling words for students', !/\b(bet|gambl|casino|jackpot|wager|slot machine)/i.test(words));

const spn = { topic: 'health', interest: 'video games' };
const mk = { id: 'x', modeId: SP.MODE, modeName: 'ProtoDev Sprint', prompt: SP.promptOf(spn), spin: spn, timeMins: 60, playMode: 'multiplayer', twist: 'SECRET TWIST', materialKit: SP.kit(), hostId: 'zed-id', contestants: [{ id: 'zed-id', name: 'Zed Person' }], boards: { a: { who: { v: 'Private Pat' } } } };
const pack = SP.matchPack(mk, false);
check('pack holds brief, every rule, every step and the judging', pack.includes(mk.prompt) && SP.RULES.every((r) => pack.includes(r.value)) && SP.STEPS.every((s) => pack.includes(s.goal) && s.asks.every((q) => pack.includes(q))) && /How it is judged/.test(pack));
check('pack holds no player, id or board text', !/Zed|zed-id|Private Pat/.test(pack + SP.packName(mk)));
check('pack keeps the twist sealed until it drops', !pack.includes('SECRET TWIST') && SP.matchPack(mk, true).includes('SECRET TWIST'));
check('pack name is a safe .md name', SP.packName(mk) === 'protodev-sprint-health-video-games-pack.md', SP.packName(mk));
const other = { modeId: 'esp_x', modeName: 'Sound Check', prompt: 'Make a beat.', timeMins: 20, playMode: 'solo', materialKit: { items: [{ label: 'Tempo', value: '90 BPM' }] } };
check('pack and chat work for the other disciplines', /90 BPM/.test(SP.matchPack(other)) && /Plan \(4 min\)/.test(SP.matchPack(other)) && !/Sprint|demo/.test(SP.matchPack(other) + SP.coachDraft(other, {}, 60000)));

const html = read('public/preview.html'), show = read('public/creator-showdown.js');
check('sprint loads before the Showdown', html.indexOf('src="/creator-sprint.js"') > 0 && html.indexOf('src="/creator-sprint.js"') < html.indexOf('src="/creator-showdown.js"'));
check('mode listed once', html.split("id: 'proto_sprint'").length === 2);
check('route on Vercel and Cloudflare', JSON.parse(read('vercel.json')).rewrites.some((r) => r.source === '/creator-sprint.js') && read('_worker/index.js').includes("'/creator-sprint.js'"));
const pk = JSON.parse(read('public/showdown-packs/proto-sprint/packs.json'));
check('starter pack is there for Nexus Studio', pk.packs.some((x) => x.id === SP.PACK_ID && x.items.length));
check('art files exist', [SP.ART, SP.ICON].every((f) => fs.existsSync(path.join(root, 'public', f))));
check('only the brief goes to Nexus Studio, not the board', !/payload = \{[^}]*board/.test(show));
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
