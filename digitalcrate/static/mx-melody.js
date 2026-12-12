// DigitalCrate — the Mashup's melody: a vocals slicer's drawn melody and its Pitch editor (the md* functions).
// A part of the Mashup in a file of its own (docs/plans/component-library.md, phase 3): studio.js calls
// MASHUP.melody(hooks) where this code stood, with what it needs of the Mashup by name, and gets back what it calls.
(window.MASHUP=window.MASHUP||{}).melody=function({TR,isSk,MX,role,UN,barLenM,signs,draw,L,skFrom,SK_PLENS,skPlen,
  skPsteps,skKey,skOrder,skPutStart,skGrid,skEdited,skContour,skSel,skSetSel,skIsVC,VC_RECORD,vcTuneOn,vcWauto,vcSung,
  vcRetune,skChanged,skPaintSel}){
 // ---------- a vocals slicer's melody (p.pitch, the Tune: skPitch), edited in its Pitch editor (mdHTML) for the steps
 // selected in the lane (a melody longer than the cycle: its own steps in the lane's repeats), written by Auto or by a
 // recording of the Pitch knob (mdRecTick); its notes are marked on the lit steps (skipRow). The key's notes and names:
 var MD_SCALES={major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10]},MD_SHARP=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'],MD_FLAT=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
 function mdKey(){const k=String(skKey()||'').trim(),m=/^([A-Ga-g])([#b♯♭]?)\s*(.*)$/.exec(k);if(!m)return {root:null,minor:false,name:'no key',flat:false};
  const root=window.SLICETUNE?window.SLICETUNE.rootOf(k):null,rest=m[3].toLowerCase(),minor=(rest==='m'||rest.startsWith('min'))&&!rest.startsWith('maj');
  const flat=m[2]==='b'||m[2]==='♭'||(minor?[2,7,0,5,10,3]:[5,10,3,8,1,6]).includes(root);return {root,minor,flat,name:`${m[1].toUpperCase()}${signs('C'+m[2]).slice(1)} ${minor?'minor':'major'}`}}
 // (declared, not const: a draw can run before these lines, as mixNow can)
 function mdInKey(n,K){return K.root==null||MD_SCALES[K.minor?'minor':'major'].includes(((Math.round(n)%12)+12)%12)}
 function mdName(n,K){if(K.root==null)return `${n>0?'+':''}${n}`;const r=Math.round(n),c=Math.round((n-r)*100);return (K.flat?MD_FLAT:MD_SHARP)[((K.root+r)%12+12)%12]+(c?` ${c>0?'+':''}${c}¢`:'')}
 // the key's note nearest nf (⌥: the nearest semitone); a scale degree up (d 1) or down (-1) from n
 function mdSnap(nf,K,any){if(any||K.root==null)return Math.round(nf);let best=null;for(let n=Math.floor(nf)-2;n<=Math.ceil(nf)+2;n++)if(mdInKey(n,K)&&(best===null||Math.abs(n-nf)<Math.abs(best-nf)))best=n;return best??Math.round(nf)}
 function mdDegree(n,d,K){let m=Math.round(n);if(m!==n&&(d>0?m<n:m>n)&&mdInKey(m,K))return m;for(let i=0;i<12;i++){m+=d;if(mdInKey(m,K))return m}return Math.round(n)+d}
 function mdCount(p){return Array.isArray(p.pitch)?p.pitch.filter(Boolean).length:0}
 function mdSel(id){return skSel(id)}   // (the lane's selection)
 function mdSetSel(id,steps){skSetSel(id,steps)}
 function mdOK(id,p){return role(id)==='skip'&&isSk(p)&&skFrom(p.from)==='vocals'}
 // a melody edit: kept (saved, ↶ ↷, the history entry) and drawn; the melody as an array of its own length (skPsteps)
 function mdEdited(id){const p=MX.slots[id];if(!p)return;const t=window.SLICETUNE?window.SLICETUNE.clean(p.pitch,skPsteps(p)):p.pitch;if(t)p.pitch=t;else delete p.pitch;skChanged(id)}
 function mdPitch(p){const cyc=skPsteps(p);if(!Array.isArray(p.pitch))p.pitch=[];while(p.pitch.length<cyc)p.pitch.push(null);p.pitch.length=cyc;return p.pitch}
 // the Pitch editor of a vocals slicer: the notes of the steps selected in the lane (Note, Glide, their chances and
 // alternatives); Auto (each lit step its sung note and Notes-1 others in the key within Range, sharing Chance); the
 // Pitch knob and ● Record (mdRecTick) and the melody's own length; the formants (Keep: the voice's own character;
 // Move: tape-style). Its die went to the Variations editor: one seed draws every pass
 function mdAutoOf(){return MX.mdAuto||(MX.mdAuto={range:5,notes:3,chance:50})}
 function mdKnobOf(){return MX.mdKn||(MX.mdKn={n:0,raw:0,held:false,until:0})}
 function mdHTML(id){const p=MX.slots[id];if(!p)return'';const K=mdKey(),PS=skPsteps(p),sel=[...mdSel(id)].filter(s=>s<PS).sort((a,b)=>a-b),P=p.pitch||[],first=sel.map(s=>P[s]).find(Boolean),fm=p.formant!=='keep',R=MX.mdRec&&MX.mdRec.id===id;
  (p.loops||[]).forEach(l=>{if(l._buf)skContour(l)});   // (the voices' pitch asked for as the editor opens: Auto needs it)
  const device=TR.card,num=(key,label)=>TR.num(id,key,label);
  const vc=skIsVC(p),noteOpts=(v,sung)=>{let o=sung?`<option value="" ${v==null?'selected':''}>${vc&&vcTuneOn(p)?'in key':'as sung'}</option>`:'';for(let n=Math.min(-12,Math.floor(v??0));n<=Math.max(19,Math.ceil(v??0));n++)if(mdInKey(n,K)||n===Math.round(v??0))o+=`<option value="${n}" ${Math.round(v??NaN)===n?'selected':''}>${esc(mdName(n,K))} (${n>0?'+':''}${n})</option>`;return o};
  const pct=w=>Math.round((w===undefined?1:w)*100),opts=first?[first,...(first.alts||[])]:[],tot=opts.reduce((a,o)=>a+(o.w===undefined?1:o.w),0);
  const chip=(o,k)=>`<span class="mdchip"><select data-mdalt="${k}" aria-label="${k?'Alternative note':'Note'}" title="${k?'another note this step can sing, drawn each pass by the chances':`the note the selected steps sing, in ${esc(K.name)}, each voice in its own register${tot<1&&first?` (sung as it is ${Math.round((1-tot)*100)}% of passes)`:''}`}">${noteOpts(o?o.n:null,!k)}</select>${o?`<input type="number" min="0" max="100" step="5" value="${pct(o.w)}" data-mdw="${k}" aria-label="Chance, %" title="how often it is sung, in %">`:''}${k?`<button type="button" class="tbtn" data-mdaltx="${k}" aria-label="Take this note out" title="take this alternative out">×</button>`:''}</span>`;
  const rec=device('rec',`<button type="button" class="trtoggle mdrec" data-mdrec="${id}"${skIsVC(p)&&!VC_RECORD?' hidden':''} aria-pressed="${!!R}" title="record while it plays: the chops you play go on the nearest step, the wheel's moves into its own line over the loops (past the cycle it grows by whole cycles, up to 16 bars); one take, one step to undo">Record</button>${num('mdplen','Length')}`,!!R);   // (the wheel that Record writes is on the track, beside its waveform)
  const note=device('note',`<b class="trfxlabel" title="the steps selected in the lane">Note${sel.length?' · '+sel.length:''}</b>${sel.length?chip(first,0)+(first?num('mdglide','Glide')+`<span class="mdalts">${(first.alts||[]).map((o,k)=>chip(o,k+1)).join('')}<button type="button" class="tbtn" data-mdaltadd="1" title="another note these steps can sing, each pass drawn by the chances">+ note</button></span>`:''):''}`,sel.length>0);
  const auto=device('auto',`<b class="trfxlabel">Auto</b>${num('mdrange','Range')}${num('mdnotes','Notes')}${num('mdchance','Chance')}<button type="button" class="tbtn" data-mdauto="${id}" title="each lit step its sung note (in the key) and the other Notes within the Range, sung the Chance of passes between them: one step to undo">Auto</button>`);
  const fmt=device('fmt',`<label class="rvtype" title="how the voice sounds when its pitch moves: it shifts with it, tape-style (higher is chipmunky), or keeps its own tone (the wheel's bend shifts it either way)">Voice<select data-mdvoice="${id}" aria-label="Voice">${[['move','shifts with pitch (chipmunk)'],['keep','keeps its tone']].map(([v,l])=>`<option value="${v}"${(fm?'move':'keep')===v?' selected':''}>${l}</option>`).join('')}</select></label>`);   // (words: a menu)
  const cn=skIsVC(p)?device('cnotes',`<label class="rvtype" title="the notes the chops sing: spread across the key (root, third and fifth first, so neighbouring keys differ: playable as a melody), or each its own sung note, in the key · drag a chop's key in the roll up or down for another note">Chop notes<select data-mdcmode="${id}" aria-label="Chop notes">${[['spread','spread across the key'],['sung','as sung']].map(([v,l])=>`<option value="${v}"${(p.cmode==='sung'?'sung':'spread')===v?' selected':''}>${l}</option>`).join('')}</select></label>`):'';   // (words: a menu)
  if(vc){const sel=(k,l,t,opts,cur)=>`<label class="rvtype" title="${t}">${l}<select data-${k}="${id}" aria-label="${l}">${opts.map(([v,x])=>`<option value="${v}"${cur===v?' selected':''}>${x}</option>`).join('')}</select></label>`;
   const tc=TR.tuneCard(id,p,vcTuneOn(p),{title:'every chop sung on its note in the key (the wheel’s moves too): Strength, how far (0: as sung; under 100 %, that share of the way, keeping its own movement); Glide, how fast the wheel’s steps slide (0: hard steps)',
    extra:`${TR.num(id,'vctrans','Transpose')}<span class="sub" title="the key it tunes to: the mix's">in ${esc(mdKey().name)}, the mix's key</span>${sel('mdvoice','Voice','how the voice sounds when its pitch moves: it shifts with it, tape-style (higher is chipmunky), or keeps its own tone (the wheel’s bend shifts it either way)',[['move','shifts with pitch (chipmunk)'],['keep','keeps its tone']],fm?'move':'keep')}${sel('mdcmode','Chop notes','the notes the chops sing: spread across the key (root, third and fifth first, neighbouring keys apart: playable as a melody), or each its own sung note, in the key · drag a chop’s key in the roll up or down for another note',[['spread','spread across the key'],['sung','as sung']],p.cmode==='sung'?'sung':'spread')}`});
   return `<div class="trfxrail mdock" aria-label="Melody">${rec}${note}${auto}${tc}</div>`}   // (words: menus; numbers drag)
  return `<div class="trfxrail mdock" aria-label="Melody">${rec}${note}${auto}${cn}${fmt}</div>`}
 // the Pitch editor's numbers (TR.num): the knob (its key's note; ⌥ any semitone; MIDI pknob turns it too), the melody's
 // length (what a take grew), the selection's glide, and Auto's Range, Notes and Chance (this session's)
 TR.P.mdplen={min:0,max:4,step:1,def:0,unit:'',after:'skip',fmt:v=>`${SK_PLENS[v]} bar${SK_PLENS[v]===1?'':'s'}`,tip:'the melody\'s own length: it runs round this many bars while the chops cycle (longer: the lane zooms out to show it); a recording past its end grows it',get:p=>SK_PLENS.indexOf(skPlen(p)),put:(p,id,v)=>{if(mdSetPlen(p,SK_PLENS[v]))mdEdited(id)}};
 TR.P.mdglide={min:0,max:16,step:0.25,def:0,unit:'',after:'skip',fmt:v=>v?`${v} step${v===1?'':'s'}`:'hard',tip:'how many steps the selected notes slide in from the note before (0: a hard step)',get:(p,id)=>{const f=[...mdSel(id)].map(s=>(p.pitch||[])[s]).find(Boolean);return f&&f.g||0},put:(p,id,v)=>{const P=mdPitch(p);[...mdSel(id)].forEach(s=>{if(!P[s])return;P[s]=Object.assign({},P[s]);if(v)P[s].g=v;else delete P[s].g});mdEdited(id)}};
 TR.P.mdrange={min:1,max:12,step:1,def:5,unit:'st',after:'skip',fmt:v=>`±${v} st`,tip:'how far from its sung note a step\'s other notes go (in the key)',get:()=>mdAutoOf().range,put:(p,id,v)=>{mdAutoOf().range=v}};
 TR.P.mdnotes={min:2,max:8,step:1,def:3,unit:'',after:'skip',tip:'how many notes each step can sing: its sung note and the others',get:()=>mdAutoOf().notes,put:(p,id,v)=>{mdAutoOf().notes=v}};
 TR.P.mdchance={min:0,max:100,step:5,def:50,unit:'pct',after:'skip',tip:'how often a step sings one of its other notes instead of its sung note',get:()=>mdAutoOf().chance,put:(p,id,v)=>{mdAutoOf().chance=v}};
 // the Pitch number held down (a drag, even standing still) is touched until it is let go, as in touch mode
 {const up=()=>{const kn=mdKnobOf();if(kn.held){kn.held=false;kn.until=performance.now()+100}};window.addEventListener('pointerup',up,true);window.addEventListener('pointercancel',up,true)}
 window.addEventListener('keydown',e=>{if(e.key==='Alt')MX._alt=true});window.addEventListener('keyup',e=>{if(e.key==='Alt')MX._alt=false});window.addEventListener('blur',()=>{MX._alt=false});
 // the voice's own note at step s of the cycle where layer j plays it (its chop there): the median of its pitch over the
 // step against the key's root in its register (slicetune anchor), or null (not read yet, or nothing voiced there)
 function mdSung(p,j,s,root){if(skIsVC(p)){const v=vcSung(p,j);return v==null||root==null?null:v-(root+12*Math.floor((v-root)/12+0.5))}const l=p.loops[j],T=window.SLICETUNE;if(!l||!l._buf||!T)return null;const ct=skContour(l);if(!ct)return null;
  const o=skOrder(p,l),key=(o?o.join(','):'')+'|'+root;if(!ct.disp||ct.disp.key!==key){if(!ct.m)ct.m=T.prep(ct.hz);ct.disp={key,m:T.reorder(ct.m,ct.hop,l._buf.sampleRate,l._buf.length,o),anc:T.anchor(ct.hz,root??0)}}
  const {m,anc}=ct.disp,N=l._buf.length,cyc=(p.n||1)*(p.res||16),hs=ct.hop*l._buf.sampleRate,v=[];if(anc==null)return null;
  for(let i=Math.ceil(s*N/cyc/hs);i*hs<(s+1)*N/cyc&&i<m.length;i++)if(!Number.isNaN(m[i]))v.push(m[i]);if(!v.length)return null;v.sort((a,b)=>a-b);return v[Math.floor(v.length/2)]-anc}
 // Auto: each lit step (each of the melody's steps whose cycle step is lit) its sung note, snapped into the key, and
 // Notes-1 others in the key within ±Range of it, the others sharing Chance; one edit (one step to undo). -> how many
 // steps it wrote, or null when a voice's pitch is not read yet
 function mdAuto(id){const p=MX.slots[id];if(!isSk(p))return 0;const A=mdAutoOf(),K=mdKey(),cyc=(p.n||1)*(p.res||16),PS=skPsteps(p),seq=p.seq||[],out=mdPitch(p).slice(),w=Math.max(0,Math.min(1,A.chance/100));let n=0,wait=false;
  for(let s=0;s<PS;s++){const j=seq[s%cyc];if(!(j>=0))continue;const v=mdSung(p,j,s%cyc,K.root);if(v==null){if(!skIsVC(p)&&!skContour(p.loops[j]))wait=true;continue}
   const base=mdSnap(v,K,false),cand=[];for(let x=base-A.range;x<=base+A.range;x++)if(x!==base&&mdInKey(x,K))cand.push(x);
   for(let i=cand.length-1;i>0;i--){const r=Math.floor(Math.random()*(i+1));[cand[i],cand[r]]=[cand[r],cand[i]]}
   const alts=cand.slice(0,Math.max(0,Math.min(7,A.notes-1))).sort((a,b)=>a-b);
   out[s]=alts.length&&w>0?{n:base,w:Math.round((1-w)*1000)/1000,alts:alts.map(x=>({n:x,w:Math.round(w/alts.length*1000)/1000}))}:{n:base};n++}
  if(!n)return wait?null:0;p.pitch=out;UN.t=0;mdEdited(id);return n}
 // the melody made bars long (repeated or cut: SLICETUNE.resize); p.plen left out when it is the slicer's length
 function mdSetPlen(p,bars){if(!SK_PLENS.includes(bars))return false;const was=skPsteps(p),to=bars*(p.res||16);if(was===to)return false;
  if(Array.isArray(p.wauto)){const W=p.wauto.slice(0,was);while(W.length<was)W.push(null);p.wauto=Array.from({length:to},(_,i)=>W[i%was]??null)}   // (the wheel's line: repeated or cut as the melody is)
  if(Array.isArray(p.pitch)&&window.SLICETUNE){const t=window.SLICETUNE.resize(p.pitch.slice(0,was),was,to);if(t)p.pitch=t;else delete p.pitch}if(bars===(p.n||1))delete p.plen;else p.plen=bars;return true}
 // ---- recording the Pitch knob (● Record, as an automation arm in touch mode): while the slicer plays, each step the
 // playhead finishes while the knob was touched (held, or a MIDI turn in the last 0.25 s) takes the knob's note
 // there in the melody (its own step: the absolute step round its length), a hard step, or a glide when the knob moved
 // within the step (from when it settled); steps it was not touched on keep what they had. Past the melody's end the
 // take makes it longer, doubling it (whole cycles) up to 16 bars. The take is one undo step: kept when Record goes off
 // or play stops (mdRecEnd). skipTick calls mdRecTick for the slicer recording
 function mdTouched(){const kn=mdKnobOf();return kn.held||performance.now()<kn.until}
 function mdRecWrite(id,p,R,k,c,sl){let PS=skPsteps(p);const off=k-R.k0;
  while(off>=PS&&skPlen(p)<16){const nx=SK_PLENS.find(b=>b>skPlen(p)&&b%skPlen(p)===0);if(!nx||!mdSetPlen(p,nx))break;PS=skPsteps(p)}
  if(skIsVC(p)){const W=vcWauto(p),i=((k%PS)+PS)%PS;W[i]=c.n1;R.wrote++;R.dirty=true;return}   // (a chopper: the wheel's line)
  const P=mdPitch(p),i=((k%PS)+PS)%PS,g=c.moved?Math.max(0.25,Math.min(1,Math.round((c.tMove-(MX.t0+k*sl))/sl*4)/4)):0;P[i]=g?{n:c.n1,g}:{n:c.n1};R.wrote++;R.dirty=true}
 function mdRecTick(id,p,now,sl){const R=MX.mdRec;if(!R||R.id!==id||!MX.on)return;const t=AC.currentTime,kNow=Math.floor((t-MX.t0)/sl),kn=mdKnobOf();if(kNow<0)return;
  if(R.k0==null){R.k0=kNow;R.wrote=0;R.pre=UN.cur;R.depth=UN.u.length;R.cur={k:kNow,touched:mdTouched(),n0:kn.n,n1:kn.n,moved:false,tMove:0};return}
  const c=R.cur;if(kNow>c.k){if(c.touched)mdRecWrite(id,p,R,c.k,c,sl);
   if(mdTouched())for(let k=c.k+1;k<kNow;k++)mdRecWrite(id,p,R,k,{n1:kn.n,moved:false},sl);   // (steps passed between two ticks)
   R.cur={k:kNow,touched:mdTouched(),n0:kn.n,n1:kn.n,moved:false,tMove:0}}
  else{if(mdTouched())c.touched=true;if(kn.n!==c.n1){c.n1=kn.n;c.moved=true;c.tMove=t}}
  if(R.dirty&&performance.now()-(R.drawn||0)>500){R.dirty=false;R.drawn=performance.now();draw()}}
 // the take ends: what it wrote kept as one step (saved, undoable); off: Record off too
 function mdRecEnd(off){const R=MX.mdRec;if(!R)return;const p=MX.slots[R.id];if(R.k0!=null&&p&&R.cur&&R.cur.touched&&MX.on){const sl=barLenM()/(p.res||16);mdRecWrite(R.id,p,R,R.cur.k,R.cur,sl)}
  const wrote=R.k0!=null&&R.wrote>0;R.k0=null;R.cur=null;R.wrote=0;if(off)MX.mdRec=null;
  if(p&&wrote){if(R.pre!=null&&UN.u.length>=R.depth){UN.u.length=R.depth;UN.cur=R.pre;UN.r=[]}UN.t=0;mdEdited(R.id);UN.t=0}else draw()}   // (saves made during the take folded into its one step)
 {const sel=()=>{const M=MX.pr;if(!M||!M.melody)return null;const p=MX.slots[M.id];return p?{id:M.id,p,steps:[...mdSel(M.id)].filter(s=>s<skPsteps(p)&&(p.pitch||[])[s])}:null};
  const each=(f)=>{const c=sel();if(!c)return;const P=mdPitch(c.p);c.steps.forEach(s=>{P[s]=JSON.parse(JSON.stringify(P[s]));f(P[s],s)});mdEdited(c.id)};
  const alt=(st,k)=>k?st.alts&&st.alts[k-1]:st;
  L.addEventListener('change',e=>{if(st.tab!=='M')return;const t=e.target,ds=t.dataset||{};
   if(ds.mdalt==='0'){const M=MX.pr,p=M&&M.melody&&MX.slots[M.id];if(!p)return;const P=mdPitch(p),steps=[...mdSel(M.id)].filter(s=>s<P.length);if(!steps.length)return;   // (the note: on every selected step, given one where it had none; as sung: none)
    steps.forEach(s=>{P[s]=t.value===''?null:Object.assign({},P[s]||{},{n:+t.value})});mdEdited(M.id);return}
   if(ds.mdalt!=null){const k=+ds.mdalt,v=+t.value;each(x=>{const o=alt(x,k);if(o)o.n=v});return}
   if(ds.mdw!=null){const k=+ds.mdw,v=Math.max(0,Math.min(100,+t.value||0))/100;each(x=>{const o=alt(x,k);if(!o)return;if(v===1)delete o.w;else o.w=v});return}
   if(ds.mdglide){const v=Math.max(0,+t.value||0);each(x=>{if(v)x.g=v;else delete x.g});return}
   if(ds.mdvoice){const p=MX.slots[ds.mdvoice];if(!p)return;if(t.value==='keep')p.formant='keep';else delete p.formant;if(skIsVC(p))vcRetune(ds.mdvoice);mdEdited(ds.mdvoice);return}   // (Voice: shifts with pitch, or keeps its tone)
   if(ds.mdcmode){const p=MX.slots[ds.mdcmode];if(!p)return;if(t.value==='sung')p.cmode='sung';else delete p.cmode;delete p.cnotes;if(skIsVC(p))vcRetune(ds.mdcmode);mdEdited(ds.mdcmode);return}   // (Chop notes: spread across the key, or as sung; notes set by hand go)
});
  L.addEventListener('click',e=>{if(st.tab!=='M'||!e.target.closest)return;const b=e.target.closest('[data-mdaltadd],[data-mdaltx],[data-mdclear],[data-mdauto],[data-mdrec]');if(!b)return;const ds=b.dataset;
   if(ds.mdauto){const r=mdAuto(ds.mdauto);if(r===null)toast('the voices\' pitch is still being read: Auto in a moment');else if(!r)toast('no lit step with a voice to give notes');return}
   if(ds.mdrec){if(MX.mdRec&&MX.mdRec.id===ds.mdrec)mdRecEnd(true);else{if(MX.mdRec)mdRecEnd(true);MX.mdRec={id:ds.mdrec,k0:null};draw()}return}
   const M=MX.pr;if(!M||!M.melody)return;const p=MX.slots[M.id];if(!p)return;
   if(ds.mdaltadd){const K=mdKey();each(x=>{(x.alts=x.alts||[]).push({n:mdDegree((x.alts.length?x.alts[x.alts.length-1]:x).n,1,K),w:0.5})});return}
   if(ds.mdaltx){const k=+ds.mdaltx;each(x=>{if(x.alts){x.alts.splice(k-1,1);if(!x.alts.length)delete x.alts}});return}
   if(ds.mdclear){const c=sel();if(!c)return;const P=mdPitch(p);c.steps.forEach(s=>{P[s]=null});mdEdited(M.id);return}
   });
  // a melody step in the lane's repeats (a melody longer than the cycle): a click selects it (⇧ ⌘: more of them) for the Pitch editor
  L.addEventListener('click',e=>{if(st.tab!=='M'||!e.target.closest)return;const c=e.target.closest('[data-skrep]');if(!c)return;const [id,j,k]=c.dataset.skrep.split(':'),K=+k,sel=skSel(id),add=e.shiftKey||e.metaKey||e.ctrlKey;
   const g=skGrid(id);if(g&&!add&&!c.classList.contains('on')&&g.arr.length){const s0=K%g.arr.length;if(g.arr[s0]!==+j){g.arr[s0]=+j;skPutStart(g.p,s0,1);skSetSel(id,new Set([s0]));skEdited(id);return}}   // (an empty step of the cycle again: a note there, in the cycle)
   if(!add)sel.clear();if(add&&sel.has(K))sel.delete(K);else sel.add(K);skSetSel(id,sel);skPaintSel(id);document.querySelectorAll(`[data-skrep^="${CSS.escape(id)}:"]`).forEach(x=>x.classList.toggle('sel',x.classList.contains('on')&&sel.has(+x.dataset.skrep.split(':')[2])))});
 }
 return {mdKey,mdName,mdCount,mdOK,mdEdited,mdKnobOf,mdHTML,mdAuto,mdSetPlen,mdRecTick,mdRecEnd};
};
