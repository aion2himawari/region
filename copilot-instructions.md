# Himawari Portal (aion2himawari/region) Copilot Rules

## 1. 前提・絶対維持
- 本番（`main`）前提。破壊的変更・全面書き換え・無検証の差し替えは禁止。
- 既存DOM ID、イベント名、`window`公開変数、`localStorage`キー、GASの`DB`シート構造は維持する。
- レスポンシブ確認基準はデスクトップとスマホ幅（`640px`以下）の両方。
- 返答は簡潔な日本語。

## 2. クレジット節約・編集安全ルール
- 明示指示がない限り、関連ファイルや別CSS/JSの芋づる式読み込み・新規ファイル作成は禁止。
- 長大なファイル全体を一気に扱わず、指定された該当行・関数のみ最小差分で編集する。
- 編集前は必ず3行以内（対象ファイル／触らない部分／変更点）で提案し、承認後に変更する。
- 編集後の報告は「変更点・影響範囲・確認ポイント・ロールバック手順」を短くまとめる。

## 3. GAS同期・競合ガード（最重要）
- `no-cors` での保存結果の闇落ちを避け、HTTPステータスとJSON（`ok` / `raidBlocked` / `conflict` / `error`）を検証する。
- 保存失敗時はローカルの保留削除キューを消さない。
- `LockService` 直列化・空データ上書きブロック・組単位マージ（`mergeRaidTeamsSafely`）・同期基準（`state.sync.lastServerRaids`）・`baseUpdatedAt` 楽観ロックを壊さない。
- 同時編集の安全単位（枠・セル・メモ・表示設定）を混ぜて丸ごと上書きしない。

## 4. 既存構成・連携
- 主要ルート：`index.html`, `style.css`, `custom-ui.css`, `rudra-*.css/js`, `script.js`, `news-feed.js`, `auth-clean.js`, `cookie-consent.js`, `member-claim-guard.js`, `season2-*.js`
- ニュース連携：`scripts/update-news.mjs` → `data/aion2-news.json`、`scripts/sync-discord-news.mjs` → `data/discord-news.json`（`news-feed.js`で公式URLと重複排除）
- GASスクリプト（`GAS.gs`）はワークスペース内に配置してよいが、明示指定または必要時のみ参照する（全文一括読み込み・無断編集は禁止）。本番公開前に機密情報やWebアプリURLが含まれていないか確認する。