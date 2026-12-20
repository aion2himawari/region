(function () {
  const HAS_TOKEN_RE = /(?:^|[&#])(?:access_token|token_type)=/;
  let cleaned = false;

  function cleanAuthHash() {
    if (cleaned) return;
    const hash = window.location.hash || "";
    if (!HAS_TOKEN_RE.test(hash)) return;

    cleaned = true;
    const cleanUrl = window.location.pathname + window.location.search;
    window.history.replaceState(null, document.title, cleanUrl);
  }

  function scheduleClean() {
    window.setTimeout(cleanAuthHash, 3000);
  }

  window.addEventListener("hmw:auth-completed", cleanAuthHash, { once: true });
  window.addEventListener("hashchange", scheduleClean);

  if (document.readyState === "complete") {
    scheduleClean();
  } else {
    window.addEventListener("load", scheduleClean, { once: true });
  }
})();