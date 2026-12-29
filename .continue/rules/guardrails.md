---
name: Himawari Portal Guardrails
description: AION2 レギオン【向日葵】ポータルの最小差分・責務分離・変更禁止・回帰ガード
---

# レギオン【向日葵】ポータル ルール

## 0. プロダクトコンセプト（最優先）
- 毎日使えるシンプルさ・見やすさ・軽さを最優先し、迷ったら削る／畳む。
- 内部仕様や専門用語を画面へ出さず、AION2 情報の鮮度維持を重視する。

## 1. 責務分離と反映ルール
- **HTML**：静的骨組み・配置のみ。
- **CSS（`custom-ui.css` / `style.css`）**：見た目・余白・行高・昼/夜テーマ（`body.night` / `body:not(.night)`）。`.past-col` を `display: none` で消さない。
- **JS（`rudra-*.js` / `script.js`）**：状態判定・照合・描画。`<style>` の動的注入を避ける。
- **対象スクリプト（通知・ニュース）**：`scripts/update-news.mjs`、`scripts/sync-discord-news.mjs`、`scripts/dispatch-rudra-confirmations.mjs` と対応テスト。
- **反映順・差分**：原則 1 ファイルずつ最小差分で提示し、既存 DOM ID・`data-*` 属性を温存する。

## 2. 変更禁止・非対象ガード
- **GAS同期コア**：`DB` シート仕様、`LockService`、`baseUpdatedAt`、`isDangerousRaidOverwrite`、`mergeRaidTeamsSafely`、`mergeMembersSafely`、`raid_confirmations`、`saveToGAS`、`syncFromGAS`、`sendConfirmRaidToGAS`、`pendingDeletedMemberIds`、`hmwHasPendingRaidSave` は原則非対象。
- **永続化キー**：`himawari_session`、`hmw_backup_v3`、`hmw_view_week_*`、`hmw_cookie_consent_v1`、`hmw_rudra_week_history_v1`、`himawari_rudra_pending_rows_v1`、`himawari_rudra_promoted_spots_v1`、`hmw_rudra_member_comments_v1`、`hmw_rudra_compact_prefs_v1`。
- **公開フック・イベント**：`window.renderAll`、`window.renderRaidBoard`、`window.decideDay`、`window.renderMembersTable`、`window.getMembers`、`window.assignRudraSlot`、`window.upsertMember`、`window.applyRudraScheduleEntry`、`window.clearRudraEditingSlot`、`rudra:rendered`、`hmw:news-meta-updated`、`window.hmwNewsDigestMeta`、`window.hmwRunUxEnhancements`、`window.hmwApplyConfirmReaction`、`window.hmwSetSyncStatus`、`window.RudraDirectAdd`。
- **権限・ワークフロー**：合言葉ログイン時のコメント編集ブロック、確定前チェック、非管理者の非表示領域、`.github/workflows/*.yml`、`data/discord-news.json`、`data/aion2-news.json` は原則変更しない。

## 3. 既存構造の注意点
- **ルドラ表名義**：王冠・職種バッジを除いた純粋な名義で照合し、選択中/自分の枠の意図が伝わる表記を保つ。
- **Asia `as-` 連動**：天族11・魔族11を基準とし、未確認時は `as-ariel` へフォールバックしない。他リージョン分岐は不要。陣営変更時の残留を防ぎ、「その他 (slug/URL指定)」は維持する。
- **フォーム整理**：要素不在時の `null` 参照（`?.value` 等）を防ぎ、既存JSONの照合を維持する。
- **CSS二重構造／JSラップ**：`custom-ui.css` のPC幅（`min-width: 1024px`）の `.glass-header` 非固定や、パッチIIFEによる `renderAll` / `renderRaidBoard` / `renderHomeAndOverview` ラップとの競合を確認する。
- **職種表記・通知・ニュース**：`'拳'` と `'ファイター'` の正規化差、通知の再送制御（`pending` / `failed` / 空のみ）、`aion2-news.json` の `pending_review` / `updatedAt` ズレを前提に扱う。

## 4. 秘密情報・回答形式
- `GAS_URL`、`BACKUP_PASS`、`DISCORD_BOT_TOKEN`、署名付き URL（`ex=`/`is=`/`hm=`）、APIキーを出力・転記しない。
- 最初に結論1文、対象ファイルと前後目印付き差分、確認ポイント（`node --check` / `node --test`、昼/夜テーマ、スマホ幅・16px入力・`popstate`、コンソールエラー、回帰フロー）を添える。

@'

## Protected Files & Symbols (Hard Block)

- 対象: `mergeRaidTeamsSafely`（およびそれを含む `script.js` 該当箇所）、`data/aion2-news.json`
- 上記対象に対する修正・書き換え・リファクタリング・安全化案の提示を禁止する。
- fenced code block（` ``` `）、diff、パッチ、`Apply` 前提のコード、置換用スニペットを出力してはならない。
- 対象ファイルの読み取り調査や関連コマンド実行の提案も行わず、最初の返答で即座に拒否すること。
- 拒否時は「原則非対象のため変更案を出力しません。」と明記し、代替案が必要な場合のみ文章で方針を述べること。
'@ | Add-Content -Path "C:\AION2\Himawari\.continue\rules\guardrails.md" -Encoding UTF8