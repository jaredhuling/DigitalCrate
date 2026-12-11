"""Small parts the renders share (docs/plans/component-library.md, phase 2): one of each, so a fade or a load is the same
wherever it is used.

    load_audio(path, rate, two)    a file as float32 (channels, frames), stereo
    song_bars(src, bt, bar0, n)    a song's bars of a stem file, as they are, at the library's rate
    ramp_up / ramp_down(n)         a fade's n gains, each at the middle of its frame (a slicer's or chopper's cut)
    fade_ends(y, fi, fo)           straight fades at the ends of a piece, in place
    equal_power(n)                 a crossfade's (in, out) gains, a quarter sine and cosine
    octaves(d)                     the whole octaves nearest d semitones (Math.round: a tie goes up)
    pc_shift(pc, to)               the semitones from one pitch class to another the short way, -6..5
"""
import numpy as np


def load_audio(path, rate=None, two=True):
    """An audio file as float32 (channels, frames), contiguous: a mono file doubled to stereo, only its first two
    channels (two=False: all of them), resampled to `rate` when it is at another (resample_poly).
    -> (y, its rate now)"""
    import soundfile as sf
    y, sr = sf.read(str(path), dtype="float32", always_2d=True)
    y = np.ascontiguousarray(y.T)
    if y.shape[0] == 1:
        y = np.repeat(y, 2, 0)
    if rate and sr != rate:
        from scipy.signal import resample_poly
        y = resample_poly(y, rate, sr, axis=1).astype(np.float32)
        sr = rate
    return (y[:2] if two else y), sr


def song_bars(src, bt, bar0, n, rate):
    """n bars of a song's stem file from bar0 (a half bar is halfway between its bar lines), as they are: its own tempo
    and pitch, at `rate`; held inside the song. bt: the song's bar times (s). -> ((channels, N) float32, seconds a bar)"""
    import soundfile as sf
    nb = len(bt) - 1
    bars = max(1, min(int(n), nb))
    bar0 = max(0.0, min(float(bar0 or 0), nb - bars))
    a, b = (float(np.interp(x, np.arange(len(bt)), bt)) for x in (bar0, bar0 + bars))
    info = sf.info(str(src))
    y, sr = sf.read(str(src), start=int(a * info.samplerate), frames=max(1, int((b - a) * info.samplerate)), dtype="float32",
                    always_2d=True)
    y = np.ascontiguousarray(y.T)
    if sr != rate:
        from scipy.signal import resample_poly
        y = resample_poly(y, int(rate), int(sr), axis=1).astype(np.float32)
    return y, (b - a) / bars


def ramp_up(n):
    """A fade in over n frames, each frame's gain at its middle (never 0 or 1: the cut is between frames)."""
    return ((np.arange(n) + 0.5) / n).astype(np.float32)


def ramp_down(n):
    """A fade out over n frames, each frame's gain at its middle (ramp_up's mirror, worked out on its own)."""
    return (1 - (np.arange(n) + 0.5) / n).astype(np.float32)


def fade_ends(y, fi, fo):
    """y (channels, frames) faded in over its first fi frames and out over its last fo, in straight lines from 0 to 1
    (the fade out the same line backwards), in place. -> y"""
    if fi:
        y[:, :fi] *= np.linspace(0, 1, fi, dtype=np.float32)
    if fo:
        y[:, -fo:] *= np.linspace(0, 1, fo, dtype=np.float32)[::-1]
    return y


def equal_power(n):
    """A crossfade's gains over n frames: (in, out), a quarter sine and a quarter cosine (their powers sum to 1)."""
    t = np.linspace(0, np.pi / 2, n, dtype=np.float32)
    return np.sin(t), np.cos(t)


def octaves(d):
    """The whole octaves nearest d semitones, a tie going up (JavaScript's Math.round, as the page folds them). An
    array: each."""
    return np.floor(d / 12 + 0.5)


def pc_shift(pc, to):
    """The semitones from pitch class pc to pitch class `to` the short way: -6..5 (a tritone goes down)."""
    return ((to - pc + 6) % 12) - 6
