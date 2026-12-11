"""Phases 1 and 2 of docs/plans/component-library.md, the server half: one description of each track kind
(mix/kinds.py) and one of each small part the renders share (mix/common.py). Each shared part is checked against the
copy it replaced, written out here as it was, so the merge changed no sample."""
import numpy as np
import pytest

from conftest import SR


# ---------------------------------------------------------------- the kind of a part

def _parts():
    """A part of each kind as the page sends it, and as an older mix saved it (no role, no "from")."""
    stem = dict(stem="other", track=1, bar0=4, n=2, k=1)
    return [
        ("stem", stem),
        ("stem", dict(track=1, bar0=4, n=2)),                                        # (old: no role stored)
        ("bounce", dict(stem="vocals", track=1, bar0=0, n=1, bounce="Loops/b.wav")),
        ("bounce", dict(stem="vocals", track=None, bar0=0, n=1, bounce="Loops/b.wav")),   # (a library loop: no song)
        ("oneshot", dict(stem="oneshot", track=None, sample="Vox/note.wav", steps=[0])),
        ("oneshot", dict(stem="vox", track=None, sample="Vox/note.wav", steps=[0])),     # (a vocal one-shot plays as one)
        ("oneshot", dict(sample="Vox/note.wav", steps=[0])),                         # (old: no role, no track field)
        ("oneshot", dict(stem="oneshot", sample="stem:1:vocals:4:1:1:0:0:0", steps=[0])),
        ("pad", dict(stem="pad", track=None, sample="Pads/pad.wav", steps=[0], hold=True)),
        ("rack", dict(stem="rack", track=None, pads=[dict(sample="Percussion/kick.wav", steps=[0])])),
        ("rack", dict(pads=[])),                                                     # (an empty rack is still a rack)
        ("skip", dict(stem="skip", track=None, loops=[dict(track=1, bar0=4, n=1)], seq=[0] * 16)),
        ("skip", dict(loops=[], seq=[])),                                            # (old: no "from": drums)
        ("skip", dict(loops=[], seq=[], **{"from": "low"})),
        ("vchop", dict(stem="skip", track=None, loops=[dict(track=1, bar0=0, n=4)], seq=[0], **{"from": "vocals"})),
    ]


@pytest.mark.parametrize("kind, p", _parts())
def test_kind_of_works_each_kind_out_from_its_fields(kind, p):
    from digitalcrate.mix import kinds as K
    assert K.kind_of(p) == kind
    assert K.kind_of(dict(p, mute=True, db=-9)) == kind   # (its level and mute are not its kind)


@pytest.mark.parametrize("p", [None, {}, dict(track=None), dict(stem="oneshot", sample=""), dict(stem="oneshot", sample=None)])
def test_an_empty_slot_has_no_kind(p):
    from digitalcrate.mix import kinds as K
    assert K.kind_of(p) is None


def test_kind_of_agrees_with_the_strips_checks():
    """The play strip's kind checks (BL.isRack, isSkip, isShot) are the kind table's, so the two never disagree."""
    from digitalcrate.mix import kinds as K
    for kind, p in _parts():
        assert K.is_rack(p) == (kind == K.RACK)
        assert K.is_skip(p) == (kind in K.SLICERS)
        assert K.is_shot(p) == (kind in (K.SHOT, K.PAD))


@pytest.mark.parametrize("role, p, kind", [
    ("rack", {}, "rack"), ("skip", {}, "skip"), ("skip", {"from": "vocals"}, "vchop"), ("skip", {"from": "bass"}, "skip"),
    ("oneshot", {}, "oneshot"), ("vox", {}, "oneshot"), ("pad", {}, "pad"),
    ("vocals", {}, "stem"), ("drums", {"track": 1}, "stem"), ("vocals", {"bounce": "Loops/b.wav"}, "bounce"), ("other", None, "stem"),
])
def test_role_kind_reads_the_slots_role_first(role, p, kind):
    from digitalcrate.mix import kinds as K
    assert K.role_kind(role, p) == kind


def test_the_kind_table_holds_every_kind_and_the_renders_read_it():
    from digitalcrate.mix import kinds as K, loops as L, strip as S
    assert set(K.KINDS) == {K.STEM, K.BOUNCE, K.SHOT, K.PAD, K.RACK, K.SLICER, K.CHOPPER}
    assert all(set(v) >= {"plays", "settings"} for v in K.KINDS.values())
    assert L.SHOT_KEYS is K.SHOT_KEYS and L.RACK_KEYS is K.RACK_KEYS and L.RACK_VARS is K.RACK_VARS   # (one list, not a copy)
    x = dict(sample="a.wav", steps=[0], label="L", flam=[1], tune=2, start=0.1, end=0.2, decay=0.3, choke=1, takes=["b.wav"],
             pins=[1], order=[0], seed=2, cond=[None])
    assert [k for k, _ in S._rack_more(x)] == list(K.RACK_PAD_MORE)
    assert not set(K.MIX_SETTINGS) & set(K.SHOT_KEYS + K.RACK_KEYS + K.RACK_VARS + K.SKIP_KEYS)


def _vocal_part(**kw):
    return dict(dict(stem="vocals", track=1, bar0=4, n=2, k=1, db=-2, eq=[0, 0, 0]), **kw)


STEM_CHANGES = dict(stem="other", track=2, bar0=5, n=4, k=2, legacyLoop=True, cond=1, off=3, ct=10, cut=[[4, 2]], xf=30,
                    pr=[[0, 8, 2]], fadein=1, fadeout=1, back=True, tenv=40, tune=dict(amt=1))
SETTINGS = dict(db=-9, eq=[3, 0, 0], eqOn=False, eq8=[[1, 100, 3, 1]], dly=0.4, dt="1/4", fb=0.5, dlyOn=False, rev=0.4, revOn=False,
                rvb=dict(decay=2), fxOrder=["dly", "eq"], harm=0.5, hk="oct", hup=True)


def test_a_stem_parts_plays_fields_are_what_the_strip_compares():
    """KINDS[STEM]["plays"] is the list strip.same_audio compares: each one changed is other audio, a setting changed is
    the same audio (its level and effects glide)."""
    from digitalcrate.mix import kinds as K, strip as S
    assert set(STEM_CHANGES) == set(K.KINDS[K.STEM]["plays"])
    a = _vocal_part()
    for f, v in STEM_CHANGES.items():
        assert not S.same_audio(a, dict(a, **{f: v})), f
    assert set(SETTINGS) == set(K.MIX_SETTINGS) - {"mute"}   # (a muted part does not play: never "the same audio")
    for f, v in SETTINGS.items():
        assert S.same_audio(a, dict(a, **{f: v})), f


@pytest.mark.parametrize("p", [
    dict(stem="rack", track=None, pads=[dict(sample="k.wav", steps=[0])], n=1),
    dict(stem="skip", track=None, loops=[dict(track=1, bar0=4, n=1, k=1)], seq=[0] * 16, res=16, n=1),
])
def test_a_racks_or_slicers_settings_are_not_its_audio(p):
    from digitalcrate.mix import strip as S
    for f, v in SETTINGS.items():
        assert S.same_audio(p, dict(p, **{f: v})), f


# ---------------------------------------------------------------- the signature gaps phase 0 found

def test_tune_on_a_vocals_track_is_other_audio_to_the_strip():
    """Phase 0: strip.same_audio ignored Tune, so a strip export carried a snapshot's untuned vocals on into the next
    one that tuned them (the page's BL.sameAudio counts TR.tuneSig). Only a stem Tune can change (render.TUNABLE)."""
    from digitalcrate.mix import strip as S
    a = _vocal_part()
    assert not S.same_audio(a, _vocal_part(tune=dict(amt=1)))
    assert not S.same_audio(_vocal_part(tune=dict(amt=1)), _vocal_part(tune=dict(amt=0.5)))
    assert not S.same_audio(_vocal_part(tune=dict(amt=1)), _vocal_part(tune=dict(amt=1, spd=40)))
    assert S.same_audio(a, _vocal_part(tune=dict(amt=1, off=True)))    # (switched off: as without)
    assert S.same_audio(a, _vocal_part(tune=dict(amt=0)))              # (no strength: none)
    assert S.same_audio(_vocal_part(tune=dict(amt=1)), _vocal_part(tune=dict(amt=1.0, spd=0)))
    other = dict(a, stem="other")
    assert S.same_audio(other, dict(other, tune=dict(amt=1)))        # (Tune is for vocals only: the audio is the same)


def test_a_bounced_slicer_layer_is_other_audio_to_the_strip():
    """Phase 0: _skip_sig left a layer's bounce out, so a layer swapped for a bounce of the same bars looked unchanged."""
    from digitalcrate.mix import strip as S
    sk = dict(stem="skip", track=None, loops=[dict(track=1, bar0=0, n=1, k=1)], seq=[0] * 16, res=16, n=1)
    bn = dict(sk, loops=[dict(track=1, bar0=0, n=1, k=1, bounce="Loops/b.wav")])
    assert not S.same_audio(sk, bn)
    assert S.part_sig(sk) != S.part_sig(bn)
    assert S._skip_sig(sk) == S._skip_sig(dict(sk, loops=[dict(track=1, bar0=0, n=1, k=1, bounce="")]))   # (none: as before)


# ---------------------------------------------------------------- the shared parts, against the copies they replaced

def _write(path, y, sr, subtype="FLOAT"):
    import soundfile as sf
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(path), np.asarray(y).T, sr, subtype=subtype)
    return path


def _noise(ch, n, seed=1):
    return (np.random.default_rng(seed).standard_normal((ch, n)) * 0.2).astype(np.float32)


def _old_rack_sound(f):
    """loops.rack_loop's sound() as it was."""
    import soundfile as sf
    from scipy.signal import resample_poly
    y, sr = sf.read(str(f), dtype="float32", always_2d=True)
    y = y.T
    if y.shape[0] == 1:
        y = np.repeat(y, 2, 0)
    if sr != SR:
        y = resample_poly(y, SR, sr, axis=1).astype(np.float32)
    return np.ascontiguousarray(y[:2])


def _old_skip_layer(f):
    """loops.skip_loop's loop_of (and slicer_live._layer_audio, bounce_render) as it was."""
    import soundfile as sf
    y, _ = sf.read(str(f), dtype="float32", always_2d=True)
    y = np.ascontiguousarray(y.T)
    if y.shape[0] == 1:
        y = np.repeat(y, 2, 0)
    return y[:2]


def _old_shot(f):
    """loops.oneshot_loop's load as it was (every channel kept)."""
    import soundfile as sf
    from scipy.signal import resample_poly
    y, sr = sf.read(str(f), dtype="float32", always_2d=True)
    y = y.T
    if y.shape[0] == 1:
        y = np.repeat(y, 2, 0)
    if sr != SR:
        y = resample_poly(y, SR, sr, axis=1).astype(np.float32)
    return y


def _old_vclean_song(f):
    """vclean.vclean_song's load as it was (resampled, then a mono file doubled)."""
    import soundfile as sf
    from scipy.signal import resample_poly
    x, sr = sf.read(str(f), dtype="float32", always_2d=True)
    x = np.ascontiguousarray(x.T)
    if sr != SR:
        x = resample_poly(x, SR, sr, axis=1).astype(np.float32)
    if x.shape[0] == 1:
        x = np.repeat(x, 2, 0)
    return x


@pytest.mark.parametrize("ch, sr", [(1, SR), (2, SR), (3, SR), (1, 22050), (2, 48000), (3, 32000)])
def test_load_audio_is_each_loader_it_replaced(tmp_path, ch, sr):
    from digitalcrate.mix.common import load_audio
    f = _write(tmp_path / f"a{ch}-{sr}.wav", _noise(ch, 5000), sr)
    eq = lambda a, b: a.dtype == b.dtype == np.float32 and a.shape == b.shape and np.array_equal(a, b)
    y, r = load_audio(f, SR)
    assert eq(y, _old_rack_sound(f)) and r == SR and y.flags.c_contiguous
    assert eq(load_audio(f, SR, two=False)[0], _old_shot(f))
    assert eq(load_audio(f, SR, two=False)[0], _old_vclean_song(f))
    y, r = load_audio(f)
    assert eq(y, _old_skip_layer(f)) and r == sr   # (no rate asked: as it is)


def test_song_bars_is_the_two_bar_readers_it_replaced(tmp_path):
    """vchop._vocal_bars and vclean.vclean_bars were one reader written twice (the stem, the clean vocals)."""
    import soundfile as sf
    from math import gcd
    from scipy.signal import resample_poly
    from digitalcrate.mix.common import song_bars

    def old(src, bt, bar0, n):
        nb = len(bt) - 1
        bars = max(1, min(int(n), nb))
        bar0 = max(0.0, min(float(bar0 or 0), nb - bars))
        a, b = (float(np.interp(x, np.arange(len(bt)), bt)) for x in (bar0, bar0 + bars))
        info = sf.info(str(src))
        y, sr = sf.read(str(src), start=int(a * info.samplerate), frames=max(1, int((b - a) * info.samplerate)), dtype="float32",
                        always_2d=True)
        y = np.ascontiguousarray(y.T)
        if sr != SR:
            g = gcd(int(sr), int(SR))
            y = resample_poly(y, int(SR) // g, int(sr) // g, axis=1).astype(np.float32)
        return y, (b - a) / bars

    bt = [round(k * 2.4, 4) for k in range(9)]
    for sr in (SR, 48000):
        f = _write(tmp_path / f"v{sr}.flac", _noise(2, int(8 * 2.4 * sr) + 10), sr, subtype="PCM_16")
        for bar0, n in ((0, 1), (2.5, 2), (7, 4), (None, 20)):
            (y, s), (z, t) = song_bars(f, bt, bar0, n, SR), old(f, bt, bar0, n)
            assert y.shape == z.shape and np.array_equal(y, z) and s == t


@pytest.mark.parametrize("n", [1, 2, 3, 44, 88, 177, 441])
def test_the_fades_are_the_copies_they_replaced(n):
    from digitalcrate.mix.common import equal_power, fade_ends, ramp_down, ramp_up
    up, down = ramp_up(n), ramp_down(n)
    assert up.dtype == down.dtype == np.float32
    assert np.array_equal(up, ((np.arange(n) + 0.5) / n).astype(np.float32))          # (loops.skip_loop, _skip_varied; vchop.material)
    assert np.array_equal(down, (1 - (np.arange(n) + 0.5) / n).astype(np.float32))
    t = np.linspace(0, np.pi / 2, n, dtype=np.float32)
    fi, fo = equal_power(n)
    assert np.array_equal(fi, np.sin(t)) and np.array_equal(fo, np.cos(t))           # (render's splice and areas)
    assert np.array_equal(fi, np.sin(np.linspace(0, np.pi / 2, n, dtype=np.float32)))   # (oneshot_loop's held areas)
    y = _noise(2, 1000, seed=n)
    old = y.copy()
    ramp = np.linspace(0, 1, n, dtype=np.float32)
    old[:, :n] *= ramp
    old[:, -n:] *= ramp[::-1]
    got = fade_ends(y.copy(), n, n)
    assert got.dtype == np.float32 and np.array_equal(got, old)                      # (render's 2 ms ends, a one-shot hit's)
    assert np.array_equal(fade_ends(y.copy(), 0, 0), y)


def test_octaves_and_pc_shift_are_the_folds_they_replaced():
    from digitalcrate.mix.common import octaves, pc_shift
    from digitalcrate.mix.slicetune import _js_round
    for d in np.r_[np.linspace(-40, 40, 1601), [-18, -6, 6, 18, -6.0000001, 5.9999999]]:
        assert float(octaves(d)) == _js_round(d / 12) == float(np.floor(d / 12 + 0.5))
    assert octaves(6.0) == 1 and octaves(-6.0) == 0   # (a tie goes up, as Math.round)
    a = np.linspace(-30, 30, 241)
    assert np.array_equal(octaves(a), np.floor(a / 12 + 0.5))
    for pc in range(12):
        for to in range(12):
            assert pc_shift(pc, to) == ((to - pc + 6) % 12) - 6
    assert pc_shift(0, 6) == -6 and pc_shift(0, 5) == 5


def test_a_chops_fold_and_register_are_as_before():
    """vchop.chop_fold and slicetune.chop_register, pitch_anchor, now on octaves(): the same numbers."""
    from digitalcrate.mix import slicetune as T, vchop as V
    assert V.chop_fold(None, 60) == (None, 0) and V.chop_fold(61.5, None) == (61.5, 0)
    assert V.chop_fold(73.2, 60.0) == (61.2, 12) and V.chop_fold(47.0, 60.0) == (59.0, -12)
    assert V.chop_fold(54.0, 60.0) == (54.0, 0) and V.chop_fold(66.0, 60.0) == (54.0, 12)   # (a tie goes up)
    m = np.array([60.0, 72.5, np.nan, 48.2, 61.0, 66.0])
    want = m.copy()
    v = np.isfinite(m)
    med = float(np.median(m[v]))
    want[v] = m[v] - 12 * np.array([np.floor((x - med) / 12 + 0.5) for x in m[v]])
    assert np.array_equal(T.chop_register(m), want, equal_nan=True)
    assert T.pitch_anchor(np.array([440.0, 440.0, 0.0]), 9) == 69.0


def test_shared_parts_sit_early_in_the_mix():
    """kinds and common import nothing from the mix, so any module can use them (tests/test_fix_split.py)."""
    from digitalcrate.mix import MODULES
    assert MODULES.index("kinds") < MODULES.index("render") and MODULES.index("common") < MODULES.index("render")
