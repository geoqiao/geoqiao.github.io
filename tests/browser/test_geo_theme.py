"""Geo's real-browser contract; run after `bun run build` (see docs/geo.md)."""

import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from contextlib import contextmanager
from datetime import datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass


class GeoThemeBrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(
            ("127.0.0.1", 0), partial(QuietHandler, directory=str(ROOT / "dist"))
        )
        cls.thread = Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.origin = f"http://127.0.0.1:{cls.server.server_port}"
        cls.playwright = sync_playwright().start()
        engine = os.getenv("GEO_BROWSER", "chromium")
        # Full Chromium exercises native background-tab navigation; headless shell
        # does not reliably finish Ctrl/Cmd-click navigations on macOS.
        cls.browser = getattr(cls.playwright, engine).launch(
            **({"channel": "chromium"} if engine == "chromium" else {})
        )

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    @contextmanager
    def page(self, **options):
        context = self.browser.new_context(viewport={"width": 1440, "height": 1000}, **options)
        page = context.new_page()
        page.set_default_timeout(4000)
        try:
            page.goto(self.origin)
            yield page
        finally:
            context.close()

    def test_home_section_order_and_project_links(self):
        with self.page() as page:
            sections = page.locator("main > header, main > section")
            self.assertEqual(sections.evaluate_all("""elements => elements.map(element =>
                element.matches('.home-heading') ? 'Intro' : element.querySelector('h2').textContent
            )"""), ["Intro", "Projects", "Featured writing", "Recent articles"])
            projects = page.get_by_role("region", name="Projects")
            expect(projects.get_by_role("link", name="View all")).to_have_attribute("href", "/projects/")
            links = projects.locator(".project-grid a")
            self.assertEqual(links.evaluate_all("links => links.map(link => link.getAttribute('href'))"), [
                "https://github.com/geoqiao/escaping", "https://md2xarticle.com/", "https://boji-club.geoqiao.me/",
                "https://github.com/geoqiao/pi-tools", "https://github.com/geoqiao/paseo-stuff", "https://pixelstand.geoqiao.me/",
            ])
            expect(links.first).to_contain_text("Discussions")
            self.assertNotIn("↗", projects.inner_text())
            expect(page.locator(".project-deck")).to_have_count(0)

    def assert_external_navigation(self, page, link, activate):
        destination = link.get_attribute("href")
        original = page.url
        expect(link).to_have_attribute("target", "_blank")
        expect(link).to_have_attribute("rel", "noopener noreferrer")
        # Intercept the new tab's first request so the test never depends on a remote site.
        page.context.route(destination, lambda route: route.fulfill(body="Destination", content_type="text/html"))
        with page.context.expect_page() as popup:
            activate()
        expect(popup.value).to_have_url(destination)
        popup.value.close()
        page.bring_to_front()
        expect(page).to_have_url(original)

    def test_project_hover_and_one_step_navigation(self):
        with self.page() as page:
            items = page.locator(".project-grid > li")
            link = items.last.get_by_role("link")
            self.assert_external_navigation(page, link, lambda: link.click(modifiers=["ControlOrMeta"]))
            link.hover()
            expect(items.last).to_have_css("opacity", "1")
            expect(items.first).to_have_css("opacity", "1")
            expect(link.locator("img")).not_to_have_css("transform", "none")
            page.mouse.move(0, 0)
            expect(items.first).to_have_css("opacity", "1")
            self.assert_external_navigation(page, link, link.click)
            expect(page.locator("main")).to_be_visible()

    def test_keyboard_focus_and_enter_open_project(self):
        with self.page() as page:
            projects = page.get_by_role("region", name="Projects")
            projects.get_by_role("link", name="View all").focus()
            # WebKit on macOS uses Option-Tab to include links in sequential focus.
            tab = "Alt+Tab" if sys.platform == "darwin" and os.getenv("GEO_BROWSER") == "webkit" else "Tab"
            page.keyboard.press(tab)
            link = projects.locator(".project-grid a").first
            expect(link).to_be_focused()
            expect(link).to_have_css("outline-style", "solid")
            self.assert_external_navigation(page, link, lambda: page.keyboard.press("Enter"))

    def test_project_layout_resizes_without_horizontal_overflow(self):
        with self.page() as page:
            grid = page.locator(".project-grid")
            for width, columns in ((320, 1), (390, 1), (500, 1), (743, 1), (744, 2), (1440, 2), (1920, 2)):
                with self.subTest(width=width):
                    page.set_viewport_size({"width": width, "height": 844})
                    self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), width)
                    tracks = grid.evaluate("element => getComputedStyle(element).gridTemplateColumns")
                    self.assertEqual(len(tracks.split()), columns)

    def test_project_links_work_without_scripts(self):
        with self.page(java_script_enabled=False, has_touch=True) as page:
            page.set_viewport_size({"width": 390, "height": 844})
            link = page.locator(".project-grid a").first
            expect(link.locator(".project-grid-summary")).to_be_visible()
            self.assert_external_navigation(page, link, link.tap)

    def test_home_navigation_search_and_appearance(self):
        with self.page(color_scheme="light") as page:
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.reload()
            page.get_by_role("button", name="Dark mode", exact=True).click()
            expect(page.locator("html")).to_have_attribute("data-theme", "dark")
            page.reload()
            expect(page.locator("html")).to_have_attribute("data-theme", "dark")
            page.get_by_role("button", name="Search", exact=True).click()
            expect(page.get_by_role("dialog")).to_be_visible()
            page.get_by_role("dialog").locator("input").fill("Python")
            expect(page.get_by_role("dialog").get_by_role("link").first).to_be_visible()
            page.keyboard.press("Escape")
            page.locator(".intro-link").first.click()
            expect(page.locator("main")).to_be_visible()
            self.assertEqual(errors, [])

    def test_manual_toggle_back_to_system_resumes_following(self):
        for initial in ("light", "dark"):
            other = "dark" if initial == "light" else "light"
            with self.subTest(initial=initial), self.page(color_scheme=initial) as page:
                toggle = page.get_by_role("button", name="Dark mode", exact=True)
                toggle.click()
                expect(page.locator("html")).to_have_attribute("data-theme", other)
                self.assertEqual(page.evaluate("localStorage.getItem('geo-theme')"), other)
                # A system change alone must preserve the explicit override.
                page.emulate_media(color_scheme=other)
                page.emulate_media(color_scheme=initial)
                expect(page.locator("html")).to_have_attribute("data-theme", other)
                toggle.click()
                self.assertIsNone(page.evaluate("localStorage.getItem('geo-theme')"))
                page.emulate_media(color_scheme=other)
                expect(page.locator("html")).to_have_attribute("data-theme", other)
                page.reload()
                expect(page.locator("html")).to_have_attribute("data-theme", other)
                page.emulate_media(color_scheme=initial)
                expect(page.locator("html")).to_have_attribute("data-theme", initial)

    def test_navigation_when_destination_css_is_slow(self):
        with self.page(reduced_motion="no-preference") as page:
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            # Reproduce a cold navigation where the transition opt-in used to arrive late.
            held = []
            page.route("**/assets/css/style.css", lambda route: held.append(route))
            with page.expect_request("**/assets/css/style.css"):
                page.locator('.home-nav a[href="/blog/"]').click(no_wait_after=True)
            page.wait_for_timeout(250)
            held[0].continue_()
            page.wait_for_url(self.origin + "/blog/")
            expect(page.locator(".blog-heading")).to_be_visible()
            page.evaluate("document.activeViewTransition?.finished")
            self.assertEqual(errors, [])

    def test_search_focus_across_navigation_breakpoint(self):
        with self.page() as page:
            page.goto(self.origin + "/blog/")
            navigation = page.locator("#site-navigation")
            menu = page.get_by_role("button", name="Menu", exact=True)
            search = page.get_by_role("button", name="Search", exact=True)
            navigation.get_by_role("link").first.focus()
            page.keyboard.press("ControlOrMeta+k")
            page.set_viewport_size({"width": 800, "height": 1000})
            page.keyboard.press("Escape")
            expect(menu).to_be_focused()

            menu.press("Enter")
            expect(navigation).to_be_visible()
            navigation.get_by_role("link").first.focus()
            page.keyboard.press("ControlOrMeta+k")
            expect(navigation).not_to_be_visible()
            page.keyboard.press("Escape")
            expect(menu).to_be_focused()

            menu.press("ControlOrMeta+k")
            page.set_viewport_size({"width": 1440, "height": 1000})
            page.keyboard.press("Escape")
            expect(search).to_be_focused()

    def test_compact_header_stays_visible_while_scrolling(self):
        with self.page() as page:
            page.set_viewport_size({"width": 390, "height": 800})
            page.goto(self.origin + "/blog/")
            header = page.locator(".site-header")
            for y in (1200, 900, 1600, 0):
                page.evaluate("y => scrollTo(0, y)", y)
                self.assertAlmostEqual(header.bounding_box()["y"], 16, delta=1)
            page.get_by_role("button", name="Menu", exact=True).click()
            expect(page.locator("#site-navigation")).to_be_visible()

    def test_single_row_blog_categories_and_tag_navigation(self):
        with self.page(reduced_motion="reduce") as page:
            page.set_viewport_size({"width": 390, "height": 844})
            page.goto(self.origin + "/blog/")
            row = page.locator(".category-bar")
            expect(row.locator("button")).to_have_count(5)
            entries = page.locator(".entry:visible")
            top = entries.first.bounding_box()["y"]
            page.locator("[data-group=ai]").click()
            expect(page.locator("[data-group=ai]")).to_have_attribute("aria-pressed", "true")
            self.assertEqual(entries.first.bounding_box()["y"], top)
            self.assertEqual(entries.count(), page.locator('.entry[data-category="ai"]').count())
            page.locator(".scroll-next").click()
            page.locator("[data-group=life]").click()
            expect(page.locator("[data-group=life]")).to_have_attribute("aria-pressed", "true")
            page.locator(".scroll-previous").click()
            page.locator("[data-group=all]").click()
            expect(entries).to_have_count(page.locator(".entry").count())
            page.locator(".archive-title a").click()
            page.locator('.index-tags a[href="/tags/paseo/"]').first.click()
            expect(page).to_have_url(self.origin + "/tags/paseo/")
            page.locator(".post-category").first.click()
            expect(page.locator("[data-group=ai]")).to_have_attribute("aria-pressed", "true")

    def test_archive_summaries_work_without_scripts(self):
        with self.page(java_script_enabled=False) as page:
            page.goto(self.origin + "/blog/")
            entry = page.locator(".entry-summary").first
            expect(entry.locator("p")).not_to_be_visible()
            entry.locator("summary").press("Enter")
            expect(entry.locator("p")).to_be_visible()
            entry.locator("summary").press("Enter")
            expect(entry.locator("p")).not_to_be_visible()

    def test_navigation_layout_and_keyboard_disclosure(self):
        with self.page() as page:
            controls = (".search-toggle", ".theme-toggle")
            header_positions = None
            for path in ("/blog/", "/projects/", "/tags/", "/about/"):
                with self.subTest(path=path):
                    page.goto(self.origin + path)
                    navigation = page.locator("#site-navigation")
                    expect(navigation.locator('[aria-current="page"]')).to_have_count(1)
                    box = navigation.bounding_box()
                    header = page.locator(".site-header").bounding_box()
                    self.assertAlmostEqual(header["x"] + header["width"] / 2, 720, delta=1)
                    positions = [page.locator(selector).bounding_box() for selector in controls]
                    search, theme = positions
                    self.assertGreaterEqual(search["x"], box["x"] + box["width"])
                    self.assertAlmostEqual(search["y"], theme["y"], delta=1)
                    self.assertAlmostEqual(search["y"], box["y"], delta=1)
                    self.assertEqual(search["width"], 44)
                    self.assertEqual(theme["width"], 44)
                    page.mouse.wheel(0, 1200)
                    page.wait_for_function("scrollY > 0 || document.documentElement.scrollHeight <= innerHeight")
                    self.assertAlmostEqual(page.locator(".search-toggle").bounding_box()["y"], search["y"], delta=1)
                    page.evaluate("scrollTo(0, 0)")
                    if header_positions is None:
                        header_positions = positions
                    for box, first in zip(positions, header_positions):
                        for dimension in ("x", "width", "height"):
                            self.assertAlmostEqual(box[dimension], first[dimension], delta=1)

            page.set_viewport_size({"width": 800, "height": 1000})
            # Let the breakpoint change event, which closes the menu, run before opening it.
            page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
            menu = page.get_by_role("button", name="Menu", exact=True)
            expect(navigation).not_to_be_visible()
            menu.press("Enter")
            expect(menu).to_have_attribute("aria-expanded", "true")
            navigation.get_by_role("link").first.focus()
            page.keyboard.press("Escape")
            expect(menu).to_be_focused()
            expect(navigation).not_to_be_visible()
            page.set_viewport_size({"width": 1440, "height": 1000})
            expect(navigation.locator('[aria-current="page"]')).to_be_focused()
            page.set_viewport_size({"width": 800, "height": 1000})
            expect(menu).to_be_focused()

        with self.page(java_script_enabled=False) as page:
            page.set_viewport_size({"width": 390, "height": 844})
            page.goto(self.origin + "/blog/")
            expect(page.locator("#site-navigation")).to_be_visible()
            page.locator("#site-navigation").get_by_role("link", name="Projects", exact=True).click()
            expect(page).to_have_url(self.origin + "/projects/")

    def test_appearance_palettes_with_and_without_scripts(self):
        palettes = {
            "light": ("#a72f6a", "#ead6e0", "rgb(255, 255, 255)"),
            "dark": ("#4faf90", "#203d32", "rgb(9, 9, 11)"),
        }
        for scripts in (True, False):
            for scheme, (accent, selection, canvas) in palettes.items():
                with self.subTest(scripts=scripts, scheme=scheme), self.page(
                    java_script_enabled=scripts, color_scheme=scheme
                ) as page:
                    def palette():
                        return page.locator("html").evaluate("""element => {
                            const style = getComputedStyle(element);
                            return ['--accent', '--selection'].map(name => style.getPropertyValue(name).trim());
                        }""")

                    self.assertEqual(palette(), [accent, selection])
                    expect(page.locator("body")).to_have_css("background-color", canvas)
                    expect(page.locator(".home-art svg")).to_be_visible()
                    expect(page.locator(".project-grid-logo")).to_have_count(6)
                    page.goto(self.origin + "/blog/")
                    self.assertEqual(palette(), [accent, selection])

    def test_runtime_reduced_motion_keeps_project_focus(self):
        with self.page() as page:
            link = page.locator(".project-grid a").last
            link.focus()
            page.emulate_media(reduced_motion="reduce")
            expect(link).to_be_focused()
            expect(link).to_have_css("transform", "none")
            page.emulate_media(reduced_motion="no-preference")
            expect(link).to_be_focused()
            expect(link).not_to_have_css("transform", "none")

    def test_catalog_about_and_search_open_external_projects(self):
        with self.page() as page:
            for path in ("/projects/", "/about/"):
                page.goto(self.origin + path)
                expect(page.locator(".project-entry")).to_have_count(6)
                expect(page.locator("#escaping .project-summary")).to_contain_text("Discussions")
                if path == "/about/":
                    expect(page.locator(".about-projects h3")).to_have_text([
                        "escaping", "md2xarticle", "Boji Club", "pi-tools", "paseo-stuff", "PixelStand",
                    ])
                for width in (320, 390, 768, 1440):
                    page.set_viewport_size({"width": width, "height": 844})
                    self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), width)
                    cards = page.locator(".project-entry")
                    self.assertTrue(cards.evaluate_all("""links => links.every(link =>
                        link.clientHeight >= 44 && link.scrollWidth <= link.clientWidth &&
                        !link.textContent.includes('↗') && getComputedStyle(link).borderTopWidth === '0px'
                    )"""))
                    if path == "/projects/":
                        expect(page.locator(".project-list")).to_have_css("border-bottom-width", "0px")
                        self.assertTrue(cards.evaluate_all("""links => links.every((link, index) => {
                            const rule = getComputedStyle(link, '::before');
                            if (index === 0) return rule.content === 'none';
                            const title = link.querySelector('h2').getBoundingClientRect();
                            return Math.abs(title.left - link.getBoundingClientRect().left - parseFloat(rule.left)) < 1;
                        })"""))
                link = page.locator("a#md2xarticle")
                pill = link.locator(".project-destination")
                expect(pill).to_have_text("Website")
                page.mouse.move(0, 0)
                initial = pill.evaluate("element => getComputedStyle(element).backgroundColor")
                pill.hover()
                expect(pill).not_to_have_css("background-color", initial)
                self.assert_external_navigation(page, link, pill.click)
                expect(link.locator("img")).to_have_attribute("src", "/assets/images/projects/md2xarticle.svg")
                self.assert_external_navigation(page, link, link.locator(".project-summary").click)
            page.get_by_role("button", name="Search", exact=True).click()
            page.get_by_role("dialog").locator("input").fill("md2xarticle")
            link = page.get_by_role("dialog").locator('a[href="https://md2xarticle.com/"]')
            self.assert_external_navigation(page, link, link.click)

    def test_primary_navigation_has_no_links_page(self):
        with self.page(has_touch=True) as page:
            navigation = page.get_by_role("navigation", name="Main navigation")
            for width in (1440, 390):
                with self.subTest(width=width):
                    page.set_viewport_size({"width": width, "height": 844})
                    page.goto(self.origin)
                    expect(navigation.get_by_role("link", name="About", exact=True)).to_be_visible()
                    expect(navigation.get_by_role("link", name="Links", exact=True)).to_have_count(0)
                    expect(navigation.locator('a[href="/links/"], a[href="/links"]')).to_have_count(0)

            page.goto(self.origin + "/about/")
            expect(navigation).not_to_be_visible()
            page.get_by_role("button", name="Menu", exact=True).tap()
            expect(navigation.get_by_role("link", name="About", exact=True)).to_have_attribute("aria-current", "page")
            expect(navigation.get_by_role("link", name="Links", exact=True)).to_have_count(0)
            expect(navigation.locator('a[href="/links/"], a[href="/links"]')).to_have_count(0)
            response = page.goto(self.origin + "/links/")
            self.assertEqual(response.status, 404)

    def test_footer_year_updates_at_local_midnight(self):
        with self.page(java_script_enabled=False) as page:
            year = page.locator("[data-current-year]")
            expect(year).to_have_text(re.compile(r"^\d{4}$"))
        with self.page(timezone_id="Asia/Shanghai") as page:
            page.clock.install(time=datetime(2026, 12, 31, 15, 59, 50, tzinfo=timezone.utc))
            page.reload()
            year = page.locator("[data-current-year]")
            expect(year).to_have_text("2026")
            page.clock.fast_forward(10_000)
            expect(year).to_have_text("2027")

    def test_footer_icons_and_keyboard_focus(self):
        for scheme in ("light", "dark"):
            with self.subTest(scheme=scheme), self.page(color_scheme=scheme) as page:
                footer = page.get_by_role("navigation", name="Footer links")
                links = footer.get_by_role("link")
                names = ["GitHub", "Twitter/X", "视频号", "抖音", "RSS", "Travelling", "escaping"]
                expect(links).to_have_count(len(names))
                for i, name in enumerate(names):
                    link = links.nth(i)
                    expect(link).to_have_accessible_name(name)
                    expect(link).to_have_attribute("title", "开往-友链接力" if name == "Travelling" else name)
                    expect(link.locator('svg[aria-hidden="true"][fill="currentColor"] path')).to_have_count(1)
                expect(links.nth(2)).to_have_attribute("href", "/channels/")
                expect(links.nth(4)).to_have_attribute("href", "/atom.xml")
                expect(links.last).to_have_attribute("href", "https://github.com/geoqiao/escaping")
                travelling = footer.get_by_role("link", name="Travelling", exact=True)
                expect(travelling).to_have_attribute("href", "https://www.travellings.cn/go.html")
                expect(travelling).to_have_attribute("target", "_blank")
                expect(travelling).to_have_attribute("rel", "noopener")
                for width in (1440, 390, 320):
                    page.set_viewport_size({"width": width, "height": 844})
                    expect(travelling).to_be_visible()
                    boxes = [link.bounding_box() for link in links.all()]
                    for box in boxes:
                        self.assertGreaterEqual(min(box["width"], box["height"]), 44)
                        self.assertTrue(0 <= box["x"] <= width - box["width"])
                        if width >= 390:
                            self.assertAlmostEqual(box["y"], boxes[0]["y"], delta=1)
                links.first.focus()
                tab = "Alt+Tab" if sys.platform == "darwin" and os.getenv("GEO_BROWSER") == "webkit" else "Tab"
                page.keyboard.press(tab)
                expect(links.nth(1)).to_be_focused()
                expect(links.nth(1)).to_have_css("outline-style", "solid")
                links.nth(2).hover()
                expect(links.nth(2)).not_to_have_css("background-color", "rgba(0, 0, 0, 0)")

    def test_article_code_colors_diagram_and_contents(self):
        for scheme, comment in (("light", "rgb(23, 117, 0)"), ("dark", "rgb(139, 148, 158)")):
            with self.subTest(scheme=scheme), self.page(color_scheme=scheme) as page:
                page.goto(self.origin + "/blog/rye-python-package-manager-guide/")
                block = page.locator(".code-block").first
                expect(block.locator(".code-language")).not_to_be_empty()
                expect(block.get_by_role("button")).to_be_visible()
                colors = page.locator(".post-content code.syntax span span").evaluate_all(
                    "elements => [...new Set(elements.map(element => getComputedStyle(element).color))]"
                )
                self.assertGreater(len(colors), 1, colors)
                self.assertIn(comment, colors)
                expect(page.locator(".diagram svg").first).to_be_visible()
                expect(page.locator("[data-toc] a").first).to_be_attached()
    def test_static_comments_and_discuss_anchor_without_javascript(self):
        manifest = json.loads((ROOT / "content/manifest.json").read_text())
        by_slug = {post["slug"]: post for post in manifest["blog"]}
        if manifest["export_version"] == 1:
            snapshot = json.loads((ROOT / "data/issue-comments/index.json").read_text())["issues"]
        for issue, slug in (
            (18, "my-vscode-setup-for-python"),
            (129, "how-gemini-4-neon-uses-gpt"),
        ):
            with self.subTest(issue=issue), self.page(java_script_enabled=False) as page:
                external = []
                def block_external(route):
                    external.append(route.request.url)
                    route.abort()
                page.route(re.compile(r"^https?://(?!127\.0\.0\.1:)"), block_external)
                path = self.origin + f"/blog/{slug}/"
                page.goto(path)
                page.get_by_role("link", name="Discuss").press("Enter")
                expect(page).to_have_url(path + "#comments-title")
                comments = page.locator(".comments-section")
                expect(comments.get_by_role("heading", name="Comments")).to_be_in_viewport()
                if manifest["export_version"] == 2:
                    expect(comments.locator(".comments-header a")).to_have_attribute("href", by_slug[slug]["discussion_url"])
                    expect(comments.locator("iframe")).to_have_count(0)
                    self.assertEqual(external, [])
                    continue
                issue_url = f"https://github.com/geoqiao/geoqiao.github.io/issues/{issue}"
                expect(comments.get_by_role("link", name="Comment on GitHub")).to_have_attribute("href", issue_url)
                entries = snapshot[str(issue)]
                expect(comments.locator(".comment-entry")).to_have_count(len(entries))
                if not entries:
                    expect(comments.get_by_text("No comments yet.")).to_be_visible()
                for date, entry in zip(comments.locator(".comment-date").all(), entries):
                    expect(date).to_have_attribute("href", entry["url"])
                expect(comments.locator("iframe")).to_have_count(0)
                self.assertEqual(external, [])

    @classmethod
    def discussion_html(cls):
        if not hasattr(cls, "_discussion_html"):
            with tempfile.TemporaryDirectory() as directory:
                subprocess.run(["bun", "tests/discussion-fixture.mjs", directory], cwd=ROOT, check=True)
                cls._discussion_html = (Path(directory) / "dist/blog/sample/index.html").read_text()
        return cls._discussion_html

    def discussion(self, page, suffix="", *, term="7", blocked=False):
        article = self.origin + "/blog/sample/"
        html = self.discussion_html().replace('data-term="7"', f'data-term="{term}"')
        page.route(article + "*", lambda route: route.fulfill(content_type="text/html", body=html))
        # Serve the widget on a different origin. No network, OAuth or posting in this suite.
        def client(route):
            if blocked:
                route.abort()
                return
            route.fulfill(content_type="application/javascript", headers={"Access-Control-Allow-Origin": "*"}, body="""
                const iframe = document.createElement("iframe");
                iframe.className = "giscus-frame";
                iframe.src = "https://giscus.app/widget";
                document.querySelector(".giscus").append(iframe);
            """)
        page.route("https://giscus.app/client.js", client)
        page.route("https://giscus.app/widget", lambda route: route.fulfill(content_type="text/html", body="""
            <textarea></textarea><script>
            addEventListener("message", e => document.body.dataset.theme = e.data.giscus.setConfig.theme);
            // An offscreen cross-origin iframe may not run ResizeObserver until it is visible.
            new ResizeObserver(() => parent.postMessage({giscus: {resizeHeight: 500}}, "*")).observe(document.body);
            </script>
        """))
        page.goto(article + suffix)
        return page.locator(".discussion")

    def test_discussion_without_javascript(self):
        with self.page(java_script_enabled=False) as page:
            external = []
            page.on("request", lambda request: external.append(request.url) if request.url.startswith("https:") else None)
            self.discussion(page)
            page.get_by_role("link", name="Discuss").press("Enter")
            expect(page.locator("#comments-title")).to_be_in_viewport()
            expect(page.locator(".comments-header a")).to_have_attribute("href", "https://github.com/example/posts/discussions/7")
            expect(page.locator(".comment-composer")).to_have_attribute("href", "https://github.com/example/posts/discussions/7")
            expect(page.locator("noscript a")).to_have_attribute("href", "https://github.com/example/posts/discussions/7")
            expect(page.locator("iframe")).to_have_count(0)
            self.assertEqual(external, [])

    def test_giscus_deferred_origin_checks_and_appearance(self):
        with self.page(color_scheme="light", reduced_motion="reduce") as page:
            requests = []
            page.on("request", lambda request: requests.append(request.url) if "giscus.app" in request.url else None)
            panel = self.discussion(page)
            self.assertEqual(requests, [])
            expect(page.locator("iframe")).to_have_count(0)
            page.evaluate("""() => {
              document.querySelector('.article-meta a').focus({preventScroll: true});
              const top = document.querySelector('.comments-section').getBoundingClientRect().top;
              scrollBy({top: top - innerHeight - 1700, behavior: 'instant'});
            }""")
            before = page.evaluate("scrollY")
            expect(page.locator(".comments-section")).not_to_be_in_viewport()
            widget = page.frame_locator(".giscus-frame")
            expect(widget.locator("textarea")).to_be_attached()
            client = page.locator('script[src="https://giscus.app/client.js"]')
            for key, value in {"mapping": "number", "term": "7", "reactions-enabled": "1", "emit-metadata": "1",
                               "lang": "zh-CN", "theme": "https://geoqiao.me/assets/css/giscus-apple-light.css"}.items():
                expect(client).to_have_attribute("data-" + key, value)
            self.assertIsNone(page.locator("iframe").get_attribute("loading"))
            page.evaluate("""() => {
              const data = {giscus: {discussion: {id: "D_fixture_7"}}};
              const source = document.querySelector("iframe").contentWindow;
              dispatchEvent(new MessageEvent("message", {origin: "https://giscus.app", source: window, data}));
              dispatchEvent(new MessageEvent("message", {origin: "https://example.org", source, data}));
            }""")
            expect(panel).to_have_attribute("data-state", "loading")
            expect(panel.locator(".giscus")).to_have_attribute("inert", "")
            widget.locator("body").evaluate('() => parent.postMessage({giscus:{discussion:{id:"D_fixture_7"}}}, "*")')
            expect(panel).to_have_attribute("data-state", "ready")
            expect(page.locator(".comment-static")).to_be_hidden()
            expect(page.locator(".article-meta a").first).to_be_focused()
            self.assertEqual(page.evaluate("scrollY"), before)
            widget.locator("textarea").fill("draft")
            page.locator(".theme-toggle").click()
            expect(widget.locator("body")).to_have_attribute("data-theme", "https://geoqiao.me/assets/css/giscus-apple-dark.css")
            expect(widget.locator("textarea")).to_have_value("draft")
            self.assertEqual(requests.count("https://giscus.app/client.js"), 1)
            widget.locator("body").evaluate('() => parent.postMessage({giscus:{error:"unavailable"}}, "*")')
            expect(panel.locator("button")).to_be_visible()
            expect(page.locator(".comment-static")).to_be_visible()

    def test_native_sort_and_alignment(self):
        for width, height in ((390, 844), (1440, 900)):
            with self.subTest(width=width), self.page() as page:
                page.set_viewport_size({"width": width, "height": height})
                self.discussion(page)
                oldest, newest = page.locator(".comment-sort button").all()
                oldest.press("ArrowRight")
                expect(newest).to_be_focused()
                expect(newest).to_have_attribute("aria-pressed", "true")
                rows = page.locator(".comment-list > li")
                expect(rows.first).to_have_id("discussioncomment-3")
                expect(rows.last.locator(".comment-replies li")).to_have_id("discussioncomment-2")
                oldest.click()
                expect(rows.first).to_have_id("discussioncomment-1")
                expect(page.locator("iframe")).to_have_count(1)
                link = page.locator(".comments-action")
                expect(link).to_have_text("GitHub")
                expect(link.locator("svg")).to_have_count(0)
                right = page.locator(".comments-header,.comments-action,.comment-composer").evaluate_all(
                    "els => els.map(el => el.getBoundingClientRect().right)")
                right.append(link.evaluate("""el => {
                    const range = document.createRange();
                    range.selectNodeContents(el);
                    return range.getBoundingClientRect().right;
                }"""))
                card = page.locator(".comment-composer")
                self.assertTrue(176 <= card.bounding_box()["height"] <= 190)
                self.assertEqual(card.locator(".composer-tabs").bounding_box()["height"], 30)
                self.assertEqual(len(right), 4)
                self.assertEqual(len(set(right)), 1)
                self.assertTrue(page.locator(".comments-section :is(button,a):visible").evaluate_all(
                    "els => els.every(el => el.offsetWidth >= 44 && el.offsetHeight >= 44)"))

    def test_giscus_without_intersection_observer(self):
        with self.page(reduced_motion="reduce") as page:
            page.add_init_script("window.IntersectionObserver = undefined")
            panel = self.discussion(page)
            widget = page.frame_locator("iframe")
            expect(widget.locator("textarea")).to_be_attached()
            widget.locator("body").evaluate('() => parent.postMessage({giscus:{discussion:{id:"D_fixture_7"}}}, "*")')
            expect(panel).to_have_attribute("data-state", "ready")
            self.assertEqual(page.evaluate("scrollY"), 0)
            expect(page.locator("iframe")).not_to_be_focused()

    def test_giscus_intent_during_preload(self):
        for action in (".comment-composer", ".comment-reply"):
            with self.subTest(action=action), self.page(reduced_motion="reduce") as page:
                panel = self.discussion(page, "#comments-title")
                expect(panel).to_have_attribute("data-state", "loading")
                page.locator(action).first.click()
                expect(page.locator(".composer-prompt")).to_have_text("正在加载评论…")
                expect(panel.locator("iframe")).to_have_count(1)
                widget = page.frame_locator("iframe")
                widget.locator("body").evaluate('() => parent.postMessage({giscus:{discussion:{id:"D_fixture_7"}}}, "*")')
                expect(panel).to_have_attribute("data-state", "ready")
                expect(page.locator("iframe")).to_be_focused()

    def test_giscus_hash_change_and_cancelled_focus(self):
        with self.page(reduced_motion="reduce") as page:
            panel = self.discussion(page)
            page.evaluate("location.hash = 'comments-deep-link'")
            expect(panel).to_have_attribute("data-state", "loading")
            page.locator(".comment-composer").press("Enter")
            page.locator(".comments-action").focus()
            widget = page.frame_locator("iframe")
            widget.locator("body").evaluate('() => parent.postMessage({giscus:{discussion:{id:"D_fixture_7"}}}, "*")')
            expect(panel).to_have_attribute("data-state", "ready")
            expect(page.locator(".comments-action")).to_be_focused()

    def test_giscus_anchor_timeout_and_retry(self):
        with self.page(reduced_motion="reduce") as page:
            panel = self.discussion(page, "#comments-title")
            expect(page.locator("iframe")).to_have_count(1)
            page.locator(".comment-reply").first.click()
            expect(panel).to_have_attribute("data-state", "loading")
            expect(page.locator(".comment-list")).to_be_visible()
            expect(panel.locator("button")).to_be_visible(timeout=15000)
            expect(page.locator(".comments-header a")).to_be_visible()
            expect(page.locator(".composer-prompt")).to_have_text("写评论")
            with page.expect_request("https://giscus.app/widget"):
                panel.locator("button").click()
            expect(panel.locator("iframe")).to_have_count(1)
            frame = page.frame_locator("iframe")
            frame.locator("body").evaluate('() => parent.postMessage({giscus:{discussion:{id:"D_fixture_7"}}}, "*")')
            expect(panel).to_have_attribute("data-state", "ready")
            expect(panel.locator("button")).to_be_hidden()

    def test_giscus_invalid_number_and_oauth_return(self):
        with self.page() as page:
            for term in ("", "0", "-1", "1.2", "9007199254740992"):
                self.discussion(page, "?giscus=test", term=term)
                expect(page.locator('script[src*="giscus.app"]')).to_have_count(0)
            panel = self.discussion(page, "?giscus=test", blocked=True)
            expect(panel.locator("button")).to_be_visible()
            self.assertEqual(page.evaluate("scrollY"), 0)
            with page.expect_request("https://giscus.app/client.js"):
                panel.locator("button").click()
            expect(panel.locator("button")).to_be_visible()

    def test_responsive_table_edges_and_keyboard(self):
        with self.page() as page:
            page.goto(self.origin + "/blog/weekly-three-day-workout-plan/")
            plans = page.locator(".table-frame").all()[1:4]
            self.assertEqual(len(plans), 3)
            for plan in plans:
                self.assertEqual(plan.locator("th").count(), 6)
                self.assertTrue(plan.locator(".table-scroll").evaluate("t => t.scrollWidth === t.clientWidth"))
            page.set_viewport_size({"width": 390, "height": 844})
            scroll = plans[0].locator(".table-scroll")
            expect(plans[0]).to_have_attribute("data-right", "")
            scroll.focus()
            # WebKit may coalesce an instantaneous press/release before scrolling a frame.
            page.keyboard.press("ArrowRight", delay=120)
            expect(plans[0]).to_have_attribute("data-left", "")
            scroll.evaluate("t => t.scrollLeft = t.scrollWidth")
            expect(plans[0]).not_to_have_attribute("data-right", "")
            page.set_viewport_size({"width": 1440, "height": 900})
            expect(plans[0]).not_to_have_attribute("data-wide", "")

    def test_long_contents_disclosure(self):
        with self.page() as page:
            page.goto(self.origin + "/blog/paseo-guide/")
            nav = page.locator(".reading-margin")
            all_links = nav.get_by_role("navigation").locator("a").count()
            top_level_links = nav.locator(".toc-row a").count()
            self.assertGreater(all_links, top_level_links)
            toggle = nav.locator(".toc-toggle").first
            expect(toggle).to_have_attribute("aria-expanded", "false")
            toggle.press("Enter")
            expect(toggle).to_have_attribute("aria-expanded", "true")
            page.locator(".post-content h2").nth(4).evaluate("h => h.scrollIntoView()")
            expect(nav.locator(".toc-row a").nth(4)).to_have_attribute("aria-current", "location")
            expect(toggle).to_have_attribute("aria-expanded", "true")
            nav.locator(".toc-all").click()
            expect(nav.locator("a:visible")).to_have_count(all_links)
            nav.locator(".toc-all").click()
            expect(nav.locator("a:visible")).to_have_count(top_level_links)
            page.set_viewport_size({"width": 1440, "height": 1800})
            expect(toggle).not_to_be_visible()
            expect(nav.locator("a:visible")).to_have_count(all_links)

    def test_static_article_contents_navigate_with_scripts_disabled(self):
        path = "/blog/how-gemini-4-neon-uses-gpt/"
        for mobile in (False, True):
            with self.subTest(mobile=mobile), self.page(java_script_enabled=False) as page:
                if mobile:
                    page.set_viewport_size({"width": 390, "height": 844})
                page.goto(self.origin + path)
                if mobile:
                    contents = page.locator(".toc-mobile")
                    expect(contents.locator("summary")).to_be_visible()
                    expect(contents.locator("nav")).not_to_be_visible()
                    contents.locator("summary").press("Enter")
                else:
                    contents = page.locator(".reading-margin")
                link = contents.locator("nav a").nth(2)
                expect(link).to_be_visible()
                fragment = link.get_attribute("href")
                link.press("Enter")
                expect(page).to_have_url(self.origin + path + fragment)
                heading = page.locator(".post-content :target")
                expect(heading).to_be_in_viewport()
                expect(heading.locator(".heading-anchor")).to_have_attribute("href", fragment)

    def test_heading_permalink_copies_the_absolute_fragment(self):
        with self.page() as page:
            page.add_init_script("""Object.defineProperty(navigator, "clipboard", {
                value: { writeText: async (text) => { window.copiedPermalink = text; } },
            });""")
            page.goto(self.origin + "/blog/how-gemini-4-neon-uses-gpt/")
            anchor = page.locator(".heading-anchor").first
            destination = anchor.evaluate("(link) => link.href")
            anchor.press("Enter")
            expect(page).to_have_url(destination)
            expect(page.locator("[data-heading-status]")).to_have_text("已复制章节链接")
            self.assertEqual(page.evaluate("window.copiedPermalink"), destination)

    def test_old_addresses_move_to_the_article_in_one_step(self):
        # Cloudflare answers from _redirects; the preview server only serves the file.
        with self.page() as page:
            rules = page.request.get(self.origin + "/_redirects").text().splitlines()
        target = "/blog/which-ai-agent-harness-should-you-use-in-2026/"
        # An old address that led to another old address goes straight to the page.
        self.assertIn(f"/blog/74/ {target} 301", rules)
        self.assertIn(f"/blog/74 {target} 301", rules)
        self.assertIn("/projects/md2xarticle/studio/ https://md2xarticle.com/ 301", rules)
        # Old addresses come before the closing-slash lines of the site's own pages.
        self.assertLess(rules.index(f"/blog/74 {target} 301"), rules.index("/about /about/ 301"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
