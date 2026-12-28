(() => {
  const filters = document.querySelector(".filter-row");
  const row = filters.querySelector(".category-bar");
  const buttons = [...row.querySelectorAll("[data-group]")];
  const entries = document.querySelectorAll(".entry-list .entry");
  const previous = filters.querySelector(".scroll-previous");
  const next = filters.querySelector(".scroll-next");
  filters.hidden = false;

  // Reserve the edges only while a scroll button is present. Never show half a label.
  function edges() {
    previous.hidden = row.scrollLeft < 1;
    next.hidden = row.scrollWidth - row.clientWidth - row.scrollLeft < 1;
    const { left, right } = row.getBoundingClientRect();
    const start = left + previous.offsetWidth;
    const end = right - next.offsetWidth;
    for (const button of buttons) {
      const box = button.getBoundingClientRect();
      button.toggleAttribute("data-clipped", box.left < start - 1 || box.right > end + 1);
    }
  }

  function reveal(button) {
    edges();
    if (button.hasAttribute("data-clipped")) {
      row.scrollLeft += button.getBoundingClientRect().left - row.getBoundingClientRect().left - 52;
      edges();
    }
  }

  function page(forward) {
    const target = forward ? buttons.at(-1) : buttons[0];
    if (document.activeElement?.matches(":focus-visible")) target.focus({ preventScroll: true });
    row.scrollTo({
      left: forward ? row.scrollWidth : 0,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  function render() {
    const key = new URLSearchParams(location.hash.slice(1)).get("category");
    const active = buttons.find(button => button.dataset.group === key) ?? buttons[0];
    for (const button of buttons) button.setAttribute("aria-pressed", String(button === active));
    for (const entry of entries) {
      entry.hidden = active !== buttons[0] && entry.dataset.category !== active.dataset.group;
    }
    reveal(active);
  }

  for (const button of buttons) {
    button.addEventListener("focus", () => reveal(button));
    button.addEventListener("click", () => {
      location.hash = button === buttons[0] ? "" : "category=" + button.dataset.group;
    });
  }
  previous.addEventListener("click", () => page(false));
  next.addEventListener("click", () => page(true));
  row.addEventListener("scroll", edges, { passive: true });
  window.addEventListener("resize", () => reveal(row.querySelector('[aria-pressed="true"]')));
  window.addEventListener("hashchange", render);
  // Category badges on the archive can point back to the current document.
  document.querySelector(".entry-list").addEventListener("click", event => {
    if (event.target.closest(".post-category") && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
      window.scrollTo(0, 0);
    }
  });
  render();
})();
