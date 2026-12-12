// DigitalCrate — the Mashup's Layers: the track parts you favorited, to put into any mashup, with tags.
// A part of the Mashup in a file of its own (docs/plans/component-library.md, phase 3): studio.js calls
// MASHUP.layers(hooks) before the first draw, with what it needs of the Mashup by name, and gets back what it calls.
(window.MASHUP=window.MASHUP||{}).layers=function({api,TR,MAXT,has,isRk,isSk,MX,role,stopSrc,play,gProf,decode,sync,
  leaving,ev,out,snap,hpush,draw,skFrom,skDens,skRun,skipReq,skKey}){
 // ---- Layers: the track parts you favorited (layers.py), to put into any mashup, with tags. The heart on a track keeps
 // its part here and likes it for the recommendations (a stem part: 👍 for that part; a library sample: its ★); the
 // thumb is the dislike. (Only function declarations here: a redraw can come before this part of the file has run.)
 function lyS(){return MX.ly||(MX.ly={list:null,tags:[],keys:new Set(),q:'',sel:[],edit:null,open:false})}
 function lyKind(R){return R==='rack'?'rack':R==='skip'?'skip':R==='oneshot'||R==='vox'||R==='pad'?'sample':'stem'}
 // what a layer plays, whatever its settings (layers.layer_key makes the same)
 function lyKey(R,p){const k=lyKind(R),cut=p.cut&&p.cut.length;
  const id=k==='stem'&&p.bounce?['bounce',p.bounce]:k==='stem'?[p.track,p.bar0,p.n,p.k||1,cut?p.cut:0,cut&&p.xf||0,p.pr&&p.pr.length?p.pr:0,...(p.back?['back']:[])]:k==='sample'?[p.sample]:k==='skip'?[skFrom(p.from),...(p.loops||[]).map(l=>[l.track,l.bar0,p.n||1,l.k||1,...(l.order?[l.order]:[]),...(l.bounce?['bounce',l.bounce]:[])]),p.seq||[],p.res||16]:(p.pads||[]).map(x=>[x.sample,(x.steps||[]).slice().sort((a,b)=>a-b)]);
  return `${k}:${R}:${JSON.stringify(id)}`}
 function lyHas(R,p){return has(p)&&lyS().keys.has(lyKey(R,p))}
 function lyLib(p){return !!p.sample&&!String(p.sample).startsWith('stem:')}
 function lyPart(id,p){const o=snap(id,p);['fit','imp','alt','why'].forEach(k=>delete o[k]);
  return Object.assign(o,{db:p.db||0,...BLEND.fxFields(p),eq:p.eq||[0,0,0],eqOn:p.eqOn!==false,dly:p.dly||0,dt:p.dt||'1/8',fb:p.fb??0.35,dlyOn:p.dlyOn!==false,rev:p.rev||0,revOn:p.revOn!==false,harm:p.harm==null?undefined:BLEND.harmAmt(p),hk:p.hk==='oct'?'oct':undefined,cond:p.cond||undefined,tune:p.tune?{...p.tune}:undefined,fadein:p.fadein||undefined,fadeout:p.fadeout||undefined,semis:p.sample?p.semis||0:undefined})}  // (a sample's shift to the key: until the fit for the new key comes)
 function lySrc(p){return `${p.artist||''}${p.artist&&p.title?' — ':''}${p.title||''}${p.sample&&p.sub?' · '+p.sub:''}`}
 const LY_GROUPS=[['drums','Drums'],['tops','Tops'],['bass','Bass'],['vocals','Vocals'],['other','Other'],['oneshot','One-shots'],['vox','Vocal shots'],['pad','Pads'],['rack','Racks'],['skip','Step Slicers']];
 function lySvg(w){return w==='heart'?'<svg class="lyico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.3s-7.6-4.7-9.4-9.3C1.3 7.6 3.4 4.2 6.9 4.2c2.1 0 3.7 1.2 5.1 3.1 1.4-1.9 3-3.1 5.1-3.1 3.5 0 5.6 3.4 4.3 6.8-1.8 4.6-9.4 9.3-9.4 9.3z"/></svg>'
  :'<svg class="lyico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h9.6c1 0 1.8.7 2 1.6l1.3 7c.2 1.2-.7 2.4-2 2.4H13l.8 4.1c.2 1.1-.4 2.2-1.4 2.6l-.6.3L7 14V3zM7 3H3.5v11H7"/></svg>'}
 function lyIn(r){if(!r)return;const S_=lyS();S_.list=r.layers||[];S_.tags=r.tags||[];S_.keys=new Set(S_.list.map(x=>x.key));S_.sel=S_.sel.filter(t=>S_.tags.some(([x])=>x===t))}
 async function lyApi(what,body){try{const r=await api('api/stems/'+what,body||{});lyIn(r);lyDraw();draw();return r}catch(e){toast('layers: '+e.message);return null}}
 function lyLoad(){const S_=lyS();if(S_.list||S_._asked)return;S_._asked=true;lyApi('layers').then(r=>{if(!r)S_._asked=false})}
 // the heart and the thumb on a track: drawn, not characters (a track row has no emoji)
 function rateHTML(id,p){const R=role(id),k=lyKind(R),lib=k==='sample'&&lyLib(p);
  const fav=lyHas(R,p)||k==='stem'&&p.rated===1,nope=lib?TASTE.disliked.has(p.sample):p.rated===-1;
  const like=k==='stem'?' and deal more parts like it':lib?' and star the sample in your library':'';
  const no=k==='stem'?'deal fewer parts like this one':lib?'the library stops suggesting this sample':'marks this '+(k==='rack'?'rack':k==='skip'?'slicer':'part')+' as not for you (and takes it out of Layers)';
  return `<span class="trgroup trrate"><button class="tbtn trlove${fav?' on':''}" data-mxfav="${id}" aria-pressed="${fav}" aria-label="Favorite" title="${fav?'a favorite: click to take it back out of Layers':`favorite: keep this ${k==='rack'?'rack':k==='skip'?'slicer':'part'} in Layers, to put in any mashup,${like}`}">${lySvg('heart')}</button><button class="tbtn trnope${nope?' on':''}" data-mxnope="${id}" aria-pressed="${nope}" aria-label="Dislike" title="${nope?'disliked: click to take that back':'dislike: '+no}">${lySvg('thumb')}</button></span>`}
 async function lyFav(id,btn){const p=MX.slots[id],R=role(id);if(!has(p))return;const k=lyKind(R),key=lyKey(R,p),lib=k==='sample'&&lyLib(p),S_=lyS(),lbl=`${p.artist||''} — ${p.title||''}${p.sub?' · '+p.sub:''}`;
  if(lyHas(R,p)||k==='stem'&&p.rated===1){  // off again: out of Layers, and the like taken back
   if(S_.keys.has(key)){S_.keys.delete(key);lyApi('layer_unfav',{key})}
   if(k==='stem'){p.rated=0;out('rated',id,{value:0})}
   if(lib&&FAV.has(p.sample)){out('starred',id,{value:0});await toggleFav(p.sample,p.sid,lbl)}
   draw();toast('taken out of Layers');return}
  if(k==='stem'){p.rated=1;out('rated',id,{value:1});ev('like',id)}
  else if(lib){if(TASTE.disliked.has(p.sample)){out('nope',id,{value:0});toggleDislike(p.sample,p.sid)}if(!FAV.has(p.sample)){out('starred',id,{value:1});await toggleFav(p.sample,p.sid,lbl)}}
  else p.rated=0;
  const at=btn&&btn.isConnected?btn.getBoundingClientRect():null;S_.keys.add(key);draw();
  const r=await lyApi('layer_save',{role:R,key,part:lyPart(id,p),source:lySrc(p),bpm:MX.bpm,song_key:MX.key||(MX.info&&MX.info.key)||''});
  if(r&&r.layer)lyPop(r.layer,at)}
 async function lyNope(id){const p=MX.slots[id],R=role(id);if(!has(p))return;const k=lyKind(R),lib=k==='sample'&&lyLib(p),key=lyKey(R,p),S_=lyS();
  if(lib?TASTE.disliked.has(p.sample):p.rated===-1){if(lib){out('nope',id,{value:0});toggleDislike(p.sample,p.sid)}else{p.rated=0;out('rated',id,{value:0})}setTimeout(draw,60);return}
  if(S_.keys.has(key)){S_.keys.delete(key);lyApi('layer_unfav',{key})}  // (a dislike takes a favorite back)
  if(lib){if(FAV.has(p.sample)){out('starred',id,{value:0});await toggleFav(p.sample,p.sid,`${p.artist||''} — ${p.title||''}`)}out('nope',id,{value:1});toggleDislike(p.sample,p.sid)}
  else{p.rated=-1;out('rated',id,{value:-1});if(k==='stem')ev('dislike',id)}
  setTimeout(draw,60);toast(k==='stem'?'noted: fewer parts like this one · 🎲 for another':lib?'not for me: the library stops suggesting it':'noted')}
 // right after a favorite: a small box to tag it (optional; it goes by itself)
 function lyPop(L,at){let el=$('lypop');if(el)el.remove();if(!at)return;el=document.createElement('div');el.id='lypop';el.className='lypop';
  const left=Math.max(8,Math.min(innerWidth-300,at.left-120)),top=at.bottom+6>innerHeight-90?at.top-84:at.bottom+6;el.style.left=left+'px';el.style.top=top+'px';
  const paint=()=>{const x=(lyS().list||[]).find(q=>q.id===L.id)||L;el.innerHTML=`<div><b>In Layers</b> under ${esc((LY_GROUPS.find(g=>g[0]===x.role)||[0,x.role])[1])} <button class="tbtn" data-lypopx aria-label="Close">×</button></div>
   <div class="lychips">${x.tags.map(t=>`<span class="lychip">${esc(t)}</span>`).join('')}<input data-lypopin list="lytaglist" placeholder="add a tag (Enter)" aria-label="Add a tag"></div>
   <div class="sub"><button class="tbtn" data-lypopopen>open Layers</button></div>`;lyDatalist(el)};
  paint();document.body.appendChild(el);let t=setTimeout(()=>el.remove(),7000);
  el.addEventListener('focusin',()=>clearTimeout(t));
  el.addEventListener('keydown',async e=>{const i=e.target.closest('[data-lypopin]');if(e.key==='Escape'){el.remove();return}if(!i||e.key!=='Enter')return;e.preventDefault();
   const x=(lyS().list||[]).find(q=>q.id===L.id)||L,add=i.value;if(!add.trim())return;await lyApi('layer_tags',{id:L.id,tags:[...x.tags,...add.split(',')]});paint();el.querySelector('[data-lypopin]').focus()});
  el.addEventListener('click',e=>{if(e.target.closest('[data-lypopx]'))el.remove();if(e.target.closest('[data-lypopopen]')){el.remove();lyOpen(true)}});
  const away=e=>{if(!el.isConnected){document.removeEventListener('pointerdown',away,true);return}if(!el.contains(e.target)&&!e.target.closest('[data-mxfav]')){el.remove();document.removeEventListener('pointerdown',away,true)}};
  document.addEventListener('pointerdown',away,true)}
 function lyDatalist(root){const d=$('lytaglist')||document.body.appendChild(Object.assign(document.createElement('datalist'),{id:'lytaglist'}));d.innerHTML=lyS().tags.map(([t])=>`<option value="${esc(t)}">`).join('')}
 // the panel: a drawer at the right, beside the mixer (outside its redraws, so typing in it isn't interrupted)
 function lyOpen(on){const S_=lyS();S_.open=on==null?!S_.open:on;if(S_.open){lyLoad();if(S_.list)lyApi('layers')}lyVis();const b=$('mxlayersbtn');if(b)b.classList.toggle('on',S_.open);if(S_.open){const q=$('lyq');if(q)q.focus()}}
 function lyVis(){const S_=lyS();let el=$('mxlayers');const show=S_.open&&st.tab==='M';
  if(!el){if(!show)return;el=document.createElement('div');el.id='mxlayers';el.className='lyp';el.setAttribute('role','region');el.setAttribute('aria-label','Layers');
   el.innerHTML=`<div class="lyhead"><b>Layers</b><span class="sub">your favorite track parts</span><button class="tbtn" data-lyx aria-label="Close Layers" title="close">×</button></div>
    <input id="lyq" type="search" placeholder="search names, songs, tags" aria-label="Search layers"><div class="lytags" id="lytagbar"></div><div class="lylist" id="lylist"></div>`;
   document.body.appendChild(el);lyWire(el);lyDraw()}
  el.hidden=!show}
 function lyFilt(){const S_=lyS(),q=S_.q.trim().toLowerCase();return (S_.list||[]).filter(x=>S_.sel.every(t=>x.tags.includes(t))&&(!q||[x.name,x.source,x.tags.join(' '),(LY_GROUPS.find(g=>g[0]===x.role)||[])[1]||''].join(' ').toLowerCase().includes(q)))}
 function lyDraw(){const el=$('mxlayers');if(!el||el.hidden&&!lyS().open)return;const S_=lyS(),bar=$('lytagbar'),list=$('lylist');lyDatalist();
  bar.innerHTML=S_.tags.length?S_.tags.map(([t,n])=>`<button class="tbtn lychip${S_.sel.includes(t)?' on':''}" data-lysel="${esc(t)}" aria-pressed="${S_.sel.includes(t)}" title="${S_.sel.includes(t)?'show every layer again':'only the layers tagged “'+esc(t)+'”'}">${esc(t)} <span class="sub">${n}</span></button>`).join(''):'';
  if(!S_.list){list.innerHTML='<div class="sub">loading…</div>';return}
  if(!S_.list.length){list.innerHTML='<div class="sub lyempty">No layers yet. The heart on a track keeps its part here.</div>';return}
  const L=lyFilt(),ed=S_.edit;
  const row=x=>{const p=x.part,what=x.kind==='stem'?`${p.n||'?'} bar${p.n===1?'':'s'}${p.cut&&p.cut.length?' · spliced':''}`:x.kind==='rack'?`${(p.pads||[]).length} pads · ${p.n||1} bar${(p.n||1)===1?'':'s'}`:x.kind==='skip'?`${(p.loops||[]).length} layers · 1/${p.res||16}`:`${(p.steps||[]).length} hit${(p.steps||[]).length===1?'':'s'} · ${p.n||1} bar${(p.n||1)===1?'':'s'}`;
   const tagEd=ed&&ed.id===x.id&&ed.what==='tags',nameEd=ed&&ed.id===x.id&&ed.what==='name';
   return `<div class="lyrow" data-lyrow="${x.id}"><div class="lyl1"><button class="tbtn${MX._lyAud===x.id?' on':''}" data-lyaud="${x.id}" aria-label="Hear it" title="hear it once, at the mixer's tempo">${MX._lyAud===x.id?'■':'▶'}</button>
    ${nameEd?`<input data-lyname="${x.id}" value="${esc(x.name||x.source)}" aria-label="Name">`:`<span class="lyname" title="${esc(x.source)}">${esc(x.name||x.source||'(no name)')}</span>`}
    <button class="tbtn" data-lyput="${x.id}" title="put it in a ${esc(TR.name(x.role))} track: an empty one, else the first one not locked (↶ there goes back), else a new one">put in</button><button class="tbtn" data-lynew="${x.id}" title="put it in a new ${esc(TR.name(x.role))} track">＋ track</button></div>
    <div class="lyl2 sub">${x.name&&x.source?esc(x.source)+' · ':''}${what}${x.bpm?` · made at ${Math.round(x.bpm)} bpm`:''}${x.song_key?' · '+esc(x.song_key):''}</div>
    <div class="lyl3">${tagEd?`<span class="lychips">${x.tags.map(t=>`<span class="lychip">${esc(t)}<button class="lyx" data-lyuntag="${x.id}" data-t="${esc(t)}" aria-label="Remove the tag ${esc(t)}">×</button></span>`).join('')}<input data-lytagin="${x.id}" list="lytaglist" placeholder="add a tag (Enter)" aria-label="Add a tag"><button class="tbtn" data-lydone>done</button></span>`
     :`${x.tags.map(t=>`<button class="tbtn lychip${S_.sel.includes(t)?' on':''}" data-lysel="${esc(t)}">${esc(t)}</button>`).join('')}<button class="tbtn lysm" data-lytags="${x.id}" title="add or remove tags">${x.tags.length?'edit tags':'＋ tags'}</button>`}
     <button class="tbtn lysm" data-lyren="${x.id}" title="name it">rename</button><button class="tbtn lysm lyunfav" data-lyunfav="${x.id}" aria-label="Unfavorite" title="unfavorite: out of Layers (its tags are kept if you favorite it again)">${lySvg('heart')}</button></div></div>`};
  list.innerHTML=(L.length?'':'<div class="sub lyempty">Nothing matches.</div>')+LY_GROUPS.map(([R,lab])=>{const g=L.filter(x=>x.role===R);return g.length?`<section class="lygrp" data-lygrp="${R}"><h4>${lab} <span class="sub">${g.length}</span></h4>${g.map(row).join('')}</section>`:''}).join('');
  if(ed){const i=list.querySelector(ed.what==='tags'?`[data-lytagin="${ed.id}"]`:`[data-lyname="${ed.id}"]`);if(i){i.focus();if(ed.what==='name')i.select()}}}
 // a layer into the mixer, as ↶ brings a part back: it follows the mixer's tempo and key like any part put in
 async function lyPut(x,fresh){const R=x.role,ids=MX.order.filter(id=>role(id)===R);
  let id=fresh?null:ids.find(s=>!has(MX.slots[s]))||ids.find(s=>!MX.slots[s].lock);
  if(!id){if(MX.order.length>=MAXT){toast(`the mixer is full (${MAXT} tracks)`);return}id='s'+Date.now().toString(36);MX.order.push(id);MX.roles[id]=R}
  const old=MX.slots[id];if(has(old)){leaving(id);out('replaced',id,{by:'layer'});if(!(MX.hist[id]||[]).length)hpush(id)}stopSrc(id);
  const keep=old?{mute:old.mute,solo:old.solo,_c:old._c,_v:old._v,_viewMode:old._viewMode,tall:old.tall,wide:old.wide}:{};
  const part=JSON.parse(JSON.stringify(x.part));if(isRk(part))part.pads.forEach(q=>{q.steps=q.steps||[]});if(isSk(part)){part.seq=part.seq||[];part.run=skRun(part.run);part.from=skFrom(part.from);part.density=skDens(part.density)}
  MX.slots[id]=Object.assign({db:-2},keep,part,{since:performance.now(),buf:null,_key:null,_next:null,harm:part.harm??null});if(MX.pr&&MX.pr.id===id)MX.pr=null;
  hpush(id);toast(`${x.name||x.source||'the layer'} → ${TR.name(R)}`);await sync();if(!MX.on)play(true)}
 async function lyAud(x){const was=MX._lyAud;if(MX._lyAudSrc){try{MX._lyAudSrc.stop()}catch(e){}MX._lyAudSrc=null}MX._lyAud=null;if(was===x.id){lyDraw();return}
  MX._lyAud=x.id;lyDraw();AC.resume();const p=x.part;let buf;
  try{if(x.kind==='stem'){const r=await api('api/stems/render',TR.bounceRq(p,{track:p.track,stem:x.role,bar0:p.bar0,n:p.n,k:p.k||1,bpm:MX.bpm,semis:0,cond:p.cond,tune:x.role==='vocals'?TR.tuneReq(p,x.song_key||MX.key||(MX.info&&MX.info.key)):undefined,cut:p.cut&&p.cut.length?p.cut:undefined,xf:p.xf||undefined,pr:p.pr&&p.pr.length?p.pr:undefined,groove:gProf(p)},skKey()));buf=TR.faded(await decode(url(r.url)),p)}
   else if(x.kind==='rack'){const r=await api('api/stems/rackloop',{bpm:MX.bpm,rack:{groove:gProf(),n:p.n||1,every:1,swing:p.swing||0,human:p.human||0,seed:p.seed||1,pads:p.pads}});buf=await decode(url(r.url))}
   else if(x.kind==='skip'){const r=await api('api/stems/skiploop',{bpm:MX.bpm,skip:skipReq(p)});buf=await decode(url(r.url))}
   else if(String(p.sample).startsWith('stem:')){const [,track,stem,bar0,n,k,semis,cond,legacy,pieces,tune]=p.sample.split(':');const r=await api('api/stems/render',{track:+track,stem,bar0:+bar0,n:+n,k:+k,bpm:MX.bpm,semis:+semis,legacy:legacy==='1',cond:+cond||undefined,cut:pieces||undefined,tune:tune||undefined});buf=await decode(url(r.url))}
   else buf=await decode(url(p.sample))}catch(e){if(MX._lyAud===x.id){MX._lyAud=null;lyDraw()}toast('layers: '+e.message);return}
  if(MX._lyAud!==x.id)return;const s=AC.createBufferSource(),g=AC.createGain();g.gain.value=0.8;s.buffer=buf;s.connect(g);g.connect(AC.destination);
  s.onended=()=>{if(MX._lyAudSrc===s){MX._lyAudSrc=null;MX._lyAud=null;lyDraw()}};MX._lyAudSrc=s;s.start()}
 function lyWire(el){const S_=lyS(),byId=id=>(S_.list||[]).find(x=>x.id===+id);
  el.addEventListener('input',e=>{if(e.target.id==='lyq'){S_.q=e.target.value;lyDraw()}});
  el.addEventListener('keydown',async e=>{const t=e.target;
   if(e.key==='Escape'){if(S_.edit){S_.edit=null;lyDraw()}else lyOpen(false);e.stopPropagation();return}
   if(e.key!=='Enter')return;
   if(t.dataset.lytagin){e.preventDefault();const x=byId(t.dataset.lytagin);if(x&&t.value.trim())await lyApi('layer_tags',{id:x.id,tags:[...x.tags,...t.value.split(',')]});return}
   if(t.dataset.lyname){e.preventDefault();const x=byId(t.dataset.lyname);S_.edit=null;if(x)await lyApi('layer_rename',{id:x.id,name:t.value});else lyDraw()}});
  el.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
   if(d.lyx!=null){lyOpen(false);return}
   if(d.lysel!=null){S_.sel=S_.sel.includes(d.lysel)?S_.sel.filter(t=>t!==d.lysel):[...S_.sel,d.lysel];lyDraw();return}
   if(d.lydone!=null){S_.edit=null;lyDraw();return}
   const x=byId(d.lyaud||d.lyput||d.lynew||d.lytags||d.lyren||d.lyunfav||d.lyuntag);if(!x)return;
   if(d.lyaud)return lyAud(x);
   if(d.lyput||d.lynew)return lyPut(x,!!d.lynew);
   if(d.lytags){S_.edit={id:x.id,what:'tags'};lyDraw();return}
   if(d.lyren){S_.edit={id:x.id,what:'name'};lyDraw();return}
   if(d.lyuntag)return lyApi('layer_tags',{id:x.id,tags:x.tags.filter(t=>t!==d.t)});
   if(d.lyunfav)return lyApi('layer_unfav',{id:x.id})})}
 document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('.tabs button'))setTimeout(lyVis,0)},true);
 return {lyS,lyKey,lyPart,LY_GROUPS,lyIn,lyLoad,rateHTML,lyFav,lyNope,lyOpen,lyVis,lyDraw,lyPut};
};
