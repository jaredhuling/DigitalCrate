"""The Mashup's shared small parts (docs/plans/component-library.md, phase 2), pinned as a hand meets them: the drag
number of the track header and devices (TR.num) and the list number of the rack, slicer and chopper (skNum), which share
one set of gestures but keep their own feel; the track header's solo, mute, history and volume; the device cards.

    pytest --ui tests/test_page_parts.py
"""
import json

import pytest

from test_kind_roundtrip import rt_site, rt_browser, added, settle  # noqa: F401  (the fixtures)
from test_vocal_chopper import _chopper

pytestmark = pytest.mark.ui


@pytest.fixture(scope="module")
def parts_page(rt_site, rt_browser):
    """A mashup with a stem loop (bass), a one-shot, a drum rack, a Step Slicer and a Vocal Chopper, each dealt."""
    ctx = rt_browser.new_context(viewport={"width": 1440, "height": 1100})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(rt_site["base"])
    page.click("#tabM")
    page.wait_for_selector("#mxadd")
    page.evaluate("CRATE.MX.key='C';CRATE.MX.bpm=120")
    page.evaluate("CRATE.vcStart({vbars:999})")
    ids = {kind: added(page, kind) for kind in ("bass", "oneshot", "rack", "skip")}
    ids["vchop"] = _chopper(page)
    settle(page)
    assert not errors, errors
    yield dict(page=page, ids=ids, errors=errors)
    ctx.close()


@pytest.fixture
def pp(parts_page):
    parts_page["errors"].clear()
    yield parts_page
    assert not parts_page["errors"], parts_page["errors"]


def _part(page, sid, field):
    return page.evaluate(f"CRATE.MX.slots[{json.dumps(sid)}][{json.dumps(field)}]")


def _drag(page, sel, dy, steps=10, escape=False, shift=False):
    """A press on the number, a move dy px up (in steps), then let go (or Esc first, still pressed)."""
    box = page.locator(sel).bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    if shift:
        page.keyboard.down("Shift")
    page.mouse.move(x, y - dy, steps=steps)
    if escape:
        page.keyboard.press("Escape")
    if shift:
        page.keyboard.up("Shift")
    page.mouse.up()


def _type(page, sel, text):
    """A click on the number, then the value typed into the box it opens, then Enter."""
    page.click(sel)
    page.fill(f"{sel} input", text, timeout=3000)
    page.press(f"{sel} input", "Enter")


# ---------------------------------------------------------------- the drag number (TR.num)

def test_the_drag_number_drags_steps_types_and_resets(pp):
    """A stem track's cents (TR.num, -100 to 100 by 1): the whole range over 600 px (3 px a step, more than the 220 px
    least), so 40 px up is 13 more; Esc while dragging puts it back; ↑ ↓ step by one and ← → do nothing; a click types a
    value; a double-click resets to 0."""
    page, sid = pp["page"], pp["ids"]["bass"]
    sel = f'[data-v="{sid}:ct"]'
    page.evaluate(f"TRACKS.set({json.dumps(sid)},'ct',0)")
    settle(page)
    _drag(page, sel, 40)
    page.wait_for_function(f"CRATE.MX.slots[{json.dumps(sid)}].ct===13")
    settle(page)
    _drag(page, sel, 40, escape=True)
    page.wait_for_timeout(300)
    assert _part(page, sid, "ct") == 13
    assert page.inner_text(f"{sel} output") == "+13 ct"
    page.focus(sel)
    page.keyboard.press("ArrowUp")
    assert _part(page, sid, "ct") == 14
    page.focus(sel)
    page.keyboard.press("ArrowRight")
    page.keyboard.press("ArrowLeft")
    assert _part(page, sid, "ct") == 14
    page.focus(sel)
    page.keyboard.press("ArrowDown")
    assert _part(page, sid, "ct") == 13
    settle(page)
    _type(page, sel, "-7,4")                                     # (a comma is a decimal point; the step rounds it)
    page.wait_for_function(f"CRATE.MX.slots[{json.dumps(sid)}].ct===-7")
    settle(page)
    page.dblclick(sel)
    page.wait_for_function(f"CRATE.MX.slots[{json.dumps(sid)}].ct===0")
    page.wait_for_timeout(400)
    assert not page.locator(f"{sel} input").count(), "a double-click opened the box as well"
    settle(page)


def test_the_drag_number_shows_its_value_and_range(pp):
    page, sid = pp["page"], pp["ids"]["bass"]
    page.evaluate(f"TRACKS.set({json.dumps(sid)},'st',3)")
    settle(page)
    el = page.locator(f'[data-v="{sid}:st"]')
    got = {a: el.get_attribute(a) for a in ("class", "tabindex", "role", "aria-label", "aria-valuemin", "aria-valuemax",
                                             "aria-valuenow", "aria-valuetext", "title")}
    assert got == {"class": "trnum", "tabindex": "0", "role": "spinbutton", "aria-label": "semitones", "aria-valuemin": "-24",
                   "aria-valuemax": "24", "aria-valuenow": "3", "aria-valuetext": "+3 st",
                   "title": "semitones · drag up or right for more (hold ⇧ for fine) · click to type a value · ↑ ↓ step · double-click to reset"}
    assert el.inner_html() == "<output>+3 st</output>"
    page.evaluate(f"TRACKS.set({json.dumps(sid)},'st',0)")
    settle(page)


# ---------------------------------------------------------------- the list number (skNum)

def _sk(page, kind, sid):
    return page.evaluate("([k,id])=>{const e=document.querySelector(`[data-${k}=\"${id}\"]`);return [e.dataset.skvals.split('|')[+e.dataset.skix].split('=')[0],e.querySelector('output').textContent]}", [kind, sid])


def test_the_list_number_drags_steps_types_and_resets(pp):
    """A drum rack's cycle length (skNum over 1, 2 and 4 bars): 24 px a value (⇧: 120), so 30 px up is the next one;
    Esc while dragging puts it back; all four arrows step; a click types a value or its name; a double-click resets."""
    page, sid = pp["page"], pp["ids"]["rack"]
    sel = f'[data-rklen="{sid}"]'
    page.evaluate(f"(()=>{{const p=CRATE.MX.slots[{json.dumps(sid)}];p.n=1;CRATE.mxSave()}})()")
    page.evaluate("CRATE.mxSync()")
    settle(page)
    page.wait_for_function(f"document.querySelector('{sel}').dataset.skix==='0'")
    _drag(page, sel, 30)
    page.wait_for_function(f"CRATE.MX.slots[{json.dumps(sid)}].n===2")
    settle(page)
    _drag(page, sel, 30, escape=True)
    page.wait_for_timeout(300)
    assert _part(page, sid, "n") == 2 and _sk(page, "rklen", sid) == ["2", "2 bars"]
    _drag(page, sel, 50, shift=True)                             # (⇧: 50 px is under half a value)
    page.wait_for_timeout(300)
    assert _part(page, sid, "n") == 2
    for key, want in (("ArrowRight", 4), ("ArrowUp", 4), ("ArrowLeft", 2), ("ArrowDown", 1), ("ArrowUp", 2)):
        page.focus(sel)
        page.keyboard.press(key)
        page.wait_for_function(f"CRATE.MX.slots[{json.dumps(sid)}].n==={want}")
        settle(page)
    _type(page, sel, "4 BARS")
    page.wait_for_function(f"CRATE.MX.slots[{json.dumps(sid)}].n===4")
    settle(page)
    _type(page, sel, "3")                                        # (not one of its values: left as it was)
    page.wait_for_timeout(300)
    assert _part(page, sid, "n") == 4
    page.dblclick(sel)
    page.wait_for_function(f"CRATE.MX.slots[{json.dumps(sid)}].n===1")
    page.wait_for_timeout(400)
    assert not page.locator(f"{sel} input").count(), "a double-click opened the box as well"
    settle(page)
    every = f'[data-rkevery="{sid}"]'
    _type(page, every, "every 4th")
    page.wait_for_function(f"(CRATE.MX.slots[{json.dumps(sid)}].every||1)===4")
    settle(page)
    _type(page, every, "2")                                      # (a number at its end: that value)
    page.wait_for_function(f"(CRATE.MX.slots[{json.dumps(sid)}].every||1)===2")
    settle(page)
    page.dblclick(every)
    page.wait_for_function(f"(CRATE.MX.slots[{json.dumps(sid)}].every||1)===1")
    settle(page)


def test_the_list_number_shows_its_value_and_choices(pp):
    page, sid = pp["page"], pp["ids"]["skip"]
    el = page.locator(f'[data-skres="{sid}"]')
    got = {a: el.get_attribute(a) for a in ("class", "tabindex", "role", "data-skdef", "data-skvals", "aria-label",
                                             "aria-valuemin", "aria-valuemax", "aria-valuetext")}
    assert got == {"class": "trnum sknum", "tabindex": "0", "role": "spinbutton", "data-skdef": "16",
                   "data-skvals": "8=1/8|16=1/16|32=1/32", "aria-label": "Step", "aria-valuemin": "1", "aria-valuemax": "3",
                   "aria-valuetext": "1/16"}
    assert el.get_attribute("title").endswith(" · drag up or right for more (hold ⇧ for fine) · click to type a value · ↑ ↓ step · double-click to reset")
    assert el.inner_html() == "<output>1/16</output>"


# ---------------------------------------------------------------- the track header and the device cards

HEADER = """id=>{const row=document.querySelector(`[data-mxrow="${id}"]`),h=row.querySelector('.trh'),sm=h.querySelector('.trsm'),
  back=h.querySelector(`[data-mxhist="${id}:-1"]`),fwd=h.querySelector(`[data-mxhist="${id}:1"]`),vol=h.querySelector(`[data-mxdb="${id}"]`);
  return {sm:sm.outerHTML,back:back.title,between:back.nextSibling===fwd?'':back.nextSibling.textContent,fwd:fwd.outerHTML.replace(/ disabled=""/,''),
   vol:vol.outerHTML.replace(/ value="[^"]*"/,'').replace(/ title="[^"]*"/,'').replace(/ style="[^"]*"/,''),volTitle:vol.title}}"""

HIST = {"bass": "back to the previous part", "oneshot": "back to the previous part", "rack": "back to the previous rack",
        "skip": "back to the previous layers", "vchop": "back to the previous loops"}


@pytest.mark.parametrize("kind", list(HIST))
def test_each_track_header_has_the_same_solo_mute_history_and_volume(pp, kind):
    page, sid = pp["page"], pp["ids"][kind]
    page.evaluate(f"(()=>{{const p=CRATE.MX.slots[{json.dumps(sid)}];p.db=-3.5;CRATE.mxSave()}})()")
    page.evaluate("CRATE.mxSync()")
    settle(page)
    h = page.evaluate(HEADER, sid)
    assert h["sm"] == (f'<span class="trgroup trsm"><button class="tbtn" data-mxsolo="{sid}" title="solo (⌘-click to add)">S</button>'
                       f'<button class="tbtn" data-mxmute="{sid}" title="mute">M</button></span>')
    assert h["back"] == HIST[kind]
    assert h["between"] == ("" if kind == "vchop" else "\n    ")
    assert h["fwd"] == f'<button class="tbtn" data-mxhist="{sid}:1" title="forward again">↷</button>'
    assert h["vol"] == f'<input type="range" min="-24" max="6" step="0.5" data-mxdb="{sid}" aria-label="Volume">'
    assert h["volTitle"].endswith(" · double-click for 0 dB") and "-3.5" in h["volTitle"]
    page.evaluate(f"(()=>{{const p=CRATE.MX.slots[{json.dumps(sid)}];p.db=0;p.mute=true;CRATE.mxSave()}})()")
    page.evaluate("CRATE.mxSync()")
    settle(page)
    assert page.get_attribute(f'[data-mxmute="{sid}"]', "class") == "tbtn on"
    assert "muted" in page.get_attribute(f'[data-mxrow="{sid}"]', "class").split()
    page.evaluate(f"(()=>{{const p=CRATE.MX.slots[{json.dumps(sid)}];p.mute=false;CRATE.mxSave()}})()")
    page.evaluate("CRATE.mxSync()")
    settle(page)


CARDS = """id=>[...document.querySelectorAll(`[data-mxrow="${id}"] .trdev`)].map(e=>[e.className,e.dataset.dev])"""


@pytest.mark.parametrize("kind", ["bass", "skip"])
def test_a_track_shows_its_device_cards_when_selected(pp, kind):
    """A track's effects dock shows its device cards (class trdev, mxoff when the device is off, data-dev its name)."""
    page, sid = pp["page"], pp["ids"][kind]
    page.click(f'[data-tredit="{sid}:fx"]')
    page.wait_for_function(f"document.querySelectorAll('[data-mxrow=\"{sid}\"] .trdev').length>3")
    cards = page.evaluate(CARDS, sid)
    devs = [d for _, d in cards]
    assert {"eq", "dly", "rev"} <= set(devs), devs
    assert all(c in ("trdev", "trdev mxoff") for c, d in cards if not d.startswith("br")), cards
