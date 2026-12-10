"""A chop selected by a click on its section goes with Backspace, wherever the focus went (Colin: "i want to be able to delete chops with backspace")."""
from test_vocal_chopper import P, _chopper, pytestmark, vc_site, vpage  # noqa: F401  (its fixtures and helpers; not its tests, which would run twice)


def test_backspace_takes_out_the_clicked_chop_with_the_focus_anywhere(vpage):
    page = vpage
    sid = _chopper(page)
    n = page.evaluate(f"{P}.chops.length")
    page.locator(f'[data-vcsec="{sid}:1"]').click()
    page.evaluate("document.activeElement&&document.activeElement.blur()")
    page.keyboard.press("Backspace")
    page.wait_for_function(f"{P}.chops.length==={n - 1}")
