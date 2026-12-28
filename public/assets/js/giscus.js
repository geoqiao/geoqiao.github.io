(() => {
  "use strict";
  const panel = document.querySelector(".discussion[data-discussion-id]");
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
  const theme = () => `https://geoqiao.me/assets/css/giscus-${document.documentElement.dataset.theme === "dark" ? "dark" : "light"}.css`;
  let timeout;
  let client;
  let observer;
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
    panel.dataset.state = state;
    retry.hidden = state !== "error";
    status.textContent = messages[state] ?? "";
  }

  window.addEventListener("message", (event) => {
    const iframe = frame();
    if (event.origin !== origin || !iframe || event.source !== iframe.contentWindow) return;
    const data = event.data?.giscus;
    if (typeof data?.error === "string") {
      setState("error");
    } else if (data?.discussion?.id === panel.dataset.discussionId && panel.dataset.state !== "ready") {
      setState("ready");
      if (initialTheme !== theme()) updateTheme();
    }
  });

  function load() {
    observer?.disconnect();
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

  function direct() {
    if (!panel.dataset.state && (location.hash === "#comments-title"
      || new URLSearchParams(location.search).has("giscus"))) load();
  }
  window.addEventListener("hashchange", direct);
  direct();
  if (panel.dataset.state) return;
  if ("IntersectionObserver" in window) {
    observer = new IntersectionObserver((entries) => {
      if (!panel.dataset.state && entries.some(entry => entry.isIntersecting)) load();
    }, { rootMargin: "320px 0px" });
    observer.observe(panel.closest(".comments-section"));
  } else {
    load();
  }
})();
