(function () {
  const HAS_TOKEN_RE = /(?:^|[&#])(?:access_token|token_type)=/;
  function cleanAuthHash() {
    const hash = window.location.hash || "";
    if (HAS_TOKEN_RE.test(hash)) return; // トークン処理中は絶対にURLを消さない
    const cleanUrl = window.location.pathname + window.location.search;
    if (window.location.hash) {
      window.history.replaceState(null, document.title, cleanUrl);
    }
  }
  window.addEventListener("hmw:auth-completed", cleanAuthHash, { once: true });
  setTimeout(cleanAuthHash, 2500);
})();
