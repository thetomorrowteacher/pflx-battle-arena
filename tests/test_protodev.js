// BATTLE ARENA -- ProtoDev inside every Showdown challenge. Usage: node tests/test_protodev.js
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
const PD = require('../public/creator-protodev.js');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
function check(l, c, x) { if (c) { pass++; console.log('PASS: ' + l); } else { fail++; console.log('FAIL: ' + l + (x !== undefined ? '  -> ' + JSON.stringify(x) : '')); } }

const html = read('public/preview.html'), show = read('public/creator-showdown.js');
const block = html.slice(html.indexOf('const ESPORTS_MODES = ['), html.indexOf('const DIFF_TIERS'));
const ids = [...block.matchAll(/^\s+id: '([a-z_]+)', name:/gm)].map((x) => x[1]);
check('eight challenges, and ProtoDev is not one of them', ids.length === 8 && !/protodev|proto_sprint/i.test(block), ids);
check('every challenge has its own questions for Plan, Make and Check', ids.every((i) => PD.ASKS[i] && PD.STEPS.every((s) => PD.ASKS[i][s.id].length === 2)) && Object.keys(PD.ASKS).length === ids.length);
check('no question is used twice', new Set(Object.values(PD.ASKS).flatMap((a) => Object.values(a).flat())).size === 48);
check('questions are short and end in a question mark', Object.values(PD.ASKS).every((a) => Object.values(a).flat().every((q) => q.length <= 60 && q.endsWith('?'))));
check('an unknown discipline still gets questions', PD.stepsFor('new_one').every((s) => s.asks.length === 2));
check('step shares add up to the clock', Math.abs(PD.STEPS.reduce((a, s) => a + s.share, 0) - 1) < 1e-9);
check('stepAt follows the clock', [100, 81, 79, 21, 19, 0, -5].map((l) => PD.stepAt(100000, l * 1000)).join() === 'plan,plan,make,make,check,check,check');
const m = { modeId: 'beat_lab', modeName: 'Sound Check', prompt: 'Make a beat.', timeMins: 20, playMode: 'multiplayer', twist: 'SECRET TWIST', hostId: 'zed-id', contestants: [{ id: 'zed-id', name: 'Zed Person' }], materialKit: { items: [{ label: 'Tempo', value: '90 BPM' }] } };
const d8 = JSON.parse(read('public/showdown-packs/neon-harbor/packs.json')).packs;
const fileFor = (id, type, x) => { const p = d8.find((q) => q.mode === id), fill = (t) => t.replace(/\{style\}/g, p.styles[0]);
  return PD.matchFile({ modeId: id, modeName: id, challenge: type, style: p.styles[0], prompt: fill(p.types[type].prompt), timeMins: 30, playMode: 'multiplayer', twist: 'SECRET TWIST', contestants: [{ id: 'zed-id', name: 'Zed Person' }],
    materialKit: { items: p.rules[type].map((r, i) => ({ label: 'Rule ' + (i + 1), value: fill(r) })) } }, Object.assign({ pack: { name: p.name, story: p.soFar, items: p.items.map((i) => ({ name: i.name, kind: i.kind, text: i.text })) } }, x)); };
const all = ids.flatMap((id) => ['continue', 'remix', 'fresh'].map((t) => [id, t, fileFor(id, t)]));
check('every challenge has a full base ProtoDev of its own', ids.every((i) => { const b = PD.BASE[i]; return b && b.job && b.studio && b.first && b.hand && b.needs.length >= 4 && b.stuck.length >= 3 && b.apps.length >= 4; }) && new Set(ids.map((i) => PD.BASE[i].job)).size === 8);
check('24 different files, each with its own brief, rules and samples', new Set(all.map((a) => a[2])).size === 24 && all.every(([id, t, f]) => { const p = d8.find((q) => q.mode === id), fill = (x) => x.replace(/\{style\}/g, p.styles[0]); return f.includes(fill(p.types[t].prompt)) && p.rules[t].every((r) => f.includes(fill(r))) && p.items.every((i) => f.includes(i.name)) && f.includes(PD.BASE[id].job); }));
check('no gaps, leftovers or player in any file', all.every((a) => !/undefined|null|NaN|\{style\}|Zed|zed-id|\[object/.test(a[2])), (all.find((a) => /undefined|null|NaN|\{style\}/.test(a[2])) || []).slice(0, 2));
check('twist stays sealed until it drops', all.every((a) => !a[2].includes('SECRET TWIST')) && fileFor('beat_lab', 'fresh', { twistOpen: true }).includes('SECRET TWIST'));
check('only Nexus Studio unless everyone agreed', /No other programs/.test(fileFor('pixel_forge', 'fresh')) && /Adobe Photoshop\*\*: allowed/.test(fileFor('pixel_forge', 'fresh', { apps: ['Adobe Photoshop'] })));
check('music files work out the bars', /8 bars last 19\.2 seconds/.test(fileFor('beat_lab', 'fresh')) && /60 seconds is about 25 bars/.test(fileFor('beat_lab', 'fresh')), PD.briefFacts({ modeId: 'beat_lab', prompt: 'a 30 to 60 second track', materialKit: { items: [{ value: '100 BPM' }] } }));
check('file name is a safe .md name', PD.fileName({ modeName: "Coder's Matrix", challenge: 'remix' }) === 'protodev-coders-matrix-new-style.md');
const d = PD.coachDraft(m, 2 * 60000);
check('ProtoDev draft is one line, fits the moment, and does not ask for the finished work', !/\n/.test(d) && /check my work/.test(d) && /Do not make it for me/.test(d) && !/Zed/.test(d), d);
check('no gambling words for students', !/\b(bet|gambl|casino|jackpot|wager|slot machine)/i.test(read('public/creator-protodev.js')));
check('ProtoDev loads before the Showdown', html.indexOf('src="/creator-protodev.js"') > 0 && html.indexOf('src="/creator-protodev.js"') < html.indexOf('src="/creator-showdown.js"'));
check('route on Vercel and Cloudflare', JSON.parse(read('vercel.json')).rewrites.some((r) => r.source === '/creator-protodev.js') && read('_worker/index.js').includes("'/creator-protodev.js'"));
check('icon exists and nothing points at the old files', fs.existsSync(path.join(root, 'public', PD.ICON)) && !/creator-sprint|CS_SPRINT|proto-sprint/.test(html + show + read('vercel.json') + read('_worker/index.js')));
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
