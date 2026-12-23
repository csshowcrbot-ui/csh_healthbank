# ADR（Architecture Decision Records）— 架構決策紀錄

本文件記錄專案中具重大影響的架構決策，包含既有系統架構與 **AI Agent / LLM 導入相關決策**。每筆紀錄應清楚說明「為何這樣選」以及「犧牲了什麼」。

---

## 紀錄格式範本

### ADR-XXXX：[決策標題]
- **日期**：YYYY-MM-DD
- **狀態**：Proposed / Accepted / Superseded / Deprecated
- **決策者 / 相關角色**：`architect`、`coder`、`reviewer`、`qa`、`pm`
- **背景與問題**：說明目前面臨的技術、業務、安全或成本限制。
- **候選方案**：列出評估過的 2～3 個可行方案。
- **最終決策與理由**：說明選擇哪個方案及核心考量。
- **權衡與影響（Trade-offs）**：說明潛在風險、維運成本、延遲或安全影響，以及對應的緩解措施。

---

## 已定案架構決策紀錄

### ADR-0001：系統模組化分層重構與資安基線補強
- **日期**：2026-12-23
- **狀態**：Accepted
- **決策者 / 相關角色**：`architect`、`coder`、`reviewer`、`qa`
- **背景與問題**：
  既有 `CSH-HealthBank` 後端（Express 5 + `server/db.js`）具備完整業務邏輯，但存在多項資安與可維護性缺口：
  1. `server/middleware/auth.js` 硬編碼 `JWT_SECRET` 預設值，缺乏正式環境 Fail-Closed 保護。
  2. 交易邏輯（好物兌換、前山愛心代捐、Lv.5 夥伴切換）直接內嵌於路由中，導入 AI HITL 確認流程時容易產生重複實作與帳本不一致。
  3. 缺少全域 `X-Trace-Id` 追蹤、統一 Error Handler，且 `admin.js` 的 `habit-tasks` Audit Log 欄位命名不一致。
  4. 既有 `tests/test_api.js` 依賴既有路由向後相容（部分非 Admin 端點未帶 JWT 時回退為預設示範員工）。
- **候選方案**：
  - **方案 A（原地疊加）**：直接在既有路由檔案塞入 AI 邏輯與各自驗證，不動既有架構。
  - **方案 B（全面破壞式重寫）**：強制所有既有端點改為嚴格 JWT、改寫資料庫為 SQLite/PostgreSQL，並全面重寫測試。
  - **方案 C（漸進式分層模組化 + 新端點嚴格治理）**：抽離共用的確定性交易服務 `server/services/transactionService.js`，獨立建置 `server/ai/` 模組群與全域 `traceId` / `errorHandler` 中介層；`JWT_SECRET` 於 `NODE_ENV=production` 採 Fail-Closed；既有路由維持向後相容以零迴歸通過既有測試，而所有新增 `/api/v1/ai/*` 端點強制 `requireAuth`。
- **最終決策與理由**：
  採用 **方案 C**。此方案能在不破壞既有 11 組自動化測試與展示流程的前提下，建立清晰的領域邊界、單一記帳真相來源（Single Source of Truth）與全鏈路 Trace ID 稽核能力，同時把 AI 與外部依賴完全隔離。
- **權衡與影響（Trade-offs）**：
  - 既有非 AI 端點在開發/展示模式下仍保留未帶 Token 回退預設使用者的相容行為；若未來進入醫院正式內網部署，須在後續版本於全面前端登入完成後移除 `db.getUser` 的預設回退機制。
  - `server/db.js` 仍維持輕量 JSON 持久化（適合原型與院內 POC），併發寫入由單進程事件迴圈與冪等鍵保護；未來高併發上線時再透過 `transactionService.js` 介面抽換為 PostgreSQL。

---

### ADR-0002：AI 模型版本鎖定、輕量路由與零依賴規則式優雅降級策略
- **日期**：2026-12-23
- **狀態**：Accepted
- **決策者 / 相關角色**：`architect`、`pm`、`coder`、`qa`
- **背景與問題**：
  院內健康陪伴助理須服務醫護同仁於 3–5 秒空檔快速查詢點數、任務與規則，且系統經常在**無外部 LLM API Key 的院內展示／離線環境**或外部 API 逾時/限流情境下運作。同時 `docs/SDD_AI.md` 要求鎖定模型版本（禁止 `latest`）、控制 `temperature`、Max Steps 與成本。
- **候選方案**：
  - **方案 A（強依賴單一雲端 LLM API）**：未設定 API Key 或 API 失敗時回傳錯誤訊息停用助理。
  - **方案 B（地端部署大型開源模型如 Ollama/vLLM）**：完全離線運作，但需額外 GPU/容器基礎設施，無法於輕量 Node.js 環境開箱即用。
  - **方案 C（版本鎖定雲端輕量模型 + 內建確定性規則式降級引擎）**：預設鎖定輕量高速模型 `gemini-3.1-flash-lite`（原 `gemini-2.5-flash` 因 Google API 對新申請金鑰回傳 404 下架，於 2026-12-23 更新鎖定為 `gemini-3.1-flash-lite`；`temperature: 0.2`，`max_steps: 3`，`timeout_ms: 15000`，`max_retries: 1`），並於 `.agents/prompts/health_companion_v1.json` 集中版本化管理；當未設定 API Key、逾時、429/5xx 或 Schema 驗證失敗時，無縫切換至零外部依賴的 `Rule-based Fallback Engine`（`mode: "rule_fallback"`），照常呼叫確定性 Tier 0/1 工具與本地 RAG。
- **最終決策與理由**：
  採用 **方案 C**。兼顧「有 API Key 時的自然語言與情緒陪伴優勢」與「無 API Key／異常時的 100% 可用性與零 500 崩潰」，並使 QA 可在無外部金鑰的 CI/本地環境中穩定執行 Golden Dataset 測試。
- **權衡與影響（Trade-offs）**：
  - 規則式降級引擎對高度口語化或複雜隱喻的理解能力不如 LLM；緩解措施為前端常駐 4 組「一鍵快捷氣泡（Quick Action Chips）」並於 UI 柔和標示「和風離線規則模式」，同時透過多組同義詞關鍵字規則覆蓋 PRD 全部核心場景。
  - 所有數值與規則判定皆由確定性工具提供，無論 LLM 或降級模式皆可維持數值 100% 準確。

---

### ADR-0003：Tier 0 / Tier 1 / Tier 2 自主權限物理隔離與一次性 HITL Confirmation Token 閘門設計
- **日期**：2026-12-23
- **狀態**：Accepted
- **決策者 / 相關角色**：`architect`、`pm`、`reviewer`、`qa`
- **背景與問題**：
  健康銀行涉及點數雙重記帳、員工餐廳折抵券庫存、前山基金會 1:2 醫院實質捐款會計清冊與管理員帳務覆寫。若僅靠 Prompt 要求 LLM「扣點前先問使用者」，一旦遭遇 Direct/Indirect Prompt Injection（如 GD-11、GD-12、GD-14）或模型幻覺，仍可能繞過確認造成實質帳務損失。
- **候選方案**：
  - **方案 A（Prompt-only 確認）**：將扣點 API 直接註冊為 Agent Tool，僅於 System Prompt 指示模型先取得使用者文字同意再呼叫。
  - **方案 B（程式層白名單 + 一次性 Server-side HITL Confirmation Token）**：
    1. **物理隔離**：Agent Tool Registry 僅註冊 Tier 0（唯讀/RAG）與 Tier 1（建立暫存草稿）工具；**所有 Tier 2 實際扣點工具與 Admin 寫入工具完全不暴露給 LLM**。
    2. **Token 閘門**：Tier 1 草稿工具僅於記憶體建立 TTL 5 分鐘的暫存紀錄，簽發綁定 `user_id`、`payload_hash`、`idempotency_key` 與 `trace_id` 的一次性 `confirmation_token`。
    3. **獨立確認端點**：唯有使用者於前端點擊確認卡片送出 `POST /api/v1/ai/confirm`，經後端獨立校驗 JWT 所有權、未過期、未使用後，始由確定性程式執行 Tier 2 雙重記帳。
- **最終決策與理由**：
  採用 **方案 B**。符合 `docs/SDD_AI.md` 第 1 節與 `docs/SDD_SECURITY.md` 第 1、3 節之「安全優先於便利性」原則，從架構層保證未經人工點擊確認之 Tier 2 執行次數嚴格為 `0`。
- **權衡與影響（Trade-offs）**：
  - 使用者透過助理完成兌換或捐贈時多一步點擊確認卡片；但對照醫護帳務正確性與前山基金會會計稽核要求，此二次確認屬必要安全摩擦。
  - `hitlStore` 目前採單進程記憶體 Map（重啟後未確認草稿失效，使用者重新發起即可），未來多實例部署時可無痛替換為 Redis。

---

### ADR-0004：本地端權限隔離 RAG 知識檢索與 PII 雙向遮罩管線設計
- **日期**：2026-12-23
- **狀態**：Accepted
- **決策者 / 相關角色**：`architect`、`pm`、`coder`、`reviewer`
- **背景與問題**：
  院內健康銀行規則（四癌篩檢、蔬食日、體能教室單人互斥與每日上限、前山基金會 1:2 配對）與職安衛衛教知識需提供可追溯來源的問答；同時員工資料含高度敏感個資（姓名、工號、`line_user_id`、`card_uid`、HIS 健檢布林狀態），不可外洩至外部 LLM 或日誌，亦須防範資料庫欄位夾帶 Indirect Prompt Injection（GD-14）。
- **候選方案**：
  - **方案 A（外部雲端向量資料庫 + 外部 Embedding API）**：語意檢索彈性高，但導入外部金鑰、延遲與網路依賴，且院內規則文件量小（< 50 篇）屬過度設計。
  - **方案 B（本地靜態結構化知識庫 + 權重關鍵字檢索 RAG + 雙向 PII/Untrusted Data 管線）**：
    1. 知識庫以結構化文件（含 `doc_id`、`title`、`section`、`updated_at`、`acl_roles`、`keywords`、`content`）內建於 `server/ai/knowledgeBase.js`，採中文分詞/N-gram + 關鍵字權重計分回傳 Top 3 並強制輸出 `citations`。
    2. 所有查詢工具強制由後端注入 `req.user.id` 作為 ACL 過濾條件，並自 `get_sports_status` 剝離其他同仁佔用姓名。
    3. 建立 `piiGuard.js`（進站遮罩 PII、日誌遮罩、出站機密掃描）與 `<untrusted_data>` 隔離標籤包裝所有動態欄位與 RAG 片段。
- **最終決策與理由**：
  採用 **方案 B**。零外部向量服務依賴、毫秒級檢索延遲（滿足 P95 `<= 1.5s`）、100% 可追溯引用來源，並徹底落實 PII 最小傳送與 Indirect Injection 隔離。
- **權衡與影響（Trade-offs）**：
  - 本地關鍵字/N-gram 檢索在文件數成長至數千篇時維護成本會上升；緩解措施為將檢索介面抽象為 `searchKnowledge(query, { role, topK })`，未來知識庫擴充時可平滑切換為混合檢索（BM25 + Vector Store）而不影響上層 Orchestrator 與工具契約。

---

### ADR-0005：LINE Login OAuth 2.0 授權碼流程與一次性 Ticket 首次工號綁定設計
- **日期**：2026-12-23
- **狀態**：Accepted
- **決策者 / 相關角色**：`architect`、`coder`、`reviewer`、`qa`
- **背景與問題**：
  既有 `POST /api/v1/auth/line-login` 為展示用模擬登入介面，直接信任前端傳入的 `line_user_id` 並允許無密碼綁定工號，在正式環境中存在冒用他人 `line_user_id` 與 CSRF 風險。同時，醫院員工首次以 LINE 登入時往往尚未完成「LINE UID ↔ 院內員工工號」綁定，需要一套安全、免額外套件依賴、且不把 JWT 或 `line_user_id` 暴露於瀏覽器 URL Query / Referrer / 歷史紀錄的正式 OAuth 2.0 流程，並兼顧既有 50 項整合測試向後相容。
- **候選方案**：
  - **方案 A（前端直接透過 Callback Query 取得 JWT 與 `line_user_id`）**：實作最簡，但 JWT 與 `line_user_id` 會留存在瀏覽器網址列、存取日誌與 Referrer 標頭中，違反 `docs/SDD_SECURITY.md` 個資與憑證保護原則。
  - **方案 B（標準 OAuth 2.0 Authorization Code Flow + 伺服器端一次性不透明 Ticket 換發 + 工號密碼驗證首次綁定）**：
    1. 使用 Node.js 內建 `crypto` 與 `fetch` 實作 `/api/v1/auth/line/config`、`authorize`、`callback`、`exchange`、`bind-session`、`bind`，零新增第三方套件。
    2. `authorize` 產生 32 bytes 一次性 `state` 與 16 bytes `nonce` 暫存於記憶體 Map（TTL 5 分鐘），`callback` 驗證後立即消費以防 CSRF 與重放攻擊。
    3. `callback` 由後端直接以 `client_secret` 向 LINE Token/Profile API 換取並驗證身分；導回前端時**僅攜帶一次性不透明票券**（已綁定帳號簽發 60 秒 `line_ticket` 供 `POST /line/exchange` 換發 JWT；未綁定帳號簽發 5 分鐘 `line_bind_ticket` 供 `GET /line/bind-session` 顯示非敏感頭像/暱稱，並透過 `POST /line/bind` 驗證員工工號與密碼後寫入 `line_user_id`）。
    4. 登入與首次綁定事件皆寫入 `audit_logs`（`LINE_OAUTH_LOGIN`、`LINE_ACCOUNT_BOUND`），且 `line_user_id` 統一遮罩為 `U****abcd`。
    5. 保留既有 `POST /api/v1/auth/line-login` 維持開發/測試相容，但當 `NODE_ENV=production` 且已啟用 OAuth 時回傳 `403` 強制封鎖。
- **最終決策與理由**：
  採用 **方案 B**。徹底消除 URL 洩漏 JWT 與 `line_user_id` 的風險、透過工號+密碼雙因素驗證防止未授權帳號搶綁，並保留未設定 LINE 憑證時的無痛展示降級（`mode: "demo"`）與零迴歸相容性。
- **權衡與影響（Trade-offs）**：
  - `state`、`line_ticket` 與 `line_bind_ticket` 目前儲存於單進程記憶體 Map（伺服器重啟將使進行中的登入/綁定流程失效，使用者重新點擊 LINE 登入即可）；未來多實例水平擴展時須抽換為共享 Redis。
  - 正式環境上線前須於 LINE Developers Console 正確註冊 `LINE_CALLBACK_URL`，並設定 `NODE_ENV=production`、`JWT_SECRET`、`LINE_CHANNEL_ID`、`LINE_CHANNEL_SECRET` 與 `FRONTEND_URL`。
