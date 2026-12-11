"""Phase 0 of docs/plans/component-library.md, the server half: what the server does today for each kind of Mashup
track, pinned so a later merge of the renderers and of the cache-key and signature builders fails loudly if it
changes any of it. For each kind: the audio a fixed request renders (a hash of the file's samples where the render is
numpy alone, so bit-stable on any Apple Silicon Mac with the locked packages; length and a level per 16th, within a
tolerance, where Signalsmith Stretch shapes it), the cache file it is kept under, the signature the play strip tells
"this track changed" by, and which request fields move the cache key and which do not.

A literal below is a pin of current behavior: change it only on purpose, with the change it follows from."""
import hashlib
import os

import numpy as np
import pytest

from conftest import SR
from test_vocal_chopper_server import BPM as VC_BPM, vc  # noqa: F401  (its fixture: two sung loops for vocals renders)

T0 = 1_700_000_000   # (a fixed file time: the keys that hold a sample's mtime come out the same on every run)
BPM = 100
BAR = int(round(240 / BPM * SR))


# ---------------------------------------------------------------- helpers

def fp(path):
    """A render's fingerprint: frames, rate, channels, sample format and a hash of the samples as stored (integers for
    PCM, float32 bits for FLOAT)."""
    import soundfile as sf
    info = sf.info(str(path))
    y, sr = sf.read(str(path), dtype="int32" if info.subtype.startswith("PCM") else "float32", always_2d=True)
    return (info.frames, sr, info.channels, info.subtype, hashlib.sha1(np.ascontiguousarray(y).tobytes()).hexdigest()[:12])


def levels(path, k=16):
    """The RMS of each of k equal parts of a render, to 4 places: what is pinned where a stretch engine shapes the audio."""
    import soundfile as sf
    y, _ = sf.read(str(path), dtype="float64", always_2d=True)
    return [round(float(np.sqrt(np.mean(c ** 2))), 4) for c in np.array_split(y, k)]


def _recording(got):
    """PIN_RECORD=1 (with pytest -s): print what each pin gets, by line, instead of checking it (to re-pin on purpose)."""
    if os.environ.get("PIN_RECORD"):
        import inspect
        print(f"PIN {inspect.stack()[2].lineno} {got!r}")
        return True
    return False


def pin(got, want):
    if not _recording(got):
        assert got == want, got


def near(got, want, tol=2e-3):
    """A pin within a tolerance: levels where Signalsmith shapes the audio (a hair apart on another machine)."""
    if not _recording(got):
        assert len(got) == len(want) and np.allclose(got, want, atol=tol), got


def _tone_beats(hz0, nb, bpm=BPM, sr=SR, steps=(0, 2, 4, 5, 7, 9, 11, 12)):
    """nb bars of a plucked note a beat, each beat a different note (a scale that runs on bar after bar), so every bar
    of the song sounds different and a render that reads the wrong bars changes its hash."""
    beat = int(round(60 / bpm * sr))
    t = np.arange(beat) / sr
    env = np.exp(-4 * t) * np.minimum(1, t / 0.004)
    out = [0.3 * env * np.sin(2 * np.pi * hz0 * 2 ** (steps[b % len(steps)] / 12) * t) for b in range(nb * 4)]
    y = np.concatenate(out).astype(np.float32)
    return np.stack([y, 0.8 * y])


def _kick_beats(nb, bpm=BPM, sr=SR, hz=60):
    """nb bars of a kick on every beat and a click on every off-16th, louder bar by bar (each bar its own level)."""
    beat = int(round(60 / bpm * sr))
    t = np.arange(beat) / sr
    kick = np.sin(2 * np.pi * hz * t * (1 + 2 * np.exp(-t * 30))) * np.exp(-t * 12)
    tick = np.zeros(beat)
    q = beat // 4
    for j in (1, 3):
        n = int(0.01 * sr)
        tick[j * q:j * q + n] = np.random.default_rng(j).standard_normal(n) * np.exp(-np.arange(n) / (0.002 * sr)) * 0.3
    out = [(0.5 * kick + tick) * (0.5 + 0.5 * ((b // 4) % 4) / 3) for b in range(nb * 4)]
    y = np.concatenate(out).astype(np.float32)
    return np.stack([y, y])


def _write_wav(path, y, subtype="FLOAT"):
    import soundfile as sf
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(path), np.asarray(y).T, SR, subtype=subtype)
    os.utime(path, (T0, T0))
    return path


@pytest.fixture
def lib(stems_scratch, tmp_path, monkeypatch):
    """Two prepared songs at 100 bpm (test_units._fake_stem_song) whose "other" and "drums" stems change every beat and
    bar, and a scratch sample library (LIB_ROOT) with drum hits, a note, a pad and a bounced loop, all at fixed times.
    -> (stems, library root)"""
    import soundfile as sf
    from test_units import _fake_stem_song
    stems = stems_scratch
    for tid, hz in ((1, 220.0), (2, 330.0)):
        _fake_stem_song(tmp_path, tid, BPM, 0, "major", 0)
        d = stems.DIR / f"t{tid}"
        sf.write(str(d / "other.flac"), _tone_beats(hz, 24).T, SR, format="FLAC", subtype="PCM_16")
        sf.write(str(d / "vocals.flac"), _tone_beats(hz * 2, 24).T, SR, format="FLAC", subtype="PCM_16")
        sf.write(str(d / "drums.flac"), _kick_beats(24, hz=50 + 10 * tid).T, SR, format="FLAC", subtype="PCM_16")
    root = tmp_path / "lib"
    n = int(0.12 * SR)
    t = np.arange(n) / SR
    for name, hz in (("kick", 70), ("hat", 7000), ("snare", 300)):
        y = (0.5 * np.sin(2 * np.pi * hz * t) * np.linspace(1, 0, n)).astype(np.float32)
        _write_wav(root / "Percussion" / f"{name}.wav", np.stack([y, y]))
    t = np.arange(int(0.6 * SR)) / SR
    y = (0.5 * np.sin(2 * np.pi * 220 * t) * np.exp(-3 * t) * np.minimum(1, t / 0.005)).astype(np.float32)
    _write_wav(root / "Vox" / "note.wav", np.stack([y, 0.7 * y]))
    t = np.arange(int(3.0 * SR)) / SR
    y = (0.2 * (np.sin(2 * np.pi * 261.6 * t) + np.sin(2 * np.pi * 329.6 * t) + np.sin(2 * np.pi * 392 * t)) / 3 *
         np.minimum(1, t / 0.2)).astype(np.float32)
    _write_wav(root / "Pads" / "pad.wav", np.stack([y, y]))
    _write_wav(root / "Loops" / "bounce.wav", _kick_beats(1, hz=90)[:, :BAR] * 0.7, subtype="PCM_24")
    monkeypatch.setattr(stems.C, "LIB_ROOT", root)
    from digitalcrate import conform
    from digitalcrate.mix import loops
    monkeypatch.setattr(conform, "render", lambda path, key=None, **kw: (root / str(path), {}))   # (no key shift: the sample as it is)
    monkeypatch.setattr(loops, "_loop_points", lambda path: None)                                   # (no library loop: one made from the piece)
    rows = {"Loops/bounce.wav": dict(bars=1, kind="loop", key="C", scale="major", key_from="audio", category="Chords & Keys")}
    monkeypatch.setattr(conform, "lookup", lambda rel: (dict(rows[rel]), 0) if rel in rows else (None, 0))
    return stems, root


# ---------------------------------------------------------------- stem loops (render.render)

STEM = dict(track=1, stem="other", bar0=4, n=2, bpm=BPM)


def _stem(stems, **kw):
    q = dict(STEM, **kw)
    a = (q.pop("track"), q.pop("stem"), q.pop("bar0"), q.pop("n"), q.pop("bpm"))
    return stems.render(*a, **q)


def test_a_stem_loop_renders_and_is_kept_as_before(lib):
    stems, _ = lib
    f = _stem(stems)
    pin(f.name, "d4428d9f0d087f1e.wav")   # pin of current behavior: the plain loop's cache name
    pin(fp(f), (2 * BAR, SR, 2, "PCM_16", "87cd23599f67"))   # pin of current behavior: its audio, bit for bit
    # (at the song's own tempo no engine runs; at another tempo and shift Signalsmith does: its length exactly, its levels closely)
    g = _stem(stems, bpm=90, semis=2)
    pin(g.name, "4ecdb05f4babb19b.wav")   # pin of current behavior
    assert fp(g)[:4] == (int(round(2 * 240 / 90 * SR)), SR, 2, "PCM_16")
    near(levels(g),   # pin of current behavior (Signalsmith: within 0.002)
        [0.1074, 0.0328, 0.1086, 0.0332, 0.1079, 0.0328, 0.1097, 0.0337, 0.1076, 0.0325, 0.1081, 0.0329, 0.1091, 0.0334, 0.1075, 0.032])
    # the shapes made from a render keep its name with a suffix
    pin(_stem(stems, fade=(1, 2)).name, f"{f.stem}-f1-2.wav")   # pin of current behavior
    pin(_stem(stems, tenv=40).name, f"{f.stem}-t40.wav")         # pin of current behavior
    pin(_stem(stems, back=True).name, f"{f.stem}-b.wav")         # pin of current behavior
    pin(_stem(stems, back=True, tenv=40, fade=(1, 0)).name, f"{f.stem}-b-t40-f1-0.wav")   # pin of current behavior


def test_a_spliced_stem_loop_with_a_crossfade_renders_and_is_kept_as_before(lib):
    stems, _ = lib
    cut = [[4, 1], [9, 0.5, True], [None, 0.5], [12, 1, False, 1, 1]]
    f = _stem(stems, bar0=0, cut=cut, xf=30)
    pin(f.name, "e412423e05cb1104.wav")   # pin of current behavior
    pin(fp(f), (3 * BAR, SR, 2, "PCM_16", "8650d9d3d7f9"))   # pin of current behavior
    h = _stem(stems, bar0=0, cut=cut)          # (a clean cut: no crossfade)
    pin(h.name, "1f29b6ec84655d90.wav")   # pin of current behavior
    pin(fp(h), (3 * BAR, SR, 2, "PCM_16", "995b636bbe50"))   # pin of current behavior
    assert _stem(stems, bar0=7, cut=cut, xf=30) == f   # (a splice's pieces say it all: bar0 and n are not in its key)
    assert _stem(stems, n=4, cut=cut, xf=30) == f


@pytest.mark.parametrize("change, moves", [
    (dict(bar0=6), True), (dict(n=1), True), (dict(bpm=101), True), (dict(semis=1), True), (dict(k=2), True),
    (dict(cond=1), True), (dict(cut=[[4, 2]]), True), (dict(pr=[[0, 8, 2]]), True),
    (dict(semis=0.001), False),                  # (to a hundredth of a semitone)
    (dict(xf=40), False),                        # (a crossfade without a splice: none)
    (dict(groove=[0.2, -0.1] * 8), False),       # (a song with no groove analysis plays plain)
    (dict(tune=dict(amt=1, spd=0, key="C")), False),   # (Tune is for vocals only)
    (dict(with_tops=True), False),               # (only drums are split)
    (dict(pr=[[0, 0, 3]]), False),               # (an empty area)
])
def test_which_fields_move_a_stem_loops_key(lib, change, moves):
    stems, _ = lib
    assert (_stem(stems, **change).name != _stem(stems).name) is moves


def test_a_drum_stem_ignores_clean_and_areas(lib):
    stems, _ = lib
    f = _stem(stems, stem="drums")
    pin(f.name, "c9894aaabc30db7c.wav")   # pin of current behavior
    pin(fp(f), (2 * BAR, SR, 2, "PCM_16", "9a2ec3ffaae6"))   # pin of current behavior (tamed, as drums are)
    assert _stem(stems, stem="drums", cond=1) == f and _stem(stems, stem="drums", pr=[[0, 8, 2]]) == f


def test_tune_moves_a_vocal_loops_key(lib, monkeypatch):
    """(The tuning itself, Rubber Band or Praat, is left out: the contour and the shift are stand-ins here.)"""
    stems, _ = lib
    from digitalcrate.mix import render as R
    monkeypatch.setattr(R, "contour", lambda track, stem="vocals": (0.01, np.zeros(10)))
    monkeypatch.setattr(R, "_tuned", lambda y, *a, **k: y)
    plain = _stem(stems, stem="vocals")
    tuned = _stem(stems, stem="vocals", tune=dict(amt=1, spd=0, key="C"))
    pin(plain.name, "477d2916a5ac3397.wav")   # pin of current behavior
    pin(tuned.name, "e401f56e4a18c3f3.wav")   # pin of current behavior
    assert _stem(stems, stem="vocals", tune=dict(amt=0.5, spd=0, key="C")) not in (plain, tuned)
    assert _stem(stems, stem="vocals", tune=dict(amt=0, spd=0, key="C")) == plain   # (no strength: no Tune)


# ---------------------------------------------------------------- the Step Slicer (loops.skip_render, skip_loop)

def _slicer(**kw):
    loops = [dict(track=1, bar0=4, n=1, k=1), dict(track=2, bar0=9, n=1, k=1, order=[3, 2, 1, 0] + list(range(4, 16)))]
    seq = [0, 0, 1, 1, 0, -1, 1, 0, 0, 1, 1, 1, 0, 0, -1, 1]
    return dict(dict(stem="skip", loops=loops, seq=seq, res=16, n=1, artist="Kit", title="Song", db=-2), **kw)


def test_a_slicer_renders_and_is_kept_as_before(lib):
    stems, _ = lib
    f = stems.skip_render(_slicer(), BPM)
    pin(f.name, "sk-ba5c473ec5ea801e.wav")   # pin of current behavior
    pin(fp(f), (BAR, SR, 2, "FLOAT", "b88544ee6137"))   # pin of current behavior
    cond = [dict(ab=[1, 2])] + [None] * 4 + [dict(fx="reverse")] + [None] * 10
    v = stems.skip_render(_slicer(cond=cond, fill=2, acc=[1, 0] * 8), BPM)
    pin(v.name, "sk-e931a14cd141a7dc.wav")   # pin of current behavior: Variations and the feel, two passes
    pin(fp(v), (2 * BAR, SR, 2, "FLOAT", "880c8af7bbb8"))   # pin of current behavior


@pytest.mark.parametrize("change, moves", [
    (dict(seq=[0] * 16), True), (dict(res=8, seq=[0, 1] * 4), True), (dict(n=2, seq=[0] * 32), True),
    (dict(loops=[dict(track=1, bar0=5, n=1, k=1)]), True), (dict(loops=[dict(track=1, bar0=4, n=1, k=1, semis=2)]), True),
    (dict(tenv=50), True), (dict(acc=[1, 0] * 8), True), (dict(fill=2), True), (dict(cond=[None] * 3 + [dict(w=0.5)] + [None] * 12), True),
    (dict(cond={3: dict(w=0.5)}), False),      # (the render reads a list only; slicer_live._cond reads a dict too)
    (dict(groove=[0.0] * 16), True),            # (straight is a groove too: in the key, the same audio)
    (dict(artist="Other", title="Other", db=-9, mute=True, eq=[3, 0, 0], dly=0.4), False),
    (dict(key="D"), False),                     # (no melody, no bounced layer: the key is not in it)
    (dict(pitch=[60] * 16), False),             # (a melody is a vocals slicer's)
    (dict(chops=[[0, 0.5]], wheel=3, autotune=False), False),   # (the chopper's fields: not a drum slicer's)
    (dict(pseed=7), False),                     # (a seed alone, with no Variations)
    (dict(loops=[dict(track=1, bar0=4, n=1, k=1, order=list(range(16)))]), False),   # (the loop's own order: none)
])
def test_which_fields_move_a_slicers_key(lib, change, moves):
    stems, _ = lib
    base = _slicer() if "loops" not in change else _slicer(loops=[dict(track=1, bar0=4, n=1, k=1)])
    groove = change.pop("groove", None)
    got = stems.skip_render(dict(base, **change), BPM, groove=groove)
    assert (got.name != stems.skip_render(base, BPM).name) is moves


def test_a_slicer_with_a_bounced_layer_is_keyed_by_the_mixers_key(lib):
    stems, root = lib
    p = _slicer(loops=_slicer()["loops"][:1] + [dict(track=1, bar0=0, n=1, k=1, bounce="Loops/bounce.wav")])
    f = stems.skip_render(p, BPM, key="C")
    pin(f.name, "sk-02963220f8e2e7a9.wav")   # pin of current behavior
    pin(fp(f), (BAR, SR, 2, "FLOAT", "e8f449cfa3af"))   # pin of current behavior
    assert stems.skip_render(p, BPM, key="D") != f
    assert stems.skip_render(p, BPM, key="C", groove=[0.1, 0.0] * 8) != f   # (the groove: in the key; the bounce does not follow it)


# ---------------------------------------------------------------- a bounced layer as a stem part (loops.bounce_render)

def test_a_bounce_renders_and_is_kept_as_before(lib):
    stems, _ = lib
    f = stems.bounce_render("Loops/bounce.wav", BPM)
    pin(f.name, "bn-0c74eda0e48e621e.wav")   # pin of current behavior
    pin(fp(f), (BAR, SR, 2, "PCM_24", "a723881827f1"))   # pin of current behavior (its own tempo: not stretched)
    g = stems.bounce_render("Loops/bounce.wav", BPM, key="D")   # (C to D: a shift, by Signalsmith)
    pin(g.name, "bn-a995ee5e15144e23.wav")   # pin of current behavior
    assert fp(g)[:4] == (BAR, SR, 2, "PCM_24")
    near(levels(g),   # pin of current behavior (Signalsmith: within 0.002)
        [0.0624, 0.0126, 0.0019, 0.0092, 0.0633, 0.0126, 0.0022, 0.009, 0.0633, 0.0126, 0.0027, 0.0089, 0.0633, 0.0126, 0.0029, 0.0086])


@pytest.mark.parametrize("change, moves", [
    (dict(bpm=110), True), (dict(key="D"), True), (dict(semis=0.5), True), (dict(touch=True), True),
    (dict(key="C"), False), (dict(key="Am"), False),   # (already in the key, or its relative minor)
    (dict(semis=0.001), False),
])
def test_which_fields_move_a_bounces_key(lib, change, moves):
    stems, root = lib
    base = stems.bounce_render("Loops/bounce.wav", BPM).name
    if change.pop("touch", False):   # (the file re-cut: a new time)
        os.utime(root / "Loops" / "bounce.wav", (T0 + 60, T0 + 60))
    q = dict(dict(bpm=BPM), **change)
    assert (stems.bounce_render("Loops/bounce.wav", q.pop("bpm"), **q).name != base) is moves


# ---------------------------------------------------------------- the drum rack (loops.rack_render, rack_loop)

def _rack(**kw):
    return dict(dict(stem="rack", n=1, every=1, db=-2, artist="Kit", title="Song", swing=0.2, human=0.3, seed=3, pads=[
        dict(sample="Percussion/kick.wav", kind="kick", steps=[0, 8, 11], vel={"8": 0.5}, flam=[11], db=-3, tune=2,
             start=0.005, end=0.1, choke=1),
        dict(sample="Percussion/hat.wav", kind="hat", steps=[2, 6, 10, 14], decay=0.03, choke=1),
        dict(sample="Percussion/snare.wav", kind="snare", steps=[4, 12], db=-1),
        dict(sample="Percussion/snare.wav", kind="snare", steps=[7], mute=True)]), **kw)


def test_a_rack_renders_and_is_kept_as_before(lib):
    stems, _ = lib
    f = stems.rack_render(_rack(), BPM)
    pin(f.name, "rk-dc3c1b6519fe7f40.wav")   # pin of current behavior
    pin(fp(f), (BAR, SR, 2, "PCM_24", "4dec5b531139"))   # pin of current behavior
    g = stems.rack_render(_rack(), BPM, groove=[0.0, 0.2] * 8)
    pin(g.name, "rk-1f94ffb4ba2088b2.wav")   # pin of current behavior: on the Master Groove
    pin(fp(g), (BAR, SR, 2, "PCM_24", "abbe85d0e7e0"))   # pin of current behavior
    v = stems.rack_render(_rack(fill=2, vary=50, pseed=4), BPM)
    pin(v.name, "rk-9fd4652541a0245c.wav")   # pin of current behavior: its Variations, its passes in one loop
    pin(fp(v), (2 * BAR, SR, 2, "PCM_24", "0a4cdc46d106"))   # pin of current behavior


@pytest.mark.parametrize("change, moves", [
    (dict(swing=0.3), True), (dict(human=0), True), (dict(seed=4), True), (dict(n=2), True), (dict(every=2), True),
    (dict(fill=2), True), (dict(bpm=101), True), (dict(groove=[0.1, 0.0] * 8), True), (dict(touch=True), True),
    (dict(pad=dict(steps=[0, 8])), True), (dict(pad=dict(db=0)), True), (dict(pad=dict(tune=0)), True),
    (dict(pad=dict(kind="perc")), True),       # (every pad field is in the key, even one the render does not read)
    (dict(db=-9, mute=True, eq=[3, 0, 0], artist="Other", rev=0.5), False),
    (dict(groove=[0.0] * 16), False),          # (a groove that moves nothing: none)
    (dict(pseed=9), True),                     # (a Variations seed with no Variations: in the key all the same)
])
def test_which_fields_move_a_racks_key(lib, change, moves):
    stems, root = lib
    base = stems.rack_render(_rack(), BPM).name
    p, bpm, groove = _rack(), change.pop("bpm", BPM), change.pop("groove", None)
    if change.pop("touch", False):
        os.utime(root / "Percussion" / "hat.wav", (T0 + 60, T0 + 60))
    p["pads"][0].update(change.pop("pad", {}))
    p.update(change)
    assert (stems.rack_render(p, bpm, groove=groove).name != base) is moves


# ---------------------------------------------------------------- one-shots and pads (loops.shot_render, oneshot_loop)

def _shot(**kw):
    return dict(dict(stem="oneshot", sample="Vox/note.wav", steps=[0, 4, 10], n=1, every=1, trim=[0.05, 0.9], fin=5,
                     fout=10, off=2, ct=10, gate={"10": 0.5}, db=-3, artist="Singer", title="Song"), **kw)


def _pad(**kw):
    return dict(dict(stem="pad", sample="Pads/pad.wav", steps=[0, 24], n=2, every=1, trim=[0.1, 0.95], hold=True, db=-3),
                **kw)


def test_a_one_shot_renders_and_is_kept_as_before(lib):
    stems, _ = lib
    f = stems.shot_render(_shot(), BPM, None)
    pin(f.name, "sl-883b02c194beb729.wav")   # pin of current behavior
    pin(fp(f), (BAR, SR, 2, "PCM_24", "1148b0e668b5"))   # pin of current behavior (Re-Pitch: bit-stable)
    b = stems.shot_render(_shot(back=True, every=2), BPM, None)
    pin(b.name, "sl-f41d5d30ccd3bc19.wav")   # pin of current behavior
    pin(fp(b), (2 * BAR, SR, 2, "PCM_24", "250d774b1102"))   # pin of current behavior
    # warped to a length: its piece kept under a name of its own, then placed (Signalsmith: its levels closely)
    w = stems.oneshot_warp("Vox/note.wav", None, [0.05, 0.9], 2, BPM, 2.1)
    pin(w.name, "os-e2a558ec53660059.wav")   # pin of current behavior
    assert fp(w)[:4] == (int(round(2 * 60 / BPM * SR)), SR, 2, "PCM_24")
    near(levels(w, 8),   # pin of current behavior (Signalsmith: within 0.002)
        [0.2354, 0.2049, 0.1707, 0.1421, 0.1164, 0.0968, 0.0801, 0.0586])
    g = stems.shot_render(_shot(warp=2), BPM, None)
    pin(g.name, "sl-934ee572414314b0.wav")   # pin of current behavior
    near(levels(g),   # pin of current behavior (Signalsmith: within 0.002)
        [0.235, 0.2049, 0.1707, 0.1421, 0.2795, 0.2719, 0.2315, 0.18, 0.1164, 0.0968, 0.2596, 0.2121, 0.1707, 0.1392, 0.0, 0.0])


def test_a_pad_renders_and_is_kept_as_before(lib):
    stems, _ = lib
    f = stems.shot_render(_pad(), BPM, "C")
    pin(f.name, "sl-f0acc2a18aba8a68.wav")   # pin of current behavior
    pin(fp(f), (2 * BAR, SR, 2, "PCM_24", "93c59cc9d8f9"))   # pin of current behavior: held round a loop made from the piece
    a = stems.shot_render(_pad(pr=[[8, 16, 3]]), BPM, "C")   # (an area: Signalsmith shifts it)
    pin(a.name, "sl-a93df259742532a4.wav")   # pin of current behavior
    near(levels(a),   # pin of current behavior (Signalsmith: within 0.002)
        [0.0816, 0.0821, 0.0809, 0.0817, 0.0817, 0.0816, 0.0817, 0.0814, 0.0817, 0.0813, 0.0819, 0.0814, 0.0816, 0.0821, 0.0809, 0.0816])


@pytest.mark.parametrize("change, moves", [
    (dict(steps=[0, 4]), True), (dict(every=2), True), (dict(n=2), True), (dict(trim=[0, 1]), True), (dict(off=3), True),
    (dict(ct=0), True), (dict(fin=9), True), (dict(fout=0), True), (dict(back=True), True), (dict(hold=True), True),
    (dict(gate={}), True), (dict(pr=[[0, 4, 2]]), True), (dict(warp=2), True), (dict(bpm=101), True), (dict(key="D"), True),
    (dict(touch=True), True),
    (dict(db=-9, mute=True, eq=[3, 0, 0], artist="Other", rev=0.5, semis=4), False),
    (dict(groove=[0.1, 0.0] * 8, swing=0.3), False),   # (known bug, phase 5: one-shots ignore the Master Groove)
])
def test_which_fields_move_a_one_shots_key(lib, change, moves):
    stems, root = lib
    base = stems.shot_render(_shot(), BPM, None).name
    bpm, key = change.pop("bpm", BPM), change.pop("key", None)
    if change.pop("touch", False):
        os.utime(root / "Vox" / "note.wav", (T0 + 60, T0 + 60))
    assert (stems.shot_render(_shot(**change), bpm, key).name != base) is moves


def test_one_shots_ignore_the_master_groove():
    """Known bug, left for phase 5 of the plan (it changes the sound): a one-shot or pad has no groove to follow, in
    the play strip's render or the Live set. Pinned so the fix is a choice, not an accident."""
    import inspect
    from digitalcrate.mix import loops
    assert "groove" not in inspect.signature(loops.shot_render).parameters
    assert "groove" not in inspect.signature(loops.oneshot_loop).parameters
    assert "groove" not in loops.SHOT_KEYS


# ---------------------------------------------------------------- the Vocal Chopper (vchop.material, vchop_loop)

CHOPS = [[0.02, 0.12], [0.3, 0.42], [0.55, 0.6], [0.8, 0.95]]


def _chopper(part, **kw):
    seq = [0, 0, 1, -1, 2, 2, 2, -1, 3, -1, 1, 1, -1, 0, 3, 3]
    return dict(dict(part, seq=seq, key="C", autotune=False, chops=CHOPS, handChops=True, db=-1), **kw)


def test_a_chopper_renders_and_is_kept_as_before(vc):
    """Tune off and the chops by hand: the render is the material cut and placed (numpy alone), so bit-stable; the
    proposed chops and sung notes (pYIN) do not reach it."""
    stems, part, wavs, made = vc
    m = stems.material(part["loops"], 1, 16, VC_BPM)
    pin(m["sig"], "18217c565e895937")   # pin of current behavior: the material's key (vc-<sig>.wav, .json)
    pin(fp(m["file"]), (168020, SR, 2, "FLOAT", "6368d3d967f7"))   # pin of current behavior
    f = stems.skip_render(_chopper(part), VC_BPM)
    pin(f.name, "sk-ce0aeca0193c6389.wav")   # pin of current behavior
    pin(fp(f), (int(round(240 / VC_BPM * SR)), SR, 2, "FLOAT", "bd389ec27ff9"))   # pin of current behavior
    v = stems.skip_render(_chopper(part, wheel=2, cond=[None, None, dict(fx="reverse")] + [None] * 13, acc=[1, 0] * 8), VC_BPM)
    pin(v.name, "sk-e68dd16d1dbc6ecd.wav")   # pin of current behavior: the wheel (tape-style), an effect, accents
    pin(fp(v), (2 * int(round(240 / VC_BPM * SR)), SR, 2, "FLOAT", "64682a96e544"))   # pin of current behavior


@pytest.mark.parametrize("change, moves", [
    (dict(seq=[0] * 16), True), (dict(chops=CHOPS[:3]), True), (dict(wheel=3), True), (dict(autotune=True), True),
    (dict(key="D"), True), (dict(acc=[1, 0] * 8), True), (dict(formant="keep"), True),
    (dict(groove=[0.1, 0.0] * 8), True),       # (in the key; the audio is the same: known bug, below)
    (dict(artist="Other", db=-9, mute=True, eq=[3, 0, 0]), False),
    (dict(pseed=5), False),                    # (a seed alone)
    (dict(tenv=40), False),                    # (a chopper has no Transients)
])
def test_which_fields_move_a_choppers_key(vc, change, moves):
    stems, part, wavs, made = vc
    groove = change.pop("groove", None)
    key = change.get("key")
    got = stems.skip_render(_chopper(part, **change), VC_BPM, groove=groove, key=key)
    assert (got.name != stems.skip_render(_chopper(part), VC_BPM).name) is moves


def test_a_chopper_ignores_the_groove_it_is_given(vc):
    """Known bug, left for phase 5 of the plan (it changes the sound): skip_render keys a chopper by the groove and
    passes it down, but material() and vchop_loop place every hit on the grid. Pinned so the fix is a choice."""
    stems, part, wavs, made = vc
    a = stems.skip_render(_chopper(part), VC_BPM)
    b = stems.skip_render(_chopper(part), VC_BPM, groove=[0.0, 0.3] * 8)
    assert a != b and fp(a) == fp(b)
    m = lambda **kw: stems.material(part["loops"], 1, 16, VC_BPM, **kw)["sig"]
    assert m(groove=[0.0, 0.3] * 8) == m()


# ---------------------------------------------------------------- signatures (strip.part_sig, same_audio)

def _stem_part(**kw):
    return dict(dict(stem="other", track=1, bar0=4, n=2, k=1, off=0, ct=0, db=-2, eq=[0, 0, 0]), **kw)


def test_each_kinds_signature_is_as_before():
    """BL.partSig on the server (mix/strip.py, the play strip's "this track changed"): one literal a kind."""
    from digitalcrate.mix import strip as S
    sig = lambda p: hashlib.sha1(S.part_sig(p).encode()).hexdigest()[:12]
    pin(S.part_sig(_stem_part()),   # pin of current behavior
        '[1, null, null, null, null, 0, 0, 0, 4, 2, 1, 0, 0, -2, false, [0, 0, 0], 0, "1/8", 0.35, true, true, 0, true, 0.0, false]')
    pin(sig(_stem_part(cut=[[4, 1], [9, 0.5, True]], xf=30, pr=[[0, 8, 2]], fadein=1, tenv=40, cond=1)), "fbfb5858aebd")   # pin of current behavior
    pin(sig(_shot()), "d3c7157b2771")   # pin of current behavior
    pin(sig(_pad()), "5ac03ffe302c")   # pin of current behavior
    pin(sig(_rack()), "9b9951f65760")   # pin of current behavior
    pin(sig(dict(_slicer(), track=None)), "767164f2c19b")   # pin of current behavior
    pin(sig(dict(_slicer(), track=None, **{"from": "vocals"}, chops=CHOPS, wheel=2)), "bb98759188e2")   # pin of current behavior


@pytest.mark.parametrize("kind, change, same", [
    ("stem", dict(db=-9, eq=[3, 0, 0], rev=0.4), True),
    ("stem", dict(bar0=5), False), ("stem", dict(ct=10), False), ("stem", dict(cut=[[4, 2]]), False),
    ("stem", dict(tune=dict(amt=1)), True),         # (Tune is not in it)
    ("stem", dict(bounce="Loops/bounce.wav"), True),   # (nor a stem part's bounced file: the page's partSig has it)
    ("shot", dict(db=-9), False),          # (a one-shot's level is in its signature; a stem's and a slicer's are not)
    ("shot", dict(steps=[0]), False), ("shot", dict(off=3), False),
    ("rack", dict(db=-9), True), ("rack", dict(swing=0.4), False),
    ("skip", dict(db=-9), True), ("skip", dict(seq=[0] * 16), False), ("skip", dict(tenv=40), False),
    # (a layer's bounce is in it since phase 1: it plays its file, not its song's bars, as the page's BL.skipSig has it;
    # before, a strip export carried the old layer's audio into the snapshot that bounced it. Signatures name no file.)
    ("skip", dict(loops=[dict(track=1, bar0=4, n=1, k=1, bounce="Loops/bounce.wav")]), False),
])
def test_which_fields_tell_the_strip_a_track_changed(kind, change, same):
    from digitalcrate.mix import strip as S
    base = {"stem": _stem_part, "shot": _shot, "rack": lambda **k: dict(_rack(**k), track=None),
            "skip": lambda **k: dict(_slicer(**k), track=None)}[kind]
    a = base(loops=[dict(track=1, bar0=4, n=1, k=1)]) if "loops" in change else base()   # (the same layer without its bounce)
    assert S.same_audio(a, base(**change)) is same


# ---------------------------------------------------------------- the Live export's own names (live_export, slicer_live)

def test_the_live_exports_file_names_are_as_before(lib, tmp_path):
    """The names a Live set's files are written under, which a re-export reuses: a rack pad's sample copy, a slicer's
    layer (named by a hash of its audio), a file's digest (an effects render's name)."""
    from digitalcrate.mix import live_export as LE, slicer_live as SL
    stems, root = lib
    parts = tmp_path / "parts"
    parts.mkdir()
    reg = dict(pads=[], keys={}, names=set(), seen={})
    notes = LE._rack_pads_midi(dict(_rack(), track=None), reg, parts)
    pin(sorted(f.name for f in parts.iterdir()),   # pin of current behavior
        ['Rack - hat 93abc0.wav', 'Rack - kick 257ce9.wav', 'Rack - snare 2b9e34.wav'])
    pin(sorted(notes.items()), [((0, 0), 36), ((1, 0), 37), ((2, 0), 38), ((3, 0), 39)])   # pin of current behavior
    (tmp_path / "bytes").write_bytes(bytes(range(256)) * 9000)   # (not a WAV: libsndfile stamps the time in a float WAV's PEAK chunk)
    pin(LE._digest(tmp_path / "bytes"), "a1a2f551")   # pin of current behavior
    reg = dict(pads=[], keys={})
    notes, beats = SL.build(_slicer(), BPM, parts, reg, tmp_path, key="C")
    pin(sorted(f.name for f in parts.glob("Slicer - *")),   # pin of current behavior
        ['Slicer - Kit - Song L1 0f78ca5f.wav', 'Slicer - Kit - Song L2 4bbafb3f.wav'])
    pin((len(notes), beats, [x["name"] for x in reg["pads"]][:4]),   # pin of current behavior
        (14, 4.0, ['L1 chop 1', 'L1 chop 2', 'L2 chop 2', 'L2 chop 1']))


# ---------------------------------------------------------------- the bug fixed here: a bounced layer in "chops"

@pytest.mark.parametrize("track", [None, 2])   # (a library loop put in a row has no song; one bounced from a slicer has its first song)
def test_a_bounced_slicer_layer_goes_to_live_as_chops_of_the_bounce(lib, tmp_path, track):
    """Export slicers="chops": a bounced layer plays the bounce, as the mixer and the audio export play it (skip_loop:
    bounce_render at the tempo and in the key, level-matched), not nothing and not its song's bars."""
    import soundfile as sf
    from digitalcrate.mix import loops as L, slicer_live as SL
    stems, root = lib
    p = _slicer(loops=_slicer()["loops"][:1] + [dict(track=track, bar0=0, n=1, k=1, bounce="Loops/bounce.wav")])
    parts = tmp_path / "parts"
    parts.mkdir()
    reg = dict(pads=[], keys={})
    notes, beats = SL.build(p, BPM, parts, reg, tmp_path, key="C")
    l2 = [x for x in reg["pads"] if x["name"].startswith("L2 ")]
    assert l2, [x["name"] for x in reg["pads"]]
    want, _ = sf.read(str(L.bounce_render("Loops/bounce.wav", BPM, "C")), dtype="float32", always_2d=True)
    want = want.T * L.skip_gain(want.T)
    got, _ = sf.read(str(l2[0]["file"]), dtype="float32", always_2d=True)
    assert got.T.shape == want.shape and np.allclose(got.T, want, atol=1e-6)
    keys = {x["note"] for x in l2}
    assert sorted(round(t * 4) for t, k, *_ in notes if k in keys) == [s for s, i in enumerate(p["seq"]) if i == 1]
