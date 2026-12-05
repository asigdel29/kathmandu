"""Runs the vendored kit capture script with extra browser flags (LOOK_CHROME_ARGS, space separated).

CI has no GPU: the flags select the software GL path the e2e tests use. Everything else is the kit's script unchanged,
so `python tools/look/capture_wrap.py <project> <shots...> --page ... --size ...` takes the same arguments as it.
"""
import os, runpy, shlex, sys

extra = shlex.split(os.environ.get('LOOK_CHROME_ARGS', ''))
if extra:
    from playwright.sync_api import BrowserType
    launch = BrowserType.launch

    def patched(self, *a, **kw):
        kw['args'] = list(kw.get('args') or []) + extra
        return launch(self, *a, **kw)

    BrowserType.launch = patched

# A software renderer (CI) takes longer than Playwright's 30 s default to screenshot a full-size night frame on a shared runner.
shot_ms = os.environ.get('LOOK_SCREENSHOT_TIMEOUT_MS')
if shot_ms:
    from playwright.sync_api import Page
    screenshot = Page.screenshot

    def patched_screenshot(self, *a, **kw):
        kw.setdefault('timeout', float(shot_ms))
        return screenshot(self, *a, **kw)

    Page.screenshot = patched_screenshot

kit = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kit', 'capture.py')
sys.argv = [kit] + sys.argv[1:]
runpy.run_path(kit, run_name='__main__')
