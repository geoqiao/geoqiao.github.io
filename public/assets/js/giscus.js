(() => {
  "use strict";
  const section = document.querySelector(".comments-section");
  if (!section) return;
  const list = section.querySelector(".comment-list");
  const sort = section.querySelector(".comment-sort");
  const english = section.lang === "en";
  if (sort && list) {
    const rows = Array.from(list.children);
    const buttons = Array.from(sort.querySelectorAll("button"));
    sort.hidden = false;
    for (const button of buttons) {
      button.addEventListener("click", () => {
        button.focus({ preventScroll: true });
        if (button.getAttribute("aria-pressed") === "true") return;
        for (const item of buttons) item.setAttribute("aria-pressed", String(item === button));
        for (const row of button.dataset.sort === "newest" ? [...rows].reverse() : rows) {
          if (list.moveBefore) list.moveBefore(row, null);
          else list.append(row);
        }
        section.querySelector('[role="status"]').textContent = english
          ? `Sorted by ${button.textContent}` : `已按${button.textContent}排序`;
      });
      button.addEventListener("keydown", event => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const target = event.key === "Home" ? buttons[0] : event.key === "End" ? buttons[1]
          : buttons.find(other => other !== button);
        target.click();
      });
    }
  }

  const panel = section.querySelector(".discussion[data-discussion-id]");
  if (!panel) return;
  const host = panel.querySelector(".giscus");
  const { term } = host.dataset;
  // An absent number can make the widget search by title instead.
  if (!/^[1-9]\d*$/.test(term) || !Number.isSafeInteger(Number(term))
    || host !== document.querySelector(".giscus")) return;

  const origin = "https://giscus.app";
  const status = panel.querySelector(".discussion-status");
  const retry = panel.querySelector("button");
  const frame = () => host.querySelector("iframe.giscus-frame");
  const theme = () => `https://geoqiao.me/assets/css/giscus-apple-${document.documentElement.dataset.theme === "dark" ? "dark" : "light"}.css`;
  let timeout;
  let client;
  const preview = section.querySelector(".comment-static");
  const count = section.querySelector(".comment-count");
  const link = section.querySelector(".comments-action");
  const thread = link.href;
  const prompt = preview.querySelector(".composer-prompt");
  const placeholder = prompt.textContent;
  let observer;
  let trigger;
  let matched;
  let sized;
  let initialTheme;

  function updateTheme() {
    const target = frame()?.contentWindow;
    if (target) target.postMessage({ giscus: { setConfig: { theme: theme() } } }, origin);
  }
  document.addEventListener("geo:appearance", updateTheme);

  const messages = host.dataset.lang === "en"
    ? { loading: "Loading guestbook…", error: "Could not load the guestbook. Retry or view it on GitHub." }
    : { loading: "正在加载评论…", error: "评论加载失败。可以重试，或在 GitHub 查看讨论。" };

  function setState(state) {
    clearTimeout(timeout);
    const ready = state === "ready";
    // Hiding the snapshot blurs its controls. Capture explicit intent before that happens.
    const focus = ready && trigger && document.activeElement === trigger;
    host.inert = !ready;
    preview.hidden = ready;
    if (sort) sort.hidden = ready;
    if (count) count.hidden = ready;
    panel.dataset.state = state;
    retry.hidden = state !== "error";
    status.textContent = state === "error" ? messages.error : "";
    if (state !== "loading") {
      prompt.textContent = placeholder;
      if (focus) {
        frame().focus({ preventScroll: true });
        panel.scrollIntoView({
          block: trigger.matches(".comment-composer") ? "end" : "start",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
        });
      }
      trigger = null;
    }
  }

  window.addEventListener("message", (event) => {
    const iframe = frame();
    if (event.origin !== origin || !iframe || event.source !== iframe.contentWindow) return;
    const data = event.data?.giscus;
    if (typeof data?.error === "string") {
      setState("error");
      return;
    }
    if (panel.dataset.state !== "loading") return;
    // Metadata can arrive before the client has sized the iframe, or vice versa.
    if (data?.discussion?.id === panel.dataset.discussionId) matched = true;
    // Ignore the initial spinner, which is shorter than the composer alone.
    if (data?.resizeHeight >= 180) sized = true;
    if (matched && sized) {
      // Let the client's message handler apply its height before swapping the list.
      requestAnimationFrame(() => {
        if (panel.dataset.state !== "loading") return;
        setState("ready");
        if (initialTheme !== theme()) updateTheme();
      });
    }
  });

  function load() {
    if (panel.dataset.state === "loading" || panel.dataset.state === "ready") return;
    observer?.disconnect();
    matched = sized = false;
    setState("loading");
    timeout = setTimeout(() => setState("error"), 12000);
    const iframe = frame();
    if (iframe) {
      // The client owns the resize listener. Reuse it on retry.
      iframe.src = iframe.src;
      return;
    }
    if (client) {
      // A pending external script can't be reliably cancelled by removing it.
      location.reload();
      return;
    }
    client = document.createElement("script");
    client.src = origin + "/client.js";
    client.async = true;
    client.crossOrigin = "anonymous";
    initialTheme = theme();
    Object.assign(client.dataset, host.dataset, { theme: initialTheme });
    client.onerror = () => {
      client.remove();
      client = null;
      setState("error");
    };
    panel.append(client);
  }
  retry.addEventListener("click", load);

  for (const control of preview.querySelectorAll(".comment-actions")) control.hidden = false;
  preview.addEventListener("click", event => {
    const button = event.target.closest("button, .comment-composer");
    if (!button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (button.matches(".comment-composer, .comment-reply")) {
      trigger = button;
      trigger.focus({ preventScroll: true });
      prompt.textContent = messages.loading;
    }
    // The cross-origin widget owns reply selection. Keep a precise GitHub permalink too.
    const entry = button.closest(".comment-entry");
    link.href = entry ? thread + "#" + entry.id : thread;
    load();
  });

  const atComments = () => location.hash.startsWith("#comments");
  window.addEventListener("hashchange", () => { if (atComments()) load(); });
  if (atComments() || new URLSearchParams(location.search).has("giscus") || !window.IntersectionObserver) {
    load();
  } else {
    observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) load();
    }, { rootMargin: "1800px 0px" });
    observer.observe(section);
  }
})();
