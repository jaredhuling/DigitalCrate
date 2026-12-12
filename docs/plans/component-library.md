# Plan: one component library for the Mashup

Status: phase 0 is done (see "What phase 0 found"); on the page, phase 1 and phase 2 are done (see "Phase 1 (page)" and "Phase 2 (page)"), and phase 3 for five parts (see "Phase 3 (page)"). Each phase below ships on its own and leaves the app working.

## The problem

The Mashup has six track kinds: stem loops, one-shots and pads, the drum rack, the Step Slicer, the Vocal Chopper and
the Mix bus. Each grew its own version of the same ideas, so a feature built for one is missing from the others, and a
fix has to be made several times.

| Idea | Separate versions today | What is missing because of it |
|---|---|---|
| Step pattern | 4 data shapes, 3 grids (one-shot, rack, slicer and chopper) | Marquee, copy, duplicate and resize exist only in the slicer and chopper grid |
| Waveform regions | 6 editors (loop, splice sections, one-shot trim, pad start and end, chops, pitch areas) | Each snaps and drags its own way; some use old mouse events |
| Pitch | 5 systems (shift and cents, pitch areas, Tune, slicer melody, chopper pitch and wheel) | Tune and melody work on vocals only |
| Generate | 3 wrappers on one generator | One-shots have no density, run or accent |
| Variations | 3 engines; one-shots have only "every" | No chance or "loop a of b" on one-shots |
| Swing and groove | Stems warp, the rack offsets hits, the slicer inherits | One-shots ignore the groove; the chopper's is passed but unused |
| Number widgets | `TR.num` and `skNum` | Two sets of gestures to keep alike |
| Track header | 4 row builders | Solo, mute, history, volume written four times |
| What a track is | The same field list in about 8 places on the page, 3 to 4 on the server | A new field is easy to forget in save, undo, snapshots or the Live set |
| Hit rendering (server) | 4 renderers (rack, one-shot, slicer, chopper), 7 cache-key builders | Same fades and joins written 4 to 7 times |

The kind of a track is also guessed from its fields in several hundred places (`p.pads`, `p.loops`, `skIsVC`, `isOS`),
on the page and on the server.

## The model to work toward

A track is three things, and every kind is a choice of each:

1. **Source**: where the audio comes from. A song's stem, a library sample, several songs joined (the chopper's
   material), a bounce.
2. **Regions**: named stretches of a source. The loop, a splice's sections, chops, a trim, a pad's start and end.
3. **Pattern**: hits over the cycle, each playing a region with a note, a velocity and a length. A stem loop is the
   trivial pattern: one region, played once a cycle.

On top of those sit components that any track can load when its kind allows it:

| Component | Does | Kinds that have it today | Kinds that could |
|---|---|---|---|
| Region editor | Move, resize, add, delete regions on a waveform; fades; snap | All, separately | All, one editor |
| Pattern grid / roll | Steps or notes; select, move, copy, duplicate, resize | Slicer, chopper (full); one-shot, rack (basic) | All pattern kinds |
| Pitch | Shift, cents, areas, Tune to key, drawn melody, wheel | Split across kinds | Any pitched source |
| Generate | Density, run, accent, lean toward a played part | Rack, slicer, chopper | One-shots too |
| Variations | Chance, "loop a of b", repeat, reverse, stutter, glide | Rack, slicer, chopper | One-shots too |
| Feel | Swing, humanize, follow the Master Groove | Rack | All pattern kinds |
| Shape | Fades, reverse, transients | Split across kinds | All |
| Keys and MIDI play | Play regions from the keyboard | Chopper | Rack, slicer, one-shots |
| Header, numbers, device cards | The track row and its controls | All, separately | All, one set |

A kind then becomes a short declaration: its source, which components it loads, and its defaults. A "Vocal Chopper" is
"joined vocal material + chops + roll + pitch with Tune on + keys". The same chopper on a bass or a synth stem is a
one-line change, not a new track kind.

## Rules for the whole project

- **Old mixes keep opening and sounding the same.** Saved mixes, snapshots, defaults and render caches are read as they
  are. A renamed field gets a migration on load.
- **Behavior first, features second.** A phase that merges code changes nothing a user can hear or see. Spreading a
  feature to more kinds is its own later step, judged by ear.
- **Tests before moving.** Before code is merged, a test pins what it does now: the same render, sample for sample; the
  same saved mix; the same signature. The page and server twins (`slicetune`, `stepgen`) stay in step, checked by the
  existing parity tests.
- **Small pull requests.** One merge at a time, full test suite each time.
- **The Live export stays editable**, and anything that changes how a track sounds is checked against a bounce.

## Phases

### 0. Safety net (small)

- Tests that pin each kind's server render, cache key and signature, and a saved mix of every kind round-tripping
  through save, undo, snapshot and reload.
- Fix three bugs the survey found: a bounced slicer layer is left out of the "chops" Live export; the chopper ignores
  the groove it is given; one-shots ignore the Master Groove in the play strip and the Live set. (The last two change
  the sound, so they wait for phase 5 unless wanted sooner.)

### 1. One description of each kind (large, no visible change)

- **Page:** a kind table. Each kind lists its fields once, and save, snapshots, undo, signatures and "save as default"
  all read that list. The several hundred field checks become `kindOf(p)`.
- **Server:** the same table for signatures, cache keys, "does it play" and the export's branches. Old mixes with no
  kind stored get it worked out on load.
- Rename the field that means two things (`cond`: Clean level on stems, step conditions on slicers), with a migration.

This is the foundation: every later phase adds a component to the table instead of touching every kind.

### 2. Shared small parts (medium)

- **Page:** one number widget (`skNum` folded into `TR.num`), one device card, one track header, one "save as default".
- **Server:** one audio loader, one fade window, one crossfade join, one tape-speed shift, one key parser, one octave
  fold.

### 3. Split the mixer file (medium, no visible change)

`studio.js` is about 9,000 lines; the Mashup is one 3,600-line block. Move the rack, slicer, chopper, melody,
Variations, Layers and Open dialog into files of their own, each taking the hooks it needs, the way BLEND and TR
already do. After this, two pieces of work no longer collide in one file.

### 4. One pattern model and grid (large)

- One step model for one-shots, the rack, the slicer and the chopper (the rack keeps layered hits, flams and pins as
  per-hit data).
- The slicer and chopper grid, which has the best gestures, becomes the grid for all four.
- One Generate wrapper, so one-shots get density, run and accent.

### 5. One hit renderer (large)

- **Server:** one renderer takes a list of hits (time, length, source region, pitch, velocity, effects, fade, choke)
  and makes the loop. Each kind keeps only a planner that turns its pattern into hits. Replaces four renderers.
- **Page:** the same for the per-hit players (one-shot, rack, chopper).
- Groove applied in one place. One-shots and choppers then follow the Master Groove: a change in sound, checked by ear.
- Harmony read from the same hits, so every pattern kind counts by what it plays (the chopper does already).

### 6. Variations and Feel everywhere (medium)

- One-shots get the Variations card; "every" becomes "loop a of b".
- Swing and humanize on the slicer and chopper (replaces `step-slicer-groove.md`).

### 7. One region editor (large)

One pointer-based waveform component for the loop, sections, trim, pad start and end, and chops: the same handles, snap
and keyboard nudges everywhere, one waveform cache.

### 8. One pitch component (large)

Shift, areas, Tune, melody and wheel as one card with parts a kind turns on. Tune and melody on any pitched source.

### 9. Loading across contexts (the payoff)

With the above, new combinations are declarations: a chopper on any stem, keys and MIDI on the rack and slicer, a
slicer whose layers are library samples, a one-shot with a drawn melody.

## What phase 0 found

Phase 0 added `tests/test_kind_pins.py` (server: each kind's render, cache name, key fields and signature) and
`tests/test_kind_roundtrip.py` (page: each kind through reload, named save, undo, snapshots and defaults). Set
`PIN_RECORD=1` to print the pinned server values when one is changed on purpose. The bounced slicer layer missing from
the "chops" Live export is fixed.

Bugs the tests found, marked as expected failures until fixed (good loose ends to pick up):

- **Undo leaves settings behind.** `eq8`, `fxOrder`, a spliced stem's `speed` and the rack's `run` and `density` are
  missing from `UNDO_OPT`, and `partId` leaves out a slicer's loops.
- **"Save as default" stores runtime fields** (`buf`, `sid`, `sub`, `cat`, `dur`, `key`, `fit` and more), because
  `KD_SOURCE` lists what to leave out instead of what to keep. A new stem track from such a default throws a page
  error, and a new pad can hang the page.
- **A mix with a Vocal Chopper opens as "unsaved"**: the dirty check counts `ctgt`, which is worked out after the
  material loads.

Smaller gaps, not yet under test:

- Server signatures (`_skip_sig`, `part_sig`) ignore `bounce`; the page's include it. `same_audio` for stems ignores
  Tune.
- The page's `partSig` and `sameAudio` lack `bounce`, `half` and the rack's `fill`, `vary` and `drift`; `sig()` lacks
  `half` and `speed`.
- The render reads a slicer's `cond` only as a list; the chops export also takes a dict.
- A slicer's `formant` is saved only with a melody. A default cannot say "none". `mxsldefault` looks unreachable.
- A chopper saved with the old `autotune:false` comes back with Tune on.
- Duplicate shares nested objects with the original.

What phase 1 should take from this:

- Field lists are in well over 20 places on the page, not 8: `mixNow`, `sig()`, `restore()`, three copies of the
  mix-level load, `UNDO_OPT`, `partId`, `kdCapture`, `skdCapture`, five keep-lists used when a part is replaced,
  history, snapshots, Layers, the play strip's requests, and the signature and request builders.
- The server has about 12 file caches (`render.cached` and its `-f`, `-t`, `-b` suffixes, `cl-`, `os-`, `bn-`, `rk-`,
  `sk-`, `sl-`, `vc-`, `vcs-`, `-sh`) and 8 signature builders (`strip.part_sig`, `_skip_sig`, `_skip_vsig`,
  `_rack_sig`, `same_audio`, `vchop.chopper_fields`, the export's `fx_sig`, `slicetune.skip_fx_sig`).
- The kind table should list the settings a kind keeps (an allow-list), and mark worked-out fields such as `ctgt` as
  derived so they stay out of the dirty check.
- Some keys count fields the render never reads (every rack pad field, a rack's `pseed`, a straight groove on a
  slicer). Harmless; a merge should not change them by accident, since that would orphan cached renders.
- `slicer_live._layer_audio` is a second copy of the slicer's per-layer render. It merges with `skip_loop` in phase 5.

## Phase 1 (page)

- **The kind table.** `TK` in `studio.js` (just after `has`) declares every field of each kind once: the stem loop, the
  one-shot (also vox and pad, which differ in how they are dealt, not in what they keep), the drum rack, the Step
  Slicer, the Vocal Chopper and the Mix bus, with the every-track mix and effects fields shared. Each field has letters
  for what it is (P part, I about the part, S setting kept by "Save as default", C the track's own content, D derived, R
  runtime, K follows a new part) and, where it has one, its default. `tkF(kind, letters)` lists fields; `kindOf(x)` takes
  a slot id or a part. A test fails when save() writes, or a part holds, a field its kind does not declare.
- **Read from the table:** undo (`partId`, now with a slicer's layers; `UNDO_OPT`), "Save as default" (`kdCapture` an
  allow-list of the kind's S fields; `kdFor` cleans an older default on read), the dirty check (`sig()` leaves out D
  fields; a working mix kept by an older page is still taken as saved), the four keep-lists used when a part is replaced
  (`tkKept`), and Duplicate (a copy of its own now, not sharing nested settings). The mix-level load is one copy, in
  `restore()`.
- **Save and history share one writer.** `mixNow` (what save() writes) and `snap()` (a track's ↶ ↷ history, and Layers
  through `lyPart`) build a part from the same pieces: `partHead` (what it is and where it plays), `partInst` (an
  instrument's pattern and settings) and `partShot` (a one-shot's sample and steps). Each keeps its own order and its
  own small differences (history: no `semis`, `legacyLoop` as true or false, its own copies of `steps` and `trim`, and
  `alt`), so a saved mix, an undo step and a layer are written exactly as before: `test_save_history_and_layers_write_the_track_as_before`
  holds the three writers as they were and compares, field for field and in order, for every kind as dealt and as set.
- **Kind guesses.** A part's kind told by its shape is two predicates beside `has`: `isRk(p)` (a drum rack: its pads)
  and `isSk(p)` (a Step Slicer or Vocal Chopper: its loops); `skIsVC(p)` is `isSk` of vocals. `kindOf`, `has`,
  `rackPads`, `skipLoops`, `skVarOut` and about 75 guards and branches across the mixer read them in place of `p.pads`
  and `p.loops`. `isOS(id)` is `kindOf(id)` in the three one-shot kinds.
- The three bugs phase 0 found are fixed and their expected failures are gone.

Left as they are, and why:

- **`sig()`'s part list** is positional and versioned: a saved mix's `savedSig` is compared with it, so any change in
  what it lists or in what order marks old mixes unsaved. Its D fields already come from the table.
- **`splitKits`'s copy list** migrates mixes from before v3 (a kit's Tops row): a historical shape that must not grow with
  the table.
- **`skdCapture`** is the per-stem slicer default ("Save as default for bass slicers"), in the server's own shape
  (`count`, `n`, `res`, `run`, `density`, `db`, `fx`, `var`) and compared as text to tell an untouched slicer. Taking its
  lists from the table would change what the server stores.
- **The signatures twinned with the server** (`BL.skipSig`, `BL.rackSig`, `BL.sameAudio`, `BL.partSig`, `renderKey`,
  `lyKey`): their text must not change, and BLEND has its own shape predicates (`BL.isRack`, `BL.isSkip`, `BL.isShot`,
  with a `track == null` guard the mixer's do not have). Reading the table there adds risk and nothing else.
- **`undoNote`'s `bare()`** strips three fields from the undo text by pattern (`imp`, `align`, `ck`). Taking "every I
  or D field" from the table would also strip a song's name or bars, which undo counts today.
- **`.sample`** is read for the sample itself nearly everywhere (to fetch, conform, label or star it); the few places
  that ask "is it a one-shot" by it (an outcome record, a new one-shot keeping the old one's steps) read it on purpose:
  a part's kind there is what it holds. `role(id)==='skip'` means a slicer slot of either kind (a chopper's role is
  skip) and stays as it is; `role(id)==='rack'` is the slot's kind already.
- Signatures are unchanged. `partSig` and `strip.part_sig` are twins, so a rack's `fill`, `vary` and `drift` or a
  `bounce` go in on both sides at once. `half` is the fade editor's snap, not heard, so it is right that no signature
  has it; a speed change moves `k`, `off` or a layer's `k`, which `sig()` already counts.

## Phase 2 (page)

- **One number widget.** `TR.numGestures(root, A)` holds the drag number's gestures once (press, drag up or right with
  a 3 px threshold, a click that types a value 280 ms later so a double-click can still reset, double-click, arrow keys,
  Esc while dragging) and `TR.typeBox` the box a value is typed into. `TR.num` (on `#list`) and `skNum` (on the whole
  document) each pass what their kind of number does. The two still differ, each kept as it was, for a later choice:

  | | `TR.num` | `skNum` |
  |---|---|---|
  | Value | a number in a range, set on the part (live as it moves for most) | an index over named values; a `change` event on release, as the select it replaced |
  | Drag | the whole range over 220 px or 3 px a step, whichever is longer; ⇧ five times finer | 24 px a value; ⇧ 120 px |
  | Arrow keys | ↑ ↓ | ↑ → up, ↓ ← down |
  | A click | types a number (a comma is a decimal point, the step rounds it); none on numbers that name their values (a note, a time, Warble's length) | types a value, its name, or a number at its end; anything else is ignored |
  | Double-click | its default, or the field's own reset (an EQ Eight band) | its default |
  | Esc while dragging | also cancels a click about to type, and puts an EQ Eight band back | no more than the value |
  | Listens on | `#list` | the document |
  | Look | a level line under the number; its label when one is given; aria values are the range | no level line; its label only when asked; aria values are 1 to the count |

  Neither has a wheel gesture.

- **One device card.** `TR.card(key, body, on)` is the `trdev` card (dimmed `mxoff` when off) for the effects dock, the
  pitch and Variations docks of the slicer and chopper, Tune, and the Mix bus.
- **One track header.** `trSM` (solo and mute), `trVol` (the volume) and `trHist` (↶ ↷, what it steps through) are
  written once for the four row builders: the stem and one-shot row, the rack's, the slicer's and the chopper's. The
  rows keep their own sources, numbers and buttons.
- **"Save as default"** stays two features: `kdCapture` (every kind, from the table) and `skdCapture` (the per-stem
  slicer default, see above). `mxsldefault` is reachable: the slicer's ⋯ menu offers "Save as default for … slicers"
  (not on a chopper), and `tests/test_slicer_defaults.py` uses it.
- `tests/test_page_parts.py` pins the two numbers' gestures, the header's parts on every kind, and the device cards.

Notes for phase 3 (splitting `studio.js`):

- The Mashup is one block (`{let apiBusy=0, ...}` to the `window.CRATE` exports) whose function declarations are hoisted
  through it: a redraw can run code far below the line being executed (Layers says so). A split file has to be loaded
  before anything can call it, or be reached through hooks set at init, as `TR.init(hooks)` does.
- Natural seams, each a run of lines with few ties out: the rack (`rackPads` to `rkSetCond`, the saved beats, the kit
  finder), the Step Slicer (`skFrom` to `skipTick`, the lane and grid, `skSetCond`, the Variations dock), the Vocal
  Chopper (the block after the slider gestures: `vcTick`, chops, keys, Record), melody (`md*`), Variations (`skVar*`,
  `skTrack`, `skScope`, `skCondAt`), Layers (`ly*`), the Open dialog, and the save, undo and history core (`TK` to
  `restore`, `snap`, `hpush`, `hgo`).
- Shared hooks nearly every piece needs: `MX`, `role`, `kindOf`, `isRk`, `isSk`, `skIsVC`, `has`, `save`, `draw`,
  `sync`, `hpush`, `api`, `AC`, `barLenM`, `toast`, `esc`, `TR`, `BLEND`, and the `CRATE` exports the tests read.
- Risky: `const` names used above their line by hoisted functions (`skFrom` is declared, not const, for that reason;
  `isRk`, `isSk` and `TK` are consts near the top, so they are safe only while they stay there); two local names
  `kindOf` that shadow the kind function (a parameter of `acceptAudio`, and the list number's own helper); the
  test hooks on `window.CRATE` (tests reach many internals by name).

## Phase 3 (page)

Five parts of the Mashup are files of their own. No change to what the page does or shows.

| File | What it holds | Lines |
|---|---|---|
| `static/mx-open.js` | the Open dialog (`mxo*`) | 71 |
| `static/mx-layers.js` | Layers (`ly*`, `rateHTML`) | 127 |
| `static/mx-rack.js` | the drum rack: `rkSet` to `rkSetLen`, the row, saved beats, the kit finder, its listeners | 436 |
| `static/mx-melody.js` | a vocals slicer's melody and Pitch editor (`md*`, its numbers and edits) | 127 |
| `static/mx-variations.js` | the Variations editor: `skScope`, `skCondAt`, `skVaryHTML`, its numbers, `skSetCond`, `rkSetCond`, `skSetTrackVar` | 125 |

`studio.js` is down from 9,587 lines to about 8,770.

**How the page loads them.** Browser.html is written into the library by `digitalcrate build` and served from there.
It lists the parts before studio.js (`browser.STUDIO_PARTS`, `studio_scripts`), as plain script tags, in order. A page
built before them has studio.js alone; the server adds the tags as it serves such a page (`serve.py`, the page's end is
read to tell), so it needs no rebuild. The parts only define functions, so studio.js then runs exactly as before. From
the Mashup block to the end of studio.js is `MASHUP.main`, run at the end of the file. Should the parts be missing (an
older page from a server that was not restarted), studio.js asks for them itself (in order, while the page is still
parsing) and runs `MASHUP.main` once they are in; that is a few milliseconds later than usual, so it puts back the tab
the page was on, which a redraw meanwhile would have stored as the list's. Every file under `static/` is served at `studio/` with an ETag and
asked about on each load, and ships with the package (`static/*`).

**The hook pattern.** A part is one function on `window.MASHUP`. Its parameters are what it needs of the Mashup, by
name; it returns what the Mashup calls. Inside, the code is the code as it was, line for line:

```js
(window.MASHUP=window.MASHUP||{}).open=function({MX,dirty,openSaved,refreshSaved}){
 ...the code as it stood in studio.js...
 return {mxoPlace,mxoClose,mxoOpen};
};
```

and studio.js calls it where the code stood, so its consts and listeners are made at the same moment as before:

```js
 const {mxoPlace,mxoClose,mxoOpen}=MASHUP.open({MX,dirty,openSaved,refreshSaved});
```

Rules that keep it the same:

- The Mashup's function declarations are hoisted through the whole block; a part's functions are consts from its call.
  So a part is called before anything that runs as the page loads can reach it. Layers is called before the rack
  (which reads it) and before the first draw (the reload's `render()`), not where it stood.
- A hook is passed as it is when it is a function declaration or a const already set at the call. A function const set
  later, or a part called later, goes in as `name:(...a)=>name(...a)`: the same call, the same error if it came too
  early (the rack's `skFromName` and `rkSetCond`). Data set later cannot be a hook: move the call or leave the code.
- Globals of the page (`$`, `S`, `st`, `toast`, `esc`, `AC`, `BLEND`...) are seen as they are; only the Mashup's own
  names are hooks.
- `rackPads` stays in studio.js: the dirty check and restore read it while the page loads, before the rack's call, and
  what that does then (it runs, or fails on `rkSet`) must not change.
- Since the Mashup is now a function, its function declarations are no longer properties of `window` (sloppy-mode
  functions in a top-level block were). Nothing read them that way.

**Adding a part.** Cut a run of whole statements; put them, unchanged, in `static/mx-<name>.js` inside
`(window.MASHUP=window.MASHUP||{}).<name>=function({hooks}){ ... return {exports}; };`. The hooks are the Mashup names
the code uses, the exports the names of the part the rest uses. Call it in studio.js where the code stood (earlier if
something run at load reaches it), add the file to `STUDIO_PARTS` (browser.py) and to the list at the end of studio.js,
in the same order. `tests/test_fix_js.py` checks that the lists match the files and that each part parses and is
called.

Not moved, and why:

- **The Step Slicer and the Vocal Chopper.** The reload's first draw reaches a slicer's row before the slicer's consts
  are set (`skStem`, `SKT`, `SK_PLENS`), and fails there, quietly (the next draw shows it). Moving the slicer would
  change which code runs in that draw. The chopper shares `var` names with the core (`VC_START` is set through
  `CRATE.vcStart`; `VC_RECORD` and the others are read above their line), and the slicer's defaults (`skd*`) are read
  at load. Each needs its load order made explicit first.
- **The Variations model** (`skCond`, `skTrack`, `skVarOut`, `skVarSig`, `skVarOn`, `skVarNow`, `skPassOf`): save and the
  dirty check read it at load, and `skVarOut` reads `SK_PLENS` before its line; it stays with the slicer.
- **The save, undo and history core** (`TK` to `restore`, `snap`, `hpush`, `hgo`): everything reads it; it is the
  Mashup itself.
- **BLEND and TR** are already self-contained blocks (about 1,800 and 1,500 lines) that run as studio.js loads. They
  could be loaded before studio.js the same way; left for a later step, since they hold no conflicts with the parts.

## Phases 1, 2 and 5 (server): done

- `mix/kinds.py`: `kind_of`, `role_kind`, the `KINDS` table and the key field lists. The signature builders, the Live
  export's branches and the rack, one-shot and slicer cache keys read it.
- `mix/common.py`: `load_audio`, `song_bars`, `ramp_up` and `ramp_down`, `fade_ends`, `equal_power`, `octaves`,
  `pc_shift`.
- `mix/hits.py`: one hit renderer for the rack, one-shots and pads, the slicer and the chopper. Each kind keeps a
  planner and its cache key. The kinds' differences are named options: fade (`MID`, `LINE`, `WIN`, `TAIL`), tape shift
  (`REPITCH`, `INTERP`, `LINEAR`) and wrap (`ALL`, `ONCE`, `CUT`). Every render is sample for sample as before;
  `tests/test_hit_pins.py` holds that.
- The strip export's `same_audio` now counts Tune on vocals, and `_skip_sig` counts a layer's bounce.

Still open on the server:

- Groove for one-shots and choppers: add `hits.groove_shift` to each hit's start (and a groove argument and key part
  for one-shots). Changes the sound; check by ear, then re-pin the two known-bug tests on purpose.
- Choosing one fade, one tape shift and one wrap for every kind. Each changes samples.
- A stem part's `bounce` in `BL.sameAudio` and `strip.same_audio` (fix both sides together); a dict `cond` in
  `slicer_live._cond`; `layers.py` and `serve.py` still have their own kind vocabulary and field routing.

## Known bugs to pick up

- **A mix with a Step Slicer or Vocal Chopper redraws itself three times after every sync.** The retry check at the
  end of `sync()` in `studio.js` asks every part for `p.buf`; a slicer keeps its audio on each loop's `_buf`, so the
  sync always counts as short and retries about 1.6, 4.8 and 11.2 seconds later. Each retry redraws the header, and a
  drag in progress at that moment is lost. Fix: count a slicer or chopper as loaded when every loop has `_buf`. This is
  why `test_the_header_layers_length_and_step_are_drag_numbers_not_selects` and
  `test_range_sliders_follow_vertical_drag_and_the_keys_still_work` fail on GitHub's slower machines.
- `test_hovering_a_row_lays_the_native_grip_over_it` and `test_muted_tracks_idle_and_come_back` fail now and then on
  GitHub; cause not found.

## Order and size

Phases 0 to 3 are groundwork: nothing new on screen, but they make everything after cheaper and safer. Phases 4 to 8
each remove one duplicate and spread one feature. Phase 9 is where new instruments come almost for free.

A quicker first win, if wanted before the groundwork: phase 6's one-shot Variations or the number widget in phase 2 can
be done early on their own.

## Open questions

- **Working alongside pull requests.** The slicer and chopper arrive as large pull requests against the same files.
  Phases 1 and 3 touch nearly every line of them. They need to land when no such branch is open, or be agreed with the
  contributor first.
- **How much change in sound is welcome** in phase 5 (one-shots and choppers starting to swing with the groove).
- **Which payoff matters most**: the order of phases 4 to 8 can follow it.
