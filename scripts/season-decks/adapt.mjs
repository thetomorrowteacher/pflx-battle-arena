// Picks deck cards out of X-Bot's knowledge brain (brain.json, format pflx.brain.v1). Every word and meaning comes
// from the brain unchanged; this file only decides which cards go in which checkpoint. Edit here, never in the JSON.
// Left out everywhere: open questions, each letter's step list (letter.*), help questions, ASBGV-only terms, and fixes (their prompts are sentences
// that do not fit Helm's 40-character card).
const KINDS = ['term', 'tool', 'process'];
// Quiz facts that fit a card and do not repeat a term already in the same deck.
const FACTS = ['cs-digital-citizen.a-strong-password-is', 'pe-pitch.a-tagline-is', 'pe-pitch.how-do-you-get-better',
  'pe-exhibit.a-focal-point-is', 'pe-exhibit.visitor-flow-means', 'pe-exhibit.a-qr-code-lets-people'];
// Same idea twice in one deck makes two right answers; or the meaning prints part of the answer.
const SKIP = ['pe-brandbuilder.prototype', 'pe-brandbuilder.main-tool', 'pe-brandbuilder.first-step', 'workshop.garageband-bandlab', 'season.alter-ego-project', 'cs-digital-citizen.footprint'];
const SHOP_CORE = ['workshop.developers-workshop', 'workshop.prototype', 'workshop.protodev', 'workshop.build-map', 'workshop.daily-growth-log',
  'workshop.starting-state', 'workshop.ending-state', 'workshop.x-gem-md-file', 'workshop.x-gem-start-prompt', 'workshop.design-thinking'];
const has = p => t => t.id.startsWith(p);
// What each checkpoint holds. Epsilon finishes Digital Citizen, so its deck reviews those words but not the AI prompt ones. Developer's Workshop 1 runs three weeks across two checkpoints, so its cards are split:
// ProtoDev and storybuilding first, making skills and tools next, beside FeedForward.
const PICK = {
  's1-c1': t => t.home === 's1-c1',
  's1-c2': t => t.home === 's1-c2',
  's1-c3': t => t.home === 's1-c3' || (t.home === 's1-c2' && !has('cs-prompt.')(t)) || t.id === 'pe-brandbuilder.how-a-brandbuilder-works',
  's1-c4': t => t.home === 's1-c4',
  's1-c5': t => t.home === 's1-c5',
  's2-c1': t => SHOP_CORE.includes(t.id) || has('storybuilding-nexus.')(t) || ['pflx.entry-number', 'workshop-help.side-quest', 'pe-brandbuilder.core-pathway', 'pe-brandbuilder.sprint'].includes(t.id),
  's2-c2': t => t.home === 's2-c2' || t.id === 'pe-brandbuilder.tester' || (has('workshop.')(t) && !SHOP_CORE.includes(t.id)),
  's2-c3': t => t.home === 's2-c3',
  's2-c4': t => t.home === 's2-c4' || t.home === 's2-c3',
  's2-c5': t => t.home === 's2-c5',
};
export const NOTES = { 's2-c4': 'Mostly Exhibit Design review, plus the first Creator’s Showdown words' };
export function adapt(brain, map) {
  const out = [];
  for (const [cp, pick] of Object.entries(PICK)) {
    const picked = brain.terms.filter(t => t.org !== 'asbgv' && !t.id.startsWith('letter.') && !SKIP.includes(t.id) && (KINDS.includes(t.kind) || FACTS.includes(t.id)) && pick(t));
    // the checkpoint's own cards first, carried-over ones after
    picked.sort((a, b) => (b.home === cp) - (a.home === cp));
    const here = map.seasons.find(s => s.key === cp.slice(0, 2)).projects.filter(p => p.weeks.some(w => Math.ceil(w / 2) === +cp.slice(-1))).map(p => p.key);
    for (const t of picked) out.push({ id: t.id, term: t.term, definition: t.def, checkpoints: [cp], project: here.find(k => (t.projects || []).includes(k)) || here[0] });
  }
  return out;
}
