"""Phase 5 of docs/plans/component-library.md: more of each pattern kind's render pinned before its renderer moved onto
the one hit renderer (mix/hits.py), so the move is checked against more than test_kind_pins.py's handful of cases:
Variations, fills, chokes, flams, takes and pins, stutters, glides, held pads with areas, effects per chop, several
passes, odd lengths. Each case calls the loop function itself (rack_loop, skip_loop, oneshot_loop, vchop_loop), so no
cache name is involved; the cache names stay pinned in test_kind_pins.py.

A hash of the samples where the render is numpy alone; length and a level per 16th where Signalsmith Stretch shapes
it. A literal below is a pin of current behavior: change it only on purpose (HIT_RECORD=1 with pytest -s prints what
each case gets)."""
import os

import numpy as np
import pytest

from conftest import SR
from test_kind_pins import BPM, _write_wav, fp, levels, lib  # noqa: F401  (its fixture: two songs, a scratch library)
from test_vocal_chopper_server import BPM as VC_BPM, vc  # noqa: F401  (its fixture: two sung loops)


def check(name, got, want=None, tol=2e-3):
    if os.environ.get("HIT_RECORD"):
        print(f"HIT {name!r}: {got!r},")
        return
    want = PINS[name] if want is None else want
    if isinstance(got, tuple) and len(got) == 2 and isinstance(got[1], list):   # (frames, levels): Signalsmith shaped it
        assert got[0] == want[0] and np.allclose(got[1], want[1], atol=tol), (name, got)
    else:
        assert got == want, (name, got)


def _more_samples(root):
    """Takes for the rack's pads and a long tail (a hit that rings past the loop's end, more than once round)."""
    n = int(0.09 * SR)
    t = np.arange(n) / SR
    for name, hz in (("kick2", 85), ("kick3", 55), ("hat2", 9000)):
        y = (0.4 * np.sin(2 * np.pi * hz * t) * np.exp(-t * 30) * np.minimum(1, t / 0.002)).astype(np.float32)
        y = np.concatenate([np.zeros(int(0.004 * SR), np.float32), y])   # (a little silence before its hit: hit_start finds it)
        _write_wav(root / "Percussion" / f"{name}.wav", np.stack([y, 0.9 * y]))
    t = np.arange(int(5.5 * SR)) / SR
    y = (0.3 * np.sin(2 * np.pi * 110 * t) * np.exp(-0.4 * t)).astype(np.float32)
    _write_wav(root / "Percussion" / "boom.wav", np.stack([y, y]))


# ---------------------------------------------------------------- the drum rack (loops.rack_loop)

def _rack(**kw):
    return dict(dict(n=1, every=1, swing=0.2, human=0.3, seed=3, pads=[
        dict(sample="Percussion/kick.wav", steps=[0, 8, 11], vel={"8": 0.5}, flam=[11], db=-3, tune=2, start=0.005, end=0.1, choke=1),
        dict(sample="Percussion/hat.wav", steps=[2, 6, 10, 14], decay=0.03, choke=1),
        dict(sample="Percussion/snare.wav", steps=[4, 12], db=-1),
        dict(sample="Percussion/snare.wav", steps=[7], mute=True)]), **kw)


def _pads(*more):
    p = _rack()
    p["pads"] = [dict(x) for x in p["pads"]] + list(more)
    return p


RACKS = {
    "plain": dict(swing=0, human=0, pads=[dict(sample="Percussion/kick.wav", steps=[0, 4, 8, 12])]),
    "base": {},
    "groove": dict(groove=[0.0, 0.25, 0.05, 0.15] * 4),
    "takes": dict(pads=[dict(sample="Percussion/kick.wav", steps=[0, 3, 6, 8, 11, 14], takes=["Percussion/kick2.wav", "Percussion/kick3.wav"],
                             pins={"6": 2, "14": 0}, tune=-3),
                        dict(sample="Percussion/hat.wav", steps=list(range(1, 16, 2)), takes=["Percussion/hat2.wav"], order="shuffle", seed=7,
                             vel={"5": 0.3, "9": 0.7}, decay=0.05)]),
    "chokes": dict(swing=0, human=0, pads=[
        dict(sample="Percussion/boom.wav", steps=[0, 6], choke=2),
        dict(sample="Percussion/hat.wav", steps=[3, 9, 13], choke=2, flam=[9]),
        dict(sample="Percussion/kick.wav", steps=[4], choke=3, end=0.05, tune=7),
        dict(sample="Percussion/snare.wav", steps=[12], choke=3)]),
    "rings round": dict(swing=0, human=0, pads=[dict(sample="Percussion/boom.wav", steps=[15], db=-6),
                                                dict(sample="Percussion/kick.wav", steps=[0])]),
    "stutter": dict(pads=[dict(sample="Percussion/kick.wav", steps=[0, 8], cond=[dict(fx="stutter", fxn=3)] + [None] * 7 + [dict(ab=[2, 2])] + [None] * 7),
                          dict(sample="Percussion/snare.wav", steps=[4, 12], cond=[None] * 12 + [dict(fx="stutter", fxn=4, fw=1)] + [None] * 3, flam=[4])]),
    "vary drift": dict(vary=60, drift=30, pseed=5, fill=4),
    "two bars every 2": dict(n=2, every=2, pads=[dict(sample="Percussion/kick.wav", steps=[0, 10, 21, 31], tune=-12, decay=0.2),
                                                 dict(sample="Percussion/hat.wav", steps=list(range(0, 32, 3)), start=0.01, end=0.04)]),
}


@pytest.mark.parametrize("case", list(RACKS))
@pytest.mark.parametrize("bpm", [BPM, 93.7])
def test_a_rack_renders_as_before(lib, tmp_path, case, bpm):
    stems, root = lib
    _more_samples(root)
    q = dict(RACKS[case])
    groove = q.pop("groove", None)
    p = _rack(**q)
    out = tmp_path / "rk.wav"
    beats = stems.rack_loop(p, bpm, out, groove=groove)
    check(f"rack {case} {bpm}", (beats, fp(out)))


def test_a_racks_voice_is_as_before(lib):
    """loops._rk_voice, which livecal and test_units call on their own."""
    stems, root = lib
    import soundfile as sf
    y = sf.read(str(root / "Percussion" / "kick.wav"), dtype="float32", always_2d=True)[0].T
    for name, x, take, v in (("plain", {}, False, 1.0), ("tuned", dict(tune=5, db=-4), False, 0.7), ("decay", dict(decay=0.02, tune=-2), False, 1.0),
                             ("end", dict(start=0.01, end=0.07), False, 0.5), ("take", dict(start=0.05), True, 0.9)):
        z = stems._rk_voice(x, y, take, v)
        import hashlib
        check(f"voice {name}", (z.shape, str(z.dtype), hashlib.sha1(np.ascontiguousarray(z).tobytes()).hexdigest()[:12]))


# ---------------------------------------------------------------- the Step Slicer (loops.skip_loop) and its layers for Live

def _slicer(**kw):
    loops = [dict(track=1, bar0=4, n=1, k=1), dict(track=2, bar0=9, n=1, k=1, order=[3, 2, 1, 0] + list(range(4, 16)))]
    seq = [0, 0, 1, 1, 0, -1, 1, 0, 0, 1, 1, 1, 0, 0, -1, 1]
    return dict(dict(loops=loops, seq=seq, res=16, n=1), **kw)


C16 = lambda **at: [at.get(str(s)) for s in range(16)]

SLICERS = {
    "base": {},
    "other stem": {"from": "other"},
    "low": {"from": "low"},
    "whole loop": dict(seq=[0] * 16),
    "round the end": dict(seq=[1, 1, 0, 0, -1, 0, 0, 0, 1, 1, 1, 1, -1, 0, 1, 1], loops=[dict(track=1, bar0=4, n=1, k=1),
                                                                                       dict(track=2, bar0=9, n=1, k=1, order=[14, 15] + list(range(2, 14)) + [12, 13])]),
    "chop taken out": dict(loops=[dict(track=1, bar0=4, n=1, k=1, order=[0, 1, -1, 3] + list(range(4, 16))), dict(track=2, bar0=9, n=1, k=1)]),
    "transients": dict(tenv=40),
    "groove": dict(groove=[0.0, 0.3] * 8),
    "eighths two bars": dict(res=8, n=2, seq=[0, 1, 1, 0, -1, 0, 1, 1, 0, 0, 1, -1, 1, 0, 0, 1],
                             loops=[dict(track=1, bar0=2, n=2, k=1), dict(track=2, bar0=6, n=2, k=1)]),
    "feel": dict(acc=[1, 0, 0, 1] * 4, accAmt=80),
    "effects": dict(cond=C16(**{"1": dict(fx="stutter", fxn=3), "4": dict(fx="reverse"), "8": dict(fx="repeat"), "12": dict(w=0.4)})),
    "passes": dict(cond=C16(**{"0": dict(ab=[1, 2]), "3": dict(ab=[2, 4]), "6": dict(ab="fill"), "9": dict(ab="nofill", fx="stutter")}), fill=4, pseed=3),
    "vary drift": dict(vary=50, drift=25, pseed=2),
    "track rule": dict(acond=dict(w=0.7), pseed=9, acc=[0, 1] * 8),
}


@pytest.mark.parametrize("case", list(SLICERS))
@pytest.mark.parametrize("bpm", [BPM, 97.3])
def test_a_slicer_renders_as_before(lib, tmp_path, case, bpm):
    stems, _ = lib
    q = dict(SLICERS[case])
    groove = q.pop("groove", None)
    out = tmp_path / "sk.wav"
    beats = stems.skip_loop(_slicer(**q), bpm, out, groove=groove)
    check(f"slicer {case} {bpm}", (beats, fp(out)))


@pytest.mark.parametrize("case", ["base", "low", "transients", "effects", "passes"])
def test_a_slicers_layers_for_live_are_as_before(lib, tmp_path, case):
    """slicer_live._layer_audio: each layer's loop as the audio render plays it, written for Live's Simplers."""
    import hashlib
    from digitalcrate.mix import slicer_live as SL
    stems, _ = lib
    p = _slicer(**SLICERS[case])
    got = []
    for i in range(2):
        y, tuned = SL._layer_audio(p, i, 97.3)
        got.append((y.shape, tuned, hashlib.sha1(np.ascontiguousarray(y).tobytes()).hexdigest()[:12]))
    notes, beats = SL.build(p, 97.3, tmp_path, dict(pads=[], keys={}), tmp_path, key="C")
    check(f"layers {case}", (got, len(notes), beats))


# ---------------------------------------------------------------- the Vocal Chopper (vchop.vchop_loop)

CHOPS = [[0.02, 0.12], [0.3, 0.42], [0.55, 0.6], [0.8, 0.95]]


def _chopper(part, **kw):
    seq = [0, 0, 1, -1, 2, 2, 2, -1, 3, -1, 1, 1, -1, 0, 3, 3]
    return dict(dict(part, seq=seq, key="C", autotune=False, chops=CHOPS, handChops=True), **kw)


CHOPPERS = {
    "base": {},
    "wheel": dict(wheel=-3),
    "effects": dict(cond=C16(**{"0": dict(fx="reverse"), "2": dict(fx="glide", gd=5), "4": dict(fx="pitch", ps=-5),
                                "8": dict(fx="repeat"), "10": dict(fx="stutter", fxn=3)})),
    "chop effects": dict(ccond=[dict(fx="reverse"), None, dict(fx="glide", gd=-4), None]),
    "passes": dict(cond=C16(**{"0": dict(ab=[1, 2]), "4": dict(ab=[2, 3]), "8": dict(ab="fill"), "13": dict(w=0.5)}), fill=2, pseed=6),
    "vary drift": dict(vary=40, drift=20, pseed=3),
    "feel": dict(acc=[1, 0, 1, 1] * 4, accAmt=30),
    "offsets": dict(trans=3, coff=[2, -1, None, 12], wheel=1),
    "notes again": dict(nst=[0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1]),
    "keep formant": dict(formant="keep", wheel=4),
    "two bars eighths": dict(n=2, res=8, seq=[0, 1, -1, 2, 3, 3, -1, 1, 0, 0, 2, -1, 3, 1, 1, -1]),
}


@pytest.mark.parametrize("case", list(CHOPPERS))
@pytest.mark.parametrize("bpm", [VC_BPM, 111.1])
def test_a_chopper_renders_as_before(vc, tmp_path, case, bpm):
    """Tune off and the chops by hand: numpy alone, so hashed."""
    stems, part, wavs, made = vc
    out = tmp_path / "vc.wav"
    beats = stems.vchop_loop(_chopper(part, **CHOPPERS[case]), bpm, out)
    check(f"chopper {case} {bpm}", (beats, fp(out)))


def test_a_tuned_chopper_renders_as_before(vc, tmp_path):
    """Tune on: slicetune.tune_bake shapes the hits (pinned closely, as Signalsmith-shaped audio is)."""
    stems, part, wavs, made = vc
    out = tmp_path / "vc.wav"
    beats = stems.vchop_loop(_chopper(part, autotune=True, tune=dict(amt=1, spd=40), wheel=2), VC_BPM, out)
    check("chopper tuned", (beats, levels(out)))


def test_a_chop_hit_is_as_before():
    """vchop.hit_audio on its own (the Live export and the tests call it): reverse, a stutter, a bend with a glide, accents."""
    import hashlib
    from digitalcrate.mix import vchop as V
    t = np.arange(9000) / SR
    z = np.stack([np.sin(2 * np.pi * 330 * t), 0.5 * np.sin(2 * np.pi * 440 * t)]).astype(np.float32)
    for name, a in (("plain", (z, 6000, None)), ("short", (z[:, :2500], 6000, None, 70)), ("reverse", (z, 7000, {"fx": "reverse"}, 120)),
                    ("stutter", (z, 8000, {"fx": "stutter", "n": 3}, 90)),
                    ("bend", (z, 8000, None, 100, [0, 2, 2, -1], 2000, 0.01)), ("bend hard", (z, 8000, None, 100, [0, 3, -2, 0], 2000, 0.0))):
        y = V.hit_audio(*a)
        check(f"hit {name}", (y.shape, str(y.dtype), hashlib.sha1(np.ascontiguousarray(y).tobytes()).hexdigest()[:12]))


# ---------------------------------------------------------------- one-shots and pads (loops.oneshot_loop)

def _shot(**kw):
    return dict(dict(sample="Vox/note.wav", steps=[0, 4, 10], n=1, every=1, trim=[0.05, 0.9], fin=5, fout=10, off=2, ct=10), **kw)


def _pad(**kw):
    return dict(dict(sample="Pads/pad.wav", steps=[0, 24], n=2, every=1, trim=[0.1, 0.95], hold=True), **kw)


SHOTS = {   # (Re-Pitch and numpy: hashed)
    "plain": dict(off=0, ct=0, trim=[0, 1], fin=0, fout=0),
    "gates": dict(gate={"0": 0.25, "4": 0.5, "10": 0.125}),
    "back every 2": dict(back=True, every=2, steps=[1, 7, 13]),
    "long fades": dict(fin=80, fout=200, steps=[0, 8]),
    "stale step": dict(steps=[3, 15, 16, 40]),
    "rings round": dict(sample="Percussion/boom.wav", steps=[2, 14], off=-3, trim=[0, 1]),
    "pad": dict(_pad=True),
    "pad one hit": dict(_pad=True, steps=[8]),
    "pad one hit every 2": dict(_pad=True, steps=[8], every=2),
    "pad back": dict(_pad=True, back=True, off=-2),
    "pad held areas": dict(_pad=True, steps=[0, 16], pr=[[4, 12, 3], [20, 28, -2]]),
    "pad held quarter areas": dict(_pad=True, steps=[0], pr=[[2.25, 6.5, 5]]),
    "held shot": dict(hold=True, steps=[0, 6, 9]),
}
SHOTS_SS = {   # (an area on a ringing hit, or a warp: Signalsmith, pinned closely)
    "ring areas": dict(steps=[0, 6], pr=[[2, 5, 4], [9, 12, -3]]),
    "warp": dict(warp=1, steps=[0, 8, 12], back=True),
}


def _shot_part(q):
    q = dict(q)
    return _pad(**{k: v for k, v in q.items() if k != "_pad"}) if q.pop("_pad", False) else _shot(**q)


@pytest.mark.parametrize("case", list(SHOTS))
@pytest.mark.parametrize("bpm", [BPM, 131.3])
def test_a_one_shot_renders_as_before(lib, tmp_path, case, bpm):
    stems, root = lib
    _more_samples(root)
    out = tmp_path / "sl.wav"
    beats = stems.oneshot_loop(_shot_part(SHOTS[case]), bpm, "C", out)
    check(f"shot {case} {bpm}", (beats, fp(out)))


@pytest.mark.parametrize("case", list(SHOTS_SS))
def test_a_stretched_one_shot_renders_as_before(lib, tmp_path, case):
    stems, root = lib
    out = tmp_path / "sl.wav"
    beats = stems.oneshot_loop(_shot_part(SHOTS_SS[case]), BPM, "C", out)
    check(f"shot {case}", (beats, levels(out)))


PINS = {   # pin of current behavior (recorded before the move to mix/hits.py)
    'rack plain 100': (4, (105840, 44100, 2, 'PCM_24', '050f16686e5c')),
    'rack base 100': (4, (105840, 44100, 2, 'PCM_24', '4dec5b531139')),
    'rack groove 100': (4, (105840, 44100, 2, 'PCM_24', 'c21351cf97ec')),
    'rack takes 100': (16, (423360, 44100, 2, 'PCM_24', '27597320a6aa')),
    'rack chokes 100': (4, (105840, 44100, 2, 'PCM_24', '6ef24af697f2')),
    'rack rings round 100': (4, (105840, 44100, 2, 'PCM_24', 'c08b464c9712')),
    'rack stutter 100': (8, (211680, 44100, 2, 'PCM_24', '74dc1bfac51b')),
    'rack vary drift 100': (16, (423360, 44100, 2, 'PCM_24', 'c119294d2c29')),
    'rack two bars every 2 100': (16, (423360, 44100, 2, 'PCM_24', '7e3fc37061e1')),
    'rack plain 93.7': (4, (112956, 44100, 2, 'PCM_24', 'c5c2a8839fac')),
    'rack base 93.7': (4, (112956, 44100, 2, 'PCM_24', '21fa06295c10')),
    'rack groove 93.7': (4, (112956, 44100, 2, 'PCM_24', '7afe77cb892c')),
    'rack takes 93.7': (16, (451825, 44100, 2, 'PCM_24', 'eb90a62e1602')),
    'rack chokes 93.7': (4, (112956, 44100, 2, 'PCM_24', 'dbbf67b5694b')),
    'rack rings round 93.7': (4, (112956, 44100, 2, 'PCM_24', '6df6ffd80b9d')),
    'rack stutter 93.7': (8, (225912, 44100, 2, 'PCM_24', 'c42121f83d65')),
    'rack vary drift 93.7': (16, (451825, 44100, 2, 'PCM_24', 'a2c0cc6a42b1')),
    'rack two bars every 2 93.7': (16, (451825, 44100, 2, 'PCM_24', '143e3809426d')),
    'voice plain': ((2, 5292), 'float32', '726698c80d9c'),
    'voice tuned': ((2, 3964), 'float32', '57b5211e411b'),
    'voice decay': ((2, 1323), 'float32', 'd4ab345533de'),
    'voice end': ((2, 2646), 'float32', '65153c978538'),
    'voice take': ((2, 5292), 'float32', 'e163a39ae316'),
    'slicer base 100': (4, (105840, 44100, 2, 'FLOAT', 'b88544ee6137')),
    'slicer other stem 100': (4, (105840, 44100, 2, 'FLOAT', 'aa51a8c0bf98')),
    'slicer low 100': (4, (105840, 44100, 2, 'FLOAT', 'b88544ee6137')),
    'slicer whole loop 100': (4, (105840, 44100, 2, 'FLOAT', 'f0f0faab968e')),
    'slicer round the end 100': (4, (105840, 44100, 2, 'FLOAT', '5dfb69ff0016')),
    'slicer chop taken out 100': (4, (105840, 44100, 2, 'FLOAT', '15ef4b3851fc')),
    'slicer transients 100': (4, (105840, 44100, 2, 'FLOAT', 'd3a934aa8d31')),
    'slicer groove 100': (4, (105840, 44100, 2, 'FLOAT', 'b88544ee6137')),
    'slicer eighths two bars 100': (8, (211680, 44100, 2, 'FLOAT', '37a76ff39c79')),
    'slicer feel 100': (4, (105840, 44100, 2, 'FLOAT', '933dd396ca3c')),
    'slicer effects 100': (8, (211680, 44100, 2, 'FLOAT', 'bb924da386f4')),
    'slicer passes 100': (16, (423360, 44100, 2, 'FLOAT', '554139c42531')),
    'slicer vary drift 100': (8, (211680, 44100, 2, 'FLOAT', '691e54cfbcd0')),
    'slicer track rule 100': (8, (211680, 44100, 2, 'FLOAT', 'cab85d95dc99')),
    'slicer base 97.3': (4, (108777, 44100, 2, 'FLOAT', 'e97db2f059ce')),
    'slicer other stem 97.3': (4, (108777, 44100, 2, 'FLOAT', '6ad80081c4ec')),
    'slicer low 97.3': (4, (108777, 44100, 2, 'FLOAT', 'e97db2f059ce')),
    'slicer whole loop 97.3': (4, (108777, 44100, 2, 'FLOAT', 'f4943bbc882c')),
    'slicer round the end 97.3': (4, (108777, 44100, 2, 'FLOAT', '34d0897f377a')),
    'slicer chop taken out 97.3': (4, (108777, 44100, 2, 'FLOAT', 'fcf4e05e0234')),
    'slicer transients 97.3': (4, (108777, 44100, 2, 'FLOAT', '1f458aa3cc27')),
    'slicer groove 97.3': (4, (108777, 44100, 2, 'FLOAT', 'e97db2f059ce')),
    'slicer eighths two bars 97.3': (8, (217554, 44100, 2, 'FLOAT', '73f171501041')),
    'slicer feel 97.3': (4, (108777, 44100, 2, 'FLOAT', 'f322d6cfed0b')),
    'slicer effects 97.3': (8, (217554, 44100, 2, 'FLOAT', '5a26b5830e4f')),
    'slicer passes 97.3': (16, (435108, 44100, 2, 'FLOAT', '8539cef6db04')),
    'slicer vary drift 97.3': (8, (217554, 44100, 2, 'FLOAT', '522f21921981')),
    'slicer track rule 97.3': (8, (217554, 44100, 2, 'FLOAT', 'd051e0d6500d')),
    'layers base': ([((2, 108777), False, 'f6c7ac6ff170'), ((2, 108777), False, '3d1a768742ba')], 14, 4.0),
    'layers low': ([((2, 108777), False, 'f6c7ac6ff170'), ((2, 108777), False, '3d1a768742ba')], 14, 4.0),
    'layers transients': ([((2, 108777), False, '061c97825e6c'), ((2, 108777), False, '553369191b6f')], 14, 4.0),
    'layers effects': ([((2, 108777), False, 'f6c7ac6ff170'), ((2, 108777), False, '3d1a768742ba')], 17, 4.0),
    'layers passes': ([((2, 108777), False, 'f6c7ac6ff170'), ((2, 108777), False, '3d1a768742ba')], 56, 16.0),
    'chopper base 120': (4, (88200, 44100, 2, 'FLOAT', 'dec6289f2e53')),
    'chopper wheel 120': (4, (88200, 44100, 2, 'FLOAT', 'e8fa569dec1e')),
    'chopper effects 120': (8, (176400, 44100, 2, 'FLOAT', '0fe2825115dd')),
    'chopper chop effects 120': (8, (176400, 44100, 2, 'FLOAT', 'b4586eb51e69')),
    'chopper passes 120': (24, (529200, 44100, 2, 'FLOAT', 'b8561fde5dd1')),
    'chopper vary drift 120': (8, (176400, 44100, 2, 'FLOAT', 'abe13388c5af')),
    'chopper feel 120': (4, (88200, 44100, 2, 'FLOAT', '57e98993ccc4')),
    'chopper offsets 120': (4, (88200, 44100, 2, 'FLOAT', '17a525a4387e')),
    'chopper notes again 120': (4, (88200, 44100, 2, 'FLOAT', '7af4668a45f5')),
    'chopper keep formant 120': (4, (88200, 44100, 2, 'FLOAT', 'b17544390360')),
    'chopper two bars eighths 120': (8, (176400, 44100, 2, 'FLOAT', 'ae352913efbc')),
    'chopper base 111.1': (4, (95266, 44100, 2, 'FLOAT', 'a09a025af98d')),
    'chopper wheel 111.1': (4, (95266, 44100, 2, 'FLOAT', 'fc0662751154')),
    'chopper effects 111.1': (8, (190532, 44100, 2, 'FLOAT', '86beaaaa9fe8')),
    'chopper chop effects 111.1': (8, (190532, 44100, 2, 'FLOAT', '882ca106fb72')),
    'chopper passes 111.1': (24, (571596, 44100, 2, 'FLOAT', '3ef7e13d9781')),
    'chopper vary drift 111.1': (8, (190532, 44100, 2, 'FLOAT', 'a21277eda6e8')),
    'chopper feel 111.1': (4, (95266, 44100, 2, 'FLOAT', '93042d0b7a94')),
    'chopper offsets 111.1': (4, (95266, 44100, 2, 'FLOAT', '0a8cca4ccc72')),
    'chopper notes again 111.1': (4, (95266, 44100, 2, 'FLOAT', 'c1daab246202')),
    'chopper keep formant 111.1': (4, (95266, 44100, 2, 'FLOAT', '9b0992a206ff')),
    'chopper two bars eighths 111.1': (8, (190531, 44100, 2, 'FLOAT', '60f67f6b8352')),
    'chopper tuned': (4, [0.0687, 0.0684, 0.0676, 0.0, 0.0686, 0.0398, 0.0, 0.0, 0.0676, 0.0, 0.0686, 0.0627, 0.0, 0.0677, 0.0686, 0.0666]),
    'hit plain': ((2, 6000), 'float32', 'a506be930c98'),
    'hit short': ((2, 2500), 'float32', '6ab5dda1a620'),
    'hit reverse': ((2, 7000), 'float32', '2a7cb937f0e3'),
    'hit stutter': ((2, 8000), 'float32', '7422218c3911'),
    'hit bend': ((2, 8000), 'float32', '341cf5d2b02f'),
    'hit bend hard': ((2, 8000), 'float32', 'da58010dd9dc'),
    'shot plain 100': (4, (105840, 44100, 2, 'PCM_24', 'e68a7578ba71')),
    'shot gates 100': (4, (105840, 44100, 2, 'PCM_24', '4c235ef40266')),
    'shot back every 2 100': (8, (211680, 44100, 2, 'PCM_24', '979d80738f91')),
    'shot long fades 100': (4, (105840, 44100, 2, 'PCM_24', '5510491ff9a7')),
    'shot stale step 100': (4, (105840, 44100, 2, 'PCM_24', '255918f937af')),
    'shot rings round 100': (4, (105840, 44100, 2, 'PCM_24', '992d962b1ca1')),
    'shot pad 100': (8, (211680, 44100, 2, 'PCM_24', '93c59cc9d8f9')),
    'shot pad one hit 100': (8, (211680, 44100, 2, 'PCM_24', '5e2b0080825a')),
    'shot pad one hit every 2 100': (16, (423360, 44100, 2, 'PCM_24', 'f70cf3928abf')),
    'shot pad back 100': (8, (211680, 44100, 2, 'PCM_24', 'addb6b27e83b')),
    'shot pad held areas 100': (8, (211680, 44100, 2, 'PCM_24', '8f4278a39cfd')),
    'shot pad held quarter areas 100': (8, (211680, 44100, 2, 'PCM_24', '68ca58c90df1')),
    'shot held shot 100': (4, (105840, 44100, 2, 'PCM_24', '7c9ff4337845')),
    'shot plain 131.3': (4, (80609, 44100, 2, 'PCM_24', 'f5d72e3a41f2')),
    'shot gates 131.3': (4, (80609, 44100, 2, 'PCM_24', '98409d9356af')),
    'shot back every 2 131.3': (8, (161219, 44100, 2, 'PCM_24', 'ca1530cb754c')),
    'shot long fades 131.3': (4, (80609, 44100, 2, 'PCM_24', 'c580bc9679f8')),
    'shot stale step 131.3': (4, (80609, 44100, 2, 'PCM_24', '6ceec9ae796f')),
    'shot rings round 131.3': (4, (80609, 44100, 2, 'PCM_24', '7b9f91ab4a3b')),
    'shot pad 131.3': (8, (161219, 44100, 2, 'PCM_24', 'ebf83017fd24')),
    'shot pad one hit 131.3': (8, (161219, 44100, 2, 'PCM_24', 'c1c48075a30c')),
    'shot pad one hit every 2 131.3': (16, (322437, 44100, 2, 'PCM_24', 'f07011ae23b2')),
    'shot pad back 131.3': (8, (161219, 44100, 2, 'PCM_24', 'a899e2e607a7')),
    'shot pad held areas 131.3': (8, (161219, 44100, 2, 'PCM_24', '3fd998a5f291')),
    'shot pad held quarter areas 131.3': (8, (161219, 44100, 2, 'PCM_24', '151671b09a5c')),
    'shot held shot 131.3': (4, (80609, 44100, 2, 'PCM_24', '0cf373158557')),
    'shot ring areas': (4, [0.2173, 0.1327, 0.0793, 0.0004, 0.0, 0.0, 0.2173, 0.1327, 0.0794, 0.0004, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]),
    'shot warp': (4, [0.0693, 0.1082, 0.1581, 0.225, 0.0, 0.0, 0.0, 0.0, 0.0693, 0.1082, 0.1581, 0.225, 0.0693, 0.1082, 0.1581, 0.225]),
}
