import { sanitizeUntrustedText } from './securityGuard.js';

export const KNOWLEDGE_DOCUMENTS = [
  {
    doc_id: 'KB-CHECKUP-01',
    title: '定期健檢與四癌篩檢入點規則',
    section: 'HIS 批次同步與年度領取上限',
    updated_at: '2026-10-15',
    acl_roles: ['STAFF', 'ADMIN'],
    keywords: ['健檢', '體檢', '四癌', '癌篩', '篩檢', 'HIS', '同步', '一年', '幾次', '養身', '去識別化'],
    content:
      '同仁完成年度員工定期體檢或四癌篩檢後，系統每日凌晨 02:00 會自動與院內檢驗科 HIS 系統進行批次 ETL 同步核對。每人每年限領一次，合格後自動入帳 +2 pt 健康點數與 +2 滴露水。系統嚴格落實醫療去識別化，僅紀錄是否完成之布林狀態與核對日期，絕不儲存或存取檢驗數值與病歷資料。'
  },
  {
    doc_id: 'KB-CHARITY-01',
    title: '前山基金會愛心倍增代捐辦法',
    section: '配對比例與單位規則',
    updated_at: '2026-10-01',
    acl_roles: ['STAFF', 'ADMIN'],
    keywords: ['前山', '基金會', '愛心', '捐贈', '代捐', '配對', '倍增', '100', '200', '喜捨', '公益', '划算'],
    content:
      '【喜捨・倍增愛心】前山基金會公益專案每次捐贈須以 100 pt 為單位（例如 100 pt、200 pt）。同仁每呈獻 100 pt，竹山秀傳醫院將以 1:2 比例加碼實質代捐 NT$ 200 元予「財團法人南投縣私立前山社會福利慈善事業基金會」，並核發和紙感謝狀函與核銷單號。捐贈一經人工確認扣點即不可撤銷。'
  },
  {
    doc_id: 'KB-POINTS-01',
    title: '健康點數核算與雙重記帳辦法',
    section: '點數價值與入點途徑',
    updated_at: '2026-10-01',
    acl_roles: ['STAFF', 'ADMIN'],
    keywords: ['點數', '帳本', '雙重記帳', '等值', '生活金', '怎麼拿', '累積', '規則', '健康銀行'],
    content:
      '竹山秀傳健康銀行採嚴格雙重記帳（point_ledger），每筆異動皆留存餘額快照與冪等鍵。每 10 pt 等值 NT$ 10 元院內福利折抵（1 pt = 1 元）；若用於前山基金會愛心代捐，則享有醫院 1:2 加碼（100 pt = NT$ 200 公益善款）。累積點數主要途徑包含：餐廳蔬食感應（+1 pt）、體能教室運動達 30 分鐘（+1 pt）、院內教育講座（+2 pt）、年度健檢與四癌篩檢（+2 pt）及自訂修養任務。'
  },
  {
    doc_id: 'KB-VEGE-01',
    title: '員工餐廳蔬食日感應規則',
    section: 'POS 刷卡入點與防重規範',
    updated_at: '2026-10-10',
    acl_roles: ['STAFF', 'ADMIN'],
    keywords: ['蔬食', '無肉', '餐廳', 'POS', '刷卡', '週一', '週二', '日嚐', '便當'],
    content:
      '同仁於員工餐廳享用蔬食餐點並以員工識別證感應 POS 刷卡，系統將自動發放 +1 pt 健康點數與 +1 滴庭園露水，並透過 LINE 推播通知。為落實公平與防重機制，每人每日限領取一次蔬食入點獎勵。'
  },
  {
    doc_id: 'KB-GYM-01',
    title: '院內體能教室與運動項目管理辦法',
    section: '單人互斥、每日上限與 30 分鐘達標規則',
    updated_at: '2026-10-20',
    acl_roles: ['STAFF', 'ADMIN'],
    keywords: ['體能', '運動', '跑步機', '重訓', '飛輪', '瑜珈', '單人', '多人', '30分鐘', 'QR', '門禁', '次數', '行健'],
    content:
      '院內體能教室支援員工識別證 RFID 或專屬運動項目 QR Code 感應進場與離場。單次運動達 30 分鐘以上刷退即可自動獲得 +1 pt 與 +1 滴露水。部分設備（如跑步機）採單人互斥模式（SINGLE），同一時間僅限一位同仁使用；其餘空間（如重訓、飛輪、瑜珈）為多人模式（MULTI）。各項運動均設有每日使用次數上限（預設每日 1 次），且為保護同仁隱私，一般查詢僅顯示空閒或使用中，不揭露使用中同仁個資。'
  },
  {
    doc_id: 'KB-TREE-01',
    title: '庭園養成與 Lv.5 夥伴解鎖規則',
    section: '成長等級門檻與夥伴切換說明',
    updated_at: '2026-10-25',
    acl_roles: ['STAFF', 'ADMIN'],
    keywords: ['庭園', '健康樹', '若竹', '竹子', '露水', '澆水', '等級', 'EXP', 'Lv.5', '夥伴', '小雞', '小狗', '小貓'],
    content:
      '庭園養成共分 5 階段：Lv.1（0–50 EXP）、Lv.2（51–150 EXP）、Lv.3（151–300 EXP）、Lv.4（301–500 EXP）、Lv.5（501+ EXP）。每澆灌 1 滴待領露水可獲得 +10 EXP。初始預設培養竹子（BAMBOO），達成 Lv.5 後即永久解鎖重新選擇夥伴（竹子、小雞、小狗、小貓）；切換新夥伴後經驗值會歸零並從 Lv.1 重新滋養，系統會保留已圓滿培養的夥伴紀錄。'
  },
  {
    doc_id: 'KB-CATALOG-01',
    title: '日嚐好物兌換與電子票券核銷辦法',
    section: '可兌換品項與核銷流程',
    updated_at: '2026-10-18',
    acl_roles: ['STAFF', 'ADMIN'],
    keywords: ['好物', '兌換', '餐券', '折抵券', '吸水巾', '烏龍茶', '冷泡茶', '音療', '票券', '核銷', '划算'],
    content:
      '同仁可使用健康點數於「共好」頁籤兌換日嚐好物，包含員工餐廳 50 元折抵券（50 pt）、秀傳簡約運動吸水巾（80 pt）、竹山高山烏龍冷泡茶組（100 pt）及院內心理舒壓音療體驗券（150 pt）。兌換後系統即時扣點與扣減庫存並產出專屬 QR Code 電子票券，請於餐廳餐檯或指定窗口出示掃碼核銷。'
  },
  {
    doc_id: 'KB-WELLNESS-01',
    title: '醫護輪班舒壓與職安衛生活促進指南',
    section: '日常伸展、補水與非醫療聲明',
    updated_at: '2026-10-22',
    acl_roles: ['STAFF', 'ADMIN'],
    keywords: ['輪班', '疲勞', '舒壓', '伸展', '放鬆', '衛教', '補水', '作息', '肩頸', '睡眠', '職安衛'],
    content:
      '輪班空檔建議進行 3 至 5 分鐘溫和肩頸伸展、深呼吸（吸氣 4 秒、吐氣 6 秒）並適量補充溫開水，也可善用院內身心韻律教室或音療舒壓資源。提醒：健康銀行衛教資訊僅供一般生活促進參考，非屬醫療診斷或治療；若有身體不適、檢驗異常或用藥疑問，請務必洽詢院內家醫科、專科門診或職業安全衛生室。'
  }
];

function extractBigrams(str) {
  const cleaned = String(str || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
  const grams = new Set();
  for (let i = 0; i < cleaned.length - 1; i++) {
    grams.add(cleaned.slice(i, i + 2));
  }
  return grams;
}

/**
 * Local ACL-filtered keyword + bigram RAG retrieval.
 * Always returns verifiable citations (doc_id, title, section, updated_at).
 */
export function searchKnowledge(query, { role = 'STAFF', topK = 3, maxChars = 1500 } = {}) {
  const normalizedQuery = sanitizeUntrustedText(String(query || '')).toLowerCase();
  if (!normalizedQuery) {
    return { chunks: [] };
  }

  const queryBigrams = extractBigrams(normalizedQuery);
  const scored = [];

  for (const doc of KNOWLEDGE_DOCUMENTS) {
    if (!doc.acl_roles.includes(role)) continue;

    let score = 0;
    for (const kw of doc.keywords) {
      if (normalizedQuery.includes(kw.toLowerCase())) {
        score += 10;
      }
    }

    const docText = `${doc.title} ${doc.section} ${doc.content}`.toLowerCase();
    for (const gram of queryBigrams) {
      if (docText.includes(gram)) {
        score += 1.5;
      }
    }

    if (score > 0) {
      scored.push({ doc, score: Math.round(score * 10) / 10 });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const chunks = [];
  let totalChars = 0;
  for (const item of scored.slice(0, Math.min(Math.max(Number(topK) || 3, 1), 3))) {
    const excerpt = item.doc.content;
    if (totalChars + excerpt.length > maxChars && chunks.length > 0) {
      break;
    }
    totalChars += excerpt.length;
    chunks.push({
      doc_id: item.doc.doc_id,
      title: item.doc.title,
      section: item.doc.section,
      updated_at: item.doc.updated_at,
      excerpt,
      score: item.score
    });
  }

  return { chunks };
}
