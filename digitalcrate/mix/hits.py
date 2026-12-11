"""One hit renderer (docs/plans/component-library.md, phase 5): a pattern kind's loop is a list of hits, each playing a
stretch of some audio at a place in the loop. A kind keeps only a planner that turns its pattern into hits (loops:
rack_loop, skip_loop, oneshot_loop; vchop: vchop_loop); this module plays them.

    Hit(at, src, ...)           one hit: where it lands, the audio it plays from, and how (the fields below)
    voice(h)                    a hit's audio as it sounds, before it is placed
    tape(y, semis, how)         a tape-speed shift: pitch and length together
    bend_read(z, D, bend, ...)  a hit bent by the chopper's wheel, a step at a time
    mix_hits(hits, N, wrap)     the hits as one loop of N frames, (2, N) float32
    write_loop(out, mix, sub)   the loop as a WAV, clipped
    groove_shift(g, s, step)    how late the mixer's groove puts a hit on 16th s

A hit goes through, in this order: its region of src, the tape shift, reverse, the wheel's bend, its length (a
stutter's repeats within it), its fade and level, a choke cut, then it is placed (a gain over the loop on top).

The kinds grew their own numbers for the same ideas, and a render must stay sample for sample what it was, so each
difference is a named option here, each kind passing the one it has always used. Choosing one for every kind is a
later change, and one that changes the sound.

Fades (Hit.fade = (shape, ...)):
    MID   ("mid", fin, fout): a slicer's cut at its step lines: common.ramp_up over fin frames and ramp_down over fout,
          each frame's gain at its middle, multiplied in as float32. No level of its own (gain 1).
    LINE  ("line", fin ms, fout ms): a one-shot's fades: common.fade_ends, straight lines (linspace), at least 3 ms,
          at most half the hit each. No level of its own.
    WIN   ("win", fin, fout, fstut): a chopper's windows: the level times (i + 0.5) / fin in and (m - i - 0.5) / fout
          out, worked out in float64 (the twins of the page's own, static/slicetune.js); a stutter's repeats with
          windows of fstut frames of their own. The level multiplies the windowed hit.
    TAIL  ("tail", decay s, end): a drum rack pad's: the level first, then its decay (held 5 ms, then falling by
          e^-4.6 over the decay, cut at 1.5x it) or, with an end set, a 4 ms float64 linspace fade out.
Tape shifts (Hit.shift_by):
    REPITCH  stretch.repitch, polyphase resampling: a one-shot's offset and its held areas
    INTERP   np.interp at 2^(semis/12), int(n / rate) frames: a rack pad's tune
    LINEAR   its own linear interpolation, floor((n - 1) / rate) + 1 frames: a chopper's wheel and offsets
Wrap (mix_hits): what happens to a hit that rings past the loop's end
    ALL   round into the start, as many times as it takes (the rack; a slicer's runs, never longer than the loop)
    ONCE  into the start once, the rest left out (one-shots and pads)
    CUT   cut at the end (the chopper: its last pass's hits do not come round)

Groove: the rack follows the mixer's groove by moving each hit (groove_shift, in loops.rack_hits); a Step Slicer by
having each layer's loop rendered on the groove (render), so its chops carry it. One-shots and the chopper place their
hits on the grid (known, pinned; turning it on changes the sound): their planners would add groove_shift to each hit's
start, as the rack's does.
"""
from dataclasses import dataclass
from functools import lru_cache

import numpy as np

from .. import config as C
from .common import fade_ends, ramp_down, ramp_up

MID, LINE, WIN, TAIL = "mid", "line", "win", "tail"
REPITCH, INTERP, LINEAR = "repitch", "interp", "linear"
ALL, ONCE, CUT = "all", "once", "cut"
CHOKE_HOLD, CHOKE_FALL = 0.06, 0.004   # (seconds: a choked hit falls by e^-t/0.004 and is gone 60 ms after the next hit)


@dataclass
class Hit:
    at: int                     # where it lands: its first frame in the loop (placed round the loop as mix_hits' wrap says)
    src: np.ndarray             # the audio it plays from, (channels, frames)
    a: int = 0                  # its region of src: from frame a
    b: int = None               #   to frame b (None: src's end)
    n: int = None               # how long it plays, in frames, after its shift and effects (None: all of it)
    wrap_read: bool = False     # n frames from a, going round src (a slicer's loop, cut anywhere in its cycle)
    shift: float = 0.0          # a tape-speed shift, semitones
    shift_by: str = None        # how (REPITCH, INTERP, LINEAR)
    reverse: bool = False       # played backwards (the whole region, from its end)
    bend: tuple = None          # the chopper's wheel: (semitones a step, frames a step, glide seconds), bend_read
    stutter: int = 0            # its first n // stutter frames that many times, each 0.8 of the one before (WIN only)
    gain: float = 1.0           # its level, applied as its fade shape says
    fade: tuple = None          # (shape, ...): MID, LINE, WIN or TAIL above; None: none
    env: np.ndarray = None      # gains over the whole loop, read where it lands (a slicer's accents)
    choke: int = 0              # its choke group (0: none): the next hit in the group cuts it off
    t: float = 0.0              # its start in seconds (how a choke group measures the gap to the next hit)


def tape(y, semis, how):
    """y (channels, frames) shifted `semis` semitones tape-style, pitch and length together, as `how` does it (REPITCH,
    INTERP or LINEAR above: each kind's own, their lengths differ by a frame or so). float32."""
    if how == REPITCH:
        from ..stretch import repitch
        return repitch(y, semis)
    if how == INTERP:   # (loops._rk_voice's: nothing done at rate 1 or on a single frame)
        rate = 2 ** (float(semis) / 12)
        if rate == 1 or y.shape[1] <= 1:
            return y
        L = max(1, int(y.shape[1] / rate))
        at = np.arange(L) * rate
        return np.stack([np.interp(at, np.arange(y.shape[1]), ch) for ch in y]).astype(np.float32)
    if how == LINEAR:   # (vchop.chop_audio's)
        if not semis:
            return y
        r = 2.0 ** (semis / 12)
        n = int(np.floor((y.shape[1] - 1) / r)) + 1 if y.shape[1] else 0
        x = np.arange(n) * r
        i = np.minimum(np.floor(x).astype(np.int64), max(0, y.shape[1] - 1))
        j = np.minimum(i + 1, max(0, y.shape[1] - 1))
        fr = (x - i).astype(np.float32)
        return y[:, i] * (1 - fr) + y[:, j] * fr
    raise ValueError(f"no such tape shift: {how}")


def bend_read(z, D, bend, steps, glide=0.0):
    """z read as a hit bent by the wheel plays it (the page's detune): bend, the semitones a step of its run (chop_bend
    of Record's line there), each step's change gliding over glide seconds (the Tune's Glide; 0: a hard step); D
    samples, steps a step. -> z as heard (shorter when it runs out)"""
    D = int(D)
    if not D or not z.shape[1]:
        return z[:, :0]
    c = np.asarray(bend, np.float64)[np.minimum(len(bend) - 1, (np.arange(D) // float(steps)).astype(np.int64))]   # (a step's bend, sample by sample)
    G = int(round(float(glide or 0) * C.SR))
    for i in (np.flatnonzero(np.diff(c)) + 1 if G > 0 else ()):   # (each change: a glide)
        a, b = c[i - 1], c[i]
        e = min(D, i + G)
        c[i:e] = a + (b - a) * (np.arange(1, e - i + 1) / G)
        if e < D:
            c[e:e + 1] = b
    pos = np.concatenate([[0.0], np.cumsum(2.0 ** (c[:-1] / 12))])
    pos = pos[pos <= z.shape[1] - 1]
    i0 = np.floor(pos).astype(np.int64)
    i1 = np.minimum(i0 + 1, z.shape[1] - 1)
    fr = (pos - i0).astype(np.float32)
    return (z[:, i0] * (1 - fr) + z[:, i1] * fr).astype(np.float32)


@lru_cache(maxsize=16)
def _ramps(XI, X):
    up, down = ramp_up(XI), ramp_down(X)
    up.flags.writeable = down.flags.writeable = False
    return up, down


def _fade_mid(y, h):
    """MID: a slicer's cut, in at its first line and out over the 4 ms before its last (in place)."""
    _, XI, X = h.fade
    up, down = _ramps(XI, X)
    n_ = y.shape[1]
    w = np.ones(n_, np.float32)
    w[:min(XI, n_)] *= up[:min(XI, n_)]
    w[max(0, n_ - X):] *= down[max(0, X - n_):]
    y *= w
    return y


def _fade_line(y, h):
    """LINE: a one-shot's fades, fin and fout ms (3 at least), each at most half the hit (in place)."""
    fi, fo = (min(int(max(3.0, float(ms)) / 1000 * C.SR), y.shape[1] // 2) for ms in h.fade[1:])
    return fade_ends(y, fi, fo)


def _fade_tail(y, h):
    """TAIL: a rack pad's level, then its decay or, at a set end, a 4 ms fade out."""
    _, decay, end = h.fade
    y = y * h.gain
    t = np.arange(y.shape[1]) / C.SR
    if decay:
        y = y[:, :int(decay * 1.5 * C.SR)] * np.where(t < 0.005, 1.0, np.exp(-(t - 0.005) / (decay / 4.6)))[None, :int(decay * 1.5 * C.SR)]
    elif end and y.shape[1]:
        f = max(1, int(0.004 * C.SR))
        y[:, -f:] *= np.linspace(1, 0, min(f, y.shape[1]))[None]
    return y.astype(np.float32)


def _fade_win(y, h, D):
    """WIN: a chopper's hit, D frames at most: a stutter's repeats with their own windows, then the hit's in and out
    windows and its level, in float64 (vchop.hit_audio, the page's twin)."""
    _, X, XO, XS = h.fade
    if h.stutter:
        k = h.stutter
        seg = max(1, D // k)
        out = np.zeros((y.shape[0], D), np.float32)
        for r in range(k):
            a = r * seg
            end = seg if r < k - 1 else D - r * seg
            piece = y[:, :min(end, y.shape[1])].copy()
            m = piece.shape[1]
            if not m:
                continue
            w = np.ones(m, np.float32) * 0.8 ** r
            i = np.arange(m)
            if r > 0:
                w = np.where(i < XS, w * (i + 0.5) / XS, w)
            w = np.where(i >= end - XS, w * np.maximum(0, end - i - 0.5) / XS, w)
            out[:, a:a + m] += piece * w
        m, y = D, out
    else:
        m = min(D, y.shape[1])
        y = y[:, :m].copy()
    if not m:
        return y[:, :0]
    i = np.arange(m)
    w = np.ones(m, np.float32)
    w = np.where(i < X, w * (i + 0.5) / X, w)
    w = np.where(i >= m - XO, w * (m - i - 0.5) / XO, w)
    return (y * w * h.gain).astype(np.float32)


def voice(h):
    """A hit's audio as it sounds, before it is placed (the order in the module's docstring). Never changes h.src."""
    if h.wrap_read:
        y = np.take(h.src, h.a + np.arange(h.n), axis=1, mode="wrap")
    else:
        y = h.src[:, h.a:h.b] if h.a or h.b is not None else h.src
    if h.shift_by:
        y = tape(y, h.shift, h.shift_by)
    if h.reverse:
        y = y[:, ::-1]
    if h.bend:
        y = bend_read(y, h.n, *h.bend)
    shape = h.fade[0] if h.fade else None
    if shape == WIN:
        return _fade_win(y, h, h.n if h.n is not None else y.shape[1])
    if h.n is not None and not h.wrap_read:
        y = y[:, :h.n]
    if shape == TAIL:
        return _fade_tail(y, h)
    y = y.copy() if y is h.src or y.base is not None else y   # (the fades below work in place)
    if shape == MID:
        y = _fade_mid(y, h)
    elif shape == LINE:
        y = _fade_line(y, h)
    if h.gain != 1:
        y = y * h.gain
    return y


def _chokes(hits, ys, N):
    """Choke groups: in each, a hit cuts off the one before it (the last one round the loop's end by the first),
    falling away over CHOKE_FALL and gone CHOKE_HOLD after the next hit starts. In place, on ys; hits in time order."""
    groups = {}
    for h, y in zip(hits, ys):
        if h.choke:
            groups.setdefault(h.choke, []).append((h, y))
    for G in groups.values():
        for (ha, y), (hb, _) in zip(G, G[1:] + G[:1]):
            first = hb is G[0][0]
            cut = hb.t - ha.t + (N / C.SR if first else 0)
            if cut <= 0 and not first:
                cut = 0.0
            c0 = int(round(cut * C.SR))
            if c0 < y.shape[1]:
                tt = np.arange(y.shape[1] - c0) / C.SR
                y[:, c0:] *= np.where(tt < CHOKE_HOLD, np.exp(-tt / CHOKE_FALL), 0.0)[None]


def mix_hits(hits, N, wrap=ALL):
    """The hits as one loop of N frames, (2, N) float32, added in the order given (the order and float32 matter: a
    render stays bit for bit what it was). wrap: what a hit that rings past the end does (ALL, ONCE, CUT above)."""
    mix = np.zeros((2, N), np.float32)
    ys = [voice(h) for h in hits]
    if any(h.choke for h in hits):
        _chokes(hits, ys, N)
    for h, y in zip(hits, ys):
        if h.env is not None:
            y = y * h.env[(h.at + np.arange(y.shape[1])) % N]
        if wrap == CUT:
            mix[:, h.at:h.at + y.shape[1]] += y[:, :max(0, N - h.at)]
        elif wrap == ONCE:
            a = h.at
            seg = y[:, :max(0, N - a)]
            mix[:, a:a + seg.shape[1]] += seg
            if y.shape[1] > N - a:
                tail = y[:, N - a:N - a + N]
                mix[:, :tail.shape[1]] += tail
        else:
            a = h.at % N
            while y.shape[1]:
                seg = y[:, :N - a]
                mix[:, a:a + seg.shape[1]] += seg
                y, a = y[:, seg.shape[1]:], 0
    return mix


def write_loop(out, mix, subtype):
    """The loop as a WAV at the library's rate, clipped to -1..1."""
    import soundfile as sf
    sf.write(str(out), np.clip(mix, -1, 1).T, C.SR, subtype=subtype)


def groove_shift(groove, s, step):
    """How much later the mixer's groove (16 shares of a 16th, mix/groove.py) puts a hit on 16th s: in the units of
    step. 0 without a groove."""
    return float(groove[s % 16]) * step if groove else 0.0
