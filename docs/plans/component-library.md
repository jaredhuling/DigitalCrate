# Plan: one component library for the Mashup

Status: phase 0 is done (see "What phase 0 found"). Each phase below ships on its own and leaves the app working.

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
