// DigitalCrate — the Mashup's Variations editor (TR mode 'vary'): its card, its numbers and its edits.
// A part of the Mashup in a file of its own (docs/plans/component-library.md, phase 3): studio.js calls
// MASHUP.variations(hooks) where this code stood, with what it needs of the Mashup by name, and gets back what it calls.
(window.MASHUP=window.MASHUP||{}).variations=function({TR,isSk,isRk,MX,draw,L,rkCondOf,rkChanged,skCond,skTrack,skSel,
  skIsVC,vcChops,vcKeyName,mdHTML,skChanged,skPutCond,skCondTidy,skPaintSel}){
 // ---------- the Variations editor of a Step Slicer (TR mode 'vary', the tab after FX): how its loop changes from pass
 // to pass (static/slicetune.js vary). Steps: the lane's selected lit steps (skSel) and their condition (p.cond): Chance
 // (a miss plays another layer that sounds there), Plays (which passes), Effect (stutter or reverse) and its chance.
 // Track: Fill every, Vary, Drift and the die (a new p.pseed: every per-pass draw, the melody's notes too)
 // the steps the Steps card edits: the lane's selected lit ones, else every lit step
 // (a rack's: every lit hit, each named pad * 1024 + step; its conditions are its pads')
 function skScope(id){const p=MX.slots[id];if(isSk(p)){const cyc=(p.n||1)*(p.res||16);if(![...skSel(id)].some(k=>k<cyc&&(p.seq||[])[k]>=0)&&!(skIsVC(p)&&MX.vcSel&&MX.vcSel.id===id&&!MX.vcSel.all&&vcChops(p)[MX.vcSel.j])){const a=Array.from({length:cyc},(_,k)=>k).filter(k=>(p.seq||[])[k]>=0);a.all=true;return a}}   // (nothing selected: the track's own, every hit of it)
  if(isSk(p)&&skIsVC(p)){const cyc=(p.n||1)*(p.res||16),s=MX.vcSel;if(![...skSel(id)].some(k=>k<cyc&&(p.seq||[])[k]>=0)&&s&&s.id===id&&!s.all&&vcChops(p)[s.j]){const a=Array.from({length:cyc},(_,k)=>k).filter(k=>(p.seq||[])[k]===s.j);a.chop=s.j;return a}}   // (a chop selected: its condition, every hit of it)
  if(isRk(p)){const cyc=16*(p.n||1),o=[];p.pads.forEach((x,j)=>(x.steps||[]).forEach(s=>{if(s>=0&&s<cyc)o.push(j*1024+s)}));return o.sort((a,b)=>a-b)}if(!isSk(p))return [];const cyc=(p.n||1)*(p.res||16),lit=s=>s<cyc&&(p.seq||[])[s]>=0,sel=[...skSel(id)].filter(lit).sort((a,b)=>a-b);return sel.length?sel:Array.from({length:cyc},(_,s)=>s).filter(lit)}
 // a field of the Steps card's steps: the first's (the card shows one value; an edit sets them all)
 function skCondAt(p,key){return isRk(p)?((p.pads[key>>10]||{}).cond||[])[key&1023]||null:((p&&p.cond)||[])[key]||null}
 function skScopeCond(id){const p=MX.slots[id],at=skScope(id);if(at.all)return {at,c:p.acond||{}};if(at.chop!=null)return {at,c:(p.ccond||[])[at.chop]||{}};return {at,c:at.map(s=>skCondAt(p,s)).find(Boolean)||{}}}
 function skVaryHTML(id){const p=MX.slots[id];if(!isSk(p)&&!isRk(p))return'';const rk=!isSk(p),cyc=rk?16*(p.n||1):(p.n||1)*(p.res||16),T=window.SLICETUNE,{at,c}=skScopeCond(id),nsel=rk?0:[...skSel(id)].filter(s=>s<cyc&&(p.seq||[])[s]>=0).length;
  const device=TR.card,num=(key,label)=>TR.num(id,key,label);
  const abv=c.ab==null?'every':Array.isArray(c.ab)?c.ab.join(':'):c.ab,fxv=c.fx==='stutter'?'stutter'+(c.fxn||4):c.fx||'none';
  const chooser=(key,label,tip,opts,cur)=>`<label class="rvtype" title="${esc(tip)}">${label}<select data-${key}="${id}" aria-label="${label}">${opts.map(([v,l])=>`<option value="${v}"${String(v)===String(cur)?' selected':''}>${l}</option>`).join('')}</select></label>`;   // (words: a menu; numbers are drag numbers)
  const plays=chooser('skvab','On',`which passes the steps play: a of every b passes; fill: only the fill pass; not fill: every other. Off its passes ${rk?'a hit rests':'a step plays another layer that sounds there'}`,[['every','every loop'],...(T?T.PLAYS:[]).map(([a,b])=>[a+':'+b,`loop ${a} of ${b}`]),['fill','only in fills'],['nofill','not in fills']],abv);
  const vc=skIsVC(p),FXN={repeat:'repeat',reverse:'reverse',glide:'glide',stutter:'stutter'},kinds=rk?['stutter']:vc?['repeat','reverse','glide']:['repeat','reverse','stutter'];   // (a rack: its hits are samples, a stutter; a chopper: no stutter, a glide)
  const rows=rk?[]:vc?['repeat','reverse','glideup','glidedown','pitch']:['repeat','reverse','stutter'],RN={repeat:'Repeat',reverse:'Reverse',glideup:'Glide up',glidedown:'Glide down',stutter:'Stutter',pitch:'Pitch'};
  const on=k=>{const e=skFxRow(id,k);return !!e&&e.fw!==0},inh=k=>!rk&&!at.all&&!skFxOwn(id,k)&&!!skFxInh(id,k);
  const effect=rk?chooser('skvfx','Effect','an effect on these hits when they play: a stutter, or none; Effect chance sets how often',[['none','none'],['stutter2','stutter ×2'],['stutter3','stutter ×3'],['stutter4','stutter ×4']],fxv)+(c.fx?num('skvfw','Effect chance'):'')
   :`<div class="skfx">${rows.map(k=>`<div class="skfxrow${on(k)?'':' off'}${inh(k)?' inh':''}" data-skfxk="${k}" title="${inh(k)?'as every hit has it (the track\'s): change it here for this one alone; double-click its chance to take this one\'s own off':''}"><b>${RN[k]}</b>${num('skvc_'+k,'')}<span class="skfxloop">loop ${num('skva_'+k,'')} of ${num('skvb_'+k,'')}</span><span class="skfxamt">${k.startsWith('glide')?num('skvgd_'+k,''):k==='stutter'?num('skvn',''):k==='pitch'?num('skvps',''):''}</span></div>`).join('')}</div>`;   // (one grid: name, chance, its loops, its amount)   // (every effect, its own row: a chance (0: off), its own loops, its amount)
  const tgt=at.chop!=null?`chop ${vcKeyName(at.chop)} · ${at.length} hit${at.length===1?'':'s'}`:nsel?`${at.length} ${rk?'hit':'step'}${at.length===1?'':'s'}`:`All ${at.length} ${rk?'hits':'steps'}`;   // (what it edits: the selected steps, the selected chop, else every lit step)
  const lg=at.all?at.map(k=>skCondAt(p,k)).find(x=>x&&(x.ab!=null||x.w!==undefined&&x.w<1))||c:c,old=!rk&&(lg.ab!=null||lg.w!==undefined&&lg.w<1)?`<button type="button" class="tbtn skvold" data-skvold="${id}" title="a rule saved before: it plays as it did; ✕ takes it off">old: ${[lg.w!==undefined&&lg.w<1?`own sound ${Math.round(lg.w*100)} %`:'',Array.isArray(lg.ab)?`only loop ${lg.ab[0]} of ${lg.ab[1]}`:lg.ab==='fill'?'only in fills':lg.ab==='nofill'?'not in fills':''].filter(Boolean).join(', ')} ✕</button>`:'';
  const hasFx=c=>!!(c&&(c.fx||c.sw)),cur=nsel?'sel':at.chop!=null?'c:'+at.chop:'all';   // (the title picks what the card edits: every hit, a chop, the selected steps; a dot: rules on it)
  const pick=rk?tgt:`<select class="skvtgt" data-skvtgt="${id}" aria-label="What these rules are for">${nsel?`<option value="sel" selected>${nsel} selected step${nsel===1?'':'s'}</option>`:''}<option value="all"${cur==='all'?' selected':''}>All steps${hasFx(p.acond)?' •':''}</option>${vc?vcChops(p).map((x,j)=>`<option value="c:${j}"${cur==='c:'+j?' selected':''}>Chop ${vcKeyName(j)}${hasFx((p.ccond||[])[j])?' •':''}</option>`).join(''):''}</select>`;
  const steps=device('steps',`<b class="trfxlabel" title="the steps selected in the roll, else ${vc?'the selected chop (every hit of it), else ':''}every lit step · scroll over a lit step: its chance">${pick}${old}</b>${rk?num('skvw','Chance')+plays:''}${effect}`,at.length>0||at.chop!=null);   // (a slicer's and a chopper's: every rule a row)
  const move=device('move',`<b class="trfxlabel">Movement <button type="button" class="tbtn trdie" data-skvdie="${id}" aria-label="New draw" title="a new draw of every pass: chances, plays, effects, vary, drift and the melody's notes (what is placed stays)">${TR.DIE}</button></b>${num('skvary','Change chops')}${num('skdrift','Density drift')}${num('skfill','Fill')}`,!!(skTrack(p).vary||skTrack(p).drift||skTrack(p).fill));
  return `<div class="trfxrail skvrail">${steps}${move}</div>`}
 // the docks' numbers (TR.num), each edit kept as one (skSetCond, skSetTrackVar, mdEdited: saved, ↶ ↷, drawn)
 TR.P.skvw={min:0,max:100,step:5,def:100,unit:'pct',after:'skip',tip:'how often these steps play their own sound; when one does not, another layer that sounds there plays instead (never silence)',get:(p,id)=>{const c=skScopeCond(id).c;return Math.round((c.w===undefined?1:c.w)*100)},put:(p,id,v)=>skSetCond(id,skScope(id),{w:v>=100?null:v/100})};
 // each effect's row in the card: its chance (skvc_<row>, 0: off), its loops (Loop skva_ of skvb_: 1 of 1 every loop), a
 // glide's semitones (skvgd_<row>, 1..12) and a stutter's repeats (skvn)
 var SK_FXDEF={repeat:{fx:'repeat'},reverse:{fx:'reverse'},glideup:{fx:'glide',gd:7},glidedown:{fx:'glide',gd:-7},stutter:{fx:'stutter',fxn:4},pitch:{fx:'pitch',ps:12}};
 // an effect's row on the card's target: its own, else (a chop, the selected steps) the track's it plays with (inherited)
 const skFxOwn=(id,k)=>(window.SLICETUNE?SLICETUNE.fxList(skScopeCond(id).c):[]).find(e=>SLICETUNE.fxKey(e)===k);
 const skFxInh=(id,k)=>{const p=MX.slots[id],at=skScope(id);return at.all||!p?null:(window.SLICETUNE?SLICETUNE.fxList(p.acond):[]).find(e=>SLICETUNE.fxKey(e)===k)||null};
 const skFxRow=(id,k)=>skFxOwn(id,k)||skFxInh(id,k);
 const skFxPut=(id,k,f)=>{const sc=skScope(id),own=skFxOwn(id,k),inh=!own&&skFxInh(id,k);   // (a chop's or the steps' own row starts as the one it inherits; 0 there: off for it, kept)
  const r=skSetCond(id,sc,{_fx:{put:[k,inh?Object.assign({},inh,f):f],keep:!sc.all}}),e=skFxRow(id,k),on=!!e&&e.fw!==0;
  document.querySelectorAll(`#treditor .skfxrow[data-skfxk="${k}"]`).forEach(el=>{el.classList.toggle('off',!on);el.classList.toggle('inh',!sc.all&&!skFxOwn(id,k))});return r};   // (a row on while its chance is over 0)
 // Swap chop: on its loops (sab), at its chance (sw), another chop plays the step; a chance saved before (w: its own
 // sound's) reads as 1 - w until it is changed
 TR.P.skvc_swap={min:0,max:100,step:5,def:0,unit:'pct',after:'skip',tip:'how often another chop plays these steps instead of their own, on the loops it may (0: never)',get:(p,id)=>{const c=skScopeCond(id).c;return Math.round((c.sw!=null?c.sw:c.w!==undefined?1-c.w:0)*100)},put:(p,id,v)=>skSetCond(id,skScope(id),{sw:v>0?v/100:null,w:null})};
 TR.P.skva_swap={min:1,max:8,step:1,def:1,unit:'',after:'skip',tip:'the loop of every few it swaps on',get:(p,id)=>{const c=skScopeCond(id).c;return Array.isArray(c.sab)?c.sab[0]:1},put:(p,id,v)=>{const c=skScopeCond(id).c,b=Array.isArray(c.sab)?c.sab[1]:1,B=Math.max(b,v),sw=c.sw!=null?c.sw:c.w!==undefined?1-c.w:null;skSetCond(id,skScope(id),{sw,w:null,sab:B>=2?[Math.min(v,B),B]:null})}};
 TR.P.skvb_swap={min:1,max:8,step:1,def:1,unit:'',after:'skip',tip:'every how many loops (1: every loop)',get:(p,id)=>{const c=skScopeCond(id).c;return Array.isArray(c.sab)?c.sab[1]:1},put:(p,id,v)=>{const c=skScopeCond(id).c,a=Array.isArray(c.sab)?c.sab[0]:1,sw=c.sw!=null?c.sw:c.w!==undefined?1-c.w:null;skSetCond(id,skScope(id),{sw,w:null,sab:v>=2?[Math.min(a,v),v]:null})}};
 ['repeat','reverse','glideup','glidedown','stutter','pitch'].forEach(k=>{
  TR.P['skvc_'+k]={reset:(p,id)=>{const sc=skScope(id);if(sc.all)skFxPut(id,k,{fw:0});else skSetCond(id,sc,{_fx:{drop:k}});skDockPaint(id)},min:0,max:100,step:5,def:0,unit:'pct',after:'skip',tip:'how often this effect comes on the passes it may (0: off)',get:(p,id)=>{const e=skFxRow(id,k);return e?Math.round((e.fw==null?1:e.fw)*100):0},put:(p,id,v)=>skFxPut(id,k,{fw:v>=100?null:v/100})};
  TR.P['skva_'+k]={min:1,max:8,step:1,def:1,unit:'',after:'skip',tip:'the loop of every few it comes on',get:(p,id)=>{const e=skFxRow(id,k);return e&&Array.isArray(e.ab)?e.ab[0]:1},put:(p,id,v)=>{const e=skFxRow(id,k),b=e&&Array.isArray(e.ab)?e.ab[1]:1;const B=Math.max(b,v);skFxPut(id,k,{fw:e?e.fw:null,ab:B>=2?[Math.min(v,B),B]:null})}};
  TR.P['skvb_'+k]={min:1,max:8,step:1,def:1,unit:'',after:'skip',tip:'every how many loops (1: every loop)',get:(p,id)=>{const e=skFxRow(id,k);return e&&Array.isArray(e.ab)?e.ab[1]:1},put:(p,id,v)=>{const e=skFxRow(id,k),a=e&&Array.isArray(e.ab)?e.ab[0]:1;skFxPut(id,k,{fw:e?e.fw:null,ab:v>=2?[Math.min(a,v),v]:null})}};
  if(k.startsWith('glide'))TR.P['skvgd_'+k]={min:1,max:12,step:1,def:7,unit:'st',after:'skip',fmt:v=>`${v} st`,tip:`how far it glides ${k==='glideup'?'up':'down'} over the hit, a step at a time, on the key's notes while Tune is on`,get:(p,id)=>{const e=skFxRow(id,k);return e?Math.abs(e.gd||7):7},put:(p,id,v)=>{const e=skFxRow(id,k);skFxPut(id,k,{fw:e?e.fw:null,gd:(k==='glideup'?1:-1)*v})}}});
 TR.P.skvps={min:-12,max:12,step:1,def:12,unit:'st',after:'skip',fmt:v=>`${v>0?'+':'−'}${Math.abs(v)} st`,tip:'how far the hit is moved, up or down (in the key while Tune is on)',get:(p,id)=>{const e=skFxRow(id,'pitch');return e&&e.ps?e.ps:12},put:(p,id,v)=>{const e=skFxRow(id,'pitch'),was=e&&e.ps?e.ps:12;if(!v)v=was>0?-1:1;skFxPut(id,'pitch',{fw:e?e.fw:null,ps:v})}};   // (never 0: through it, the other way)
 TR.P.skvn={min:2,max:4,step:1,def:4,unit:'',after:'skip',fmt:v=>`×${v}`,tip:'how many times the stutter plays the chop\'s start',get:(p,id)=>{const e=skFxRow(id,'stutter');return e&&e.fxn||4},put:(p,id,v)=>{const e=skFxRow(id,'stutter');skFxPut(id,'stutter',{fw:e?e.fw:null,fxn:v})}};
 TR.P.skvfw={min:0,max:100,step:5,def:100,unit:'pct',after:'skip',tip:'how often the effect comes on the passes the hits play',get:(p,id)=>{const c=skScopeCond(id).c;return Math.round((c.fw===undefined?1:c.fw)*100)},put:(p,id,v)=>skSetCond(id,skScope(id).filter(s=>(skCondAt(p,s)||{}).fx),{fw:v>=100?null:v/100})};   // (a drum rack's one effect)
 TR.P.skvary={min:-100,max:100,step:1,def:0,unit:'',after:'skip',tip:'0: the chops as placed · turn left: each loop a few steps take another chop and keep it (slow change) · turn right: they jump around for that loop only (100: a new order every loop)',get:p=>skTrack(p).vary,put:(p,id,v)=>skSetTrackVar(id,'vary',v)};
 TR.P.skdrift={min:0,max:50,step:1,def:0,unit:'pct',after:'skip',tip:'each loop the density moves up to this far either way: the strongest steps always play, the weakest come and go',get:p=>skTrack(p).drift,put:(p,id,v)=>skSetTrackVar(id,'drift',v)};
 const SK_FILLS=[0,2,4,8];
 TR.P.skfill={min:0,max:3,step:1,def:0,unit:'',after:'skip',fmt:v=>SK_FILLS[v]?`every ${SK_FILLS[v]} loops`:'off',tip:'the last pass of every N is the fill: steps that play on the fill, or on all but it, follow it',get:p=>Math.max(0,SK_FILLS.indexOf(skTrack(p).fill)),put:(p,id,v)=>skSetTrackVar(id,'fill',SK_FILLS[v]||0)};
 // Esc, not typing: a chop's target let go, the card back on every hit
 document.addEventListener('keydown',e=>{if(e.key!=='Escape'||!MX.vcSel)return;const t=e.target;if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName||'')))return;const id=MX.vcSel.id;MX.vcSel=null;document.querySelectorAll(`[data-vcsec^="${CSS.escape(id)}:"].sel,[data-vcrow^="${CSS.escape(id)}:"].sel`).forEach(el=>el.classList.remove('sel'));skDockPaint(id)},true);
 // a rule saved before (an old "On"), its tag's ✕: taken off
 document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-skvold]');if(!b)return;const id=b.dataset.skvold,sc=skScope(id);if(sc.all)skSetCond(id,sc,{ab:null,w:null});skSetCond(id,sc.all?[...sc]:sc,{ab:null,w:null});skDockPaint(id)});   // (nothing selected: every step's old rule)
 // the open Variations or Pitch dock drawn again when the lane's selection changes (skPaintSel)
 function skDockPaint(id){if(TR.selected!==id||!TR.editorOpen||!(TR.mode==='vary'||TR.mode==='pitch'&&MX.pr&&MX.pr.melody&&MX.pr.id===id))return;const d=document.getElementById('treditor');if(!d)return;d.innerHTML=TR.mode==='vary'?skVaryHTML(id):mdHTML(id);TR.refresh(d)}
 // ---- the Variations' edits, for whichever editor calls them (the dock below; CRATE.skSetCond, CRATE.skSetTrackVar).
 // skSetCond: each of steps (lit ones of the cycle) gets patch on its condition (a field null: it goes, {w, ab, fx, fw,
 // fxn}; patch null: the condition goes); skSetTrackVar: fill (0, 2, 4, 8), vary (-100..100), drift (0..50) or pseed
 // ('new': a new draw). Each kept as one edit (skChanged); -> whether anything changed
 // a condition patched: each field of patch (null: it goes), or patch._fx an effect added ({add: {fx, ...}}), taken out
 // ({rm: kind}) or one of its fields set ({set: [kind, field, value or null]}); -> it cleaned (cleanCond), or null
 function skCondPatch(c0,patch){const T=window.SLICETUNE;if(patch===null)return null;let c=Object.assign({},c0||{});
  if(patch&&patch._fx){const op=patch._fx;let L=(T?T.fxList(c):[]).map(e=>Object.assign({},e));if(op.add&&!L.some(e=>e.fx===op.add.fx))L.push(Object.assign({},op.add));if(op.rm)L=L.filter(e=>e.fx!==op.rm);
   if(op.set){const e=L.find(e=>e.fx===op.set[0]);if(e){if(op.set[2]==null)delete e[op.set[1]];else e[op.set[1]]=op.set[2]}}
   if(op.put){const [k,f]=op.put,i=L.findIndex(e=>T.fxKey(e)===k);let e=i>=0?L[i]:Object.assign({},SK_FXDEF[k]||{fx:k});   // (a row: its numbers; its chance 0, it is off)
    for(const [x,v] of Object.entries(f)){if(v==null)delete e[x];else e[x]=v}if(e.fw===0&&!op.keep){if(i>=0)L.splice(i,1)}else if(i<0)L.push(e)}
   if(op.drop)L=L.filter(e=>T.fxKey(e)!==op.drop);   // (a row of its own taken off: it inherits again)
   delete c.fw;delete c.fxn;delete c.gd;if(L.length)c.fx=L;else delete c.fx}
  else{for(const [k,v] of Object.entries(patch||{})){if(v===null||v===undefined)delete c[k];else c[k]=v}if(!Array.isArray(c.fx)){if(c.fx!=='glide')delete c.gd;if(!c.fx){delete c.fw;delete c.fxn}else if(c.fx!=='stutter')delete c.fxn}}
  return T?T.cleanCond(c):c}
 // THE RULE (Colin): "user can manually disable effects and that's it, never reset". Only the user editing a value
 // (here, or ⌘Z / ⌘⇧Z of such an edit) changes, zeroes or clears a Variations value: the track's (p.acond), a chop's
 // (p.ccond, kept on its key), a step's (p.cond, kept while its note comes and goes) or Movement's. Not a deal, Generate,
 // density, Find or Clear chops, a chop's own edit, a waveform made again, a saved default, a migration or a reload.
 function skSetCond(id,steps,patch){const p=MX.slots[id];if(isRk(p))return rkSetCond(id,steps,patch);if(!isSk(p))return false;const cyc=(p.n||1)*(p.res||16);
  if(steps&&steps.all){const was=JSON.stringify(p.acond||null),c=skCondPatch(p.acond,patch);if(c)p.acond=c;else delete p.acond;if(JSON.stringify(p.acond||null)===was)return false;skChanged(id);return true}   // (the track's own)
  if(steps&&steps.chop!=null&&skIsVC(p)){const j=steps.chop,n=vcChops(p).length;if(!(j>=0&&j<n))return false;const was=JSON.stringify(p.ccond||null),cc=Array.from({length:Math.max(n,(p.ccond||[]).length)},(_,i)=>(p.ccond||[])[i]||null);   // (a chop's condition: every hit of it)
   cc[j]=skCondPatch(cc[j],patch);while(cc.length&&!cc[cc.length-1])cc.pop();if(cc.length)p.ccond=cc;else delete p.ccond;   // (on its key, no empties after the last)
  if(JSON.stringify(p.ccond||null)===was)return false;skChanged(id);return true}
  const at=[...steps].map(Number).filter(s=>s>=0&&s<cyc&&p.seq[s]>=0);if(!at.length)return false;
  const was=JSON.stringify(skCond(p)||null);
  at.forEach(s=>skPutCond(p,s,skCondPatch((p.cond||[])[s],patch)));
  skCondTidy(p);if(JSON.stringify(skCond(p)||null)===was)return false;skChanged(id);return true}
 // a rack's: each of keys (pad * 1024 + step, a lit hit) its pad's condition there patched as skSetCond does
 function rkSetCond(id,keys,patch){const p=MX.slots[id];if(!isRk(p))return false;const cyc=16*(p.n||1),T=window.SLICETUNE,was=JSON.stringify(p.pads.map(x=>rkCondOf(x,cyc)||null));
  [...keys].map(Number).forEach(key=>{const x=p.pads[key>>10],st=key&1023;if(!x||!(x.steps||[]).includes(st)||st>=cyc)return;let c=null;
   if(patch!==null){c=Object.assign({},(x.cond||[])[st]||{});for(const [k,v] of Object.entries(patch||{})){if(v===null||v===undefined)delete c[k];else c[k]=v}if(!c.fx){delete c.fw;delete c.fxn}else if(c.fx!=='stutter')delete c.fxn;c=T?T.cleanCond(c):c}
   if(!c&&!Array.isArray(x.cond))return;if(!Array.isArray(x.cond))x.cond=new Array(cyc).fill(null);while(x.cond.length<cyc)x.cond.push(null);x.cond[st]=c;
   const k2=rkCondOf(x,cyc);if(k2)x.cond=k2;else delete x.cond});
  if(JSON.stringify(p.pads.map(x=>rkCondOf(x,cyc)||null))===was)return false;rkChanged(id);return true}
 function skSetTrackVar(id,key,value){const p=MX.slots[id];if(!isSk(p)&&!isRk(p))return false;const was=JSON.stringify(skTrack(p));
  if(key==='fill'){const v=+value;if([2,4,8].includes(v))p.fill=v;else delete p.fill}
  else if(key==='vary'){const v=Math.max(-100,Math.min(100,Math.round(+value)||0));if(v)p.vary=v;else delete p.vary}
  else if(key==='drift'){const v=Math.max(0,Math.min(50,Math.round(+value)||0));if(v)p.drift=v;else delete p.drift}
  else if(key==='pseed'){const v=value==='new'?1+Math.floor(Math.random()*2147483646):Math.round(+value);if(v>1)p.pseed=v;else delete p.pseed}
  else return false;
  if(JSON.stringify(skTrack(p))===was)return false;if(isRk(p))rkChanged(id);else skChanged(id);return true}
 {L.addEventListener('change',e=>{if(st.tab!=='M')return;const t=e.target,ds=t.dataset||{};
   if(ds.skvtgt){const id=ds.skvtgt,v=t.value;if(v==='all'){MX.vcSel=null;MX.skSel=null}else if(v.startsWith('c:')){MX.skSel=null;MX.vcSel={id,j:+v.slice(2)}}skPaintSel(id);skDockPaint(id);draw();return}   // (the card's target, from its title)
   if(ds.skvab){const v=t.value;skSetCond(ds.skvab,skScope(ds.skvab),{ab:v==='every'?null:v==='fill'||v==='nofill'?v:v.split(':').map(Number)});return}
   if(ds.skvfx){const v=t.value,c=skScopeCond(ds.skvfx).c,gd=Math.abs(c.gd||7);skSetCond(ds.skvfx,skScope(ds.skvfx),v==='none'?{fx:null}:v==='reverse'?{fx:'reverse'}:v==='repeat'?{fx:'repeat'}:v==='glideup'?{fx:'glide',gd}:v==='glidedown'?{fx:'glide',gd:-gd}:{fx:'stutter',fxn:+v.slice(7)})}});
  L.addEventListener('click',e=>{if(st.tab!=='M'||!e.target.closest)return;const b=e.target.closest('[data-skvdie]');if(b)skSetTrackVar(b.dataset.skvdie,'pseed','new')});
  // scroll over a lit step (or over the selection): its chance (the selection's) 10% up or down; the cell's dimming shows it
  let acc=0;
  L.addEventListener('wheel',e=>{if(st.tab!=='M'||!e.target.closest)return;const c=e.target.closest('[data-skcell]');if(!c)return;const [id,j,k]=c.dataset.skcell.split(':'),p=MX.slots[id];if(!isSk(p)||p.seq[+k]!==+j)return;e.preventDefault();
   acc+=e.deltaY;if(Math.abs(acc)<20)return;const d=acc<0?0.1:-0.1;acc=0;const sel=skSel(id),at=sel.has(+k)?[...sel]:[+k];
   at.filter(s=>p.seq[s]>=0).forEach(s=>{const c0=(p.cond||[])[s]||{},w=Math.round(Math.max(0,Math.min(1,(c0.w===undefined?1:c0.w)+d))*10)/10;skPutCond(p,s,window.SLICETUNE?window.SLICETUNE.cleanCond(Object.assign({},c0,{w})):Object.assign({},c0,{w}))});
   skCondTidy(p);skChanged(id)},{passive:false});
 }
 return {skVaryHTML,skDockPaint,skSetCond,rkSetCond,skSetTrackVar};
};
