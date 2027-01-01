/* ═══════════════════════════════════════════════════════════════════
   PROTODEV SPRINT  (Creator Showdown · Battle Arena)
   A quick BrandBuilder inside one Showdown battle:
     spin a brief -> Discover -> Ideate -> Brand -> Build -> Demo -> vote.

   This file holds the sprint's words, its plan and its pure logic, so it can
   be read and tested without the Arena. creator-showdown.js draws the screens
   and runs the match. Load this file before it.
   ═══════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  const MODE = 'proto_sprint';

  // Spinner side one: a goal from the SDGs, in plain words
  const TOPICS = [
    { id: 'learning', name: 'Learning', icon: '📚', sdg: 4, help: 'learn faster' },
    { id: 'health', name: 'Health', icon: '💚', sdg: 3, help: 'stay healthy' },
    { id: 'food', name: 'Food', icon: '🍲', sdg: 2, help: 'eat well' },
    { id: 'water', name: 'Clean water', icon: '💧', sdg: 6, help: 'save clean water' },
    { id: 'energy', name: 'Clean energy', icon: '⚡', sdg: 7, help: 'use less energy' },
    { id: 'work', name: 'Future jobs', icon: '🧰', sdg: 8, help: 'build skills for a job' },
    { id: 'fair', name: 'Fair access', icon: '🤝', sdg: 10, help: 'include everyone' },
    { id: 'city', name: 'Safe cities', icon: '🏙️', sdg: 11, help: 'get around safely' },
    { id: 'waste', name: 'Less waste', icon: '♻️', sdg: 12, help: 'throw less away' },
    { id: 'climate', name: 'Climate', icon: '🌦️', sdg: 13, help: 'care for the climate' },
    { id: 'ocean', name: 'Ocean life', icon: '🐢', sdg: 14, help: 'protect the ocean' },
    { id: 'nature', name: 'Nature', icon: '🌳', sdg: 15, help: 'look after nature' },
  ];
  // Spinner side two: something people love
  const INTERESTS = [
    ['volleyball', '🏐'], ['basketball', '🏀'], ['football', '⚽'], ['skateboarding', '🛹'], ['swimming', '🏊'],
    ['cooking', '🍳'], ['street food', '🍜'], ['music', '🎧'], ['dance', '💃'], ['drawing', '✏️'],
    ['comics', '💬'], ['video games', '🎮'], ['board games', '🎲'], ['movies', '🎬'], ['photography', '📷'],
    ['sneakers', '👟'], ['fashion', '🧵'], ['pets', '🐾'], ['gardening', '🪴'], ['travel', '🧭'],
  ].map(([id, icon]) => ({ id, name: id[0].toUpperCase() + id.slice(1), icon }));

  // The plan. share = part of the clock. asks = what ProtoDev asks at that step.
  const STEPS = [
    { id: 'discover', name: 'Discover', icon: '🔎', share: 0.25, goal: 'Find one real problem.',
      tip: 'Ask people around you, or look it up. Use sources your teacher would trust.',
      fields: [
        { id: 'who', label: 'Who is it for?', ph: 'New volleyball players at my school', need: 'who it is for' },
        { id: 'problem', label: 'What is hard for them?', ph: 'They forget where to stand when the team rotates', need: 'the problem' },
        { id: 'proof', label: 'How do you know?', ph: 'I asked two players on the team', need: 'how you know' },
      ],
      asks: ['Who does this every week?', 'What makes them stop or give up?', 'Did a real person say it, or did you guess?'] },
    { id: 'ideate', name: 'Ideate', icon: '💡', share: 0.1, goal: 'Turn a bad idea into a good one.',
      tip: 'Your own ideas first. ProtoDev chat opens when you build.',
      fields: [
        { id: 'worst', label: 'Worst idea ever', ph: 'Shout the positions at them all game', need: 'your worst idea' },
        { id: 'whatif', label: 'Flip it: what if…', ph: 'they could see the rotation move on a court?', need: 'your "what if"' },
      ],
      asks: ['What would make the problem even worse?', 'What is the opposite of that?', 'Can you show it instead of explain it?'] },
    { id: 'brand', name: 'Brand', icon: '✨', share: 0.1, goal: 'Give it a name people remember.',
      tip: 'Short is good. Keep the same colours in your demo.',
      fields: [
        { id: 'name', label: 'Name', ph: 'RotateIQ', need: 'a name', max: 40 },
        { id: 'slogan', label: 'Slogan', ph: 'Know your spot', need: 'a slogan', max: 60 },
      ],
      asks: ['Can a friend spell it after hearing it once?', 'Does the slogan say what it does?'] },
    { id: 'build', name: 'Build', icon: '🛠️', share: 0.45, goal: 'Make the smallest demo that works.',
      tip: 'One screen. One thing to press. Something changes.', fields: [],
      asks: ['What is the one thing people must be able to press?', 'What can wait until version two?', 'Does it work right now? Test it, then add more.'] },
    { id: 'demo', name: 'Demo', icon: '🎤', share: 0.1, goal: 'Show it working.',
      tip: 'Open your link in a new tab first. If it works for you, send it.', fields: [],
      asks: ['Can someone use it without your help?', 'What is the first thing you will show?'] },
  ];
  const FIELDS = STEPS.reduce((a, s) => a.concat(s.fields), []);
  const maxOf = (f) => f.max || 140;

  const RULES = [
    { label: 'It works', value: 'People can press, play or move something' },
    { label: 'Real problem', value: 'You can say who has it and how you know' },
    { label: 'On brief', value: 'It fits both words on the spinner' },
    { label: 'Made here', value: 'You built it during this sprint' },
  ];
  const TWISTS = [
    'Make it work with no reading at all',
    'Make it work for someone using one hand',
    'Let two people use it together',
    'Make it clear in the first 10 seconds',
    'Make it easy to see in bright sunlight',
    'Add one thing that makes people smile',
  ];

  const pickFrom = (list, not, rng) => {
    const pool = list.filter((x) => x.id !== not); return pool[Math.floor((rng || Math.random)() * pool.length)];
  };
  function spin(prev, rng) {
    return { topic: pickFrom(TOPICS, prev && prev.topic, rng).id, interest: pickFrom(INTERESTS, prev && prev.interest, rng).id };
  }
  const topicOf = (s) => TOPICS.find((t) => t.id === (s && s.topic)) || TOPICS[0];
  const interestOf = (s) => INTERESTS.find((t) => t.id === (s && s.interest)) || INTERESTS[0];
  const promptOf = (s) => 'Help people who love ' + interestOf(s).id + ' to ' + topicOf(s).help + '. Build a demo that works.';
  const kit = () => ({ label: 'Sprint rules', items: RULES.map((r) => Object.assign({}, r)) });

  // Where the clock says you should be. Each step: startsAt/endsAt as time LEFT, in ms.
  function plan(totalMs) {
    let used = 0;
    return STEPS.map((s) => { const from = totalMs * (1 - used); used += s.share; return { id: s.id, from, to: Math.max(0, Math.round(totalMs * (1 - used))), mins: Math.max(1, Math.round(totalMs * s.share / 60000)) }; });
  }
  function stepAt(totalMs, leftMs) {
    const p = plan(totalMs); const hit = p.find((s) => leftMs > s.to); return (hit || p[p.length - 1]).id;
  }

  const clean = (v, f) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, f ? maxOf(f) : 140);
  function cleanBoard(b) { const out = {}; FIELDS.forEach((f) => { const v = clean((b || {})[f.id], f); if (v) out[f.id] = v; }); return out; }
  const stepDone = (id, b) => { const s = STEPS.find((x) => x.id === id); return !!s && s.fields.length > 0 && s.fields.every((f) => clean((b || {})[f.id], f)); };
  // First thing still missing from the board, or null
  function missing(b) {
    for (const s of STEPS) for (const f of s.fields) if (!clean((b || {})[f.id], f)) return { step: s.id, stepName: s.name, need: f.need };
    return null;
  }
  // The same coach for the other Showdown disciplines: plan it, make it, check it.
  const ANY_STEPS = [
    { id: 'plan', name: 'Plan', share: 0.2, goal: 'Pick one idea that fits the brief.', asks: ['What is the one thing people should remember?', 'Which rule will be hardest to meet?'] },
    { id: 'make', name: 'Make', share: 0.6, goal: 'Get a small version done early.', asks: ['What can you finish in half the time?', 'What can wait until version two?'] },
    { id: 'check', name: 'Check', share: 0.2, goal: 'Test it against every rule.', asks: ['Does it meet every rule?', 'What would a friend not understand?'] },
  ];

  // CHALLENGE PACK: one plain text file a player can give to any AI they are allowed to use.
  // It takes only public parts of a challenge, never a player's name, squad or board.
  // p = { kind, title, brief, mins, rules:[{label,value}], twist, steps:[{name,mins,goal,asks}], judging:[] }. Modules can use it too.
  function packText(p) {
    const L = ['# ' + p.title, '', '## For the AI helper',
      'You are coaching a student aged 11 to 18 in a timed ' + (p.kind || 'challenge') + '. Follow these rules:',
      '- Ask one short question at a time. Use simple words.',
      '- Guide, do not do the work. Never hand over the finished piece or the whole code.',
      '- Ask for the student\'s own idea first, then help make it smaller and clearer.',
      '- If they are stuck, give one hint or one small example.',
      '- Never ask for names, school, age, photos or contact details.',
      '- Keep everything safe for school.', '', '## The brief', p.brief];
    if (p.mins) L.push('', 'Time for the whole challenge: ' + p.mins + ' minutes.');
    if (p.rules && p.rules.length) L.push('', '## The rules', ...p.rules.map((r) => '- **' + r.label + ':** ' + r.value));
    if (p.twist) L.push('', '## Plot twist (bonus)', p.twist);
    L.push('', '## Steps and coaching questions');
    p.steps.forEach((s, i) => L.push('', '### ' + (i + 1) + '. ' + s.name + (s.mins ? ' (' + s.mins + ' min)' : ''), s.goal, ...s.asks.map((q) => '- ' + q)));
    L.push('', '## How it is judged', ...p.judging.map((j) => '- ' + j));
    L.push('', '## For the student', '- Use an AI only if your school or parent allows it.', '- Do not type your name, school or other private details.', '- Say in your notes what the AI helped with.', '- You can do the whole challenge without an AI.', '');
    return L.join('\n');
  }
  const stepMins = (share, mins) => Math.max(1, Math.round(mins * share));
  function matchPack(m, twistOpen) {
    const sprint = m.modeId === MODE, solo = m.playMode === 'solo';
    return packText({ kind: 'creative challenge', title: (m.modeName || 'Creator Showdown') + ' challenge pack', brief: m.prompt, mins: m.timeMins,
      rules: (m.materialKit && m.materialKit.items) || [], twist: twistOpen ? m.twist : '',
      steps: (sprint ? STEPS : ANY_STEPS).map((s) => ({ name: s.name, goal: s.goal, asks: s.asks, mins: stepMins(s.share, m.timeMins) })),
      judging: (solo ? ['This is practice. Check your own work against every rule.'] : ['Other players check your work against every rule.', 'Then players vote for the best entry. You cannot vote for your own.']).concat(m.twist ? 'Meeting the plot twist earns bonus XC.' : []) });
  }
  const packName = (m) => ((m.modeName || 'showdown') + '-' + (m.spin ? m.spin.topic + '-' + m.spin.interest : 'challenge')).toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-pack.md';

  // What the player's ProtoDev chat starts with. The player reads it and presses send.
  function coachDraft(m, b, leftMs) {
    b = cleanBoard(b); const sprint = !m.modeId || m.modeId === MODE;
    const L = ['I am in ' + (sprint ? 'a ProtoDev Sprint' : 'the ' + (m.modeName || 'creative') + ' challenge') + ' in Creator Showdown.', 'Brief: ' + m.prompt];
    if (!sprint && m.materialKit) L.push('Rules: ' + m.materialKit.items.map((r) => r.label + ', ' + r.value).join('; ').slice(0, 400));
    if (b.who) L.push('For: ' + b.who); if (b.problem) L.push('Problem: ' + b.problem);
    if (b.whatif) L.push('My idea: what if ' + b.whatif); if (b.name) L.push('Name: ' + b.name);
    L.push('Time left: ' + Math.max(1, Math.round(leftMs / 60000)) + ' min.', (sprint ? 'Help me plan the smallest demo that works.' : 'Help me plan something I can finish in time.') + ' Ask me one short question at a time. Do not build it for me.');
    return L.map((x) => /[.?!…]$/.test(x) ? x : x + '.').join(' '); // X-Bot's box is one line
  }
  // Checking and voting need longer when there are many demos to open: one minute each, three at least.
  const phaseMs = (entries, base) => Math.max(base, entries * 60000);

  const api = { MODE, TOPICS, INTERESTS, STEPS, FIELDS, RULES, TWISTS, maxOf, spin, topicOf, interestOf, promptOf, kit, plan, stepAt, cleanBoard, stepDone, missing, coachDraft, phaseMs, ANY_STEPS, packText, matchPack, packName,
    PACK_URL: '/showdown-packs/proto-sprint/packs.json', PACK_ID: 'ps-starter',
    ART: 'assets/protodev/protodev-card.webp', ICON: 'assets/protodev/protodev-icon.webp',
    GEM_ID: 'xg-protodev' };
  root.CS_SPRINT = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
