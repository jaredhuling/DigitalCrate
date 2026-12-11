"""What kind of Mashup track a part is, and the fields each kind keeps (docs/plans/component-library.md, phase 1).

A part comes from the page as a dict with no kind stored: its kind is worked out from its fields, as the page's
BL.isRack, BL.isSkip, BL.isShot and kindOf (studio.js) do it, so a mix saved before any of this reads the same.

    kind_of(p)              STEM, BOUNCE, SHOT, PAD, RACK, SLICER or CHOPPER from a part's fields (None: an empty slot)
    role_kind(role, p)      the same from the slot's role (what the export reads), the part's fields where the role is
                            not enough (a slicer of vocals is a chopper; a stem part may play a bounced file)
    KINDS[kind]             plays: the fields that make up what it plays (its render's cache key, where it has a list);
                            settings: its level and effects (in no render's cache key)

The kind names are the page's role names where it has one ("skip" for the Step Slicer, "vchop" for the Vocal Chopper,
kindOf's name). A vocal one-shot ("vox") is a SHOT: it plays and renders as one."""

STEM, BOUNCE, SHOT, PAD, RACK, SLICER, CHOPPER = "stem", "bounce", "oneshot", "pad", "rack", "skip", "vchop"
SHOT_ROLES = ("oneshot", "vox", "pad")    # (the slot roles that hold a SHOT or a PAD)
SLICERS = (SLICER, CHOPPER)               # (the kinds a slicer part is: role "skip")
STEM_SAMPLE = "stem:"                     # (a one-shot's sample that is a song's stem part turned into one: loops.shot_source)


def js_true(v):
    """JavaScript truthiness (an empty list or dict is true there)."""
    if v is None or v is False:
        return False
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return v == v and v != 0
    if isinstance(v, str):
        return v != ""
    return True


def is_rack(p):
    """A drum rack: pads on a step grid, no song part (BL.isRack)."""
    return bool(p) and p.get("track") is None and isinstance(p.get("pads"), list)


def is_skip(p):
    """A Step Slicer or a Vocal Chopper: layers of loops and a step sequence, no song part (BL.isSkip)."""
    return bool(p) and p.get("track") is None and isinstance(p.get("loops"), list)


def is_shot(p):
    """A one-shot, vocal one-shot or pad track: a sample on a step pattern, no song part (BL.isShot)."""
    return bool(p) and p.get("track") is None and not isinstance(p.get("pads"), list) and js_true(p.get("sample"))


def slicer_from(p):
    """The stem a slicer's layers play ("drums" when unset)."""
    return str(p.get("from") or "drums")


def slicer_kind(p):
    """A slicer part's kind: a slicer of vocals is a Vocal Chopper (skIsVC), any other stem a Step Slicer."""
    return CHOPPER if slicer_from(p) == "vocals" else SLICER


def is_stem_sample(sample):
    """Whether a one-shot's sample is a song's stem part turned into a one-shot ("stem:<track>:..."), not a library file."""
    return str(sample or "").startswith(STEM_SAMPLE)


def kind_of(p):
    """A part's kind from its fields alone (an old saved part has no kind stored). None: an empty slot, or one with
    nothing it could play. Where a part has the fields of two kinds (the page never makes one), a rack's pads come
    first, then a slicer's loops, then a sample."""
    if not p:
        return None
    if p.get("track") is None:
        if is_rack(p):
            return RACK
        if is_skip(p):
            return slicer_kind(p)
        if is_shot(p):
            return PAD if p.get("stem") == "pad" else SHOT
        return BOUNCE if p.get("bounce") else None
    return BOUNCE if p.get("bounce") else STEM


def role_kind(role, p):
    """A slot's kind from its role (the page's MX.roles, or the part's "stem"), as the export and the play strip's
    renders choose by it: the role says rack, slicer or one-shot; a slicer of vocals is a chopper; any other role is a
    song's stem, or a bounced file in its place."""
    p = p or {}
    if role == "rack":
        return RACK
    if role == "skip":
        return slicer_kind(p)
    if role in SHOT_ROLES:
        return PAD if role == "pad" else SHOT
    return BOUNCE if p.get("bounce") else STEM


# ---------------------------------------------------------------- what each kind keeps

# The fields of a render's cache key. A changed list renames every cached render of that kind (each must stay as it
# is: tests/test_kind_pins.py).
RACK_KEYS = ("n", "every", "swing", "human", "seed", "pads")
RACK_VARS = ("fill", "vary", "drift", "pseed")   # (the Variations: in a render's key only when set, so a rack without them hashes as before)
RACK_PAD_MORE = ("label", "flam", "tune", "start", "end", "decay", "choke", "takes", "pins", "order", "seed", "cond")   # (a pad's settings past the first ones: BL.rackMore)
SHOT_KEYS = ("sample", "steps", "every", "n", "trim", "warp", "fin", "fout", "off", "ct", "back", "hold", "gate", "pr")
SKIP_KEYS = ("from", "loops", "seq", "res", "n")
SKIP_LAYER_KEYS = ("track", "bar0", "n", "k", "semis", "order")   # (a slicer layer's, as the render keeps it; "bounce" only when set)

# A track's level and effects: what the mixer and the export apply after the render (BLEND.fxFields and the rest).
MIX_SETTINGS = ("db", "mute", "eq", "eqOn", "eq8", "dly", "dt", "fb", "dlyOn", "rev", "revOn", "rvb", "fxOrder", "harm", "hk", "hup")

# plays: what tells one part of the kind from another (its render's key where it has a field list; else the fields the
# play strip's "same audio" compares, strip.same_audio). settings: what it keeps beside that (a one-shot's signature
# counts them too, as the page's does: BL.sameAudio).
KINDS = {
    STEM: dict(plays=("stem", "track", "bar0", "n", "k", "legacyLoop", "cond", "off", "ct", "cut", "xf", "pr", "fadein",
                      "fadeout", "back", "tenv", "tune"), settings=MIX_SETTINGS),
    BOUNCE: dict(plays=("bounce", "ct"), settings=MIX_SETTINGS),   # (loops.bounce_render: the file, your cents)
    SHOT: dict(plays=SHOT_KEYS, settings=MIX_SETTINGS),
    PAD: dict(plays=SHOT_KEYS, settings=MIX_SETTINGS),
    RACK: dict(plays=RACK_KEYS + RACK_VARS, pad=RACK_PAD_MORE, settings=MIX_SETTINGS),
    SLICER: dict(plays=SKIP_KEYS, layer=SKIP_LAYER_KEYS, settings=MIX_SETTINGS),
    CHOPPER: dict(plays=SKIP_KEYS, layer=SKIP_LAYER_KEYS, settings=MIX_SETTINGS),
}
