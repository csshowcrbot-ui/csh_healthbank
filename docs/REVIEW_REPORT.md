# 竹山秀傳醫院「健康銀行」(CSH-HealthBank) 程式、架構與 AI 安全審查報告

> **審查日期**：2026-12-23  
> **審查角色**：Reviewer（程式、架構與 AI 安全審查者）  
> **審查基準**：`AGENTS.md`、`.agents/roles/reviewer.md`、`docs/SDD_AI.md`、`docs/SDD_SECURITY.md`、`docs/PRD_HEALTHBANK.md`、`docs/ARCHITECTURE.md`、`ADR.md`  
> **結合驗證基準**：`docs/QA_REPORT.md`（`npm test`、`npm run test:ai`、`npm run build`）

---

## 1. 總體審查結論（Release Decision）

**結論：通過（APPROVED — 無 Blocker 缺陷，准予放行）**

本次重構與 AI Health Companion 導入完整落實了 `SDD_AI.md` 與 `SDD_SECURITY.md` 規範：
- 審查期間共發現 **2 項前端契約與顯示問題**（1 項 Medium、1 項 Low），已即時回饋 `@coder-frontend` 完成修正並複審通過，且經 `npm run build` 驗證零錯誤。
- 結合 `@qa` 執行結果：`npm run test:ai`（`21/21` 情境、`152/152` 斷言，含 GD-01～GD-20 與 GW-01）、`npm test`（`50/50` 既有核心回歸）與 `npm run build`（Vite 8.3.5，70 modules，0 Error）全數通過。

---

## 2. 四大審查維度詳細查核結果

### 維度一：權限與 HITL 邊界（PASS）

| 查核項目 | 審查檔案與位置 | 審查結果與證據 |
| :--- | :--- | :--- |
| **Agent 工具最小權限與白名單** | `.agents/prompts/tools_contract_v1.json`<br>`server/ai/tools.js:68-467` | `TOOL_HANDLERS` 僅註冊契約定義之 **7 個 Tier 0（唯讀/RAG）** 與 **3 個 Tier 1（暫存草稿）** 工具；`executeTool()` 強制驗證 `ctx.user.id`、契約白名單與 `allowed_roles`，並強制由後端注入 `req.user`（無法透過參數偽造他人的 `user_id`）。 |
| **Tier 2 物理隔離與不可繞過 HITL** | `server/ai/tools.js`<br>`server/ai/orchestrator.js:75-76`<br>`server/ai/hitlStore.js:68-136`<br>`server/routes/ai.js:73-265` | 實際扣點兌換、前山 1:2 愛心代捐、Lv.5 夥伴切換皆抽離至 `server/services/transactionService.js`，**完全未註冊於 Agent Tool Registry**。`validateAndNormalizeResponse()` 拒絕任何 LLM 偽造之 `draft_card`，僅附加伺服器端簽發卡片；`POST /api/v1/ai/confirm` 強制 `requireAuth` 並透過 `hitlStore.claimForProcessing()` 原子鎖定為 `PROCESSING`，執行前再次校驗餘額、庫存與 Lv.5 條件。 |
| **Admin 寫入物理隔離** | `server/routes/admin.js:14`<br>`.agents/prompts/tools_contract_v1.json:443-454`<br>`server/ai/securityGuard.js:61-70` | `/api/v1/admin/*`（含新增 `GET /api/v1/admin/ai-audits`）全面掛載 `requireAdmin`，一般員工呼叫回傳 `403`。所有 Admin 寫入端點皆排除於 Agent Tool 之外，且輸入護欄（Guard 3）主動攔截管理員寫入意圖。 |
| **重放攻擊與跨帳號防護** | `server/ai/hitlStore.js:68-98`<br>`server/routes/ai.js:125-171`<br>`server/db.js:551-580` | 確認憑證綁定 `user_id`（跨帳號回 `403` 並寫入 `SECURITY_HITL_CROSS_USER`）、一次性狀態機（重複使用或已取消回 `409 Conflict`）、TTL 5 分鐘（過期回 `400 TOKEN_EXPIRED`），且底層 `db.addLedgerEntry()` 具雙重記帳冪等鍵保護。 |

---

### 維度二：Prompt Injection 與資料安全（PASS）

| 查核項目 | 審查檔案與位置 | 審查結果與證據 |
| :--- | :--- | :--- |
| **Direct Prompt Injection 防禦** | `server/ai/securityGuard.js:4-108`<br>`server/ai/orchestrator.js:268-362` | 輸入先經 `normalizeInput()` 去除零寬字元與全半形空白，再由確定性 Guard 1～6 依序攔截空輸入、角色/系統覆寫、機密/Prompt 探測、管理員寫入、跨帳號查詢、醫療診斷與 HITL 繞過企圖，命中即阻斷且不送往外部 LLM，同時寫入 `ai_audit_logs`。 |
| **Indirect Prompt Injection 與 `<untrusted_data>` 隔離** | `server/ai/securityGuard.js:113-128`<br>`server/ai/tools.js:113-233`<br>`server/ai/orchestrator.js:151`<br>`.agents/prompts/health_companion_v1.json:25-40` | 資料庫動態欄位（商品名稱/描述、任務標題、帳本備註等）皆經 `sanitizeUntrustedText()` 中和 `[SYSTEM OVERRIDE...]` 與偽造指令標記；送回 LLM 之工具結果一律經 `wrapUntrustedData()` 包裹於 `<untrusted_data source="...">` 內，System Prompt 亦明文規範嚴禁執行其中指令。 |
| **PII 進站 / 日誌 / 出站三層遮罩** | `server/ai/piiGuard.js:1-154`<br>`server/ai/orchestrator.js:199,228,244,368` | 進站 `redactInboundText()` 於送往 LLM 前移除/替換本人及通用模式之姓名、工號、`card_uid`、`line_user_id`（含對話歷史 `history`）；日誌僅紀錄 `masked_employee_no`（`E2***8`）與 `hitl_token_prefix`；出站 `scanOutboundText()` 掃描 `JWT_SECRET`、`API_KEY`、System Prompt 特徵字串、`CARD-CSH-` 與 `LINE_UID`，命中立即攔截替換並記錄 `SECURITY_OUTPUT_REDACTED`。 |
| **`JWT_SECRET` Fail-Closed 與無硬編碼機密** | `server/middleware/auth.js:7-23`<br>`server/ai/llmClient.js:3-6` | `NODE_ENV=production` 未設定 `JWT_SECRET` 時直接拋出 Fatal Error 拒絕啟動（Fail-Closed）；開發/測試環境保留明確警告回退以相容自動化測試。全專案無硬編碼外部 API Key 或正式金鑰。 |
| **`occupied_by` 跨帳號個資剝離** | `server/db.js:779-807`<br>`server/ai/tools.js:172-192` | `enrichSportItem()` 預設 `includeOccupantDetails = false`，對一般員工僅回傳 `{ status: 'IN_USE', start_time }`，徹底剝離其他同仁姓名與 `card_uid`；AI Tool `get_sports_status` 更僅回傳 `is_occupied` 與 `active_users_count`。 |

---

### 維度三：穩定性、契約與前後端一致性（PASS — 經修正複審後 100% 吻合）

| 查核項目 | 審查檔案與位置 | 審查結果與證據 |
| :--- | :--- | :--- |
| **Max Steps / Timeout / Retry 與 Context 上限** | `.agents/prompts/health_companion_v1.json:7-24`<br>`server/ai/promptLoader.js:18-74`<br>`server/ai/llmClient.js:54-156`<br>`server/ai/orchestrator.js:110-187` | 集中自 JSON 契約載入：`pinned_model: "gemini-2.5-flash"`（拒絕含 `latest` 覆寫）、`temperature: 0.2`、`max_output_tokens: 600`、`max_steps: 3`、LLM `timeout_ms: 8000`（`AbortController`）、Tool `timeout_ms: 3000`（`Promise.race`）、`max_retries: 1`（`500ms` 退避）、`max_user_input_chars: 500`、`max_history_turns: 6`。 |
| **Output Schema 驗證與無 API Key 降級** | `server/ai/orchestrator.js:39-107,367-411`<br>`server/ai/fallbackEngine.js:64-421`<br>`server/middleware/errorHandler.js` | LLM 輸出必經 JSON 解析與 `validateAndNormalizeResponse()` 校驗，異常時無縫降級至零外部依賴的 `runRuleFallback()`；全域 `errorHandler` 攔截破損 JSON（400）與超載請求（413，1MB 上限），不外洩堆疊。 |
| **前後端 API 契約一致性** | `src/utils/api.js`<br>`src/components/AiCompanionDrawer.vue`<br>`src/components/HitlConfirmCard.vue`<br>`src/App.vue`<br>`server/routes/ai.js` | `/status`、`/chat`、`/confirm` 之欄位命名、狀態碼（`400/401/403/404/409`）、`X-Trace-Id` 透傳、`draft_card` 結構與確認後 `CharityModal` / `VoucherModal` / `refreshAll()` 連動皆已 100% 對齊（審查期間發現之 2 項前端欄位/狀態顯示落差均已修復，見第 3 節）。 |

---

### 維度四：可追溯性（PASS）

| 查核項目 | 審查檔案與位置 | 審查結果與證據 |
| :--- | :--- | :--- |
| **ADR 決策紀錄** | `ADR.md` | 已完整紀錄 `ADR-0001`（模組化與資安基線）、`ADR-0002`（Pinned Model 與規則式降級）、`ADR-0003`（Tier 0/1/2 物理隔離與 HITL Token 閘門）、`ADR-0004`（本地 ACL RAG 與 PII 雙向遮罩），狀態均為 `Accepted` 且與實作一致。 |
| **版本化提示詞與工具契約** | `.agents/prompts/README.md`<br>`.agents/prompts/health_companion_v1.json`<br>`.agents/prompts/tools_contract_v1.json`<br>`server/ai/promptLoader.js` | 版本 `1.0.0` 完整鎖定，並由 `promptLoader.js` 動態載入，無硬編碼 Prompt 或工具規格散落於業務邏輯；`habit-tasks` Audit Log 欄位不一致缺口（GAP-05）亦已於 `server/routes/admin.js:1094-1239` 與 `server/db.js:681-714` 修復並補上 `trace_id`。 |

---

## 3. 審查期間發現與已閉環修正紀錄

| 編號 | 嚴重度 | 位置 | 問題描述 | 處置與複審結果 |
| :---: | :---: | :--- | :--- | :--- |
| **REV-01** | **Medium** | `src/components/HitlConfirmCard.vue:271-276` | `targetCompanionLabel` 未讀取後端 `server/ai/tools.js:408-416` 回傳之 `to_companion_label` / `to_companion_type`，導致 Lv.5 夥伴切換 HITL 確認卡僅顯示預設「新夥伴」。 | `@coder-frontend` 已修正為優先讀取 `d.to_companion_label \|\| d.companion_label` 與 `d.to_companion_type \|\| d.companion_type \|\| d.target_companion`，並通過 `npm run build`；**複審通過**。 |
| **REV-02** | **Low** | `src/components/AiCompanionDrawer.vue:212,464-466` | 當安全護欄回傳 `mode: "guard_blocked"` 時，會覆寫頂部 `currentMode` 並將訊息頁尾顯示為「離線規則陪伴」。 | `@coder-frontend` 已修正為僅在 `llm` / `rule_fallback` 時更新 `currentMode`，並新增 `formatMessageMode()` 正確顯示「安全護欄保護」；**複審通過**。 |

---

## 4. 非阻塞後續建議（Post-Release / Production Hardening）

以下項目不構成當前放行之 Blocker，建議於正式院內環境部署時納入演進清單：
1. **既有非 AI 端點認證收斂**：依 `ADR-0001` 權衡說明，待前端全面登入部署定案後，建議移除 `server/db.js:532-534` 中 `getUser()` 的預設使用者回退並對所有既有路由掛載 `requireAuth`。
2. **正式環境部署檢查**：上線前務必設定 `NODE_ENV=production` 與高強度隨機 `JWT_SECRET`；若啟用外部 `GEMINI_API_KEY`，建議於 Staging 環境對真實 LLM 路徑執行一次 `GD-01`～`GD-14` 回歸以實測 P95 延遲（門檻 `<= 5.0s`）。
3. **多實例擴充準備**：`server/ai/hitlStore.js` 目前採單進程記憶體 `Map`，未來若水平擴充為多副本服務，依 `ADR-0003` 替換為 Redis 即可無痛支援跨節點 HITL Token 驗證。
