// DigitalCrate — the Mashup's Open dialog: the saved mixes' opener (the mix name's Open…, ⌘O).
// A part of the Mashup in a file of its own (docs/plans/component-library.md, phase 3): studio.js calls
// MASHUP.open(hooks) where this code stood, with what it needs of the Mashup by name, and gets back what it calls.
(window.MASHUP=window.MASHUP||{}).open=function({MX,dirty,openSaved,refreshSaved}){
 // the saved mixes' opener: a button with the open one's name, and a panel to find one by typing. Versions of a mix
 // ("name (dub)", "name 2") make one family row that opens to them; saves without a name ("Mix <date>") one dimmed
 // family. Newest edit first. The panel lives outside the mixer, so the mixer's redraws don't interrupt typing.
 const MXO_UNNAMED=/^Mix \d{1,4}[\/.\-]/;  // (💾 with no name typed: “Mix ” and the date and time)
 function mxoFamily(name){const s=String(name).trim();if(MXO_UNNAMED.test(s))return [' unnamed','unnamed saves'];
  let b=s,m=b.match(/^(.+?)\s*\([^()]*\)$/);if(m)b=m[1];  // “name (gas 2)”
  m=b.match(/^(.*[^\d\s])\s?\d{1,3}$/);if(m&&/\p{L}/u.test(m[1]))b=m[1];  // “name2”, “name 3”
  b=b.trim()||s;return [b.toLowerCase(),b]}
 const mxoAt=m=>(m&&m.updated_at)||'';
 function mxoAgo(s){const d=s?new Date(String(s).replace(' ','T')+'Z'):null;if(!d||isNaN(d))return '';const m=(Date.now()-d)/60000;  // (stored in UTC)
  if(m<1)return 'just now';if(m<60)return Math.floor(m)+' min ago';if(m<1440)return Math.floor(m/60)+' h ago';if(m<2880)return 'yesterday';if(m<10080)return Math.floor(m/1440)+' days ago';
  return d.toLocaleDateString(undefined,d.getFullYear()===new Date().getFullYear()?{month:'short',day:'numeric'}:{month:'short',day:'numeric',year:'numeric'})}
 function mxoWhen(s){const d=s?new Date(String(s).replace(' ','T')+'Z'):null;return d&&!isNaN(d)?d.toLocaleString():''}
 function mxoGroups(){const F=new Map();
  [...(MX.saved||[])].sort((a,b)=>mxoAt(b)<mxoAt(a)?-1:mxoAt(b)>mxoAt(a)?1:0).forEach(m=>{const [k,label]=mxoFamily(m.name);let f=F.get(k);
   if(!f)F.set(k,f={key:k,label,unnamed:k===' unnamed',list:[]});f.list.push(m)});
  return [...F.values()]}  // (families in the order of their newest version)
 // the rows shown, top to bottom: a search lists every match flat, newest first
 function mxoRows(){const O=MX.ob,q=O.q.trim().toLowerCase().split(/\s+/).filter(Boolean),R=[];
  if(q.length){(MX.saved||[]).filter(m=>q.every(w=>m.name.toLowerCase().includes(w))).sort((a,b)=>mxoAt(b)<mxoAt(a)?-1:mxoAt(b)>mxoAt(a)?1:0)
   .forEach(m=>R.push({m,dim:MXO_UNNAMED.test(m.name)}));return R}
  mxoGroups().forEach(f=>{if(f.list.length===1&&!f.unnamed){R.push({m:f.list[0]});return}
   const open=O.open.has(f.key);R.push({f,open});if(open)f.list.forEach(m=>R.push({m,in:f.key,dim:f.unnamed}))});return R}
 function mxoRow(r,i){const O=MX.ob,act=i===O.act?' act':'';
  if(r.f){const f=r.f,cur=f.list.some(m=>m.name===MX.opened);
   return `<div class="mxorow fam${r.open?' open':''}${f.unnamed?' dim':''}${cur?' cur':''}${act}" role="option" aria-expanded="${r.open}" data-mxofam="${esc(f.key)}" data-i="${i}" title="${f.list.length} versions · click to ${r.open?'close':'show'} them">
    <span class="mxonm"><span class="mxotw">${r.open?'▾':'▸'}</span>${esc(f.label)} <span class="mxocount">${f.list.length}</span>${cur?' <span class="mxodot" title="the open one is in here">●</span>':''}</span><span class="mxometa">${mxoAgo(mxoAt(f.list[0]))}</span></div>`}
  const m=r.m,cur=m.name===MX.opened,n=m.tracks,s=m.snaps;
  const what=[n!=null?`${n} track${n===1?'':'s'}`:'',s?`${s} snapshot${s===1?'':'s'}`:''].filter(Boolean).join(' · ');
  return `<div class="mxorow${r.in?' in':''}${r.dim?' dim':''}${cur?' cur':''}${act}" role="option" aria-selected="${cur}" data-mxo="${esc(m.name)}" data-i="${i}" title="${esc(m.name)}${cur?' (open now)':''}\nlast saved ${esc(mxoWhen(mxoAt(m)))}">
   <span class="mxonm">${cur?'<span class="mxodot">●</span> ':''}${esc(m.name)}</span><span class="mxometa">${what?what+' · ':''}${mxoAgo(mxoAt(m))}</span></div>`}
 function mxoList(){const el=$('mxopen');if(!el)return;const O=MX.ob,R=mxoRows();O.act=Math.max(0,Math.min(O.act,R.length-1));
  el.querySelector('.mxowarn').hidden=!dirty();
  el.querySelector('.mxocnt').textContent=`${(MX.saved||[]).length} saved`;
  const list=el.querySelector('.mxolist');
  list.innerHTML=R.length?R.map(mxoRow).join(''):`<div class="mxoempty">${O.q.trim()?'No saved mix matches.':'No saved mixes yet.'}</div>`;
  const a=list.querySelector('.act');if(a)a.scrollIntoView({block:'nearest'})}
 function mxoPlace(){const el=$('mxopen');if(!el)return;const b=$('mxfile');if(!b||st.tab!=='M'){mxoClose(false);return}  // (under the mix's name, whose menu has Open…)
  const r=b.getBoundingClientRect(),w=Math.min(400,innerWidth-16);el.style.width=w+'px';
  el.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px';el.style.top=(r.bottom+4)+'px';el.style.maxHeight=Math.max(160,innerHeight-r.bottom-16)+'px'}
 function mxoClose(refocus=true){const el=$('mxopen');if(el)el.remove();MX.ob=null;const b=$('mxload');if(b)b.setAttribute('aria-expanded','false');if(refocus)$('mxfile')?.focus()}
 function mxoOpen(){if($('mxopen'))return;
  const fam=MX.opened?mxoFamily(MX.opened)[0]:null;MX.ob={q:'',act:0,open:new Set(fam?[fam]:[])};  // the open one's family starts open
  const el=document.createElement('div');el.id='mxopen';el.className='mxopen';el.setAttribute('role','dialog');el.setAttribute('aria-label','Open a saved mix');
  el.innerHTML=`<div class="mxohead"><input id="mxoq" type="search" placeholder="search saved mixes" aria-label="Search saved mixes" autocomplete="off" spellcheck="false"><span class="mxocnt sub"></span></div>
   <div class="mxowarn" hidden>Unsaved changes here are lost when you open another (Save first to keep them).</div><div class="mxolist" role="listbox"></div>
   <div class="mxofoot sub">↑↓ Enter: open · → ←: versions · Esc: close</div>`;
  document.body.appendChild(el);mxoPlace();mxoList();const b=$('mxload');if(b)b.setAttribute('aria-expanded','true');
  const q=el.querySelector('#mxoq');q.focus();
  refreshSaved().then(()=>{if(MX.ob&&$('mxopen'))mxoList()});  // (saved from another window since: listed too)
  q.addEventListener('input',()=>{MX.ob.q=q.value;MX.ob.act=0;mxoList()});
  el.addEventListener('keydown',e=>{const O=MX.ob;if(!O)return;const R=mxoRows(),r=R[O.act];
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(O.q){O.q='';q.value='';O.act=0;mxoList()}else mxoClose();return}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();O.act=Math.max(0,Math.min(R.length-1,O.act+(e.key==='ArrowDown'?1:-1)));mxoList();return}
   if(e.key==='ArrowRight'&&r&&r.f&&!r.open&&q.selectionStart===q.value.length){e.preventDefault();O.open.add(r.f.key);mxoList();return}
   if(e.key==='ArrowLeft'&&r&&(r.f&&r.open||r.in)&&q.selectionStart===0){e.preventDefault();const k=r.f?r.f.key:r.in;O.open.delete(k);
    O.act=Math.max(0,mxoRows().findIndex(x=>x.f&&x.f.key===k));mxoList();return}
   if(e.key==='Enter'){e.preventDefault();if(r)mxoPick(r)}});
  el.addEventListener('click',e=>{const row=e.target.closest('.mxorow');if(!row||!MX.ob)return;const R=mxoRows(),r=R[+row.dataset.i];if(!r)return;MX.ob.act=+row.dataset.i;mxoPick(r)})}
 async function mxoPick(r){const O=MX.ob;
  if(r.f){if(r.open)O.open.delete(r.f.key);else O.open.add(r.f.key);mxoList();const q=$('mxoq');if(q)q.focus();return}
  mxoClose();await openSaved(r.m)}  // (the open one too: back to it as saved, as ↺ revert)
 document.addEventListener('pointerdown',e=>{const el=$('mxopen');if(!el||!e.target.closest)return;if(!el.contains(e.target)&&!e.target.closest('#mxload'))mxoClose(false)},true);
 document.addEventListener('scroll',e=>{const el=$('mxopen');if(el&&!el.contains(e.target))mxoPlace()},true);
 window.addEventListener('resize',mxoPlace);
 return {mxoPlace,mxoClose,mxoOpen};
};
