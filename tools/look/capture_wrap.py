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

# The pinned manifest answers for the world host's (tools/world-pin): the files it names are asked from the host, each by its hash.
manifest = os.environ.get('LOOK_WORLD_MANIFEST')
served = []
if manifest:
    from playwright.sync_api import Browser
    new_page = Browser.new_page

    def answer(route):
        served.append(route.request.url)
        route.fulfill(path=manifest, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'})

    def patched_new_page(self, *a, **kw):
        page = new_page(self, *a, **kw)
        page.route('**/manifest.json', answer)
        # the game asks for the compact file first: a 404 makes it read the pinned manifest.json
        page.route('**/manifest.v2.json', lambda route: route.fulfill(status=404, headers={'Access-Control-Allow-Origin': '*'}))
        return page

    Browser.new_page = patched_new_page

kit = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kit', 'capture.py')
sys.argv = [kit] + sys.argv[1:]
status = 0
try:
    runpy.run_path(kit, run_name='__main__')
except SystemExit as e:
    status = e.code
# A pin that no page asked for is a capture of the live world under the pin's name.
if manifest and not served and not status and not any(a.endswith(':test') for a in sys.argv): # the test card reads no world
    status = f'capture_wrap: no page asked for a manifest, so {manifest} was not used'
sys.exit(status)
