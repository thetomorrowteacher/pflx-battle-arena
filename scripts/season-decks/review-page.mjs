import fs from 'fs';
const d=JSON.parse(fs.readFileSync(new URL('../../public/decks/season-decks.json',import.meta.url))).decks.map(x=>({k:x.checkpoint,l:x.letters.join(' + '),n:x.name.split(': ').slice(1).join(': '),s:x.subject.replace('PFLX ',''),t:x.note,c:x.cards.map(c=>[c.term,c.definition])}));
d[9].t='Waiting: its projects have only two terms so far';
fs.writeFileSync(process.argv[2],`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Checkpoint flash decks</title>
<meta name="claude:search" content="A flashcard study page with one deck for each two-week checkpoint. Pick a deck, tap the big card to flip between word and meaning, go to the next card, shuffle, or read the whole list below. Dark space look with a glowing cyan card. Like Quizlet.">
<meta name="viewport" content="width=device-width"><link href="https://fonts.googleapis.com/css2?family=Michroma&family=Inter:wght@400;600&display=swap" rel="stylesheet"><style>
*{box-sizing:border-box;min-width:0}html,body{margin:0}
body{color-scheme:dark;background:#05090f;color:#eaf6ff;font:16px/1.5 Inter,system-ui,sans-serif;overflow-x:clip}
main{max-width:1100px;margin:auto;padding:24px 16px 56px}
h1,h2,#face{font-family:Michroma,Inter,sans-serif;font-weight:400;line-height:1.2}h1{font-size:clamp(24px,4.4vw,38px);margin:0 0 6px}h2{font-size:18px;margin:36px 0 12px}
p{margin:0;color:#a9bdd0;max-width:68ch}
button{font:600 16px Inter,sans-serif;color:inherit;background:#0e1a28;border:1px solid #2b4158;border-radius:10px;min-height:44px;padding:8px 16px;cursor:pointer}
button:hover{border-color:#25d9f5}button:focus-visible{outline:3px solid #ffd54a;outline-offset:2px}
.grid{display:grid;grid-template-columns:minmax(0,300px) minmax(0,1fr);gap:20px;margin-top:22px}
nav h3{font-size:14px;margin:12px 0 6px;color:#a9bdd0}nav h3:first-child{margin-top:0}nav div{display:grid;gap:6px}
nav button{display:flex;justify-content:space-between;gap:10px;text-align:left;width:100%}nav button span{color:#a9bdd0;font-weight:400}
nav button[aria-pressed=true]{background:#25d9f5;color:#04121a;border-color:#25d9f5}nav button[aria-pressed=true] span{color:#04121a}
#card{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:18px;width:100%;min-height:340px;padding:28px;text-align:center;border-radius:22px;border:2px solid #25d9f5;background:radial-gradient(circle at 50% 0,#12506a,#0a1c2b 70%)}
#card.back{border-color:#ffd54a;background:radial-gradient(circle at 50% 0,#4b3d12,#1b170c 70%)}
#face{font-size:clamp(22px,3.6vw,34px);overflow-wrap:anywhere}.back #face{font:600 clamp(19px,2.8vw,26px)/1.4 Inter,sans-serif}#side{font-size:14px;font-weight:400;color:#c8d9e6}
.bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:12px}#pos{margin-right:auto;color:#a9bdd0}
#name{font-weight:600;margin-bottom:10px;color:#eaf6ff}
dl{margin:0;border-top:1px solid #22354a}dl div{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:16px;padding:10px 0;border-bottom:1px solid #22354a}dt{font-weight:600}dd{margin:0;color:#c3d3e0}
@media(max-width:700px){.grid{grid-template-columns:minmax(0,1fr)}nav div{grid-template-columns:1fr 1fr}nav button{padding:8px 10px;font-size:14px}#card{min-height:260px}#pos{width:100%}.bar button{flex:1}dl div{grid-template-columns:1fr;gap:2px}}
</style></head><body><main><h1>Checkpoint flash decks</h1><p>Draft for review. These cards are not live yet. Tap a card to flip it.</p>
<div class="grid"><nav id="nav" aria-label="Decks"></nav><section><p id="name"></p><button id="card" aria-live="polite"><span id="face"></span><span id="side"></span></button>
<div class="bar"><span id="pos"></span><button id="prev">Back</button><button id="shuf">Shuffle</button><button id="next">Next</button></div></section></div>
<h2 id="lh"></h2><dl id="list"></dl></main><script>{
const D=${JSON.stringify(d).replace(/</g,'\\u003c')};
const $=i=>document.getElementById(i),e=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');let k=0,i=0,b=false,o=[];
const nav=()=>{$('nav').innerHTML=['Season 1','Season 2'].map(s=>'<h3>'+s+'</h3><div>'+D.map((d,n)=>d.s===s?'<button data-n="'+n+'" aria-pressed="'+(n===k)+'">'+e(d.l)+'<span>'+(d.c.length||'Waiting')+'</span></button>':'').join('')+'</div>').join('')};
const show=()=>{const d=D[k],c=d.c[o[i]];$('name').textContent=d.n+(d.t?'. '+d.t+'.':'');$('card').className=b?'back':'';$('face').textContent=c?c[b?1:0]:'No cards yet';$('side').textContent=c?(b?'Meaning':'Tap to see the meaning'):'This deck is waiting for its projects';$('pos').textContent=c?'Card '+(i+1)+' of '+d.c.length:''};
const pick=n=>{k=n;i=0;b=false;o=D[k].c.map((_,x)=>x);nav();show();$('lh').textContent=D[k].c.length?'All '+D[k].c.length+' cards in '+D[k].l:'';$('list').innerHTML=D[k].c.map(c=>'<div><dt>'+e(c[0])+'</dt><dd>'+e(c[1])+'</dd></div>').join('')};
const go=s=>{const n=o.length;if(!n)return;i=(i+s+n)%n;b=false;show()};
$('nav').onclick=v=>{const t=v.target.closest('button');if(t){const n=+t.dataset.n;pick(n);$('nav').querySelector('[data-n="'+n+'"]').focus()}};
$('card').onclick=()=>{if(o.length){b=!b;show()}};$('next').onclick=()=>go(1);$('prev').onclick=()=>go(-1);
$('shuf').onclick=()=>{for(let x=o.length-1;x>0;x--){const y=Math.random()*(x+1)|0;[o[x],o[y]]=[o[y],o[x]]}i=0;b=false;show()};
addEventListener('keydown',v=>{if(v.key==='ArrowRight')go(1);if(v.key==='ArrowLeft')go(-1)});pick(0)}</script></body></html>`);
