// Season decks: builder limits + safe merge into the shared library. Usage: node tests/test_season_decks.mjs
import fs from 'node:fs'; import { createRequire } from 'node:module';
import { build, checkpoints, LIMITS } from '../scripts/season-decks/build.mjs';
const S = createRequire(import.meta.url)('../public/season-decks.js');
let pass = 0, fail = 0; const check = (l, c, x) => { c ? pass++ : fail++; console.log((c ? 'PASS: ' : 'FAIL: ') + l + (c ? '' : ' -> ' + JSON.stringify(x))); };
const map = JSON.parse(fs.readFileSync(new URL('../scripts/season-decks/map.json', import.meta.url)));
const T = (id, term, definition, cps = ['s1-c1']) => ({ id, term, definition, checkpoints: cps, project: 'alter-ego' });
check('20 checkpoints, one letter each', checkpoints(map).length === 20 && checkpoints(map).every(c => c.letters.length === 1 && c.projects.length));
const good = [1, 2, 3, 4].map(n => T('t' + n, 'Word ' + 'abcd'[n - 1], 'Meaning number ' + n));
let r = build(map, [...good, T('x', 'Logo', 'A logo is a picture'), T('y', 'z'.repeat(41), 'long'), T('w', 'word A', 'Other'), T('q', 'Solo', 'Only one here', ['s1-c2'])]);
check('drops giveaways, long terms and repeats', r.out.decks[0].cards.length === 4 && r.problems.length === 3, r.problems);
check('under 4 cards means waiting', r.out.decks[1].status === 'waiting' && !r.out.decks[1].cards.length);
const other = { id: 'mine', name: 'Mine', cards: [1] }, d = S.toRecord(r.out.decks[0], 'now');
let m = S.mergeDecks([other], [d], 120);
check('adds without touching other decks', m.added === 1 && m.decks[0] === other && m.decks.length === 2);
check('second press changes nothing', S.mergeDecks(m.decks, [d], 120).same === 1);
const m2 = S.mergeDecks(m.decks, [{ ...d, version: 'n', createdAt: 'later' }], 120);
check('new version updates in place', m2.updated === 1 && m2.decks.length === 2 && m2.decks[1].createdAt === 'now');
check('a full library refuses, never drops a deck', !!S.mergeDecks([other], [d], 1).error);
const file = new URL('../public/decks/season-decks.json', import.meta.url);
if (fs.existsSync(file)) for (const k of JSON.parse(fs.readFileSync(file)).decks) {
  const n = k.cards.length, u = f => new Set(k.cards.map(c => c[f].toLowerCase())).size === n;
  check(`${k.checkpoint}: ${n} cards fit both apps`, /^[A-Za-z0-9_-]+$/.test(k.id) && (k.status === 'waiting' ? n === 0 : n >= LIMITS.min && n <= LIMITS.cards) && u('id') && u('term') && u('definition') && k.cards.every(c => c.term.length <= LIMITS.term && c.definition.length <= LIMITS.def));
}
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
