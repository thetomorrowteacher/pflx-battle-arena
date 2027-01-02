/* ═══════════════════════════════════════════════════════════════════
   PROTODEV IN CREATOR SHOWDOWN  (Battle Arena)
   ProtoDev is not a challenge of its own. It is the coach inside every
   Showdown challenge: Plan, Make, Check, with questions for that discipline.

   This file holds the words and the pure logic, so it can be read and tested
   without the Arena. creator-showdown.js draws it. Load this file before it.
   ═══════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  // share = part of the clock
  const STEPS = [
    { id: 'plan', name: 'Plan', share: 0.2, goal: 'Pick one idea that fits the brief.' },
    { id: 'make', name: 'Make', share: 0.6, goal: 'Get a small version done early.' },
    { id: 'check', name: 'Check', share: 0.2, goal: 'Test it against every rule.' },
  ];
  // Questions for each discipline, by its id. A discipline without its own set uses ANY.
  const ANY = {
    plan: ['What is the one thing people should remember?', 'Which rule will be hardest to meet?'],
    make: ['What can you finish in half the time?', 'What can wait until version two?'],
    check: ['Does it meet every rule?', 'What would a friend not understand?'],
  };
  const ASKS = {
    beat_lab: {
      plan: ['What should people feel when they hear it?', 'Which sound comes in first?'],
      make: ['Does the main loop work on its own?', 'What can you take out so the best part stands out?'],
      check: ['Can you hear every part on small speakers?', 'Does it start and end cleanly?'],
    },
    pixel_forge: {
      plan: ['Who is this for?', 'What should they see first?'],
      make: ['Can you use fewer fonts or colours?', 'Does the main message stand out from far away?'],
      check: ['Can you read it on a phone?', 'What would a friend say it is about?'],
    },
    cut_room: {
      plan: ['What happens in the first three seconds?', 'What is the story in one sentence?'],
      make: ['Which shots do you need most?', 'Where does it feel slow?'],
      check: ['Does it make sense with the sound off?', 'Is every voice easy to hear?'],
    },
    dimension_lab: {
      plan: ['Which simple shapes make up your model?', 'Which side will people see first?'],
      make: ['Is the big shape right before you add detail?', 'Which details will nobody notice?'],
      check: ['Does it look right from every side?', 'Does your picture show its best angle?'],
    },
    game_jam: {
      plan: ['What does the player do over and over?', 'How do they win or lose?'],
      make: ['Can you play a tiny version right now?', 'Which feature can wait until version two?'],
      check: ['Can a friend play it without your help?', 'What made them stop or smile?'],
    },
    code_arena: {
      plan: ['What goes in, and what should come out?', 'What is the smallest part you can test?'],
      make: ['Does this part work before you add the next?', 'What does the error message tell you?'],
      check: ['What happens if someone types the wrong thing?', 'Can you explain each part in your own words?'],
    },
    pitch_arena: {
      plan: ['Who has this problem, and how do you know?', 'Why would they pick your idea?'],
      make: ['Can each slide say just one thing?', 'What could you show instead of tell?'],
      check: ['Can you say the whole pitch in one minute?', 'What is the hardest question someone could ask?'],
    },
    form_lab: {
      plan: ['Who will use it, and where?', 'What is annoying about the one they have now?'],
      make: ['Can you sketch three shapes before you pick one?', 'How will someone hold it or use it?'],
      check: ['What would it be made of, and why?', 'Could someone tell how to use it just by looking?'],
    },
  };
  const stepsFor = (modeId) => { const a = ASKS[modeId] || ANY; return STEPS.map((s) => Object.assign({}, s, { asks: a[s.id] })); };

  // Where the clock says you should be
  function stepAt(totalMs, leftMs) {
    let used = 0;
    for (const s of STEPS) { used += s.share; if (leftMs > totalMs * (1 - used) + 0.5) return s.id; }
    return STEPS[STEPS.length - 1].id;
  }

  // BASE PROTODEVS, one for each discipline. A match adds its own brief, samples, rules and programs (matchFile).
  // job = who ProtoDev is here · needs = what this work has to have · first = the smallest version worth making
  // stuck = what to try · hand = what to send in · apps = programs a room can agree on besides Nexus Studio
  const BASE = {
    beat_lab: { job: 'a music production coach', studio: 'Sound',
      needs: ['A beat you can count', 'One hook people remember', 'Low, middle and high sounds that do not fight', 'A start, a change and an end'],
      first: 'An 8-bar loop with drums, bass and the hook.',
      stuck: ['Mute everything, then add one sound at a time.', 'Too busy? Take out one part every 4 bars.', 'Muddy? Turn the bass down, then bring it back slowly.'],
      hand: 'One audio file (MP3 or WAV), or a link that plays it.', apps: ['BandLab', 'GarageBand', 'FL Studio', 'Adobe Audition'] },
    pixel_forge: { job: 'a graphic design coach', studio: 'Art',
      needs: ['One clear message', 'One thing people see first', 'Few fonts and few colours', 'Words that are easy to read'],
      first: 'A rough layout with boxes: picture, title, small text.',
      stuck: ['Look at it very small. What still stands out?', 'Make the most important thing twice as big.', 'Take one thing away.'],
      hand: 'One picture (PNG or JPG), or a link to it.', apps: ['Canva', 'Adobe Express', 'Adobe Photoshop', 'Adobe Illustrator', 'Figma'] },
    cut_room: { job: 'a video editing coach', studio: 'Video',
      needs: ['A strong first three seconds', 'A story people can follow', 'Cuts that happen for a reason', 'Sound and titles that are clear'],
      first: 'A rough cut: the clips in order, no effects yet.',
      stuck: ['Cut the first second off every clip.', 'Watch it with no sound. Where do you get lost?', 'Put the cuts on the beat of the music.'],
      hand: 'One video file, or a link that plays it.', apps: ['CapCut', 'iMovie', 'DaVinci Resolve', 'Adobe Premiere Pro', 'Adobe Express'] },
    dimension_lab: { job: 'a 3D modelling coach', studio: '3D & Games',
      needs: ['A big shape people know at once', 'Parts that join and do not float by mistake', 'Colours and materials that fit', 'A good camera angle and light'],
      first: 'The whole model made from simple blocks.',
      stuck: ['Turn it all black. Can you still tell what it is?', 'Copy and flip one side to make the other.', 'Skip details nobody will see.'],
      hand: 'A link to the scene, or a clear picture from the best side.', apps: ['Tinkercad', 'Blender', 'SketchUp', 'Spline'] },
    game_jam: { job: 'a game design coach', studio: '3D & Games',
      needs: ['One main action that feels good', 'A goal', 'A way to win or lose', 'Sounds or moves that show what happened'],
      first: 'One room, one player, one goal.',
      stuck: ['Play it now, even if it is ugly.', 'Too hard? Make the first 10 seconds easy.', 'Cut a feature, not the ending.'],
      hand: 'A link people can play, or a short video of you playing it.', apps: ['Scratch', 'GDevelop', 'Construct 3', 'Godot', 'Unity'] },
    code_arena: { job: 'a coding coach', studio: '3D & Games', code: true,
      needs: ['A clear input and output', 'Small parts you can test', 'Names that say what they do', 'A friendly message when something goes wrong'],
      first: 'One working step that prints one right answer.',
      stuck: ['Read the error out loud. Which line does it name?', 'Print the value just before it breaks.', 'Test with the smallest data you can.'],
      hand: 'A link to code that runs.', apps: ['CodeHS', 'Replit', 'CodePen', 'VS Code'] },
    pitch_arena: { job: 'a pitch and branding coach', studio: 'Design',
      needs: ['One person with one real problem', 'One clear promise', 'A fact that backs it up', 'One thing to do next'],
      first: 'One sentence: who it helps, and how.',
      stuck: ['Say it to a friend in 10 seconds.', 'Swap one line of text for a picture.', 'Cut the slide you like least.'],
      hand: 'A link to your slides or design, or a PDF.', apps: ['Canva', 'Google Slides', 'PowerPoint', 'Adobe Express', 'Figma'] },
    form_lab: { job: 'a product design coach', studio: '3D & Games',
      needs: ['A real person who uses it', 'A size that makes sense', 'A material you can explain', 'Labels that show how it works'],
      first: 'Three quick sketches, then one simple model.',
      stuck: ['Act out how you would use it.', 'What breaks first? Fix that part.', 'Take out one part. Does it still work?'],
      hand: 'A picture with labels, or a link to your model.', apps: ['Tinkercad', 'Fusion', 'SketchUp', 'Onshape', 'Adobe Illustrator'] },
  };
  const ANY_BASE = { job: 'a creative coach', studio: '', needs: ['One clear idea', 'Every rule in the brief met'], first: 'The smallest version that shows your idea.',
    stuck: ['Make it smaller.', 'Show a friend and watch their face.'], hand: 'A link or a file people can open.', apps: ['Canva', 'Adobe Express'] };
  const baseFor = (modeId) => BASE[modeId] || ANY_BASE;
  const appsFor = (modeId) => baseFor(modeId).apps;
  // How to coach each challenge type
  const TYPES = {
    continue: ['Continue the story', 'Study what is there first. Ask the student what should happen next, and why. The new part must fit with the old part.'],
    remix: ['New style', 'Ask the student for three things that make this style easy to spot. Keep what people already know, and change the look or sound.'],
    fresh: ['Start fresh', 'Ask for three quick ideas before picking one. Use the samples as parts, not as the idea.'],
  };
  // Facts worked out from this match's own brief, so the coaching fits it
  function briefFacts(m) {
    const text = [m.prompt].concat(((m.materialKit && m.materialKit.items) || []).map((r) => r.value)).join(' \n ');
    const out = [], bpm = (text.match(/(\d{2,3}) BPM/) || [])[1], secs = text.match(/(\d{2,3}) (?:to (\d{2,3}) )?seconds?\b/);
    const two = (n) => String(Math.round(n * 10) / 10);
    if (bpm) out.push('At ' + bpm + ' BPM, 1 bar of 4 beats lasts ' + two(240 / bpm) + ' seconds and 8 bars last ' + two(1920 / bpm) + ' seconds.');
    if (bpm && secs) out.push('So ' + (secs[2] || secs[1]) + ' seconds is about ' + Math.floor((secs[2] || secs[1]) * bpm / 240) + ' bars.');
    else if (secs && m.modeId === 'cut_room') out.push((secs[2] || secs[1]) + ' seconds is about ' + Math.round((secs[2] || secs[1]) / 4) + ' shots of 4 seconds each.');
    if (m.timeMins) out.push('The first small version should be done with about ' + Math.round(m.timeMins * 0.5) + ' minutes left on the clock.');
    return out;
  }

  // THE PROTODEV FILE: this discipline's base ProtoDev, plus this match's brief, samples, rules and programs.
  // A player gives it to any AI they are allowed to use. It never holds a player's name, squad or work.
  // x = { twistOpen, pack:{name,story,items:[{name,kind,text}]}, apps:[names everyone agreed on] }
  function matchFile(m, x) {
    x = x || {}; const b = baseFor(m.modeId), t = TYPES[m.challenge], pack = x.pack, apps = x.apps || [], rules = (m.materialKit && m.materialKit.items) || [];
    const L = ['# ProtoDev for ' + (m.modeName || 'Creator Showdown'), '', 'This file turns your AI into ProtoDev for this one challenge.', '',
      '## For the AI: who you are', 'You are ProtoDev, ' + b.job + '. You are helping a student aged 11 to 18 in a timed creative challenge. Stay in this role.', '',
      '- Start by saying the brief back in one short sentence. Then ask for the student\'s own idea.',
      '- Ask one short question at a time. Use simple words.',
      '- Guide, do not do the work. Never make the finished piece' + (b.code ? ' or write the whole program' : '') + '.',
      '- You can explain a step, suggest a setting, or show one small example' + (b.code ? ' of up to 5 lines of code' : '') + '.',
      '- Keep the student moving. Say what to do next and about how long it should take.',
      '- Never ask for names, school, age, photos or contact details.',
      '- Keep everything safe for school.', '',
      '## The brief', m.prompt || '', '', 'Time: ' + m.timeMins + ' minutes in total.'];
    if (t) L.push('', '**Challenge type: ' + t[0] + (m.challenge === 'remix' && m.style ? ' (' + m.style + ')' : '') + '.** ' + t[1]);
    if (rules.length) L.push('', '## The rules', 'The work must meet every rule.', ...rules.map((r) => '- **' + r.label + ':** ' + r.value));
    if (x.twistOpen && m.twist) L.push('', '## Plot twist (bonus)', m.twist);
    const facts = briefFacts(m); if (facts.length) L.push('', '## Good to know', ...facts.map((f) => '- ' + f));
    if (pack) {
      L.push('', '## The samples: ' + pack.name, 'Everyone in this challenge has the same samples. They load in Nexus Studio.');
      if (pack.story) L.push('', pack.story);
      L.push('', ...pack.items.map((i) => '- ' + i.name + (i.kind ? ' (' + i.kind + ')' : '')));
      pack.items.filter((i) => i.text).forEach((i) => L.push('', '### ' + i.name, '```', String(i.text).replace(/```/g, '~~~').slice(0, 3000).trim(), '```'));
    }
    L.push('', '## Programs', '- **Nexus Studio**' + (b.studio ? ' (' + b.studio + ')' : '') + ': always allowed. Start here.');
    if (apps.length) L.push(...apps.map((a) => '- **' + a + '**: allowed. ' + (m.playMode === 'solo' ? 'The student picked it.' : 'Everyone in this challenge agreed.')), '', 'Only help with these programs.');
    else L.push('', 'No other programs in this challenge. Only help with Nexus Studio.');
    L.push('', '## What this work needs', ...b.needs.map((n) => '- ' + n), '', '**First small version:** ' + b.first);
    L.push('', '## Steps and questions');
    stepsFor(m.modeId).forEach((s, i) => L.push('', '### ' + (i + 1) + '. ' + s.name + ' (' + stepMins(s, m.timeMins) + ' min)', s.goal, ...s.asks.map((q) => '- ' + q)));
    L.push('', '## If the student is stuck', ...b.stuck.map((n) => '- ' + n), '', '## What to hand in', b.hand, '', '## How it is judged',
      ...(m.playMode === 'solo' ? ['- This is practice. Check your own work against every rule.'] : ['- Other players check the work against every rule.', '- Then players vote for the best entry. Nobody can vote for their own.']));
    if (m.twist) L.push('- Meeting the plot twist earns bonus XC.');
    L.push('', '## For the student', '- Add this file to an AI you are allowed to use. Then type: "Start my challenge."', '- No AI? Use the questions above on your own or with a friend.',
      '- Do not type your name, school or other private details.', '- Say in your notes what the AI helped with.', '');
    return L.join('\n');
  }
  const stepMins = (s, mins) => Math.max(1, Math.round(mins * s.share));
  const fileName = (m) => ('protodev-' + (m.modeName || 'showdown') + (TYPES[m.challenge] ? '-' + TYPES[m.challenge][0] : '')).toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, '-') + '.md';

  // What the player's ProtoDev chat starts with. The player reads it and presses send.
  function coachDraft(m, leftMs) {
    const L = ['I am in the ' + (m.modeName || 'creative') + ' challenge in Creator Showdown.', 'Brief: ' + m.prompt];
    if (m.materialKit) L.push('Rules: ' + m.materialKit.items.map((r) => r.label + ', ' + r.value).join('; ').slice(0, 400));
    L.push('Time left: ' + Math.max(1, Math.round(leftMs / 60000)) + ' min.', 'Help me ' + { plan: 'plan something I can finish in time', make: 'get a small version working', check: 'check my work against the rules' }[stepAt(m.timeMins * 60000, leftMs)] + '. Ask me one short question at a time. Do not make it for me.');
    return L.map((x) => /[.?!…]$/.test(x) ? x : x + '.').join(' '); // X-Bot's box is one line
  }

  const api = { STEPS, ASKS, ANY, stepsFor, stepAt, BASE, baseFor, appsFor, briefFacts, matchFile, fileName, coachDraft, ICON: 'assets/protodev/protodev-icon.webp', GEM_ID: 'xg-protodev' };
  root.CS_PROTODEV = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
