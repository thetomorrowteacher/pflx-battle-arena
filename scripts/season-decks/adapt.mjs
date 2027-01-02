// Picks deck cards out of X-Bot's knowledge brain (brain.json, format pflx.brain.v1). Every word and meaning comes
// from the brain unchanged, and the brain says which letters a word is taught in. This file only leaves cards out and
// fills short decks with review words. Edit here, never in the JSON.
// Left out everywhere: open questions, each letter's step list (letter.*), help questions, ASBGV-only terms, and fixes
// (their prompts are sentences that do not fit Helm's 40-character card).
const KINDS = ['term', 'tool', 'process'];
// Quiz facts that fit a card and do not repeat a term already in the same deck.
const FACTS = ['cs-digital-citizen.a-strong-password-is', 'pe-pitch.a-tagline-is', 'pe-pitch.how-do-you-get-better',
  'pe-exhibit.a-focal-point-is', 'pe-exhibit.visitor-flow-means', 'pe-exhibit.a-qr-code-lets-people'];
// Same idea twice in one deck makes two right answers; or the meaning prints part of the answer.
const SKIP = ['pe-brandbuilder.prototype', 'pe-brandbuilder.main-tool', 'pe-brandbuilder.first-step', 'workshop.garageband-bandlab', 'season.alter-ego-project', 'cs-digital-citizen.footprint'];
// The big project's name runs through nine letters; it is taught once, in the first.
const ONCE = ['season.brandbuilder'];
// A deck shorter than this borrows words from earlier letters of the same project, nearest letter first.
export const FILL = 10;
// Helm's Coordinates game needs words of 4 to 12 letters, so those are borrowed first.
const puzzle = t => /^[A-Za-z ]+$/.test(t.term) && /^.{4,12}$/.test(t.term.replace(/ /g, ''));
const use = t => t.org !== 'asbgv' && !t.id.startsWith('letter.') && !SKIP.includes(t.id) && (KINDS.includes(t.kind) || FACTS.includes(t.id));
export function adapt(brain, map) {
  const out = [], notes = {};
  for (const s of map.seasons) s.letters.forEach((letter, i) => {
    const cp = `${s.key}-c${i + 1}`, here = s.projects.filter(p => p.letters.includes(letter)).map(p => p.key);
    const words = brain.terms.filter(t => use(t) && (t.checkpoints || []).includes(cp) && (t.home === cp || !ONCE.includes(t.id)));
    // words first taught here, then the ones carried over
    const own = words.filter(t => t.home === cp), picked = [...own, ...words.filter(t => t.home !== cp)];
    const all = map.seasons.flatMap(x => x.letters.map((l, n) => ({ l, cp: `${x.key}-c${n + 1}`, p: x.projects.filter(p => p.letters.includes(l)).map(p => p.key) })));
    const before = all.slice(0, all.findIndex(x => x.l === letter)).reverse().filter(e => e.p.some(k => here.includes(k)))
      .flatMap(e => brain.terms.filter(t => use(t) && t.home === e.cp && !ONCE.includes(t.id) && !picked.includes(t)));
    before.sort((x, y) => puzzle(y) - puzzle(x));
    picked.push(...before.slice(0, Math.max(0, FILL - picked.length)));
    if (own.length < FILL) notes[cp] = picked.length > own.length ? `${own.length} new words, ${picked.length - own.length} for review` : `Short deck, only ${own.length} words so far`;
    for (const t of picked) out.push({ id: t.id, term: t.term, definition: t.def, checkpoints: [cp], project: here.find(k => (t.projects || []).includes(k)) || here[0] });
  });
  return { terms: out, notes };
}
