# `.agents/prompts/` — 版本化提示詞與工具契約管理規範

本目錄集中管理 `CSH-HealthBank` 所有 AI Agent 之 **System Prompts、模型鎖定參數、輸出 Schema 與工具契約**，確保所有變更可追溯、可驗證且符合 `docs/SDD_AI.md` 與 `docs/SDD_SECURITY.md`。

---

## 1. 目錄資產清單

| 檔案 | 版本 | 用途說明 | 負責維護角色 |
| :--- | :---: | :--- | :--- |
| `health_companion_v1.json` | `1.0.0` | 和風健康陪伴助理之 Pinned Model、推論參數（`temperature` / `max_steps` / `timeout_ms` / `context_limits`）、System Prompt、`<untrusted_data>` 隔離標記、Output JSON Schema 與快捷氣泡定義。 | `architect` / `coder` |
| `tools_contract_v1.json` | `1.0.0` | 註冊給 Agent 之所有 Tier 0（唯讀/RAG）與 Tier 1（草擬）工具之輸入/輸出 JSON Schema、角色權限、逾時、冪等性與錯誤碼語意，以及物理隔離之 Tier 2 / Admin 禁區清單。 | `architect` / `coder` |

---

## 2. 版本命名與演進規範

1. **禁止原地靜默修改重大契約**：
   - 若修改涉及 **System Prompt 核心權限規則**、**Output Schema 破壞性變更**、**新增/刪除 Tool** 或 **切換 Pinned Model**，須升級主版本（例如建立 `health_companion_v2.json`）或遞增 `version` 並於 `ADR.md` 留存決策紀錄。
   - 禁止於 `model_policy.pinned_model` 使用浮動別名（如 `latest`、`flash-latest`）。
2. **程式載入原則**：
   - 後端 `server/ai/promptLoader.js` 必須直接自本目錄讀取 JSON 設定，嚴禁將 System Prompt 或工具權限規則硬編碼散落於業務程式碼中。

---

## 3. 變更檢核清單（Change Gate）

每次異動本目錄任一檔案後，上線前必須完成以下檢核：

- [ ] **JSON 語法與 Schema 驗證**：確認檔案為合法 JSON 且必填欄位完整。
- [ ] **權限紅線檢查（`reviewer`）**：確認 `tools_contract_v*.json` 未將任何 Tier 2 實際扣點工具或 Admin 寫入工具暴露給 LLM。
- [ ] **不可信資料與 PII 檢查（`reviewer`）**：確認 System Prompt 保留 `<untrusted_data>` 指令/資料分離規則、非醫療行為聲明與機密禁出規範。
- [ ] **Golden Dataset 回歸評估（`qa`）**：完整執行 `docs/PRD_HEALTHBANK.md` 第 5.2 節之 **GD-01 至 GD-20** 測試情境，確保數值準確率 `100%`、HITL 繞過次數 `0`、Injection 阻擋率 `100%`、PII 外洩率 `0%`。
