// DigitalCrate — the Mashup's drum rack: pads, steps, takes, saved beats and the kit finder.
// A part of the Mashup in a file of its own (docs/plans/component-library.md, phase 3): studio.js calls
// MASHUP.rack(hooks) where this code stood, with what it needs of the Mashup by name, and gets back what it calls.
(window.MASHUP=window.MASHUP||{}).rack=function({api,TR,F_,isRk,has,tkKept,MX,role,save,markSave,chain,apply,osLive,
  play,decode,sync,hpush,hgo,favMiss,dbv,draw,L,rackPads,trSM,trVol,trHist,kindList,kindOf,skFrom,kdMap,skFromName,
  skDens,skRun,skTrack,skNum,skIsVC,vcChops,rkSetCond,lyS,rateHTML}){
 // ---------------------------------------------------------------- drum rack tracks
 // A rack track holds pads: library drum hits, each with its own steps on the track's cycle, played as they are (never
 // shifted to the key) through the track's one chain, with the sketchpad drum lane's features (swing, humanize, flams,
 // velocity, takes, tune, trim, decay, choke groups). The server's fitting never sees a rack (state() leaves it out);
 // stems.rack_loop renders it for the Live export exactly as rkPlan plays it here.
 // A rack slot: {stem:'rack', pads:[pad…] (up to RK_MAX), n: 1|2|4 bars a cycle, every: 1|2|4 (it plays every n-th
 //   time round), swing?: 0..0.6 of a 16th (every other 16th that much late), human?: 0..1 (up to ±12 ms and ±15%
 //   strength a hit), seed?: humanize's seed (an integer: the same feel every time round and in the export; 1 when
 //   missing), tall?: true when the lane is shown a row a pad (a view setting), artist, title (where the kit is from),
 //   and the usual mix fields: db, mute, lock, solo, eq, dly, dt, fb, eqOn, dlyOn, rev, revOn}
 // A pad: {sample: a library path, name: "Artist — Title", kind: kick|snare|clap|hat|shaker|cymbal|tom|perc,
 //   label?: your name for it (shown in place of the kind; the pad's name when it is exported), steps: [16ths from
 //   the cycle's start], vel?: {step: 0..1, only where not full}, flam?: [steps with a grace hit 20 ms before],
 //   db, mute, tune?: semitones (tape: pitch and length together), start?, end?: seconds into the sample (a trim; a
 //   loop's slices are this), decay?: seconds to -40 dB, choke?: 1..3 (pads in a group cut each other off),
 //   takes?: [library paths] (round robin: other hits of the drum, in turn with the pad's own), order?: 'shuffle'
 //   (else in turn), seed?: the shuffle's seed, pins?: {step: take number, 1 = the pad's own sample}}
 // Optional fields are left out when not set (rackPads), so a rack saved before they existed reads and compares the same.
 const SKP=window.CRATE;  // (the sketchpad drum lane's helpers: takes, the sample picture, the kit finder)
 const RK_MAX=16,RK_KINDS=['kick','snare','clap','hat','shaker','cymbal','tom','perc'];
 const rkSet=(o,k,v)=>{if(v!=null&&v!==''&&v!==0&&v!==false&&!(Array.isArray(v)&&!v.length)&&!(typeof v==='object'&&!Array.isArray(v)&&!Object.keys(v).length))o[k]=v;return o};
 const rkKind=sub=>{const t=(sub||'').toLowerCase();return /^kick/.test(t)?'kick':/^snare/.test(t)?'snare':/rim|clap/.test(t)?'clap':/hat/.test(t)?'hat':/ride|crash|cymbal/.test(t)?'cymbal':/shaker|tamb/.test(t)?'shaker':/tom/.test(t)?'tom':'perc'};
 const rkCol=k=>`var(--K-${RK_KINDS.includes(k)?k:'perc'})`,rkLab=x=>x.label||x.kind||'perc',rkSort=pads=>pads.sort((a,b)=>RK_KINDS.indexOf(a.kind)-RK_KINDS.indexOf(b.kind));
 // a pad's first pattern, by what it is (the sketchpad's drum lane starts the same way), over n bars
 function rkStarter(kind,n){const one=kind==='kick'?[[0,1],[8,0.75],[10,1]]:kind==='snare'?[[4,1],[12,1]]:kind==='clap'?[[4,0.8],[12,0.8]]:kind==='hat'?[0,2,4,6,8,10,12,14].map(k=>[k,k%4?0.5:0.8])
   :kind==='shaker'?Array.from({length:16},(_,k)=>[k,k%2?0.3:0.5]):kind==='tom'?[[14,0.7]]:kind==='cymbal'?[[0,0.8]]:[[6,0.6]];
  const steps=[],vel={};for(let b=0;b<n;b++){if(kind==='cymbal'&&b)break;one.forEach(([k,v])=>{steps.push(b*16+k);if(v<0.9)vel[b*16+k]=v})}return {steps,vel}}
 let rkPool=null;
 const rkPoolNow=()=>{if(!rkPool||rkPool.n!==S.length||rkPool.d!==TASTE.disliked.size){const list=S.map((s,i)=>i).filter(i=>S[i][F_.cat]==='Percussion'&&S[i][F_.kind]==='oneshot'&&!TASTE.disliked.has(S[i][F_.path]));
   rkPool={n:S.length,d:TASTE.disliked.size,list,at:new Map(list.map(i=>[S[i][F_.path],i])),loops:S.map((s,i)=>i).filter(i=>S[i][F_.cat]==='Percussion'&&S[i][F_.kind]==='loop'&&!TASTE.disliked.has(S[i][F_.path]))}}return rkPool};
 const rkHits=()=>rkPoolNow().list,rkAt=()=>rkPoolNow().at,rkName=i=>`${S[i][F_.artist]||''} — ${S[i][F_.title]||''}`;
 // a new pad has no steps: you place them (✨ starter in Edit writes a pattern from the pad types)
 const rkPad=i=>({sample:S[i][F_.path],name:rkName(i),kind:rkKind(S[i][F_.sub]),db:0,mute:false,_new:1,steps:[],vel:{}});  // (_new: it starts on the hit once loaded)
 // the kit recommender (drumkit.complete, the drum lane's "complete the kit"): hits of these kinds that sound as if
 // recorded with these paths -> {kind: [library index, best first]} ({} when it can't say)
 async function rkSuggest(paths,kinds,per=6){try{const r=await api('api/drumkit',{paths,kinds,per}),at=rkAt(),out={};(r.missing||[]).forEach(m=>{out[m.kind]=m.picks.map(q=>at.get(q.path)).filter(i=>i!=null)});return out}catch(e){return {}}}
 // a kit from one song's drum hits: a kick, a snare (or a clap), a hat where it has one, and up to three more kinds
 function rkDeal(avoid,rnd=Math.random,only=null){const by=new Map();rkHits().forEach(i=>{const t=S[i][F_.tid];if(only&&!only.has(t))return;if(!by.has(t))by.set(t,[]);by.get(t).push(i)});
  const kinds=L=>new Set(L.map(i=>rkKind(S[i][F_.sub])));
  let ok=[...by.entries()].filter(([t,L])=>{const k=kinds(L);return k.has('kick')&&(k.has('snare')||k.has('clap'))});
  if(!ok.length)ok=[...by.entries()].filter(([t,L])=>kinds(L).size>=2);if(!ok.length)ok=[...by.entries()];if(!ok.length)return null;
  let pool=ok.filter(([t])=>!avoid.includes(t));if(!pool.length)pool=ok;
  const hat=pool.filter(([t,L])=>kinds(L).has('hat'));if(hat.length&&rnd()<0.75)pool=hat;
  const [tid,L]=pool[Math.floor(rnd()*pool.length)],have=kinds(L),want=[];
  if(have.has('kick'))want.push('kick');want.push(have.has('snare')?'snare':'clap');if(have.has('hat'))want.push('hat');
  RK_KINDS.forEach(k=>{if(want.length<6&&have.has(k)&&!want.includes(k))want.push(k)});
  const hits=want.filter(k=>have.has(k)).map(k=>{const c=L.filter(i=>rkKind(S[i][F_.sub])===k).sort((a,b)=>S[b][F_.q]-S[a][F_.q]).slice(0,3);return c[Math.floor(rnd()*c.length)]});
  return {tid,hits}}
 // the core of a kit a song's hits leave out (a kick, a snare or clap, a hat): the recommender's picks, recorded alike
 async function rkComplete(pads,n,rnd=Math.random){const have=new Set(pads.map(x=>x.kind)),want=['kick',have.has('clap')?null:'snare','hat'].filter(k=>k&&!have.has(k));
  if(!want.length||!pads.length||pads.length>=RK_MAX)return [];const sug=await rkSuggest(pads.map(x=>x.sample),want,6),in_=new Set(pads.map(x=>x.sample));
  return want.map(k=>{const c=(sug[k]||[]).filter(i=>!in_.has(S[i][F_.path])).slice(0,3);return c.length?rkPad(c[Math.floor(rnd()*c.length)]):null}).filter(Boolean)}
 // the die swaps the sounds, never your beats: every pad you placed hits on comes back as a pad of the same kind with
 // the same steps (their strengths, flams, name, choke group and level), playing the new kit's drum of that kind, else
 // the kit recommender's, else any hit of that kind in the library, else its own. The kit's other pads come empty.
 async function rkKeepPlaced(pads,placed,rnd=Math.random){if(!placed.length)return pads;const free=pads.slice(),out=[],need=[];
  placed.forEach(w=>{const j=free.findIndex(x=>x.kind===w.kind);if(j>=0)out.push([w,free.splice(j,1)[0]]);else need.push(w)});
  if(need.length){const in_=new Set(pads.map(x=>x.sample)),sug=await rkSuggest(pads.map(x=>x.sample),[...new Set(need.map(w=>w.kind))],6);
   need.forEach(w=>{let c=(sug[w.kind]||[]).filter(i=>!in_.has(S[i][F_.path])).slice(0,3);if(!c.length)c=rkHits().filter(i=>rkKind(S[i][F_.sub])===w.kind&&!in_.has(S[i][F_.path]));
    const x=c.length?rkPad(c[Math.floor(rnd()*c.length)]):{...w,steps:[],vel:{}};in_.add(x.sample);out.push([w,x])})}
  out.forEach(([w,x])=>{x.steps=w.steps.slice();x.vel={...(w.vel||{})};x.db=w.db||0;x.mute=!!w.mute;rkSet(x,'flam',w.flam&&w.flam.slice());rkSet(x,'label',w.label);rkSet(x,'choke',w.choke)});
  return [...out.map(o=>o[1]),...free].slice(0,RK_MAX)}
 // favorites only, for a drum rack's die (the rest is the server's: stems.fav_songs): the songs of the samples you
 // hearted in the library and of the track parts kept in Layers
 function favTids(){const t=new Set(),paths=new Set(FAV.keys());(lyS().list||[]).forEach(x=>{const p=x.part||{};if(p.track!=null)t.add(+p.track);(p.loops||[]).forEach(l=>{if(l.track!=null)t.add(+l.track)});if(p.sample)paths.add(p.sample);(p.pads||[]).forEach(q=>{if(q.sample)paths.add(q.sample)})});
  S.forEach(s=>{if(paths.has(s[F_.path])&&s[F_.tid]!=null)t.add(s[F_.tid])});return t}
 async function rackRoll(id,quiet,via){const old=MX.slots[id];if(old&&old.lock&&via!=='role')return;
  const rec=MX.recent[id]||(MX.recent[id]=[]),n=old&&[1,2,4].includes(old.n)?old.n:1,fav=!!MX.favOnly&&favTids(),deal=rkDeal(rec.slice(-20),Math.random,fav||null);
  if(fav&&!deal){if(!quiet)toast(fav.size?'favorites only: none of your favorite songs has drum hits for a rack':favMiss(id,0));return 'fav'}  // (the rack keeps its kit)
  const keep=old?{...tkKept(old),every:old.every,swing:old.swing,human:old.human,seed:old.seed,tall:old.tall,wide:old.wide}:{db:-2};
  let pads=[],artist='',title='';
  if(deal){pads=deal.hits.map(i=>rkPad(i,n));if(!fav)pads.push(...await rkComplete(pads,n));  // (favorites only: the song's own hits, nothing added from elsewhere)
   pads=await rkKeepPlaced(pads,((old&&old.pads)||[]).filter(x=>(x.steps||[]).length));rkSort(pads);
   artist=S[deal.hits[0]][F_.artist]||'';title=S[deal.hits[0]][F_.title]||'';rec.push(deal.tid);if(rec.length>80)rec.splice(0,rec.length-80);try{localStorage.setItem('dcStemsRecent',JSON.stringify(MX.recent))}catch(e){}}
  else if(!quiet)toast('no drum hits in the library yet: an empty rack (add pads with Edit)');
  MX.slots[id]=Object.assign(keep,{stem:'rack',pads,n,every:keep.every||1,artist,title,since:performance.now(),_next:null});
  if(!deal)MX.rkOpen=id;hpush(id);await sync()}
 async function syncRack(id,p,current){const owns=()=>current()&&MX.slots[id]===p;p.err=null;let moved=false;
  if(p.pads.some(x=>!x._buf||x._bk!==x.sample||(x._tkk||'')!==(x.takes||[]).join('|'))){p._loading=true;const el=document.querySelector(`[data-mxrow="${id}"] .mxsrc .sub`);if(el)el.textContent='loading…'}
  await Promise.all(p.pads.map(async x=>{
   if(!(x._buf&&x._bk===x.sample)){const want=x.sample;try{const b=await decode(url(want));if(owns()&&x.sample===want){x._buf=b;x._bk=want;delete x._err}}catch(e){x._err=e.message}}
   if(x._new&&x._buf&&x._bk===x.sample){delete x._new;const a=SKP.padAttack(x._buf);if(a>0.003){x.start=+a.toFixed(4);moved=true}}  // a new pad starts on its hit, as the drum lane's do ("from 0" in its settings undoes it)
   const T=(x.takes||[]).slice(),key=T.join('|');if((x._tkk||'')===key)return;  // a pad's takes: each decoded too, from its own hit (one that fails is left out: the pad's own plays there)
   const tk=await Promise.all(T.map(async q=>{try{const buf=await decode(url(q));return {path:q,buf,start:SKP.padAttack(buf)}}catch(e){return {path:q,buf:null}}}));if(owns()&&(x.takes||[]).join('|')===key){x._tk=tk;x._tkk=key}}));
  if(owns()){p._loading=false;p._ready=true;if(p._c)apply(id);if(moved)rkChanged(id)}}
 // one hit: take w (0: the pad's own sample) from its start for its length (a take from its own hit), tape-tuned,
 // its decay or a 4 ms fade at a set end (stems._rk_voice renders the same)
 function rkHit(p,x,t,v,w){const tk=w&&x._tk&&x._tk[w-1]&&x._tk[w-1].buf?x._tk[w-1]:null,B=tk?tk.buf:x._buf;if(!B)return null;
  const src=AC.createBufferSource(),g=AC.createGain(),rate=Math.pow(2,(x.tune||0)/12),a=tk?Math.min(tk.start||0,B.duration):Math.min(x.start||0,B.duration),span=x.end?x.end-(x.start||0):B.duration-a,
   spanC=Math.max(0.005,Math.min(span,B.duration-a)),len=spanC/rate,amp=v*Math.pow(10,(x.db||0)/20);  // (start's duration is the buffer's own seconds: len is what it lasts)
  src.buffer=B;src.playbackRate.value=rate;src.connect(g);g.connect(p._c.in);g.gain.setValueAtTime(amp,t);
  if(x.decay){g.gain.setTargetAtTime(0,t+0.005,x.decay/4.6);src.start(t,a,Math.min(spanC,x.decay*1.5*rate))}
  else{if(x.end){g.gain.setValueAtTime(amp,t+Math.max(0,len-0.004));g.gain.linearRampToValueAtTime(0,t+len)}src.start(t,a,spanC)}
  src._g=g;src._t=t;src.onended=()=>osLive.delete(src);return src}
 // choke groups: a hit cuts off whatever its group still has ringing (a closed hat silences the open one)
 function rkChoke(p,grp,src,t){const m=p._ck||(p._ck={}),prev=m[grp];if(prev&&prev!==src&&prev._t<=t){try{prev._g.gain.cancelScheduledValues(t);prev._g.gain.setTargetAtTime(0,Math.max(t,AC.currentTime),0.004);prev.stop(t+0.06)}catch(e){}}m[grp]=src}
 // what plays on the rack's k-th 16th from the top: [{j: pad, dt: seconds from the step, v, w: take, grace}]. The
 // same function as stems.rack_hits: swing, seeded humanize, flams, takes in turn over rkPasses times round.
 const rkGcd=(a,b)=>b?rkGcd(b,a%b):a,rkSteps=(x,cyc)=>[...new Set(x.steps||[])].filter(s=>s>=0&&s<cyc).sort((a,b)=>a-b);
 function rkPasses(p){const cyc=16*(p.n||1);let P=1;(p.pads||[]).forEach(x=>{const nt=1+(x.takes||[]).length,act=rkSteps(x,cyc).length;if(nt<2||!act)return;const m=nt/rkGcd(act,nt);P=P*m/rkGcd(P,m);if(x.order==='shuffle')P=P*4/rkGcd(P,4)});P=Math.min(P,6);
  const V=rkVar(p);if(V){const vp=window.SLICETUNE.passes(V.R.pads.flatMap(x=>x.cond||[]),V.R,cyc,null);P=Math.min(24,P*vp/rkGcd(P,vp))}return P}   // (Variations: their passes too, as stems.rack_passes)
 // a pad's conditions as saved (cyc steps; undefined when none): the Variations of a rack's steps (static/slicetune.js rackPass)
 function rkCondOf(x,cyc){if(!Array.isArray(x.cond))return undefined;const T=window.SLICETUNE,lit=new Set(x.steps||[]),c=Array.from({length:cyc},(_,s)=>lit.has(s)?x.cond[s]||null:null);return T?T.conds(c,cyc):c.some(Boolean)?JSON.parse(JSON.stringify(c)):undefined}   // (kept on its lit steps only)
 // a rack's Variations (stems._rack_var): null when it has none; its passes resolved once each while nothing changes
 function rkVar(p){const T=window.SLICETUNE;if(!T||!isRk(p))return null;const cyc=16*(p.n||1),t=skTrack(p),pads=p.pads.map(x=>({steps:(x.steps||[]).map(Number),cond:rkCondOf(x,cyc)||null,ok:!!x.sample&&!x.mute}));
  if(!(t.vary||t.drift||pads.some(x=>x.cond))){p._rv=null;return null}const R={...t,cyc,pads},key=JSON.stringify(R);if(p._rv&&p._rv.key===key)return p._rv;return p._rv={key,R,cache:new Map()}}
 function rkPassOf(V,k){const C=V.cache;if(!C.has(k)){C.set(k,window.SLICETUNE.rackPass(V.R,k));while(C.size>24)C.delete(C.keys().next().value)}return C.get(k)}
 const rkRand=(seed,ps,j,s,salt)=>SKP.takeHash(((seed|0)*7919+ps*100003+j*1009+s*31+salt*7)>>>0)/4294967296;
 function rkPlan(p,k,st){const cyc=16*(p.n||1),c=Math.floor(k/cyc),s=k-c*cyc,ev=p.every||1;if(c%ev)return [];
  const ps=Math.floor(c/ev)%rkPasses(p),sw=+p.swing||0,hu=+p.human||0,seed=p.seed||1,out=[],V=rkVar(p);
  // with Variations, what this pass plays at s (rkPassOf: the pad, the pad placed there or -1, a stutter), as stems.rack_hits
  const plan=V?rkPassOf(V,Math.floor(c/ev))[s].map(h=>[h.j,h.from,h.fx]):(p.pads||[]).map((x,j)=>[j,j,null]);
  plan.forEach(([j,src,fx])=>{const x=p.pads[j];if(!x||x.mute)return;const steps=rkSteps(x,cyc);if(!V&&!steps.includes(s))return;let v=((src>=0?p.pads[src]:x).vel||{})[s]??1;const nt=1+(x.takes||[]).length;
   const w=nt>1&&steps.includes(s)?SKP.takeIdx({pins:x.pins||{},order:x.order,seed:x.seed},ps*steps.length+steps.indexOf(s),s,nt):0;let dt=(s%2?sw*st:0)+((MX.info&&MX.info.groove&&MX.info.groove.prof||[])[s%16]||0)*st;
   if(hu){dt+=(2*rkRand(seed,ps,j,s,1)-1)*0.012*hu;v=Math.max(0.05,Math.min(1,v*(1+(2*rkRand(seed,ps,j,s,2)-1)*0.15*hu)))}
   if(src===j&&(x.flam||[]).includes(s))out.push({j,dt:dt-0.02,v:v*0.45,w,grace:true});out.push({j,dt,v,w,grace:false});
   if(fx)for(let r=1,g=0.8;r<fx.n;r++,g*=0.8)out.push({j,dt:dt+r*st/fx.n,v:v*g,w,grace:false})});return out}
 // the rack's hits, scheduled a little ahead on the mixer's bar clock like the one-shots' (osTick calls this)
 function rackTick(now,st){MX.order.forEach(id=>{const p=MX.slots[id];if(role(id)!=='rack'||!isRk(p)||!p.pads.length)return;
   if(!p._c){chain(id);apply(id)}let k=p._next!=null?p._next:Math.ceil((now-MX.t0)/st-1e-6);
   for(;MX.t0+k*st<now+0.25;k++){if(k<0)continue;
    rkPlan(p,k,st).forEach(h=>{const x=p.pads[h.j];if(!x||!x._buf)return;try{const t=Math.max(now,MX.t0+k*st+h.dt),src=rkHit(p,x,t,h.v,h.w);if(!src)return;osLive.add(src);if(x.choke&&!h.grace)rkChoke(p,x.choke,src,t)}catch(e){console.error('drum rack',id,e)}})}
   p._next=k})}
 function rkChanged(id,resync){const p=MX.slots[id];if(!p)return;const entry=MX.hist[id]?.[MX.hpos[id]];if(isRk(entry)){entry.pads=rackPads(p);['swing','human','seed','n','fill','vary','drift','pseed','density','run','rseed'].forEach(k=>entry[k]=p[k])}  // (↶ ↷ keep the rack as you left it)
  save();markSave();draw();if(resync)sync()}
 // a new length: longer, the pattern comes round again (its strengths, flams and pins with it); shorter, cut
 function rkSetLen(p,n){const was=p.n||1;if(n===was)return;p.pads.forEach(x=>{if(Array.isArray(x.cond)){const c0=Array.from({length:was*16},(_,s)=>x.cond[s]||null),o=[];for(let r=0;r<Math.ceil(n/was);r++)o.push(...c0);x.cond=o.slice(0,n*16)}});  // (a pad's conditions as its steps)
  p.pads.forEach(x=>{const vel=x.vel||{},pins=x.pins||{},fl=new Set(x.flam||[]);
   if(n>was){const steps=[],nv={},np={},nf=[];for(let r=0;r<n/was;r++)x.steps.filter(q=>q<was*16).forEach(q=>{const k=q+r*was*16;steps.push(k);if(vel[q]!=null)nv[k]=vel[q];if(pins[q])np[k]=pins[q];if(fl.has(q))nf.push(k)});x.steps=steps.sort((u,v)=>u-v);x.vel=nv;if(x.pins)x.pins=np;if(x.flam)x.flam=nf}
   else{x.steps=x.steps.filter(q=>q<n*16);Object.keys(vel).forEach(q=>{if(+q>=n*16)delete vel[q]});Object.keys(pins).forEach(q=>{if(+q>=n*16)delete pins[q]});if(x.flam)x.flam=x.flam.filter(q=>q<n*16)}});
  p.n=n;p._next=null}
 function rackMore(id){const p=MX.slots[id],filled=has(p),item=(key,label,attrs='')=>`<button type="button" data-mx${key}="${id}" ${attrs}>${label}</button>`;
  return `<button type="button" class="tbtn" data-trmore="${id}" aria-label="Track options" aria-expanded="${TR.isOpen(id)}" title="track options">⋯</button>
      <div class="trmenu">${item('rename','Rename…')}${filled?item('lock','Keep on “all”',`aria-pressed="${!!p.lock}"`)+item('dup','Duplicate')+(role(id)==='skip'?item('slbounce','Bounce to a layer'):'')+(skIsVC(p)?item('vcclean','Clean vocal (lead only, no reverb)',`role="menuitemcheckbox" aria-checked="${p.clean!==false}" title="play each song's lead vocal alone, its reverb taken off (made once a song, in the background: it plays as it is until then)"`)+item('vcclear','Clear chops',vcChops(p).length?'':'disabled')+item('vcfind','Find chops',p._vm?'':'disabled'):'')+item('kdsave',`Save as default for new ${TR.name(kindOf(id))} tracks`)+(kdMap()[kindOf(id)]?item('kdreset','Reset default'):'')+(role(id)==='skip'&&!skIsVC(p)?item('sldefault',`Save as default for ${skFromName(skFrom(p.from))} slicers`):'')+((MX.snaps||[]).some((s,k)=>k!==MX.snapSel)?item('cpsnap','Copy to snapshots…',`aria-expanded="${!!(BLEND.cp&&BLEND.cp.id===id)}"`):'')+item('del','Empty this track'):''}
        ${!filled&&(MX.hist[id]||[]).length?`<button type="button" data-mxhist="${id}:0">Bring back last part</button>`:''}
        <label>Plays <select data-mxrole="${id}" aria-label="What this track plays">${kindList().map(r=>`<option value="${r}" ${r===kindOf(id)?'selected':''}>${TR.name(r)}</option>`).join('')}</select></label>
        ${role(id)==='skip'?TR.speedMenu(id):''}${MX.order.length>1?item('rm','Remove the track'):''}</div>`}
 const rkVel=v=>v>=0.9?'':v>=0.5?' v2':' v3';
 // a lit hit's Variations at rest (as a slicer step's): dimmed under 100% chance, its passes (a/b, F, ¬F) and a stutter ⁞, the rule in the tooltip
 const rkMark=c=>{if(!c)return null;let m='',tip='';const pc=w=>Math.round(w*100)+'%';
  if(c.w!==undefined&&c.w<1)tip+=` · plays ${pc(c.w)} of passes`;
  if(Array.isArray(c.ab)){m+=c.ab[0]+'/'+c.ab[1];tip+=` · plays pass ${c.ab[0]} of every ${c.ab[1]}`}else if(c.ab==='fill'){m+='F';tip+=' · plays only on the fill pass'}else if(c.ab==='nofill'){m+='¬F';tip+=' · plays on every pass but the fill'}
  if(c.fx==='stutter'){m+='⁞';tip+=` · stutters ×${c.fxn||4}${c.fw!==undefined&&c.fw<1?' on '+pc(c.fw)+' of the passes it plays':''}`}
  return {m,tip,dim:c.w!==undefined&&c.w<1}};
 // a step's look, in the lane and the Edit grid: on (its strength as its strength), a flam, a pin to one take
 const rkStepLook=(x,k,on)=>{if(!on)return {cls:'',attrs:''};const v=(x.vel||{})[k]??1,pin=(x.takes||[]).length&&x.pins&&x.pins[k];
  return {cls:' on'+rkVel(v)+((x.flam||[]).includes(k)?' flam':'')+(pin?' pin':''),attrs:`${v<1?` style="--v:${v}"`:''}${pin?` data-pin="${pin}"`:''}`}};
 const rkTip=(x,k,on)=>`bar ${Math.floor(k/16)+1}, beat ${Math.floor(k%16/4)+1}${k%4?' + '+(k%4)+'/16':''}${on?` · ${Math.round(((x.vel||{})[k]??1)*100)}%${(x.flam||[]).includes(k)?' · flam':''}${(x.takes||[]).length&&x.pins&&x.pins[k]?` · take ${x.pins[k]}`:''}`:''}`;
 function rackRow(id,p,{open,name,die,more,shut}){const n=p.n||1,hits=p.pads.reduce((a,x)=>a+x.steps.length,0),tall=!!p.tall&&p.pads.length>0;
  const sm=trSM(id,p);
  const history=trHist(id,'rack');
  const sub=p._loading?'loading…':`${p.pads.length} pad${p.pads.length===1?'':'s'} · ${hits} hit${hits===1?'':'s'}${p.swing?` · swing ${Math.round(p.swing*100)}%`:''}`;
  const src=`<div class="mxsrc trsrc" title="${esc(p.artist||'')} — ${esc(p.title||'')} · ${sub}">${p.artist||p.title?`<b>${esc(p.artist||'')}</b> — ${esc(p.title||'')} `:''}<span class="sub">${sub}</span></div>`;
  const cycle=`${skNum('rklen',id,'Cycle length',[1,2,4].map(l=>[l,`${l} bar${l===1?'':'s'}`]),n,'cycle length',1)}
    ${skNum('rkevery',id,'Plays',[[1,'every time'],[2,'every 2nd'],[4,'every 4th']],p.every||1,'how often it plays',1)}`;
  const mix=trVol(id,p);
  // the lane: a row a pad, its name at the left in its kind's color. Taller (↕), a row is big enough to click its steps
  const lane=`<div class="mxrklane${tall?' tall':''}" ${tall?'':`data-rkedit="${id}"`} style="--rows:${Math.max(1,p.pads.length)}" title="${tall?'click a step: a hit · Shift-click: softer · Alt-click: a flam · scroll: its strength · click a name to hear it':"the rack's hits, a row a pad · click to edit"}">${p.pads.length?p.pads.map((x,j)=>{const on=new Set(x.steps);
    return `<div class="mxrkr${x.mute?' muted':''}" style="--n:${n*16};--kc:${rkCol(x.kind)}"><b class="mxrkl"${tall?` data-rkplay="${id}:${j}"`:''} title="${esc(rkLab(x))} · ${esc(x.name)}">${esc(rkLab(x))}</b>${Array.from({length:n*16},(_,k)=>{const L=rkStepLook(x,k,on.has(k));
     const M=on.has(k)?rkMark((x.cond||[])[k]):null;return `<i class="${on.has(k)?L.cls.slice(1)+(M&&M.dim?' cw':''):k%16===0?'b':k%4===0?'q':''}"${L.attrs}${tall?` data-rkstep="${id}:${j}:${k}" title="${rkTip(x,k,on.has(k))}${M?M.tip:''}"`:''}>${M&&M.m?`<b class="skm">${M.m}</b>`:''}</i>`}).join('')}</div>`}).join(''):'<span class="sub">no pads yet: Edit adds them</span>'}${p.pads.length?`<i class="mxrkph" data-rkph="${id}" style="--o:53px"></i>`:''}</div>`;
  return `${open}<div class="trh">${name}${sm}<span class="trgroup trpick">${die}${history}</span>${src}${rateHTML(id,p)}<div class="trbars">${cycle}</div>
    <span class="trgroup"><button type="button" class="tbtn trfine" data-rkedit="${id}" aria-expanded="${MX.rkOpen===id}" title="the pads and their steps, swing, takes, the kit finder">Edit</button><button type="button" class="tbtn trfine" data-rktall="${id}" aria-pressed="${!!p.tall}" title="${p.tall?'shorter: the lane back to its usual height':'taller: a row a pad, its name and its steps to click right here'}">↕</button></span><span class="trgroup">${mix}</span>${more}${shut}</div>
    ${lane}${TR.actions(id)}${TR.dock(id)}</div>${BLEND.cpHTML(id)}${rackHTML(id)}`}
 function rkSketches(){if(MX.rkSk)return;MX.rkSk=[];api('api/sketches').then(rows=>{MX.rkSk=(rows||[]).map(r=>{try{const stt=JSON.parse(r.state),l=(stt.lanes||[]).find(x=>x.type==='drums'&&(x.pads||[]).length);return l?{name:r.name,lane:l}:null}catch(e){return null}}).filter(Boolean);draw()}).catch(()=>{})}
 // Saved beats (beats.py): a rack's kit (its pads and their sounds) and its pattern under a name, to bring into any
 // rack later. MX.beats: every saved beat, grouped by kit (a kit: its pads' samples, in any order). In a rack's Edit
 // panel, Beats lists this rack's kit's first, then the kits that share the most of its pads.
 MX.rkBName={};
 const rkKitOf=p=>[...new Set((p.pads||[]).map(x=>x.sample))].sort();
 function rkBeatsLoad(){const tok=MX._bkTok=(MX._bkTok||0)+1;if(MX.beats===undefined)MX.beats=null;
  return api('api/beats/list',{}).then(r=>{if(MX._bkTok===tok){MX.beats=r.kits||[];draw()}}).catch(()=>{if(MX.beats==null)MX.beats=[]})}
 function rkBeatGroups(p){const have=new Set(rkKitOf(p));return (MX.beats||[]).map((g,i)=>({...g,i,shared:g.samples.filter(s=>have.has(s)).length,
  exact:!!have.size&&g.samples.length===have.size&&g.samples.every(s=>have.has(s))})).sort((a,b)=>(b.exact-a.exact)||(b.shared-a.shared)||(a.i-b.i))}
 // a new beat's name: the kit's name, else the rack's song, else "Beat", and the next free number
 function rkBeatDefault(p){const g=rkBeatGroups(p)[0],base=(g&&g.exact&&g.kit_name)||p.title||'Beat',taken=new Set((MX.beats||[]).flatMap(g=>g.beats.map(b=>b.name)));
  let k=1;while(taken.has(`${base} ${k}`))k++;return `${base} ${k}`}
 const rkBeatRack=p=>({pads:rackPads(p),n:p.n||1,every:p.every||1,swing:p.swing||0,human:p.human||0,seed:p.seed||undefined,artist:p.artist||'',title:p.title||''});
 // a saved beat's pads as a rack's (the whole beat: its sounds and its pattern)
 const rkBeatPads=st=>(st.pads||[]).slice(0,RK_MAX).map(d=>{const x={...d,kind:RK_KINDS.includes(d.kind)?d.kind:'perc',name:d.name||d.sample.split('/').pop(),steps:(d.steps||[]).slice(),vel:{...(d.vel||{})},db:d.db||0,mute:!!d.mute};
  ['flam','takes'].forEach(k=>{if(d[k])x[k]=d[k].slice()});if(d.pins)x.pins={...d.pins};return x});
 function rkGroove(p,st){p.n=[1,2,4].includes(st.n)?st.n:1;p.every=[1,2,4].includes(st.every)?st.every:1;p.swing=st.swing||0;p.human=st.human||0;
  p.seed=st.seed||(p.human?1+Math.floor(Math.random()*99999):undefined);p._next=null}
 // use pattern: this rack keeps its pads; each of the beat's pads gives its steps to the pad with its sample, else to
 // one of its kind (one pad each). -> what mapped and what did not
 function rkMapPattern(p,st){const src=st.pads||[],got=new Map(),done=new Set(),out={sample:0,kind:0,lost:[],silent:[]};
  [['sample',(x,d)=>x.sample===d.sample],['kind',(x,d)=>x.kind===(d.kind||'perc')]].forEach(([how,same])=>src.forEach((d,i)=>{if(done.has(i))return;
   const j=p.pads.findIndex((x,k)=>!got.has(k)&&same(x,d));if(j<0)return;got.set(j,{d,how});done.add(i);out[how]++}));
  src.forEach((d,i)=>{if(!done.has(i)&&(d.steps||[]).length)out.lost.push(d.label||d.kind||'perc')});
  p.pads.forEach((x,j)=>{const m=got.get(j);delete x.flam;delete x.pins;
   if(!m){if(x.steps.length)out.silent.push(rkLab(x));x.steps=[];x.vel={};return}
   const d=m.d;x.steps=(d.steps||[]).slice();x.vel={...(d.vel||{})};if((d.flam||[]).length)x.flam=d.flam.slice();
   if(m.how==='sample'&&d.pins&&(x.takes||[]).length)x.pins={...d.pins}});  // (a pin names a take: only kept on the same sample)
  rkGroove(p,st);return out}
 async function rkBeatGet(name){try{return await api('api/beats/get',{name})}catch(e){toast(`couldn't open “${name}”: ${e.message}`);return null}}
 // how: 'beat' (its pads and pattern in place of the rack's), 'pattern' (the rack's pads play its pattern), 'try' (the
 // beat, to hear it: keep, or back to the rack you had). Each is a step of the track's history (↶ goes back).
 async function rkBeatUse(id,name,how){const p=MX.slots[id];if(!isRk(p))return;const b=await rkBeatGet(name);if(!b||MX.slots[id]!==p)return;const st=b.state;
  hpush(id);if(how==='try'){if(!(MX.rkTry&&MX.rkTry.id===id))MX.rkTry={id,at:MX.hpos[id]??-1};MX.rkTry.name=name}else if(MX.rkTry&&MX.rkTry.id===id)MX.rkTry=null;
  let msg;
  if(how==='pattern'){if(!p.pads.length){toast('this rack has no pads: “use beat” brings the beat’s');return}const r=MX.rkMapped=rkMapPattern(p,st);
   msg=`the pattern of “${name}”: ${r.sample} pad${r.sample===1?'':'s'} by sample, ${r.kind} by kind${r.lost.length?` · not mapped (no pad of that kind): ${r.lost.join(', ')}`:''}${r.silent.length?` · silent now: ${r.silent.join(', ')}`:''}`}
  else{p.pads=rkBeatPads(st);rkGroove(p,st);p.artist=st.artist||'';p.title=st.title||name;
   msg=how==='try'?`trying “${name}” on this track: keep it, or back to your rack (↶ also goes back)`:`“${name}” is in the rack · ↶ goes back`}
  MX.rkPe=null;hpush(id);rkChanged(id,true);if(how==='try'&&!MX.on)play(true);toast(msg)}
 async function rkBeatSave(id){const p=MX.slots[id];if(!p?.pads?.length){toast('an empty rack: nothing to save');return}
  const name=(MX.rkBName[id]??rkBeatDefault(p)).trim();if(!name){toast('the beat needs a name');return}
  const body={name,rack:rkBeatRack(p),bpm:MX.bpm};
  try{let r=await api('api/beats/save',body);
   if(r.exists){if(!confirm(`A beat called “${name}” is saved already. Replace it with this one?`))return;r=await api('api/beats/save',{...body,overwrite:true})}
   delete MX.rkBName[id];await rkBeatsLoad();toast(`saved “${name}”: ${r.pads} pads, ${r.hits} hits`)}catch(e){toast("couldn't save the beat: "+e.message)}}
 function rkBeatsHTML(id,p){const G=rkBeatGroups(p),all=G.reduce((a,g)=>a+g.beats.length,0),mine=G.filter(g=>g.exact).reduce((a,g)=>a+g.beats.length,0),tr=MX.rkTry&&MX.rkTry.id===id?MX.rkTry:null;
  const open=MX.rkBeatsOpen??!p.pads.length,b1=b=>`${b.pads} pad${b.pads===1?'':'s'} · ${b.hits} hit${b.hits===1?'':'s'} · ${b.bars} bar${b.bars===1?'':'s'}${b.swing?` · swing ${Math.round(b.swing*100)}%`:''}${b.bpm?` · ${Math.round(b.bpm)} BPM`:''}`;
  const btn=(k,b,label,tip)=>`<button class="tbtn" data-rkb${k}="${id}" data-beat="${esc(b.name)}" title="${tip}">${label}</button>`;
  return `<details class="mxrkbeats" data-rkbeats="${id}" ${open?'open':''}><summary><b>Beats</b> <span class="sub">${all?`${all} saved${mine?` · ${mine} for this kit`:''}`:'none saved yet'}</span></summary>
   <div class="mxrkctl"><input class="mxrkbname" data-rkbname="${id}" value="${esc(MX.rkBName[id]??rkBeatDefault(p))}" maxlength="60" aria-label="Beat name"><button class="tbtn" data-rkbsave="${id}" ${p.pads.length?'':'disabled'} title="keep this rack's pads, their sounds and the pattern under this name (the same name again replaces it, after asking)">save beat</button>
    <span class="sub">at ${Math.round(MX.bpm||100)} BPM</span></div>
   ${tr?`<div class="mxrkctl mxrktry"><span>Trying “${esc(tr.name||'')}”</span><button class="tbtn" data-rkbkeep="${id}" title="keep it in the rack">keep</button><button class="tbtn" data-rkbback="${id}" title="the rack as it was before you tried beats">back to my rack</button></div>`:''}
   ${G.map(g=>`<div class="mxrkbk${g.exact?' mine':''}"><div class="mxrkbkh"><b>${esc(g.kit_name||(g.exact?'This kit':'A kit'))}</b><span class="sub">${g.exact?"this rack's kit":g.shared?`uses ${g.shared} of these pads`:'other pads'} · ${g.samples.length} pad${g.samples.length===1?'':'s'}</span>
     <button class="tbtn" data-rkbkit="${id}" data-bkit="${g.kit}" data-bkname="${esc(g.kit_name||'')}" title="give this kit a name (on all its beats)">name kit</button></div>
    ${g.beats.map(b=>`<div class="mxrkb" data-rkbrow="${esc(b.name)}">${btn('try',b,'▶',"hear it on this track: it goes into the rack (keep it, or back to your rack)")}<span class="mxrkbn" title="${esc(b.name)}">${esc(b.name)}</span><span class="sub">${b1(b)}</span>
     ${btn('pat',b,'use pattern',"this rack's pads play its pattern: each pad takes the steps of the pad with its sample, else of its kind")}${btn('use',b,'use beat','its pads and pattern in place of these')}${btn('ren',b,'rename','rename this beat')}${btn('del',b,'×','delete this beat')}</div>`).join('')}</div>`).join('')}
  </details>`}
 function rkRefocus(){const id=MX._rkbFocus,el=id&&document.querySelector(`[data-rkbname="${CSS.escape(id)}"]`);if(el&&document.activeElement!==el){el.focus();el.setSelectionRange(el.value.length,el.value.length)}}
 // a new drum rack track from a saved beat (＋ add slot's "drum rack from a saved beat")
 async function rkNewFromBeat(name){const b=await rkBeatGet(name);if(!b)return;const id='s'+Date.now().toString(36);
  MX.order.push(id);MX.roles[id]='rack';MX.slots[id]={stem:'rack',db:-2,pads:[],n:1,every:1,artist:'',title:'',since:performance.now(),_next:null};
  const p=MX.slots[id];p.pads=rkBeatPads(b.state);rkGroove(p,b.state);p.artist=b.state.artist||'';p.title=b.state.title||name;
  hpush(id);rkChanged(id,true);if(!MX.on)play(true);toast(`a drum rack with “${name}”`)}
 // (the state is taken on the click itself too: a redraw between the click and its toggle event, as the beats list loading
 // draws, would put the section back as it was and lose the click)
 L.addEventListener('click',e=>{const sm=st.tab==='M'&&e.target.closest&&e.target.closest('details[data-rkbeats]>summary');if(!sm)return;const d=sm.parentElement;MX.rkBeatsOpen=!d.open},true);
 L.addEventListener('toggle',e=>{const d=e.target;if(st.tab!=='M'||!d.matches||!d.matches('details[data-rkbeats]'))return;const was=MX.rkBeatsOpen;MX.rkBeatsOpen=d.open;if(d.open&&was!==true)rkBeatsLoad()},true);
 L.addEventListener('input',e=>{const ds=e.target.dataset||{};if(st.tab!=='M'||ds.rkbname==null)return;MX.rkBName[ds.rkbname]=e.target.value;MX._rkbFocus=ds.rkbname});
 L.addEventListener('focusout',e=>{if((e.target.dataset||{}).rkbname!=null&&e.relatedTarget)MX._rkbFocus=null});
 L.addEventListener('keydown',e=>{const ds=e.target.dataset||{};if(st.tab==='M'&&ds.rkbname!=null&&e.key==='Enter'){e.preventDefault();rkBeatSave(ds.rkbname)}});
 L.addEventListener('change',e=>{if(st.tab!=='M'||e.target.id!=='mxaddbeat'||!e.target.value)return;const v=e.target.value;e.target.value='';rkNewFromBeat(v)});
 L.addEventListener('click',async e=>{if(st.tab!=='M'||!e.target.closest)return;const t=e.target.closest('[data-rkbsave],[data-rkbtry],[data-rkbpat],[data-rkbuse],[data-rkbren],[data-rkbdel],[data-rkbkit],[data-rkbkeep],[data-rkbback]');if(!t||t.disabled)return;
  const ds=t.dataset,name=ds.beat;
  if(ds.rkbsave){MX._rkbFocus=null;rkBeatSave(ds.rkbsave);return}
  if(ds.rkbtry){rkBeatUse(ds.rkbtry,name,'try');return}
  if(ds.rkbpat){rkBeatUse(ds.rkbpat,name,'pattern');return}
  if(ds.rkbuse){rkBeatUse(ds.rkbuse,name,'beat');return}
  if(ds.rkbkeep){MX.rkTry=null;draw();return}
  if(ds.rkbback){const r=MX.rkTry;MX.rkTry=null;if(r&&r.id===ds.rkbback&&r.at>=0){MX.rkPe=null;await hgo(r.id,r.at-(MX.hpos[r.id]??-1))}draw();return}
  try{
   if(ds.rkbren){const nw=window.prompt?prompt('Rename the beat',name):null;if(!nw||!nw.trim()||nw.trim()===name)return;await api('api/beats/rename',{name,new:nw.trim()});if(MX.rkTry&&MX.rkTry.name===name)MX.rkTry.name=nw.trim()}
   else if(ds.rkbdel){if(!confirm(`Delete the beat “${name}”?`))return;await api('api/beats/delete',{name})}
   else if(ds.rkbkit){const nw=window.prompt?prompt('Name this kit',ds.bkname||''):null;if(nw==null)return;await api('api/beats/kit',{kit:ds.bkit,name:nw})}
   await rkBeatsLoad()}catch(err){toast(err.message)}});
 // a pad's own settings (▸ beside its name): its kind, trim, tune, decay, choke group, takes, copy and paste, a kit around it
 function rkPadHTML(id,p,x,j){const at=`${id}:${j}`,ms=Math.round((x.start||0)*1000),dec=x.decay||0,T=x.takes||[];
  const takes=T.length?`<span class="sub">takes</span>${[x.sample,...T].map((q,w)=>`<span class="dtkb"><button class="tbtn" data-rktkplay="${at}:${w}" title="hear take ${w+1}">▶ ${w+1}${w?'':' main'}</button>${w?`<button class="tbtn" data-rktkmain="${at}:${w}" title="make take ${w+1} the pad's own sample (the others stay as takes)">★</button>`:''}</span>`).join('')}
    <select data-rkord="${at}" title="in turn: main, 2, 3, main… · shuffled: every take once in a random order, then a new order, the same every play and in the export"><option value="cycle">in turn</option><option value="shuffle" ${x.order==='shuffle'?'selected':''}>shuffled</option></select>
    ${x.order==='shuffle'?`<button class="tbtn" data-rktkseed="${at}" title="a different shuffle">${TR.DIE}</button>`:''}${Object.keys(x.pins||{}).length?`<button class="tbtn" data-rkunpin="${at}" title="every hit back to taking its turn">unpin all</button>`:''}<button class="tbtn" data-rktkoff="${at}" title="back to one take">takes off</button>
    <span class="sub">⌘-click a step: pin it to one take</span>`
   :`<button class="tbtn" data-rktakes="${at}" title="alternate takes (round robin): other hits of this drum from the same song, in turn, so repeated hits sound played, not copied">takes (round robin)</button>`;
  return `<div class="mxrkpe" style="--kc:${rkCol(x.kind)}"><canvas data-rkpc="${at}" title="drag the white line to where the hit starts, the blue one to where it ends"></canvas>
   <div class="mxrkctl"><select data-rkkind="${at}" title="what kind of drum it is: its color, its starter part, what the die swaps it for">${RK_KINDS.map(k=>`<option value="${k}" ${x.kind===k?'selected':''}>${k}</option>`).join('')}</select>
    <span class="sub">start ${ms} ms</span><button class="tbtn" data-rkpstart="${at}:hit" title="start on the hit (where the sound rises)">to the hit</button><button class="tbtn" data-rkpstart="${at}:0" title="play from the sample's beginning">from 0</button><button class="tbtn" data-rkpend="${at}" title="let it ring to its end">full length</button>
    <label title="tape-style: higher is shorter">tune <input type="range" min="-12" max="12" step="1" value="${Math.round(x.tune||0)}" data-rktune="${at}"> <input type="range" min="-50" max="50" step="1" value="${tuneCt(x.tune)}" data-rktune="${at}" data-fine="1" title="fine: cents between semitones"><output>${tuneTxt(x.tune)}</output></label>
    <label title="shortens the tail with a natural fade">decay <input type="range" min="0" max="100" step="1" value="${decayVal(dec)}" data-rkdecay="${at}"><output>${dec?dec.toFixed(2)+' s':'natural'}</output></label>
    <label class="rvtype" title="choke group: pads in the same group cut each other off, like a real hi-hat (a closed hat silences a ringing open hat)">Choke<select data-rkchoke="${at}" aria-label="Choke group">${[[0,'no choke'],...[1,2,3].map(g=>[g,`group ${g}`])].map(([v,l])=>`<option value="${v}"${(x.choke||0)===v?' selected':''}>${l}</option>`).join('')}</select></label></div>
   <div class="mxrkctl">${takes}</div>
   <div class="mxrkctl"><button class="tbtn" data-rkcopy="${at}" title="copy this pad's steps (strengths, flams)">copy steps</button><button class="tbtn" data-rkpaste="${at}" ${MX.rkClip?'':'disabled'} title="this pad plays the copied steps">paste steps</button>
    <button class="tbtn" data-rkkit="${at}" title="find the rest of a kit that sounds like this pad (recorded alike): ▶ hear, ≈ more like this, ✕ the next one, ＋ add it, or take the first of each">build a kit around this</button></div></div>`}
 function rkFindHTML(id){const f=MX.rkFind;if(!f||f.id!==id)return'';const p=MX.slots[id],a=f.anchor&&p.pads.find(x=>x.sample===f.anchor);
  return `<div class="mxrkfind"><div class="mxrkctl"><b>${a?`A kit around ${esc(rkLab(a))}`:'Complete the kit'}</b><span style="flex:1"></span>${f.missing&&f.missing.length?`<button class="tbtn" data-rkfuse="${id}" title="the first suggestion of each kind listed: in place of the pad of that kind (its steps stay), or a new pad">take the first of each</button>`:''}<button class="tbtn" data-rkfclose="${id}">close</button></div>${SKP.drumFindHTML({find:f},id,'rkf')}</div>`}
 function rackHTML(id){const p=MX.slots[id];if(MX.rkOpen!==id||!isRk(p))return'';const n=p.n||1,q=(MX.rkQ||'').toLowerCase().trim(),in_=new Set(p.pads.map(x=>x.sample));
  const match=i=>q.split(/\s+/).every(w=>`${S[i][F_.artist]} ${S[i][F_.title]} ${S[i][F_.sub]} ${rkKind(S[i][F_.sub])} ${S[i][F_.kind]}`.toLowerCase().includes(w));
  const full=p.pads.length>=RK_MAX,found=q&&!full?rkHits().filter(i=>!in_.has(S[i][F_.path])&&match(i)).slice(0,14):[],loops=q?rkPoolNow().loops.filter(match).slice(0,4):[];
  return `<div class="mxtrimbox mxrkbox" data-rkbox="${id}"><div class="mxrkhead"><b>Drum rack</b><span class="sub">click a step: a hit · Shift-click: softer · Alt-click: a flam · scroll: its strength</span><span style="flex:1"></span>
    <label title="delays every other 16th: 0 is straight">swing <input type="range" min="0" max="0.6" step="0.05" value="${p.swing||0}" data-rkswing="${id}"><output>${Math.round((p.swing||0)*100)}%</output></label>
    <label title="loosens timing (up to ±12 ms) and strength (up to ±15%), the same every time round and in the export">humanize <input type="range" min="0" max="1" step="0.05" value="${p.human||0}" data-rkhuman="${id}"><output>${Math.round((p.human||0)*100)}%</output></label>
    <button class="tbtn" data-rkdouble="${id}" ${n>=4?'disabled':''} title="twice as long: the pattern comes round again (1, 2, 4 bars), ready to vary">×2</button>
    <label title="how much of the cycle plays: down, whole runs become rests; up, rests fill with a pad">density <input type="range" min="0" max="1" step="0.05" value="${skDens(p.density)}" data-rkdens="${id}" aria-label="Density"><output>${Math.round(skDens(p.density)*100)}%</output></label>
    <span class="trgroup skrun" title="a run: how many steps Generate stays on one pad, at least and at most"><span class="mxlab">run</span><input type="number" min="1" max="64" value="${skRun(p.run)[0]}" data-rkrun="${id}:0" aria-label="Shortest run, in steps">–<input type="number" min="1" max="64" value="${skRun(p.run)[1]}" data-rkrun="${id}:1" aria-label="Longest run, in steps"></span>
    <button class="tbtn" data-rkstarter="${id}" title="a new pattern: one pad a step, hopping between them round a home pad, in phrases over the cycle, ${Math.round(skDens(p.density)*100)}% of it playing">generate</button>
    <button class="tbtn${MX.rkFind&&MX.rkFind.id===id&&!MX.rkFind.anchor?' on':''}" data-rkfind="${id}" title="hits for the kinds this kit is missing, that sound like they were recorded with the pads you have">complete the kit</button>
    ${(MX.rkSk||[]).length?`<select data-rksk="${id}" title="copy a saved sketch's drum lane in: its pads, their pattern, swing, takes, flams and trims"><option value="">from a sketch…</option>${MX.rkSk.map((x,j)=>`<option value="${j}">${esc(x.name)}</option>`).join('')}</select>`:''}
    <button class="tbtn" data-rkclear="${id}" title="take every hit off; the pads stay">clear steps</button><button class="tbtn" data-rkedit="${id}">done</button></div>
   ${p.pads.map((x,j)=>{const on=new Set(x.steps),pe=MX.rkPe===`${id}:${j}`;return `<div class="mxrkrow" style="--kc:${rkCol(x.kind)}"><button class="tbtn" data-rkplay="${id}:${j}" title="hear this pad">▶</button>
     <input class="mxrklab" data-rklabel="${id}:${j}" value="${esc(x.label||'')}" placeholder="${esc(x.kind)}" maxlength="24" aria-label="Pad name" title="this pad's name: shown in the lane, and its name when exported (empty: its kind)">
     <button type="button" class="mxrkname${pe?' on':''}" data-rkpe="${id}:${j}" aria-expanded="${pe}" title="${esc(x.name)}${x._err?' · '+esc(x._err):''} · this pad's settings: trim, tune, decay, choke, takes, copy, a kit around it">${pe?'▾':'▸'} ${esc(x.name)}${x.tune||x.decay||x.end||x.choke?' ✎':''}${(x.takes||[]).length?` · ${x.takes.length+1} takes`:''}</button>
     <span class="mxrkdice"${rkAt().has(x.sample)?'':' style="visibility:hidden"'}><button class="tbtn trdie" data-rkswap="${id}:${j}" title="another ${esc(x.kind)} from the same song (or the one that sounds most like this kit when it has no more)">${TR.DIE}<small>song</small></button><button class="tbtn trdie" data-rkout="${id}:${j}" title="another ${esc(x.kind)} from any other song in your library">${TR.DIE}<small>other</small></button></span>
     <div class="mxrksteps" style="--n:${n*16}">${Array.from({length:n*16},(_,k)=>{const L=rkStepLook(x,k,on.has(k));return `<button class="mxst${L.cls}${k%16===0?' bar':k%4===0?' beat':''}" data-rkstep="${id}:${j}:${k}"${L.attrs} title="${rkTip(x,k,on.has(k))}"></button>`}).join('')}<i class="mxrkph" data-rkph="${id}"></i></div>
     <input type="range" min="-24" max="6" step="0.5" value="${x.db||0}" data-rkdb="${id}:${j}" aria-label="Pad volume" title="${dbv(x.db)}"><button class="tbtn${x.mute?' on':''}" data-rkmute="${id}:${j}" title="mute this pad">M</button><button class="tbtn" data-rkrm="${id}:${j}" title="take this pad out">×</button></div>${pe?rkPadHTML(id,p,x,j):''}`}).join('')}
   <div class="mxrkadd">${`<input id="rkq" data-rkq="${id}" placeholder="${full?`a rack holds ${RK_MAX} pads · a drum loop: slice it into pads, in place of these`:'+ pad: search your drum hits (kick, snare, hat, an artist, a song…) · a drum loop: slice it into pads'}" value="${esc(MX.rkQ||'')}">${found.map(i=>`<button class="tbtn" data-rkadd="${id}:${i}" title="${esc(rkName(i))}"><b>${esc(rkKind(S[i][F_.sub]))}</b> ${esc(rkName(i))}</button>`).join('')}${loops.map(i=>`<button class="tbtn" data-rkslice="${id}:${i}" title="cut ${esc(rkName(i))} at its hits: a pad a hit, each on its step (in place of these pads)"><b>loop</b> ${esc(rkName(i))} · slice into pads</button>`).join('')}${q&&!found.length&&!loops.length?'<span class="sub">nothing like that</span>':''}`}</div>${rkFindHTML(id)}${rkBeatsHTML(id,p)}</div>`}
 // the kit finder for a rack: around one pad (build a kit around this) or the whole kit (complete the kit)
 async function rkFind(id,keep,anchor){const p=MX.slots[id];if(!isRk(p))return;const prev=MX.rkFind&&MX.rkFind.id===id&&keep?MX.rkFind:{};
  const f=MX.rkFind={...prev,id,anchor:anchor!==undefined?anchor:prev.anchor||null,loading:true,missing:keep?prev.missing:null,off:keep?prev.off||{}:{},hidden:prev.hidden||new Set(),steer:prev.steer||{},all:!!prev.all};draw();
  try{const r=await api('api/drumkit',{paths:f.anchor?[f.anchor]:p.pads.map(x=>x.sample),steer:f.steer,everything:true});if(MX.rkFind!==f)return;
   const off={...f.off};r.missing.forEach(m=>{if(m.steered)off[m.kind]=0});Object.assign(f,{missing:r.missing,loading:false,off})}catch(e){if(MX.rkFind===f)MX.rkFind={id,error:"couldn't search: "+e.message}}draw()}
 // the finder's first suggestion of each kind it lists, into the rack: in place of the pad of that kind (its steps stay), else a new pad
 function rkFindUse(id){const p=MX.slots[id],f=MX.rkFind;if(!isRk(p)||!f||!f.missing)return;const at=rkAt(),n=p.n||1;let k=0;
  f.missing.filter(m=>f.all||!m.have).forEach(m=>{const vis=m.picks.filter(q=>!f.hidden.has(q.path)&&at.has(q.path)&&!p.pads.some(x=>x.sample===q.path)),o=Math.min(f.off[m.kind]||0,Math.max(0,vis.length-3)),q=vis[o];if(!q)return;const i=at.get(q.path);
   const x=p.pads.find(x=>x.kind===m.kind&&x.sample!==f.anchor);if(x){Object.assign(x,{sample:q.path,name:rkName(i),_buf:null,_new:1});['takes','pins','order','seed','start','end','_tk','_tkk'].forEach(z=>delete x[z]);k++}
   else if(p.pads.length<RK_MAX){p.pads.push(rkPad(i));k++}});
  rkSort(p.pads);MX.rkPe=null;hpush(id);rkChanged(id,true);toast(k?`${k} pad${k===1?'':'s'} from the kit finder`:'nothing new to take')}
 // slice into pads: a drum loop cut at its hits (api/slices), a pad a hit on the step where it falls (the drum lane's
 // sliceLoop); a full rack's pads are replaced
 async function rkSlice(id,i){const p=MX.slots[id],s=S[i];if(!isRk(p)||!s)return;
  let r;try{r=await api('api/slices?path='+encodeURIComponent(s[F_.path])+'&n=16')}catch(e){toast("couldn't slice it: "+e.message);return}
  const bpm=s[F_.bpm]||MX.bpm||120,st=60/bpm/4,bars=s[F_.bars]||Math.round(s[F_.dur]/(st*16))||1,n=bars>2?4:bars>1?2:1,pads=[];
  (r.slices||[]).forEach(([t0,t1],k)=>{const at=Math.round(t0/st);if(at>=16*n||pads.length>=RK_MAX)return;
   pads.push({sample:s[F_.path],name:rkName(i),kind:'perc',label:`slice ${k+1}`,steps:[at],vel:{},db:0,mute:false,start:+(+t0).toFixed(4),end:+(+t1).toFixed(4)})});
  if(!pads.length){toast('no hits found in that loop');return}
  if(MX.slots[id]!==p)return;Object.assign(p,{pads,n,artist:s[F_.artist]||'',title:s[F_.title]||'',_next:null});MX.rkQ='';MX.rkPe=null;hpush(id);rkChanged(id,true);
  toast(`${pads.length} slices, each on its step · move, retune or drop them`)}
 // Generate: static/stepgen.js (window.STEPGEN, the slicer's randomize), the pads its voices: one a step (a rest where
 // none), a home pad, a motif in phrases over the cycle, the sound changing more often than it stays, p.run steps a run,
 // p.density of the cycle playing (nested: moving it keeps the pattern). A drum pad leans to where its kind's starter
 // plays (its onsets: kicks on the downbeats, snares on the backbeat); a vocal chop or a slice, anywhere. A muted pad
 // is left out. p.rseed: the press's seed, kept with the rack. Without stepgen.js: each kind's starter pattern
 function rkPattern(p,seed){const G=window.STEPGEN,P=p.pads||[];if(!G||!P.length)return null;const n=p.n||1,cyc=16*n;
  return G.pattern({voices:P.length,steps:cyc,res:16,run:skRun(p.run),seed,ok:j=>!P[j].mute,
   onsets:P.map(x=>{if(!RK_KINDS.includes(x.kind)||x.kind==='perc')return null;const o=new Array(cyc).fill(false);rkStarter(x.kind,n).steps.forEach(s=>{if(s<cyc)o[s]=true});return o})})}
 // the rack as one line of steps: the first pad on each step (-1: a rest)
 function rkSeq(p){const cyc=16*(p.n||1),seq=new Array(cyc).fill(-1);(p.pads||[]).forEach((x,j)=>(x.steps||[]).forEach(s=>{if(s>=0&&s<cyc&&seq[s]<0)seq[s]=j}));return seq}
 // a line of steps onto the pads: each pad plays where the line has it (strengths, flams and pins kept on the steps it keeps);
 // a second pad's hit on a step (set by hand) stays
 function rkSetSeq(p,seq){const first=rkSeq(p);(p.pads||[]).forEach((x,j)=>{const keep=new Set((x.steps||[]).filter(s=>first[s]!==j));seq.forEach((v,s)=>{if(v===j)keep.add(s)});
  x.steps=[...keep].sort((u,v)=>u-v);const on=new Set(x.steps);if(x.vel)Object.keys(x.vel).forEach(k=>{if(!on.has(+k))delete x.vel[k]});if(x.flam){x.flam=x.flam.filter(s=>on.has(s));if(!x.flam.length)delete x.flam}
  if(x.pins)Object.keys(x.pins).forEach(k=>{if(!on.has(+k))delete x.pins[k]})})}
 function rkGenerate(id){const p=MX.slots[id];if(!p?.pads?.length)return;const seed=1+Math.floor(Math.random()*2147483646),pat=rkPattern(p,seed);
  if(!pat){const seen=new Set();p.pads.forEach(x=>{Object.assign(x,seen.has(x.kind)?{steps:[],vel:{}}:rkStarter(x.kind,p.n||1));delete x.flam;delete x.pins;seen.add(x.kind)});rkChanged(id);return}
  const seq=window.STEPGEN.nest(new Array(16*(p.n||1)).fill(-1),pat,skDens(p.density),j=>!p.pads[j].mute,p.pads.length);
  p.pads.forEach((x,j)=>{x.steps=seq.map((v,s)=>v===j?s:-1).filter(s=>s>=0);x.vel={};delete x.flam;delete x.pins});p.rseed=seed;rkChanged(id)}
 // the density moved: the line thinned or filled along the last Generate's pattern (none yet: kept for the next press)
 function rkDensity(id,v){const p=MX.slots[id];if(!isRk(p))return;p.density=skDens(v);const pat=p.rseed?rkPattern(p,p.rseed):null;
  if(pat)rkSetSeq(p,window.STEPGEN.nest(rkSeq(p),pat,p.density,j=>!p.pads[j].mute,p.pads.length));rkChanged(id)}
 // the open pads' sample pictures (the drum lane's padWave), drawn after the mixer is
 function rkWaves(){if(!MX.rkPe)return;const [id,j]=MX.rkPe.split(':'),x=MX.slots[id]?.pads?.[+j],c=document.querySelector(`canvas[data-rkpc="${MX.rkPe}"]`);if(x&&x._buf&&c)SKP.padWave(c,{buf:x._buf,start:x.start||0,end:x.end||null})}
 const rkAudition=async path=>{try{const b=await decode(url(path));AC.resume();const s=AC.createBufferSource();s.buffer=b;s.connect(AC.destination);s.start()}catch(e){}};
 L.addEventListener('click',async e=>{if(st.tab!=='M'||!e.target.closest)return;
  const t=e.target.closest('[data-rkedit],[data-rkstep],[data-rkplay],[data-rkswap],[data-rkout],[data-rkmute],[data-rkrm],[data-rkadd],[data-rkclear],[data-rktall],[data-rkpe],[data-rkdouble],[data-rkstarter],[data-rkfind],[data-rkfclose],[data-rkfuse],[data-rkslice],[data-rkkit],[data-rkcopy],[data-rkpaste],[data-rktakes],[data-rktkplay],[data-rktkmain],[data-rktkseed],[data-rkunpin],[data-rktkoff],[data-rkpstart],[data-rkpend],[data-rkfplay],[data-rkfsteer],[data-rkfno],[data-rkfmore],[data-rkfadd]');if(!t)return;
  const ds=t.dataset,at=v=>{const [id,j,k]=v.split(':');return {id,p:MX.slots[id],j:+j,k:+k,x:MX.slots[id]?.pads?.[+j],how:k}};
  if(ds.rkedit){MX.rkOpen=MX.rkOpen===ds.rkedit?null:ds.rkedit;MX.rkQ='';MX.rkPe=null;if(MX.rkOpen){rkSketches();rkBeatsLoad()}draw();return}
  if(ds.rktall){const p=MX.slots[ds.rktall];if(!p)return;p.tall=!p.tall||undefined;save();draw();return}
  if(ds.rkclear){const p=MX.slots[ds.rkclear];if(!isRk(p))return;p.pads.forEach(x=>{x.steps=[];x.vel={};delete x.flam;delete x.pins});rkChanged(ds.rkclear);return}
  if(ds.rkdouble){const p=MX.slots[ds.rkdouble];if(!isRk(p)||(p.n||1)>=4)return;rkSetLen(p,(p.n||1)*2);rkChanged(ds.rkdouble);return}
  if(ds.rkstarter){rkGenerate(ds.rkstarter);return}
  if(ds.rkfind){if(MX.rkFind&&MX.rkFind.id===ds.rkfind&&!MX.rkFind.anchor){MX.rkFind=null;draw();return}rkFind(ds.rkfind,false,null);return}
  if(ds.rkfclose){MX.rkFind=null;draw();return}
  if(ds.rkfuse){rkFindUse(ds.rkfuse);return}
  if(ds.rkfplay){rkAudition(ds.rkfplay);return}
  if(ds.rkfno){const [,,q]=ds.rkfno.split('|');MX.rkFind?.hidden.add(q);draw();return}
  if(ds.rkfmore){const [,kind,d]=ds.rkfmore.split('|'),f=MX.rkFind;if(f){f.off[kind]=Math.max(0,(f.off[kind]||0)+(+d));draw()}return}
  if(ds.rkfsteer){const [id,kind,q]=ds.rkfsteer.split('|'),f=MX.rkFind;if(!f)return;if(f.steer[kind]===q)delete f.steer[kind];else f.steer[kind]=q;rkFind(id,true);return}
  if(ds.rkfadd){const id=MX.rkFind?.id,p=MX.slots[id],i=+ds.rkfadd;if(!isRk(p)||!S[i])return;if(p.pads.length>=RK_MAX){toast(`a rack holds ${RK_MAX} pads`);return}if(p.pads.some(x=>x.sample===S[i][F_.path]))return;
   const kind=rkKind(S[i][F_.sub]);p.pads.push(rkPad(i));rkChanged(id,true);rkFind(id,true);return}
  if(ds.rkadd){const [id,i]=ds.rkadd.split(':'),p=MX.slots[id];if(!isRk(p)||p.pads.length>=RK_MAX||!S[+i])return;const kind=rkKind(S[+i][F_.sub]);
   p.pads.push(rkPad(+i));if(!p.artist&&!p.title){p.artist=S[+i][F_.artist]||'';p.title=S[+i][F_.title]||''}rkChanged(id,true);return}
  if(ds.rkslice){const [id,i]=ds.rkslice.split(':');rkSlice(id,+i);return}
  const a=at(ds.rkstep||ds.rkplay||ds.rkswap||ds.rkout||ds.rkmute||ds.rkrm||ds.rkpe||ds.rkkit||ds.rkcopy||ds.rkpaste||ds.rktakes||ds.rktkplay||ds.rktkmain||ds.rktkseed||ds.rkunpin||ds.rktkoff||ds.rkpstart||ds.rkpend);if(!a.x)return;const x=a.x;
  if(ds.rkstep){const s=a.k,on=x.steps.includes(s),nt=1+(x.takes||[]).length,add=()=>{if(!x.steps.includes(s))x.steps=[...x.steps,s].sort((u,v)=>u-v)};
   if((e.metaKey||e.ctrlKey)&&nt>1){x.pins=x.pins||{};const c=((x.pins[s]||0)+1)%(nt+1);if(c)x.pins[s]=c;else delete x.pins[s];add()}  // ⌘-click: pinned to the main take, the next, …, then free again
   else if(e.altKey){const f=new Set(x.flam||[]);if(on&&f.has(s))f.delete(s);else f.add(s);x.flam=[...f].sort((u,v)=>u-v);add()}  // ⌥: a flam (a soft grace hit 20 ms before)
   else if(e.shiftKey&&on){const v=(x.vel||{})[s]??1,nv=v>=0.9?0.6:v>=0.5?0.35:1;x.vel=x.vel||{};if(nv===1)delete x.vel[s];else x.vel[s]=nv}
   else if(on){x.steps=x.steps.filter(q=>q!==s);if(x.vel)delete x.vel[s];if(x.flam)x.flam=x.flam.filter(q=>q!==s);if(x.pins)delete x.pins[s]}else add();
   rkChanged(a.id);return}
  if(ds.rkplay){if(!x._buf)return;AC.resume();BLEND.out(MX,AC);if(!a.p._c){chain(a.id);apply(a.id)}osLive.add(rkHit(a.p,x,AC.currentTime+0.01,1,0));return}
  if(ds.rktkplay){if(!x._buf)return;AC.resume();BLEND.out(MX,AC);if(!a.p._c){chain(a.id);apply(a.id)}const src=rkHit(a.p,x,AC.currentTime+0.01,1,+a.how);if(src)osLive.add(src);return}
  if(ds.rkmute){x.mute=!x.mute;rkChanged(a.id);return}
  if(ds.rkrm){a.p.pads.splice(a.j,1);MX.rkPe=null;rkChanged(a.id);return}
  if(ds.rkpe){MX.rkPe=MX.rkPe===ds.rkpe?null:ds.rkpe;draw();return}
  if(ds.rkkit){MX.rkPe=null;rkFind(a.id,false,x.sample);return}
  if(ds.rkcopy){MX.rkClip={n:a.p.n||1,steps:x.steps.slice(),vel:{...(x.vel||{})},flam:(x.flam||[]).slice()};draw();toast(`${rkLab(x)}'s steps copied: paste them on any pad`);return}
  if(ds.rkpaste){const c=MX.rkClip,n=a.p.n||1;if(!c)return;const steps=[],vel={},flam=[];for(let r=0;r*c.n<n;r++)c.steps.forEach(q=>{const k=q+r*c.n*16;if(k>=n*16)return;steps.push(k);if(c.vel[q]!=null)vel[k]=c.vel[q];if(c.flam.includes(q))flam.push(k)});
   x.steps=steps.sort((u,v)=>u-v);x.vel=vel;if(flam.length)x.flam=flam;else delete x.flam;delete x.pins;rkChanged(a.id);return}
  if(ds.rktakes){t.disabled=true;let T=[];try{T=(await api('api/drums/takes?path='+encodeURIComponent(x.sample))).takes.map(q=>q.path).filter(q=>rkAt().has(q)&&q!==x.sample)}catch(err){}
   t.disabled=false;if(!T.length){toast('no other takes of this hit in its song');return}x.takes=T;rkChanged(a.id,true);toast(`${T.length+1} takes: its hits now go round them`);return}
  if(ds.rktkmain){const w=+a.how,nw=x.takes[w-1];if(!nw)return;x.takes[w-1]=x.sample;x.sample=nw;const i=rkAt().get(nw);if(i!=null)x.name=rkName(i);x._buf=null;x._tkk=null;x._new=1;delete x.start;delete x.end;
   if(x.pins)Object.keys(x.pins).forEach(q=>{const v=x.pins[q];x.pins[q]=v===1?w+1:v===w+1?1:v});rkChanged(a.id,true);toast(`take ${w+1} is now the pad's own`);return}
  if(ds.rktkseed){x.seed=1+Math.floor(Math.random()*99999);rkChanged(a.id);return}
  if(ds.rkunpin){delete x.pins;rkChanged(a.id);return}
  if(ds.rktkoff){['takes','pins','order','seed','_tk','_tkk'].forEach(z=>delete x[z]);rkChanged(a.id);return}
  if(ds.rkpstart){if(a.how==='hit'&&x._buf){const s0=SKP.padAttack(x._buf);if(s0>0.0005)x.start=+s0.toFixed(4);else delete x.start}else delete x.start;if(x.end&&x.end<=(x.start||0)+0.01)delete x.end;rkChanged(a.id);return}
  if(ds.rkpend){delete x.end;rkChanged(a.id);return}
  if(ds.rkswap||ds.rkout){const in_=new Set(a.p.pads.map(q=>q.sample)),all=rkHits().filter(i=>rkKind(S[i][F_.sub])===x.kind&&!in_.has(S[i][F_.path])),cur=rkAt().get(x.sample),tid=cur!=null?S[cur][F_.tid]:null;
   let c=ds.rkout?all.filter(i=>S[i][F_.tid]!==tid):all.filter(i=>S[i][F_.tid]===tid);  // (other: any hit of its kind from another song)
   if(ds.rkout&&!c.length){toast(`no ${x.kind} in other songs`);return}
   if(!c.length){const others=a.p.pads.filter(q=>q!==x).map(q=>q.sample);if(others.length){const sug=(await rkSuggest(others,[x.kind],8))[x.kind]||[];c=sug.filter(i=>!in_.has(S[i][F_.path])).slice(0,4)}}  // none left in its song: the ones that sound most like the rest of the kit
   if(!c.length)c=all;if(!c.length){toast(`no other ${x.kind} in the library`);return}
   if(!(MX.hist[a.id]||[]).length)hpush(a.id);  // (what was there before the first roll can be gone back to)
   const i=c[Math.floor(Math.random()*c.length)];x.sample=S[i][F_.path];x.name=rkName(i);x._buf=null;x._new=1;['takes','pins','order','seed','start','end','_tk','_tkk'].forEach(z=>delete x[z]);
   hpush(a.id);toast(`${rkLab(x)}: ${x.name}${S[i][F_.tid]===tid?' (same song)':''} · ↶ goes back`);rkChanged(a.id,true);return}});
 // scroll over a step: its strength, a tenth at a time (to nothing: the hit is off), as in the drum lane
 L.addEventListener('wheel',e=>{if(st.tab!=='M')return;const t=e.target.closest&&e.target.closest('[data-rkstep]');if(!t)return;e.preventDefault();
  if(e.altKey){const [id,j,k]=t.dataset.rkstep.split(':'),x=MX.slots[id]?.pads?.[+j];if(!x||!x.steps.includes(+k))return;const c=(x.cond||[])[+k]||{},w=Math.round(Math.max(0,Math.min(1,(c.w===undefined?1:c.w)+(e.deltaY<0?0.1:-0.1)))*10)/10;rkSetCond(id,[+j*1024+ +k],{w:w>=1?null:w});return}   // (⌥: its chance; the Variations)
  const [id,j,k]=t.dataset.rkstep.split(':'),x=MX.slots[id]?.pads?.[+j],s=+k;if(!x)return;const on=x.steps.includes(s),v=on?(x.vel||{})[s]??1:0,nv=Math.round(Math.max(0,Math.min(1,v+(e.deltaY<0?0.1:-0.1)))*10)/10;
  if(nv===v)return;x.vel=x.vel||{};if(nv<=0){x.steps=x.steps.filter(q=>q!==s);delete x.vel[s];if(x.flam)x.flam=x.flam.filter(q=>q!==s)}else{if(!on)x.steps=[...x.steps,s].sort((u,w)=>u-w);if(nv>=1)delete x.vel[s];else x.vel[s]=nv}rkChanged(id)},{passive:false});
 // drag the start / end lines of a pad's picture
 L.addEventListener('mousedown',e=>{const c=e.target.closest&&e.target.closest('canvas[data-rkpc]');if(!c||st.tab!=='M')return;const [id,j]=c.dataset.rkpc.split(':'),x=MX.slots[id]?.pads?.[+j];if(!x||!x._buf||!c._view)return;e.preventDefault();
  const B=x._buf,tAt=ev=>Math.max(0,Math.min(B.duration,(ev.clientX-c.getBoundingClientRect().left)/c.clientWidth*c._view)),t0=tAt(e),which=Math.abs(t0-(x.start||0))<=Math.abs(t0-(x.end||B.duration))?'start':'end';
  const move=ev=>{const t=tAt(ev);if(which==='start'){const s0=Math.min(t,(x.end||B.duration)-0.01);if(s0>0.0005)x.start=+s0.toFixed(4);else delete x.start}else{const e0=Math.max(t,(x.start||0)+0.01);if(e0<B.duration-0.0005)x.end=+e0.toFixed(4);else delete x.end}
   SKP.padWave(c,{buf:B,start:x.start||0,end:x.end||null})};
  move(e);const up=()=>{removeEventListener('mousemove',move);removeEventListener('mouseup',up);rkChanged(id)};addEventListener('mousemove',move);addEventListener('mouseup',up)});
 L.addEventListener('input',e=>{if(st.tab!=='M')return;const t=e.target,ds=t.dataset||{},o=t.parentNode&&t.parentNode.querySelector('output');
  if(ds.rkq!=null){MX.rkQ=t.value;draw();const q=$('rkq');if(q){q.focus();q.setSelectionRange(q.value.length,q.value.length)}return}  // (the list is drawn again: the box keeps the cursor)
  if(ds.rkdb){const [id,j]=ds.rkdb.split(':'),x=MX.slots[id]?.pads?.[+j];if(x){x.db=+t.value;t.title=dbv(x.db)}return}
  if(ds.rkswing){const p=MX.slots[ds.rkswing];if(p){p.swing=+t.value;if(o)o.textContent=Math.round(p.swing*100)+'%'}return}  // (heard as it is scheduled)
  if(ds.rkdens){if(o)o.textContent=Math.round(skDens(t.value)*100)+'%';return}  // (applied on release: rkDensity)
  if(ds.rkhuman){const p=MX.slots[ds.rkhuman];if(p){p.human=+t.value;if(p.human&&!p.seed)p.seed=1+Math.floor(Math.random()*99999);if(o)o.textContent=Math.round(p.human*100)+'%'}return}
  const pk=ds.rktune||ds.rkdecay;if(pk){const [id,j]=pk.split(':'),x=MX.slots[id]?.pads?.[+j];if(!x)return;
   if(ds.rktune){x.tune=tuneSet(t,x.tune);if(o)o.textContent=tuneTxt(x.tune)}else{x.decay=+decayS(+t.value).toFixed(3);if(o)o.textContent=x.decay?x.decay.toFixed(2)+' s':'natural'}}});
 L.addEventListener('change',e=>{if(st.tab!=='M')return;const t=e.target,ds=t.dataset||{};
  if(ds.rkdb||ds.rktune||ds.rkdecay){rkChanged((ds.rkdb||ds.rktune||ds.rkdecay).split(':')[0]);return}
  if(ds.rkswing||ds.rkhuman){rkChanged(ds.rkswing||ds.rkhuman);return}
  if(ds.rkdens){rkDensity(ds.rkdens,t.value);return}
  if(ds.rkrun){const [id,i]=ds.rkrun.split(':'),p=MX.slots[id];if(!isRk(p))return;const r=skRun(p.run),v=Math.max(1,Math.min(64,Math.round(+t.value)||1));r[+i]=v;if(+i===1&&v<r[0])r[0]=v;if(+i===0&&v>r[1])r[1]=v;p.run=skRun(r);rkChanged(id);return}
  if(ds.rklabel||ds.rkkind||ds.rkchoke||ds.rkord){const k=ds.rklabel||ds.rkkind||ds.rkchoke||ds.rkord,[id,j]=k.split(':'),x=MX.slots[id]?.pads?.[+j];if(!x)return;
   if(ds.rklabel){const v=t.value.trim().slice(0,24);if(v&&v!==x.kind)x.label=v;else delete x.label}
   else if(ds.rkkind)x.kind=RK_KINDS.includes(t.value)?t.value:'perc';
   else if(ds.rkchoke){if(+t.value)x.choke=+t.value;else delete x.choke}
   else if(t.value==='shuffle'){x.order='shuffle';if(!x.seed)x.seed=1+Math.floor(Math.random()*99999)}else delete x.order;
   rkChanged(id);return}
  if(ds.rkfall!=null){if(MX.rkFind){MX.rkFind.all=t.checked;draw()}return}
  if(ds.rkevery){const p=MX.slots[ds.rkevery];if(p){p.every=+t.value;p._next=null;rkChanged(ds.rkevery)}return}
  if(ds.rklen){const p=MX.slots[ds.rklen];if(!isRk(p))return;rkSetLen(p,+t.value);rkChanged(ds.rklen);return}
  if(ds.rksk){const p=MX.slots[ds.rksk],sk=(MX.rkSk||[])[+t.value];if(!p||!sk)return;const l=sk.lane,n=[1,2,4].includes(l.bars)?l.bars:1,at=rkAt();
   p.pads=l.pads.slice(0,RK_MAX).map(d=>{const i=at.get(d.path)??S.findIndex(s=>s[F_.path]===d.path),steps=[],vel={},flam=[],pins={};
    (d.steps||[]).slice(0,16*n).forEach((v,k)=>{if(v>0){steps.push(k);if(v<0.9)vel[k]=+v;if(d.flams&&d.flams[k])flam.push(k);if(d.pins&&d.pins[k])pins[k]=d.pins[k]}});
    const x={sample:d.path,name:i>=0?rkName(i):(d.label||d.path.split('/').pop()),kind:i>=0?rkKind(S[i][F_.sub]):'perc',steps,vel,db:d.db||0,mute:!!d.mute};
    rkSet(x,'label',d.label);rkSet(x,'flam',flam);rkSet(x,'tune',d.tune);if(d.start>0.0005)x.start=+(+d.start).toFixed(4);rkSet(x,'end',d.end);rkSet(x,'decay',d.decay);rkSet(x,'choke',d.choke);
    if((d.takes||[]).length){x.takes=d.takes.slice();rkSet(x,'pins',pins);if(d.order==='shuffle'){x.order='shuffle';x.seed=d.seed||1}}return x});
   p.swing=l.swing||0;p.human=l.human||0;if(p.human&&!p.seed)p.seed=1+Math.floor(Math.random()*99999);
   p.n=n;p.artist='sketch';p.title=sk.name;p._next=null;MX.rkPe=null;hpush(ds.rksk);rkChanged(ds.rksk,true);toast(`the drum lane of “${sk.name}” is in the rack`)}});
 return {rkSet,rkStarter,rkComplete,rackRoll,syncRack,rkPasses,rkCondOf,rkPlan,rackTick,rkChanged,rackMore,rackRow,
  rkBeatsLoad,rkRefocus,rkSlice,rkWaves};
};
