// auth-clean.js
// Discord認証後にURL末尾の #access_token=... を自動消去する専用スクリプト
(function () {
  function cleanAuthHash() {
    const hash = window.location.hash || "";
    if (hash.includes("access_token=") || hash.includes("token_type=")) {
      const cleanUrl = window.location.pathname + window.location.search;
      window.history.replaceState(null, document.title, cleanUrl);
    }
  }

  // 既存script.jsの認証処理が完了するのを待ってから実行
  window.addEventListener("load", function () {
    setTimeout(cleanAuthHash, 1500);
  });
})();