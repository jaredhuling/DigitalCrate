"""Every kind of Mashup track, its fields set away from their defaults, kept as it was through each path that writes a
track out and reads it back: a reload, a named save opened again, undo and redo, a snapshot recalled, "save as
default", and its signatures. A safety net for moving the hand-written field lists into one table per kind: a field
dropped from any path fails here by name.

    pytest --ui tests/test_kind_roundtrip.py
"""
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request

import pytest

from conftest import add_track
from test_vocal_chopper import SETUP as VC_SETUP, _chopper

pytestmark = pytest.mark.ui

# a few library samples beside the songs: one-shots (drum hits and a short vocal) and pads, written as files and rows
SAMPLES = r'''
import json, numpy as np, soundfile as sf
from digitalcrate import config as C
from digitalcrate.db import connect
con = connect()
sr = 48000
def put(sid, rel, cat, sub, kind, secs, hz):
    t = np.arange(int(secs * sr)) / sr
    y = (0.2 * np.sin(2 * np.pi * hz * t) * np.exp(-t * (3 if secs > 1 else 12))).astype(np.float32)
    (C.LIB_ROOT / rel).parent.mkdir(parents=True, exist_ok=True)
    sf.write(C.LIB_ROOT / rel, np.stack([y, y], axis=1), sr)
    con.execute("""INSERT INTO samples (id, track_id, source, rendered_from, category, subtype, kind, start, dur, bpm,
        key, scale, camelot, key_strength, key_from, chroma, centroid, flatness, pratio, quality, instrument, path, env)
        VALUES (?,1,'mix','mix',?,?,?,1.0,?,0,'C','major','8B',0.5,'chroma',?,2000,0.2,0.5,0.8,'',?,?)""",
        (sid, cat, sub, kind, secs, json.dumps([1, 0, 0, 0, 0.5, 0, 0, 0.6, 0, 0, 0, 0]), rel, json.dumps([50] * 64)))
for i, (sub, hz) in enumerate((("Kick", 60), ("Snare", 200), ("Hat Closed", 3000), ("Rim & Clap", 900))):
    put(f"rthit{i}", f"Percussion/{sub}/hit{i}.wav", "Percussion", sub, "oneshot", 0.5, hz)
for i, hz in enumerate((440, 392, 523, 330)):
    put(f"rtvox{i}", f"Vocals/Phrase/vox{i}.wav", "Vocals", "Phrase", "oneshot", 1.0, hz)
for i, hz in enumerate((262, 330)):
    put(f"rtpad{i}", f"Pads & Atmospheres/Pad/pad{i}.wav", "Pads & Atmospheres", "Pad", "loop", 4.0, hz)
con.commit()
print("SAMPLES OK")
'''


@pytest.fixture(scope="module")
def rt_site(tmp_path_factory):
    """A server on a throwaway library: the Vocal Chopper tests' four songs (drums, bass and a sung vocal, C, 120 bpm)
    and a few library samples for one-shots, pads and a drum rack."""
    root = tmp_path_factory.mktemp("kindrt")
    (root / "music").mkdir()
    (root / "config.toml").write_text(f'music = "{root / "music"}"\nlibrary = "{root / "lib"}"\n')
    env = dict(os.environ, DIGITALCRATE_CONFIG=str(root / "config.toml"), DIGITALCRATE_LIBRARY=str(root / "lib"),
               DIGITALCRATE_MUSIC=str(root / "music"), DIGITALCRATE_NO_SCOUT="1", DIGITALCRATE_NO_DIALOG="1",
               DIGITALCRATE_NO_SLOT="1")
    subprocess.run([sys.executable, "-c", VC_SETUP], env=env, check=True, capture_output=True, text=True)
    r = subprocess.run([sys.executable, "-c", SAMPLES], env=env, capture_output=True, text=True)
    assert "SAMPLES OK" in r.stdout, r.stderr[-3000:]
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    log = (root / "server.log").open("w")
    server = subprocess.Popen([sys.executable, "-m", "digitalcrate", "serve", "--port", str(port), "--no-browser"],
                              env=env, stdout=log, stderr=subprocess.STDOUT)
    base = f"http://127.0.0.1:{port}/"
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(base + "api/ping", timeout=1).close()
                break
            except OSError:
                time.sleep(.1)
        else:
            pytest.fail((root / "server.log").read_text())
        yield dict(base=base, lib=root / "lib", log=root / "server.log")
    finally:
        server.terminate()
        server.wait(timeout=10)
        log.close()


@pytest.fixture(scope="module")
def rt_browser():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        yield b
        b.close()


# ---------------------------------------------------------------- building each kind

# every slot's mix settings away from their defaults (a stem track's, a one-shot's and an instrument's alike)
MIX = r"""(p)=>{const B=window.BLEND,b=B.eq8(p);b[2]={...b[2],gain:4,hz:600};
  Object.assign(p,{db:-5.5,lock:true,eq:[2,-1,3],dly:0.3,dt:'3/16',fb:0.5,eqOn:false,dlyOn:false,rev:0.25,revOn:false,harm:0.4,
   eq8:b,fxOrder:['rev','eq','dly','harm','spatial','duck'],rvb:{type:'room',decay:2.5,pre:20,hc:6000},tenv:60})}"""

# (each sync raced with 30 s: a sync that never ends must fail the test that waits on it, not hang the run)
SETTLE = """async()=>{const w=p=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error('a sync did not end')),30000))]);
  await w(CRATE.mxSync());await new Promise(r=>setTimeout(r,300));await w(CRATE.mxSync())}"""


def settle(page):
    """Waits for the mixer to finish what it is fetching and rendering (each part's audio, a chopper's material)."""
    page.wait_for_function("CRATE.MX.order.every(id=>{const p=CRATE.MX.slots[id];return !p||(!p._loading&&!p._vload&&!p._cleaning)})", timeout=90000)
    page.evaluate(SETTLE)
    page.wait_for_function("CRATE.MX.order.every(id=>{const p=CRATE.MX.slots[id];return !p||(!p._loading&&!p._vload&&!p._cleaning)})", timeout=90000)


def added(page, kind):
    """A track of this kind added with the ＋ as a hand does, dealt and settled. -> its id"""
    before = page.evaluate("Object.keys(CRATE.MX.slots).filter(k=>CRATE.MX.slots[k])")
    add_track(page, kind)
    page.wait_for_function(f"Object.keys(CRATE.MX.slots).some(k=>CRATE.MX.slots[k]&&!{json.dumps(before)}.includes(k))", timeout=60000)
    sid = page.evaluate(f"Object.keys(CRATE.MX.slots).find(k=>CRATE.MX.slots[k]&&!{json.dumps(before)}.includes(k))")
    settle(page)
    return sid


def saved_mix(page):
    """The whole mix as save() writes it (and keeps in this browser), without saving it again."""
    return page.evaluate("JSON.parse(localStorage.getItem('dcStems'))")


def apply_js(page, sid, js):
    """js (a function of the slot's part and its id) run on the track, then saved and synced as an edit is."""
    page.evaluate(f"async()=>{{const id={json.dumps(sid)},p=CRATE.MX.slots[id];({js})(p,id);CRATE.mxSave()}}")
    settle(page)


# what each kind sets on its track, on top of MIX (a function of the part p and its id)
STEM_PLAIN = MIX + """;(p)=>{Object.assign(p,{n:2,k:2,off:0.25,ct:30,fadein:0.5,fadeout:1,half:0.5,back:true,hk:undefined,
  wob:{on:true,len:2,amt:40},alignOff:true})}"""

STEM_SPLICED = MIX + """;(p)=>{Object.assign(p,{n:3,cut:[[0,1],[4,1,1,2,2],[null,1]],xf:80,speed:2,ct:-20,cond:2,
  pr:[[0,8,3],[16,24,-2]],tune:{amt:0.6,spd:40}})}"""

ONESHOT = MIX + """;(p)=>{Object.assign(p,{n:2,steps:[0,6,10,20],every:2,trim:[0.05,0.7],warp:1,fin:15,fout:120,
  gate:{6:0.5,10:0.25},hold:true,pr:[[0,8,2]]})}"""

PAD = MIX + """;(p)=>{Object.assign(p,{n:2,steps:[0,16],every:1,trim:[0.1,0.9],fin:200,fout:600,hold:false})}"""

RACK = MIX + """;(p)=>{const T=window.SLICETUNE,hit=i=>`Percussion/${['Kick','Snare','Hat Closed','Rim & Clap'][i]}/hit${i}.wav`;
  Object.assign(p,{n:2,every:2,swing:30,human:20,seed:7,tall:true,wide:true,fill:4,vary:25,drift:10,pseed:9,run:[2,5],density:0.6,rseed:12345,
   pads:[{sample:hit(0),name:'kick a',kind:'kick',steps:[0,8,16,24],vel:{8:0.6},db:-1,mute:false,label:'K',flam:[8],tune:-2,
          start:0.01,end:0.4,decay:0.5,choke:1,cond:Object.assign(new Array(32).fill(null),{8:{w:0.5},16:{ab:[1,2]}})},
         {sample:hit(1),name:'snare a',kind:'snare',steps:[4,12,20,28],db:-3,mute:true,takes:[hit(1),hit(3)],pins:{4:1},order:'shuffle',seed:3},
         {sample:hit(2),name:'hat a',kind:'hat',steps:[2,6,10,14],choke:1}]})}"""

def melody(n):
    return "[" + ",".join("{n:%d,g:0.5}" % (i % 5) if i % 4 == 0 else ("{n:7,w:0.5,alts:[{n:9}]}" if i % 8 == 2 else "null")
                          for i in range(n)) + "]"

SLICER = MIX + """;(p)=>{const cyc=16;Object.assign(p,{run:[2,4],density:0.6,fill:4,vary:30,drift:10,pseed:5,plen:2,formant:'move',accAmt:70,
  acc:Array.from({length:cyc},(_,s)=>s%4?0:1),seq:Array.from({length:cyc},(_,s)=>s%3===2?-1:s%p.loops.length),
  cond:Object.assign(new Array(cyc).fill(null),{0:{w:0.5},4:{ab:[1,2],fx:'stutter',fxn:3},8:{fx:'reverse',fw:0.5}}),
  acond:{fx:[{fx:'repeat',fw:0.4,ab:[1,3]}]},pitch:""" + melody(32) + """});
  p.loops.forEach((l,i)=>{l.semis=i-1;if(i===0)l.order=Array.from({length:cyc},(_,s)=>cyc-1-s)})}"""

CHOPPER = MIX + """;(p)=>{const C=p.chops.length,cyc=(p.n||1)*(p.res||16);Object.assign(p,{trans:3,tune:{amt:0.6,spd:40},formant:'keep',
  vnew:'1/16',accAmt:65,acond:{fx:[{fx:'reverse',fw:0.6,ab:[1,2]}]},acc:Array.from({length:cyc},(_,s)=>s%4?0:1),handChops:true,clean:false,
  coff:Array.from({length:C},(_,j)=>j%3-1),ccond:Array.from({length:C},(_,j)=>j===1?{fx:'reverse',fw:0.5}:null),
  nst:Array.from({length:cyc},(_,s)=>p.seq[s]>=0&&s%2===0?1:0),fill:2,vary:-20,drift:15,pseed:4,
  wauto:Array.from({length:cyc},(_,s)=>s%8===0?2:null),pitch:""" + melody(16) + """})}"""

BUS = """(p)=>{const M=CRATE.MX;M.fx=false;window.BLEND.setReverb(M,'hall',3.2);M.mast.on=false;M.glue.on=false;M.groove='';M.autoHold=4;
  M.duck={bass:{on:false,db:6},other:{db:5,ddb:4}};M.names={bass:'low end'};
  M.breath={v:2,on:true,seed:9,depth:0.8,rate:0.05,density:0.6,tracks:{bass:{hall:0.2,amount:0.4,speed:3}}}}"""


def chained(js):
    """MIX and a kind's own setter, both run on the part (written as two functions joined by ;)."""
    a, b = js.split(";(p)=>", 1) if ";(p)=>" in js else (js, None)
    return a if b is None else f"(p,id)=>{{({a})(p,id);((p)=>{b})(p,id)}}"


# Round trips that lose a field today, each an expected failure (strict, so the test says so when it is fixed): none
# now. (Phase 0 found three, fixed in phase 1 by the kind table, TK in studio.js: undo left eq8, fxOrder, speed and a
# rack's run and density behind and took a slicer's layers as settings; "Save as default" kept the track's audio and
# what names its sample; a mix with a Vocal Chopper opened as unsaved, its dirty check counting the derived ctgt.)
KNOWN = {}


def known(request, built, what):
    """Marks this test an expected failure when the kind's round trip is one that loses a field today."""
    why = KNOWN.get((what, built["kind"]))
    if why:
        request.applymarker(pytest.mark.xfail(strict=True, reason=why))


# ---------------------------------------------------------------- the kinds, built once each

def _stem(role, setter):
    def build(page):
        return added(page, role), setter
    return build


def _rack(page):
    return added(page, "rack"), RACK


def _chop(page):
    sid = _chopper(page)
    settle(page)
    return sid, CHOPPER


def _bus(page):
    return None, BUS


KINDS = {
    "stem_loop": _stem("bass", STEM_PLAIN),
    "spliced_stem_loop": _stem("vocals", STEM_SPLICED),
    "one_shot": _stem("oneshot", ONESHOT),
    "pad": _stem("pad", PAD),
    "drum_rack": _rack,
    "step_slicer": _stem("skip", SLICER),
    "vocal_chopper": _chop,
    "mix_bus": _bus,
}
ADD = {"stem_loop": "bass", "spliced_stem_loop": "vocals", "one_shot": "oneshot", "pad": "pad", "drum_rack": "rack",
       "step_slicer": "skip", "vocal_chopper": "vchop"}

# what is not the mix bus in a saved mix: the tracks, their numbers, the snapshots, and the name it was saved under
NOT_BUS = {"slots", "order", "roles", "num", "numNext", "snaps", "trans", "sel", "loose", "name", "savedSig", "snapsOf"}

# Fields left out of every comparison, and why: none so far. (imp, a deal's record id, and align, measured from the
# audio, would be candidates: undo already ignores them; they have come back the same in every run.)
TRANSIENT = set()


def form(mix, sid):
    """What is compared: the track's slot as save() writes it, or the mix bus's fields when sid is None."""
    if sid is None:
        return {k: v for k, v in mix.items() if k not in NOT_BUS}
    return {k: v for k, v in (mix["slots"].get(sid) or {}).items() if k not in TRANSIENT}


def differ(a, b):
    """The fields that are not the same in a and b, each with both values (a short text for an assert message)."""
    keys = sorted(set(a) | set(b))
    bad = [k for k in keys if json.dumps(a.get(k), sort_keys=True) != json.dumps(b.get(k), sort_keys=True)]
    return "; ".join(f"{k}: {json.dumps(a.get(k))[:160]} -> {json.dumps(b.get(k))[:160]}" for k in bad)


def assert_same(before, after, path):
    d = differ(before, after)
    assert not d, f"{path} changed: {d}"


def load(page, mix):
    """The mixer as a saved mix in this browser, opened by a reload (as the page keeps the working mix)."""
    page.evaluate("m=>localStorage.setItem('dcStems',JSON.stringify(m))", mix)
    page.reload()
    page.wait_for_selector("#mxadd")
    page.wait_for_function("!!window.CRATE&&!!CRATE.MX&&!!CRATE.mxSync")
    settle(page)


@pytest.fixture(scope="module", params=list(KINDS))
def kind_page(request, rt_site, rt_browser):
    """One page per kind: a track of that kind dealt (base: as dealt), then set away from its defaults (mix: the
    whole saved mix, then)."""
    ctx = rt_browser.new_context(viewport={"width": 1440, "height": 1100})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(rt_site["base"])
    page.click("#tabM")
    page.wait_for_selector("#mxadd")
    page.evaluate("CRATE.MX.key='C';CRATE.MX.bpm=120")
    page.evaluate("CRATE.vcStart({vbars:999})")
    kind = request.param
    sid, setter = KINDS[kind](page)
    settle(page)
    base = saved_mix(page)
    if sid is None:
        page.evaluate(f"async()=>{{({BUS})(null);CRATE.mxSave()}}")
        settle(page)
    else:
        apply_js(page, sid, chained(setter))
    mix = saved_mix(page)
    assert not errors, errors
    yield dict(page=page, kind=kind, sid=sid, setter=setter, base=base, mix=mix, errors=errors)
    ctx.close()


@pytest.fixture
def built(kind_page):
    """The kind's page for one test, which fails on any error the page throws while it runs."""
    kind_page["errors"].clear()
    yield kind_page
    assert not kind_page["errors"], kind_page["errors"]


def fresh(b):
    """The kind's page back at its built mix (a reload of it), and the track's form there."""
    page = b["page"]
    load(page, b["mix"])
    return page, form(saved_mix(page), b["sid"])


# what each kind's setter must have left set: proof the track is far from its defaults before it travels
SET = {
    "stem_loop": ["db", "lock", "eq", "eq8", "fxOrder", "rvb", "tenv", "wob", "back", "fadein", "fadeout", "half", "alignOff", "k", "off", "ct"],
    "spliced_stem_loop": ["cut", "xf", "speed", "pr", "tune", "cond", "ct"],
    "one_shot": ["steps", "every", "trim", "warp", "gate", "hold", "pr", "fin", "fout"],
    "pad": ["steps", "trim", "fin", "fout"],
    "drum_rack": ["pads", "swing", "human", "seed", "tall", "wide", "fill", "vary", "drift", "pseed", "run", "density", "rseed", "every"],
    "step_slicer": ["cond", "acond", "pitch", "pseed", "formant", "plen", "fill", "vary", "drift", "acc", "accAmt", "run", "density"],
    "vocal_chopper": ["chops", "vsig", "vbars", "ctgt", "trans", "tune", "formant", "vnew", "coff", "ccond", "acond", "nst", "wauto",
                      "clean", "handChops", "pitch", "acc", "accAmt"],
    "mix_bus": ["fx", "reverb", "master", "glue", "duck", "names", "breath", "autoHold"],
}


def test_the_track_is_built_with_its_fields_set(built):
    f = form(built["mix"], built["sid"])
    missing = [k for k in SET[built["kind"]] if f.get(k) in (None, [], {})]
    assert not missing, missing


# the kind each built track is (CRATE.kindOf: a role, or vchop), and the mix bus's fields
KIND_OF = {"stem_loop": "bass", "spliced_stem_loop": "vocals", "one_shot": "oneshot", "pad": "pad", "drum_rack": "rack",
           "step_slicer": "skip", "vocal_chopper": "vchop"}

UNDECLARED = """(id)=>{const C=CRATE,T=C.TK,M=C.MX,saved=JSON.parse(localStorage.getItem('dcStems')),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if(id==null)return Object.keys(saved).filter(k=>!(k in T.bus)).map(k=>'the mix bus saves '+k);
  const t=T[C.kindOf(id)]||T.stem,kinds=Object.values(T).filter(x=>x!==T.bus),bad=[];
  // (save() writes some fields for every slot at their unset value, a stem's k on a rack: declared on another kind, at its default)
  const ok=(k,v)=>k in t||kinds.some(x=>x[k]&&'def' in x[k]&&same(x[k].def,v));
  for(const [k,v] of Object.entries(saved.slots[id]||{}))if(!ok(k,v))bad.push('save() writes '+k);
  for(const [k,v] of Object.entries(C.MX.slots[id]||{}))if(k[0]!=='_'&&v!==undefined&&!ok(k,v))bad.push('the part holds '+k);
  return bad}"""


def test_every_field_a_track_saves_or_holds_is_declared_for_its_kind(built):
    """The kind table (TK, studio.js) names every field save() writes for a track of this kind, and every field its part
    holds while it plays (bar those starting with _, which are never saved): a new field has to be declared there, with
    what it is, before save, undo, the dirty check and "Save as default" can treat it right."""
    page, sid = built["page"], built["sid"]
    bad = page.evaluate(UNDECLARED, sid)                         # (the part as the page has it: first, as dealt)
    assert not bad, ", ".join(bad)
    load(page, built["mix"])
    if sid is not None:
        assert page.evaluate("id=>[CRATE.kindOf(id),CRATE.kindOf(JSON.parse(localStorage.getItem('dcStems')).slots[id])]", sid) \
            == [KIND_OF[built["kind"]]] * 2
    bad = page.evaluate(UNDECLARED, sid)
    assert not bad, ", ".join(bad)


def test_the_track_comes_back_the_same_after_a_reload(built):
    page, before = fresh(built)
    assert_same(form(built["mix"], built["sid"]), before, "the first reload")
    page.reload()
    page.wait_for_selector("#mxadd")
    page.wait_for_function("!!window.CRATE&&!!CRATE.mxSync")
    settle(page)
    assert_same(before, form(saved_mix(page), built["sid"]), "a reload")


SIGS = """(id)=>{const B=window.BLEND,M=CRATE.MX,p=id==null?null:M.slots[id],o={mix:CRATE.mxSig(),snap:B.snapSig(B.snapNow())};
  if(p){o.part=B.partSig(p);o.render=p.pads?B.rackSig(p):p.loops?(CRATE.skIsVC(p)?(p._vm&&p._vm.key)||null:B.skipSig(p)):p._key||null;
   if(p.loops||p.pads)o.vary=JSON.stringify(CRATE.skVarSig(p))}return o}"""


def sigs(page, sid):
    return page.evaluate(SIGS, sid)


def test_the_tracks_signatures_are_the_same_after_a_reload(built):
    """The mix's dirty check (sig), the snapshot's changed check (snapSig, partSig), the track's render key (a stem's or
    one-shot's audio key, the rack's and slicer's signatures, the chopper's material key) and its Variations signature."""
    page, _ = fresh(built)
    a = sigs(page, built["sid"])
    page.reload()
    page.wait_for_selector("#mxadd")
    page.wait_for_function("!!window.CRATE&&!!CRATE.mxSync")
    settle(page)
    b = sigs(page, built["sid"])
    assert a == b
    assert all(v for k, v in a.items() if k != "vary"), a      # (each one there: a key never made would match itself)


def _saved_toast(page, text):
    page.wait_for_function("t=>{const e=document.getElementById('toast');return !!e&&!e.hidden&&e.textContent.includes(t)}", arg=text, timeout=20000)


def _save_and_revert(page, name):
    """The mix saved under name on the server, then changed, then "Revert to saved": the saved copy opened again."""
    from test_ui import _menu
    page.evaluate("n=>{CRATE.MX.name=n}", name)
    _menu(page, "mxsave")
    _saved_toast(page, f"saved “{name}”")
    page.wait_for_function("!document.querySelector('#mxsave').classList.contains('dirty')", timeout=10000)
    page.evaluate("async()=>{const M=CRATE.MX;M.autoHold=16;for(const id of M.order)if(M.slots[id])M.slots[id].db=-9;CRATE.mxSave()}")
    settle(page)
    page.wait_for_function("document.querySelector('#mxsave').classList.contains('dirty')", timeout=10000)
    _menu(page, "mxrevert")
    _saved_toast(page, "as saved")
    settle(page)


def test_the_track_comes_back_the_same_from_a_named_save(built):
    """Saved under a name on the server, changed, then "Revert to saved" opens the saved copy again: the same track and
    the same signatures."""
    page, before = fresh(built)
    a = sigs(page, built["sid"])
    _save_and_revert(page, "Round trip " + built["kind"].replace("_", " "))
    assert_same(before, form(saved_mix(page), built["sid"]), "a named save opened again")
    assert sigs(page, built["sid"]) == a


def test_a_mix_opened_from_a_named_save_shows_as_saved(built, request):
    """Once the saved copy is open and has loaded, the mix has no unsaved changes (its dirty check, sig(), is the one
    taken as it opened)."""
    known(request, built, "opened_dirty")
    page, _ = fresh(built)
    _save_and_revert(page, "Opened clean " + built["kind"].replace("_", " "))
    page.wait_for_timeout(500)
    assert page.evaluate("CRATE.MX.savedSig===CRATE.mxSig()")


def test_a_mix_kept_by_an_older_page_still_shows_as_saved(built):
    """The working mix as an older page kept it, its savedSig taken with what is worked out from the material (a
    chopper's ctgt, out of the dirty check now): reloaded, it shows as saved once the material is in, and an edit after
    still shows as unsaved."""
    if built["kind"] != "vocal_chopper":
        pytest.skip("only a chopper has a derived field in the dirty check")
    page, _ = fresh(built)
    assert page.evaluate("CRATE.mxSig(5,false,true)!==CRATE.mxSig()"), "the chopper has no ctgt: nothing to tell apart"
    page.evaluate("()=>{CRATE.MX.savedSig=CRATE.mxSig(5,false,true);CRATE.mxSave()}")
    page.reload()
    page.wait_for_selector("#mxadd")
    page.wait_for_function("!!window.CRATE&&!!CRATE.mxSync")
    settle(page)
    page.wait_for_function("!document.querySelector('#mxsave').classList.contains('dirty')", timeout=10000)
    assert page.evaluate("CRATE.MX.savedSig===CRATE.mxSig()")
    page.evaluate(f"async()=>{{CRATE.MX.slots[{json.dumps(built['sid'])}].db=-9;CRATE.mxSave()}}")
    settle(page)
    page.wait_for_function("document.querySelector('#mxsave').classList.contains('dirty')", timeout=10000)


def test_undo_takes_the_track_back_to_as_dealt_and_redo_brings_every_field_back(built, request):
    """From the track as dealt, every field set in one step; ⌘Z takes all of them off again (the fields save() leaves
    out when unset are the ones UNDO_OPT has to delete), ⌘⇧Z puts them all back."""
    known(request, built, "undo")
    page = built["page"]
    sid = built["sid"]
    load(page, built["base"])
    page.wait_for_timeout(700)                                         # (a step of its own: not joined to the load)
    base = form(saved_mix(page), sid)
    if sid is None:
        page.evaluate(f"async()=>{{({BUS})(null);CRATE.mxSave()}}")
        settle(page)
    else:
        apply_js(page, sid, chained(built["setter"]))
    page.wait_for_timeout(700)
    done = form(saved_mix(page), sid)
    assert differ(base, done)
    page.evaluate("CRATE.mxUndo(-1)")
    _saved_toast(page, "undone")
    settle(page)
    assert_same(base, form(saved_mix(page), sid), "undo")
    page.evaluate("CRATE.mxUndo(1)")
    _saved_toast(page, "redone")
    settle(page)
    assert_same(done, form(saved_mix(page), sid), "redo")


# The track as save() writes it, as its history keeps it (snap, for ↶ ↷) and as Layers keeps it (lyPart), frozen here
# as the page wrote each before the three shared their field lists: the page's own must come out the same, field for
# field and in the same order (a saved mix's text, an undo step's, a layer's). The page's code as it was, run on its helpers.
FROZEN = r"""(ids)=>{const C=CRATE,BLEND=window.BLEND,role=id=>C.MX.roles[id]||id,{rackPads,skipLoops,skFrom,skRun,skDens,skMelody,skVarOut}=C;
  const refSave=(s,p)=>({stem:role(s),track:p.track,bar0:p.bar0,n:p.n,k:p.k||1,cut:p.cut&&p.cut.length?p.cut.map(c=>c.slice()):undefined,xf:p.cut&&p.cut.length&&p.xf||undefined,off:p.off||0,ct:p.ct||0,bars:p.bars,why:p.why,artist:p.artist,title:p.title,bounce:p.bounce||undefined,pads:rackPads(p),loops:skipLoops(p),from:p.loops?skFrom(p.from):undefined,seq:p.loops?(p.seq||[]).slice():undefined,res:p.loops?p.res||16:undefined,run:p.loops||p.pads&&p.run?skRun(p.run):undefined,density:p.loops||p.pads&&p.density!=null?skDens(p.density):undefined,ck:p.loops&&p.ck?1:undefined,rseed:(p.loops||p.pads)&&p.rseed||undefined,...(p.loops?skMelody(p):{}),...(p.loops||p.pads?skVarOut(p):{}),swing:p.pads&&p.swing||undefined,human:p.pads&&p.human||undefined,seed:p.pads&&p.seed||undefined,tall:p.pads&&p.tall||undefined,wide:p.pads&&p.wide||undefined,sample:p.sample,sid:p.sid,sub:p.sub,cat:p.cat,dur:p.dur,key:p.key,semis:p.semis,steps:p.steps,every:p.every,trim:p.trim||null,warp:p.warp||0,fin:p.fin||0,fout:p.fout||0,back:p.back||undefined,hold:p.hold||undefined,gate:p.gate&&Object.keys(p.gate).length?{...p.gate}:undefined,pr:p.pr&&p.pr.length?p.pr.map(x=>x.slice()):undefined,fit:p.fit,db:p.db||0,mute:!!p.mute,lock:!!p.lock,...BLEND.fxFields(p),eq:p.eq||[0,0,0],dly:p.dly||0,dt:p.dt||'1/8',fb:p.fb??0.35,eqOn:p.eqOn!==false,dlyOn:p.dlyOn!==false,rev:p.rev||0,revOn:p.revOn!==false,harm:p.harm==null?null:BLEND.harmAmt(p),hup:p.hup||undefined,legacyLoop:p.legacyLoop||undefined,kit:p.kit||undefined,hk:p.hk==='oct'?'oct':undefined,cond:p.cond||undefined,tune:p.tune?{...p.tune}:undefined,fadein:p.fadein||undefined,fadeout:p.fadeout||undefined,half:p.half||undefined,speed:p.speed||undefined,imp:p.imp||undefined,alignOff:p.alignOff||undefined,align:BLEND.alignOn(p)?{ms:+p.align.ms||0,pol:p.align.pol<0?-1:1}:undefined});
  const refSnap=(id,p)=>({...BLEND.fxFields(p),stem:role(id),track:p.track,bar0:p.bar0,n:p.n,k:p.k||1,cut:p.cut&&p.cut.length?p.cut.map(c=>c.slice()):undefined,xf:p.cut&&p.cut.length&&p.xf||undefined,off:p.off||0,ct:p.ct||0,legacyLoop:!!p.legacyLoop,kit:p.kit||undefined,hk:p.hk==='oct'?'oct':undefined,cond:p.cond||undefined,tune:p.tune?{...p.tune}:undefined,artist:p.artist,title:p.title,bars:p.bars,why:p.why,alt:p.alt||null,bounce:p.bounce||undefined,pads:rackPads(p),loops:skipLoops(p),from:p.loops?skFrom(p.from):undefined,seq:p.loops?(p.seq||[]).slice():undefined,res:p.loops?p.res||16:undefined,run:p.loops||p.pads&&p.run?skRun(p.run):undefined,density:p.loops||p.pads&&p.density!=null?skDens(p.density):undefined,ck:p.loops&&p.ck?1:undefined,rseed:(p.loops||p.pads)&&p.rseed||undefined,...(p.loops?skMelody(p):{}),...(p.loops||p.pads?skVarOut(p):{}),swing:p.pads&&p.swing||undefined,human:p.pads&&p.human||undefined,seed:p.pads&&p.seed||undefined,tall:p.pads&&p.tall||undefined,wide:p.pads&&p.wide||undefined,sample:p.sample,sid:p.sid,sub:p.sub,cat:p.cat,dur:p.dur,key:p.key,steps:(p.steps||[]).slice(),every:p.every,trim:p.trim?p.trim.slice():null,warp:p.warp||0,fin:p.fin||0,fout:p.fout||0,back:p.back||undefined,hold:p.hold||undefined,gate:p.gate&&Object.keys(p.gate).length?{...p.gate}:undefined,pr:p.pr&&p.pr.length?p.pr.map(x=>x.slice()):undefined,fadein:p.fadein||undefined,fadeout:p.fadeout||undefined,fit:p.fit,imp:p.imp,speed:p.speed||undefined});
  const refLy=(id,p)=>{const o=refSnap(id,p);['fit','imp','alt','why'].forEach(k=>delete o[k]);
  return Object.assign(o,{db:p.db||0,...BLEND.fxFields(p),eq:p.eq||[0,0,0],eqOn:p.eqOn!==false,dly:p.dly||0,dt:p.dt||'1/8',fb:p.fb??0.35,dlyOn:p.dlyOn!==false,rev:p.rev||0,revOn:p.revOn!==false,harm:p.harm==null?undefined:BLEND.harmAmt(p),hk:p.hk==='oct'?'oct':undefined,cond:p.cond||undefined,tune:p.tune?{...p.tune}:undefined,fadein:p.fadein||undefined,fadeout:p.fadeout||undefined,semis:p.sample?p.semis||0:undefined})};
  C.mxSave();const saved=JSON.parse(localStorage.getItem('dcStems')).slots,bad=[];
  for(const id of ids){const p=C.MX.slots[id];if(!p)continue;
   const a=[JSON.stringify(refSave(id,p)),JSON.stringify(refSnap(id,p)),JSON.stringify(refLy(id,p))],b=[JSON.stringify(saved[id]),JSON.stringify(C.mxSnap(id,p)),JSON.stringify(C.lyPart(id,p))];
   ['save','history','layers'].forEach((w,k)=>{if(a[k]!==b[k])bad.push(id+' '+w+': '+a[k]+' -> '+b[k])})}
  return bad}"""


def test_save_history_and_layers_write_the_track_as_before(built):
    """Every track on the page, as dealt and with its fields set, written by save(), the track's history and Layers
    exactly as the page wrote it before the three shared one field list (FROZEN)."""
    page = built["page"]
    for mix in (built["base"], built["mix"]):
        load(page, mix)
        bad = page.evaluate(FROZEN, page.evaluate("CRATE.MX.order"))
        assert not bad, "\n".join(bad)

# what undo's partId (studio.js) counts as the part: with these as they were, an undone slot is kept and only its settings
# change (Object.assign, then UNDO_OPT's fields deleted when the older state had none)
PART_ID = ["stem", "track", "sample", "bar0", "n", "k", "off", "ct", "legacyLoop", "kit", "cond", "tune", "hk", "hup", "cut", "xf"]


def test_undo_of_settings_keeps_the_part_and_takes_every_setting_off(built, request):
    """The same with the part left as it was dealt (what undo's partId compares), so the undone slot is kept playing
    and only its settings change: each field the older state did not have has to go."""
    known(request, built, "undo_settings")
    page, sid = built["page"], built["sid"]
    if sid is None:
        pytest.skip("the mix bus has no part")
    load(page, built["base"])
    page.wait_for_timeout(700)
    base = form(saved_mix(page), sid)
    keep = {k: base.get(k) for k in PART_ID if not (k == "cond" and isinstance(base.get(k), list))}
    js = chained(built["setter"])
    page.evaluate(f"""async()=>{{const id={json.dumps(sid)},p=CRATE.MX.slots[id],keep={json.dumps(keep)};({js})(p,id);
        for(const [k,v] of Object.entries(keep)){{if(k==='cond'&&Array.isArray(p.cond))continue;if(v==null)delete p[k];else p[k]=JSON.parse(JSON.stringify(v))}}
        p.__kept=1;CRATE.mxSave()}}""")
    settle(page)
    page.wait_for_timeout(700)
    done = form(saved_mix(page), sid)
    assert differ(base, done)
    page.evaluate("CRATE.mxUndo(-1)")
    _saved_toast(page, "undone")
    settle(page)
    assert page.evaluate(f"CRATE.MX.slots[{json.dumps(sid)}].__kept===1"), "the slot was not kept: the part changed"
    assert_same(base, form(saved_mix(page), sid), "undo of settings")
    page.evaluate("CRATE.mxUndo(1)")
    _saved_toast(page, "redone")
    settle(page)
    assert_same(done, form(saved_mix(page), sid), "redo of settings")


def test_a_snapshot_recalled_brings_the_track_back_the_same(built):
    """Snapshot A taken of the track, then it is changed and kept as snapshot B; going back to A brings back every
    field as it was (and A holds it as save() wrote it)."""
    page, before = fresh(built)
    sid = built["sid"]
    if sid is None:   # (the mix bus: only its ducks belong to a snapshot; a track that plays makes one possible)
        sid = added(page, "bass")
        before = form(saved_mix(page), None)
    page.click("#sncap")
    page.wait_for_function("CRATE.MX.snaps.length===1&&CRATE.MX.snapSel===0")
    if built["sid"] is not None:
        assert_same(before, form({"slots": page.evaluate("CRATE.MX.snaps[0].slots")}, sid), "the snapshot taken")
    page.evaluate(f"""async()=>{{const M=CRATE.MX,p=M.slots[{json.dumps(sid)}];p.db=-12;p.eq=[0,0,0];M.duck={{bass:{{on:true,db:2}}}};
        CRATE.mxSave()}}""")
    settle(page)
    page.click("#sncap")
    page.wait_for_function("CRATE.MX.snaps.length===2&&CRATE.MX.snapSel===1")
    page.click('[data-sn="0"]')
    page.wait_for_function("CRATE.MX.snapSel===0")
    settle(page)
    after = form(saved_mix(page), built["sid"])
    if built["sid"] is None:
        before, after = {"duck": before["duck"]}, {"duck": after["duck"]}
    assert_same(before, after, "a snapshot recalled")


# every setting of a part (what is not runtime) changed in place, all the way down, on one part; -> the other's as JSON
TOUCH = """([a,b])=>{const C=CRATE,M=C.MX,P=M.slots[a],Q=M.slots[b],T=C.TK[C.kindOf(a)]||C.TK.stem,
  keys=Object.keys(P).filter(k=>k[0]!=='_'&&!(T[k]&&T[k].is.includes('R'))),
  form=x=>JSON.stringify(keys.map(k=>[k,x[k]]),(k,v)=>k[0]==='_'?undefined:v),before=form(Q);
  const walk=o=>{if(!o||typeof o!=='object')return;if(Array.isArray(o)){o.forEach(walk);o.push('touched')}else{Object.entries(o).forEach(([k,v])=>{if(k[0]!=='_')walk(v)});o.touched=1}};
  keys.forEach(k=>walk(P[k]));return [before,form(Q)]}"""


def test_a_duplicate_is_a_copy_of_its_own(built):
    """Duplicate makes a track the same as the first (but not kept on "all"), and a copy of its own: a setting changed
    in place on the duplicate, however deep (an EQ band, a gate, a melody's note), leaves the first track as it was."""
    if built["sid"] is None:
        pytest.skip("the mix bus can't be duplicated")
    page, before = fresh(built)
    sid = built["sid"]
    _menu_item(page, sid, "mxdup")
    page.wait_for_function(f"(o=>o[o.indexOf({json.dumps(sid)})+1]&&!!CRATE.MX.slots[o[o.indexOf({json.dumps(sid)})+1]])(CRATE.MX.order)")
    nid = page.evaluate(f"(o=>o[o.indexOf({json.dumps(sid)})+1])(CRATE.MX.order)")
    settle(page)
    page.evaluate("CRATE.mxSave()")
    assert_same(dict(before, lock=False), form(saved_mix(page), nid), "a duplicate")
    a, b = page.evaluate(TOUCH, [nid, sid])
    assert a == b, "the first track changed with its duplicate"
    load(page, built["mix"])


# the fields "Save as default" keeps for a new track of the kind (KD_SOURCE, studio.js, leaves out what is dealt)
DEFAULTS = {
    "stem_loop": ["db", "eq", "dly", "dt", "fb", "eqOn", "dlyOn", "rev", "revOn", "harm", "eq8", "fxOrder", "rvb", "tenv", "wob",
                  "fadein", "fadeout", "half", "back", "alignOff"],
    "spliced_stem_loop": ["db", "eq", "eq8", "fxOrder", "rvb", "tenv", "speed", "tune"],
    "one_shot": ["db", "eq", "dly", "dt", "fb", "eqOn", "dlyOn", "rev", "revOn", "harm", "eq8", "fxOrder", "rvb", "tenv", "fin", "fout", "hold", "gate"],
    "pad": ["db", "eq", "eq8", "fxOrder", "rvb", "tenv", "fin", "fout"],
    "drum_rack": ["db", "eq", "eq8", "fxOrder", "rvb", "tenv", "swing", "human", "seed", "tall", "wide", "fill", "vary", "drift", "run", "density"],
    "step_slicer": ["db", "eq", "eq8", "fxOrder", "rvb", "tenv", "acond", "fill", "vary", "drift", "accAmt", "run", "density"],   # (not formant: saved only with a melody)
    "vocal_chopper": ["db", "eq", "eq8", "fxOrder", "rvb", "tenv", "trans", "tune", "formant", "vnew", "clean", "acond", "fill", "vary",
                      "drift", "accAmt", "vbars"],
}


def _menu_item(page, sid, item):
    page.click(f'[data-mxrow="{sid}"] [data-trmore]')
    page.click(f'[data-{item}="{sid}"]')


# what a saved default must not hold: the track's audio and what it is doing now, and what names the sample it was dealt
NOT_DEFAULT = ["buf", "wbuf", "wbufs", "abufs", "err", "rated", "score", "of", "alt", "since", "sid", "sub", "cat", "dur", "key", "fit"]


def _save_default(page, sid):
    """"Save as default for new … tracks" from the track's menu -> the kind's default as the server keeps it."""
    _menu_item(page, sid, "mxkdsave")
    _saved_toast(page, "will start like this")
    return page.evaluate("CRATE.api('api/stems/kind_defaults',{}).then(r=>r.defaults||{})")


def _reset_default(page, sid):
    _menu_item(page, sid, "mxkdreset")
    _saved_toast(page, "start as built in")


def test_save_as_default_keeps_settings_only(built, request):
    """The default saved for a kind holds the track's settings, not its audio or what it is playing now."""
    known(request, built, "default_only")
    if built["sid"] is None:
        pytest.skip("the mix bus has no default")
    page, _ = fresh(built)
    sid = built["sid"]
    try:
        d = _save_default(page, sid)
        saved = list(d.values())
        assert len(saved) == 1
        bad = sorted(k for k in saved[0] if k in NOT_DEFAULT)
        assert not bad, f"the default holds {bad}"
    finally:
        _reset_default(page, sid)


def test_save_as_default_starts_a_new_track_of_the_kind_with_its_settings(built):
    """"Save as default for new … tracks", then a new track of the kind: its settings are the saved track's. Reset
    default puts the kind back as built in."""
    if built["sid"] is None:
        pytest.skip("the mix bus has no default")
    page, before = fresh(built)
    sid, kind = built["sid"], built["kind"]
    d = _save_default(page, sid)
    try:
        # (what it should hold: the fields the test above finds in it taken out first, so a new track starts from
        # settings alone; saved as kdSave saves it, then the page reloaded to read it)
        ((name, data),) = d.items()
        page.evaluate("([kind,data])=>CRATE.api('api/stems/kind_default_save',{kind,data})",
                      [name, {k: v for k, v in data.items() if k not in NOT_DEFAULT}])
        page.reload()
        page.wait_for_selector("#mxadd")
        page.wait_for_function("!!window.CRATE&&!!CRATE.mxSync")
        settle(page)
        if kind == "vocal_chopper":
            add_track(page, "vchop")
            page.wait_for_function("Object.keys(CRATE.MX.slots).filter(k=>CRATE.skIsVC(CRATE.MX.slots[k])).length===2")
            new = page.evaluate("Object.keys(CRATE.MX.slots).filter(k=>CRATE.skIsVC(CRATE.MX.slots[k])).pop()")
            page.wait_for_function(f"(p=>!!p._vm&&(p.chops||[]).length>0&&!p._vload)(CRATE.MX.slots['{new}'])", timeout=90000)
            settle(page)
        else:
            new = added(page, ADD[kind])
        got = form(saved_mix(page), new)
        want = {k: before.get(k) for k in DEFAULTS[kind]}
        assert_same(want, {k: got.get(k) for k in DEFAULTS[kind]}, "save as default")
    finally:
        _reset_default(page, sid)


