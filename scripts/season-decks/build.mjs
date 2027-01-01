// Builds public/decks/season-decks.json: one flash deck per checkpoint.
// Usage: node scripts/season-decks/build.mjs <terms.json>
//   terms.json = X-Bot's knowledge brain (the one list of terms). map.json = copy of pflx-platform public/activity-guide/map.json.
// Limits come from the two readers: Helm cuts a term at 40 characters, a meaning at 170, and a deck at 80 cards;
// every game needs 4 cards with different meanings to make its answer choices.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'; import crypto from 'node:crypto';
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const LIMITS = { term: 40, def: 170, cards: 80, min: 4 };
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const clean = s => String(s ?? '').replace(/[\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();

// 10 checkpoints: two letters each, holding whichever projects run in those weeks.
export function checkpoints(map) {
  return map.seasons.flatMap(s => [1, 2, 3, 4, 5].map(n => {
    const wk = [n * 2 - 1, n * 2];
    return { key: `${s.key}-c${n}`, season: s.key, seasonName: s.name, letters: wk.map(w => s.letters[w - 1]),
      projects: s.projects.filter(p => p.weeks.some(w => wk.includes(w))).map(p => ({ key: p.key, name: p.name })) };
  }));
}
// terms: [{id, term, definition, checkpoints:[key], project, weight}] in the order they should be learned.
export function build(map, terms, notes = {}) {
  const problems = [];
  const decks = checkpoints(map).map(cp => {
    const seenT = new Set(), seenD = new Set(), cards = [];
    for (const t of terms.filter(t => t.checkpoints.includes(cp.key))) {
      const term = clean(t.term), definition = clean(t.definition), at = `${cp.key} "${term}"`;
      if (!term || !definition) { problems.push(at + ': empty'); continue; }
      if (term.length > LIMITS.term) { problems.push(at + `: term over ${LIMITS.term} characters`); continue; }
      if (definition.length > LIMITS.def) { problems.push(at + `: meaning over ${LIMITS.def} characters`); continue; }
      if ((' ' + norm(definition) + ' ').includes(' ' + norm(term) + ' ')) { problems.push(at + ': meaning gives the answer away'); continue; }
      if (seenT.has(norm(term)) || seenD.has(norm(definition))) { problems.push(at + ': repeat'); continue; }
      seenT.add(norm(term)); seenD.add(norm(definition));
      cards.push({ id: `${cp.key}_${t.id}`.replace(/[^A-Za-z0-9_-]/g, '_'), term, definition, tags: [t.project, t.id].filter(Boolean) });
    }
    if (cards.length > LIMITS.cards) problems.push(`${cp.key}: ${cards.length} cards, only the first ${LIMITS.cards} kept`);
    const kept = cards.length < LIMITS.min ? [] : cards.slice(0, LIMITS.cards);
    const empty = cp.projects.filter(p => !kept.some(c => c.tags[0] === p.key)).map(p => p.name);
    const d = { id: 'pflx_' + cp.key.replace('-', '_'), name: `${cp.letters.join(' + ')}: ${cp.projects.map(p => p.name).join(' / ')}`,
      subject: 'PFLX ' + cp.seasonName, season: cp.season, checkpoint: cp.key, letters: cp.letters, projects: cp.projects.map(p => p.key),
      status: kept.length ? 'draft' : 'waiting', note: !kept.length ? '' : notes[cp.key] || (empty.length ? `No cards yet for ${empty.join(', ')}` : ''), cards: kept };
    d.version = crypto.createHash('sha1').update(JSON.stringify([d.name, d.cards])).digest('hex').slice(0, 10);
    return d;
  });
  return { out: { format: 'pflx.season-decks.v1', status: 'draft', decks }, problems };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { adapt, NOTES } = await import('./adapt.mjs');
  const map = JSON.parse(fs.readFileSync(path.join(HERE, 'map.json'), 'utf8'));
  const { out, problems } = build(map, adapt(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), map), NOTES);
  fs.writeFileSync(path.join(HERE, '../../public/decks/season-decks.json'), JSON.stringify(out, null, 1) + '\n');
  out.decks.forEach(d => console.log(d.checkpoint, d.cards.length, d.name, d.note));
  if (problems.length) console.log('\nLeft out:\n' + problems.join('\n'));
}
