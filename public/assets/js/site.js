(() => {
  "use strict";
  const root = document.documentElement;
  const themeToggle = document.querySelector(".theme-toggle");
  const system = matchMedia("(prefers-color-scheme: dark)");
  let choice;
  try { choice = localStorage.getItem("geo-theme"); } catch { /* Private mode still works. */ }
  if (!["light", "dark"].includes(choice)) choice = null;

  function setAppearance(theme) {
    root.dataset.theme = theme;
    document.dispatchEvent(new Event("geo:appearance"));
    themeToggle.setAttribute("aria-pressed", String(theme === "dark"));
  }
  setAppearance(choice || (system.matches ? "dark" : "light"));
  system.addEventListener("change", () => {
    if (!choice) setAppearance(system.matches ? "dark" : "light");
  });
  themeToggle.addEventListener("click", () => {
    const target = root.dataset.theme === "dark" ? "light" : "dark";
    choice = target === (system.matches ? "dark" : "light") ? null : target;
    setAppearance(target);
    try {
      if (choice) localStorage.setItem("geo-theme", choice);
      else localStorage.removeItem("geo-theme");
    } catch { /* Keep the in-memory choice. */ }
  });
  themeToggle.hidden = false;

  const body = document.querySelector(".post-content");
  if (!body) return;
  // Native scrolling and the background shadows work without this enhancement.
  for (const frame of body.querySelectorAll(".table-frame")) {
    const scroll = frame.querySelector(".table-scroll");
    const table = scroll?.querySelector("table");
    if (!table) continue;
    function edges() {
      frame.toggleAttribute("data-left", scroll.scrollLeft > 0.5);
      frame.toggleAttribute("data-right", scroll.scrollWidth - scroll.clientWidth - scroll.scrollLeft > 0.5);
    }
    function measure() {
      // Ignore the optional side margins when deciding whether they are needed.
      const wide = table.offsetWidth > scroll.clientWidth;
      frame.toggleAttribute("data-wide", wide);
      frame.toggleAttribute("data-fit", !wide);
      scroll.tabIndex = wide ? 0 : -1;
      if (wide) frame.style.setProperty("--bar-gap", (8 + scroll.offsetHeight - scroll.clientHeight) + "px");
      edges();
    }
    scroll.addEventListener("scroll", edges, { passive: true });
    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(measure);
      observer.observe(table);
      observer.observe(scroll);
    } else {
      window.addEventListener("resize", measure);
    }
    measure();
  }

  function contents(nav) {
    const toc = nav.closest(".toc");
    const mobile = toc.matches("details");
    const links = [...nav.querySelectorAll("a")];
    const all = toc.querySelector(".toc-all");
    const groups = [...nav.querySelectorAll(".toc-toggle")].map(button => ({
      button, group: button.closest(".toc-group"), pinned: false, open: false,
    }));
    let current;
    let parent;

    function setOpen(item, open) {
      item.open = open;
      item.group.toggleAttribute("data-open", open);
      item.button.setAttribute("aria-expanded", String(open));
    }
    function syncAll() {
      const expanded = groups.every(item => item.open);
      all.setAttribute("aria-expanded", String(expanded));
      all.textContent = expanded ? "Collapse all" : "Expand all";
    }
    for (const item of groups) {
      setOpen(item, false);
      item.button.addEventListener("click", () => {
        item.pinned = !item.open;
        setOpen(item, item.pinned);
        syncAll();
      });
    }
    all?.addEventListener("click", () => {
      const expand = all.getAttribute("aria-expanded") !== "true";
      for (const item of groups) {
        item.pinned = expand;
        setOpen(item, expand);
      }
      syncAll();
    });

    function measure() {
      if (!all || !nav.clientWidth || (mobile && !toc.open)) return;
      // Measure the unabridged static list, even when a previous resize folded it.
      toc.setAttribute("data-measuring", "");
      const available = mobile ? window.innerHeight - 144 : nav.clientHeight;
      toc.toggleAttribute("data-fold", nav.scrollHeight > available + 1);
      toc.removeAttribute("data-measuring");
      syncAll();
    }
    if (mobile) toc.addEventListener("toggle", measure);
    window.addEventListener("resize", measure);
    measure();

    return (index) => {
      const link = links[index];
      const chapter = link.closest(".toc-group");
      current?.removeAttribute("aria-current");
      link.setAttribute("aria-current", "location");
      current = link;
      parent?.removeAttribute("data-parent");
      parent = link.dataset.level === "3" ? chapter.querySelector(".toc-row") : null;
      parent?.setAttribute("data-parent", "");
      if (mobile) return;
      for (const item of groups) {
        if (item.group.matches(":focus-within") && item.open) continue;
        setOpen(item, item.pinned || item.group === chapter);
      }
      if (all) syncAll();
      // Only scroll the sidebar, and never move it out from under keyboard focus.
      if (nav.clientHeight && !nav.matches(":focus-within")) {
        const viewport = nav.getBoundingClientRect();
        const rect = link.getBoundingClientRect();
        const offset = rect.top < viewport.top ? rect.top - viewport.top : Math.max(0, rect.bottom - viewport.bottom);
        if (offset) nav.scrollTo({ top: nav.scrollTop + offset });
      }
    };
  }

  const headings = [...body.querySelectorAll("h1[id], h2[id], h3[id]")];
  const lists = [...document.querySelectorAll("[data-toc]")].map(contents);
  if (headings.length && lists.length) {
    let current = -1;
    let scheduled = false;
    function updateLocation() {
      scheduled = false;
      let active = 0;
      headings.forEach((heading, index) => {
        if (heading.getBoundingClientRect().top <= 160) active = index;
      });
      if (active === current) return;
      for (const update of lists) update(active);
      current = active;
    }
    function scheduleLocation() {
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(updateLocation);
      }
    }
    window.addEventListener("scroll", scheduleLocation, { passive: true });
    window.addEventListener("resize", scheduleLocation);
    updateLocation();
  }

  const headingStatus = document.querySelector("[data-heading-status]");
  if (headingStatus && navigator.clipboard?.writeText) {
    body.querySelectorAll(".heading-anchor").forEach((anchor) => {
      anchor.title = "复制章节链接";
      anchor.addEventListener("click", async (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        try {
          await navigator.clipboard.writeText(anchor.href);
        } catch {
          return; // The native link still jumps to the heading.
        }
        headingStatus.textContent = "已复制章节链接";
        const mark = anchor.firstElementChild;
        mark.textContent = "✓";
        window.setTimeout(() => { mark.textContent = "#"; }, 1500);
      });
    });
  }

  body.querySelectorAll("pre").forEach((element) => {
    element.tabIndex = 0;
    element.setAttribute("role", "region");
    element.setAttribute("aria-label", element.querySelector(".language-mermaid")
      ? "Diagram source, scroll horizontally"
      : "Code, scroll horizontally");
  });
  body.querySelectorAll("pre > code:not(.language-mermaid)").forEach((code) => {
    const pre = code.parentElement;
    if (pre.classList.contains("mermaid")) return;
    const block = document.createElement("div");
    block.className = "code-block";
    const bar = document.createElement("div");
    bar.className = "code-tools";
    const language = document.createElement("span");
    language.className = "code-language";
    language.textContent = [...code.classList].find(name => name.startsWith("language-"))?.slice(9) || "text";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "copy-code";
    button.textContent = "Copy code";
    button.setAttribute("aria-live", "polite");
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code.textContent);
        button.textContent = "Copied";
      } catch {
        button.textContent = "Select the code to copy manually";
      }
    });
    bar.append(language, button);
    pre.before(block);
    block.append(bar, pre);
  });
})();

// Name the link that opens an article so its title can glide into the heading (style.css names the heading).
// Only one element carries the name at a time. Without a transition (reduced motion, no support) this does nothing.
addEventListener("pageswap", (event) => {
  if (!event.viewTransition || !event.activation?.entry) return;
  const { pathname } = new URL(event.activation.entry.url);
  if (!/^\/blog\/[^/]+\/$/.test(pathname)) return;
  const link = [...document.querySelectorAll(".entry h2 a, .home-writing a")].find((a) => a.pathname === pathname);
  const title = link?.closest(".home-writing") ? link.firstElementChild : link;
  if (!title) return;
  title.style.viewTransitionName = "post-title";
  event.viewTransition.finished.finally(() => { title.style.viewTransitionName = ""; });
});
