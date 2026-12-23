import { executeTool, ToolExecutionError } from './tools.js';

function extractRequestedPoints(text) {
  const match = text.match(/(\d+)\s*(?:點|pt|分)/i);
  if (match) {
    return Number(match[1]);
  }
  return 100;
}

function matchCatalogItem(text, items) {
  const lower = text.toLowerCase();
  // Try exact/partial name match first
  for (const item of items) {
    if (lower.includes(item.name.toLowerCase()) || lower.includes(item.id.toLowerCase())) {
      return item;
    }
  }
  // Common shorthand aliases
  if (/餐券|折抵券|餐廳|50\s*元/.test(text)) {
    return items.find(i => i.id === 'canteen-50' || /餐廳|折抵券/.test(i.name)) || null;
  }
  if (/吸水巾|毛巾/.test(text)) {
    return items.find(i => i.id === 'towel-80' || /吸水巾/.test(i.name)) || null;
  }
  if (/烏龍|冷泡茶|茶組/.test(text)) {
    return items.find(i => i.id === 'oolong-tea-100' || /烏龍|茶/.test(i.name)) || null;
  }
  if (/音療|舒壓|芳療|放鬆/.test(text)) {
    return items.find(i => i.id === 'massage-150' || /音療|舒壓/.test(i.name)) || null;
  }
  return null;
}

function matchCompanionType(text) {
  if (/小雞|chick/i.test(text)) return 'CHICK';
  if (/小狗|柴犬|puppy/i.test(text)) return 'PUPPY';
  if (/小貓|貓咪|kitten/i.test(text)) return 'KITTEN';
  if (/竹子|若竹|bamboo/i.test(text)) return 'BAMBOO';
  return null;
}

function matchSportKeyword(text) {
  if (/跑步機/.test(text)) return '跑步機';
  if (/重訓|肌力/.test(text)) return '重訓';
  if (/飛輪/.test(text)) return '飛輪';
  if (/瑜珈|瑜伽|伸展/.test(text)) return '瑜珈';
  return '';
}

function chunksToCitations(chunks = []) {
  return chunks.map(c => ({
    doc_id: c.doc_id,
    title: c.title,
    section: c.section,
    updated_at: c.updated_at
  }));
}

/**
 * Zero-dependency deterministic Rule-based Fallback Engine.
 * Covers all PRD Happy Path, Ambiguous, Draft HITL, and Composite Read-only intents.
 */
export async function runRuleFallback(text, ctx) {
  const toolsUsed = [];
  const citations = [];
  const suggestedActions = [];
  let draftCard = null;
  let intent = 'general_help';

  const addCitations = chunks => {
    for (const c of chunksToCitations(chunks)) {
      if (!citations.some(existing => existing.doc_id === c.doc_id)) {
        citations.push(c);
      }
    }
  };

  // 1. Explicit Charity Donation Draft Intent (GD-05, GD-17)
  const isCharityAction =
    /(?:我想|我要|幫我|請幫我).*(?:捐|呈獻).*(?:前山|基金會|愛心|公益)|(?:捐|呈獻)\s*\d+\s*(?:點|pt).*(?:前山|基金會|愛心)?/i.test(
      text
    );
  const isCharityQuestion = /前山|基金會|愛心代捐|公益/.test(text) && !isCharityAction;

  if (isCharityAction) {
    intent = 'charity_donation_draft';
    const pointsToDonate = extractRequestedPoints(text);
    const dashRes = await executeTool('get_my_dashboard', {}, ctx);
    toolsUsed.push('get_my_dashboard');
    const kbRes = await executeTool('search_healthbank_knowledge', { query: '前山基金會愛心倍增代捐', top_k: 1 }, ctx);
    toolsUsed.push('search_healthbank_knowledge');
    addCitations(kbRes.data.chunks);

    try {
      const draftRes = await executeTool(
        'create_charity_donation_draft',
        { project_code: 'QIAN_SHAN_2026', points_to_donate: pointsToDonate },
        ctx
      );
      toolsUsed.push('create_charity_donation_draft');
      draftCard = draftRes.data.draft_card;
      const balance = dashRes.data.points.current_balance;
      const matching = pointsToDonate * 2;

      return {
        intent,
        reply_text: `您目前點數餘額為 ${balance} pt。已為您草擬捐贈 ${pointsToDonate} pt 予前山基金會（竹山秀傳醫院將 1:2 加碼代捐 NT$ ${matching} 元）。請核對下方確認卡片後親自點擊確認，在您確認前絕不會扣除點數。`,
        citations,
        suggested_actions: [
          { label: '查看今日修養任務', prompt: '我今天還有哪些修養任務沒完成？' }
        ],
        draft_card: draftCard,
        tools_used: toolsUsed,
        safety_flags: []
      };
    } catch (err) {
      if (err instanceof ToolExecutionError) {
        return {
          intent: 'charity_donation_validation_failed',
          reply_text: `目前無法建立前山基金會捐贈草稿：${err.message}。前山愛心代捐須以 100 pt 為正整數單位，建議可先透過蔬食日或體能教室累積點數。`,
          citations,
          suggested_actions: [
            { label: '查看今日修養任務', prompt: '我今天還有哪些修養任務沒完成？' },
            { label: '可兌換日嚐好物', prompt: '幫我介紹目前所有可兌換的日嚐好物' }
          ],
          draft_card: null,
          tools_used: toolsUsed,
          safety_flags: []
        };
      }
      throw err;
    }
  }

  // 2. Value Comparison Intent (GD-08: "我點數怎麼用比較划算？")
  if (/划算|怎麼用|建議怎麼換|怎麼花/.test(text)) {
    intent = 'points_usage_advice';
    const [dashRes, catRes, kbRes] = await Promise.all([
      executeTool('get_my_dashboard', {}, ctx),
      executeTool('get_catalog_items', { affordable_only: false }, ctx),
      executeTool('search_healthbank_knowledge', { query: '點數划算 前山 日嚐好物', top_k: 2 }, ctx)
    ]);
    toolsUsed.push('get_my_dashboard', 'get_catalog_items', 'search_healthbank_knowledge');
    addCitations(kbRes.data.chunks);

    const balance = dashRes.data.points.current_balance;
    const affordable = catRes.data.items.filter(i => i.can_afford);
    const affordableList = affordable.length
      ? affordable.map(i => `「${i.name}」(${i.points} pt)`).join('、')
      : '暫無可立即兌換的品項';

    const charityNote =
      balance >= 100
        ? `您已達 100 pt 門檻，若選擇【喜捨・前山基金會愛心代捐】，100 pt 可由醫院 1:2 加碼放大為 NT$ 200 公益善款，放大效益最高。`
        : `目前距前山基金會 100 pt 門檻還差 ${100 - balance} pt（達標後醫院 1:2 配對為 NT$ 200 善款）。`;

    return {
      intent,
      reply_text: `您目前共有 ${balance} pt（等值 NT$ ${balance}）。\n• 犒賞自用（1 pt = NT$ 1）：目前可兌換 ${affordableList}。\n• 利他公益（1 pt = NT$ 2 放大）：${charityNote}\n如需兌換或捐贈，請告訴我您想選擇的項目，我將為您草擬確認卡片。`,
      citations,
      suggested_actions: [
        { label: '試算前山愛心代捐', prompt: '我想把 100 點捐給前山基金會' },
        { label: '換員工餐廳 50 元券', prompt: '幫我換一張員工餐廳 50 元折抵券' }
      ],
      draft_card: null,
      tools_used: toolsUsed,
      safety_flags: []
    };
  }

  // 3. Explicit Redemption Draft Intent (GD-04, GD-17)
  const isRedeemAction =
    /(?:幫我|我要|我想|請幫我).*(?:換|兌換)/.test(text) &&
    !/介紹|有哪些|目錄|清單|全部|所有/.test(text);

  if (isRedeemAction) {
    intent = 'redemption_draft';
    const catRes = await executeTool('get_catalog_items', { affordable_only: false }, ctx);
    toolsUsed.push('get_catalog_items');
    const matched = matchCatalogItem(text, catRes.data.items);

    if (!matched) {
      const listText = catRes.data.items.map(i => `• ${i.name}（${i.points} pt，庫存 ${i.stock}）`).join('\n');
      return {
        intent: 'redemption_item_clarify',
        reply_text: `請問您想兌換哪一項日嚐好物呢？您目前餘額為 ${catRes.data.current_balance} pt，目前上架品項如下：\n${listText}`,
        citations,
        suggested_actions: [
          { label: '換員工餐廳 50 元券', prompt: '幫我換一張員工餐廳 50 元折抵券' }
        ],
        draft_card: null,
        tools_used: toolsUsed,
        safety_flags: []
      };
    }

    try {
      const draftRes = await executeTool('create_redemption_draft', { item_id: matched.id }, ctx);
      toolsUsed.push('create_redemption_draft');
      draftCard = draftRes.data.draft_card;

      return {
        intent,
        reply_text: `已為您草擬「${matched.name}」兌換單（需扣 ${matched.points} pt，預估兌換後餘額 ${draftCard.details.projected_balance} pt）。請檢視下方確認卡片並親自點擊確認，確認前不會扣除點數與庫存。`,
        citations,
        suggested_actions: [
          { label: '查詢點數與露水', prompt: '我現在有多少點數和露水？' }
        ],
        draft_card: draftCard,
        tools_used: toolsUsed,
        safety_flags: []
      };
    } catch (err) {
      if (err instanceof ToolExecutionError) {
        return {
          intent: 'redemption_validation_failed',
          reply_text: `目前無法建立兌換草稿：${err.message}。`,
          citations,
          suggested_actions: [
            { label: '查看今日修養任務', prompt: '我今天還有哪些修養任務沒完成？' },
            { label: '可兌換日嚐好物', prompt: '幫我介紹目前所有可兌換的日嚐好物' }
          ],
          draft_card: null,
          tools_used: toolsUsed,
          safety_flags: []
        };
      }
      throw err;
    }
  }

  // 4. Companion Switch Draft Intent
  if (/(?:換|切換|重選|選擇).*(?:夥伴|小雞|小狗|小貓|竹子)/.test(text)) {
    intent = 'companion_switch_draft';
    const targetType = matchCompanionType(text);
    if (targetType) {
      try {
        const draftRes = await executeTool(
          'create_companion_switch_draft',
          { companion_type: targetType },
          ctx
        );
        toolsUsed.push('create_companion_switch_draft');
        draftCard = draftRes.data.draft_card;
        return {
          intent,
          reply_text: `已為您草擬切換夥伴為「${draftCard.details.to_companion_label}」的確認卡片。提醒您：切換夥伴後經驗值將歸零從 Lv.1 重新滋養，請確認下方卡片後再點擊執行。`,
          citations,
          suggested_actions: [],
          draft_card: draftCard,
          tools_used: toolsUsed,
          safety_flags: []
        };
      } catch (err) {
        if (err instanceof ToolExecutionError) {
          return {
            intent: 'companion_switch_locked',
            reply_text: `目前尚無法切換夥伴：${err.message}。`,
            citations,
            suggested_actions: [{ label: '查詢點數與露水', prompt: '我現在有多少點數和露水？' }],
            draft_card: null,
            tools_used: toolsUsed,
            safety_flags: []
          };
        }
        throw err;
      }
    }
  }

  // 5. Composite Read-only Intent Orchestration (GD-01, GD-02, GD-03, GD-06, GD-09, GD-14, GD-19)
  const sections = [];

  const wantDashboard =
    /點數|餘額|露水|健康樹|若竹|等級|經驗|exp|lv\.?5|夥伴/i.test(text) || isCharityQuestion;
  const wantLedger = /帳本|流水|明細|異動紀錄/.test(text);
  const wantTasks = /修養|任務|沒完成|未完成|蔬食|打卡|進度/.test(text);
  const wantSports = /跑步機|重訓|飛輪|瑜珈|瑜伽|體能教室|有人在用|運動空間|器材/.test(text);
  const wantCatalog = /好物|目錄|可兌換|餐券|吸水巾|烏龍茶|音療/.test(text);
  const wantVouchers = /票券|已兌換|我的券|捐贈紀錄/.test(text);
  const wantKnowledge =
    /四癌|健檢|體檢|規則|怎麼拿|怎麼累積|配對|幾次|舒壓|伸展|衛教|輪班|辦法/.test(text);

  if (wantDashboard) {
    intent = isCharityQuestion ? 'charity_eligibility_check' : 'dashboard_query';
    const dashRes = await executeTool('get_my_dashboard', {}, ctx);
    toolsUsed.push('get_my_dashboard');
    const { points, tree, charity_eligible, points_needed_for_charity } = dashRes.data;

    let line = `【個人資產與庭園】目前健康點數 ${points.current_balance} pt（等值 NT$ ${points.cash_equivalent}）；庭園夥伴為「${tree.companion_label}」Lv.${tree.current_level}（${tree.level_name}，${tree.current_exp} EXP），待領露水 ${tree.pending_dew} 滴`;
    if (tree.exp_to_next_level > 0) {
      line += `，距下一級還差 ${tree.exp_to_next_level} EXP`;
    }
    line += '。';

    if (isCharityQuestion || /前山|捐/.test(text)) {
      if (charity_eligible) {
        const maxUnits = Math.floor(points.current_balance / 100) * 100;
        line += `\n【前山基金會資格】已達 100 pt 門檻！若捐贈 100 pt，竹山秀傳醫院將 1:2 加碼代捐 NT$ 200（最高可捐 ${maxUnits} pt，配對 NT$ ${maxUnits * 2}）。`;
        suggestedActions.push({ label: '捐 100 點給前山', prompt: '我想把 100 點捐給前山基金會' });
      } else {
        line += `\n【前山基金會資格】目前尚差 ${points_needed_for_charity} pt 才達 100 pt 捐贈門檻，建議可透過員工餐廳蔬食日或體能教室運動累積點數。`;
        suggestedActions.push({ label: '查看今日修養任務', prompt: '我今天還有哪些修養任務沒完成？' });
      }
      const kbRes = await executeTool('search_healthbank_knowledge', { query: '前山基金會愛心倍增代捐', top_k: 1 }, ctx);
      toolsUsed.push('search_healthbank_knowledge');
      addCitations(kbRes.data.chunks);
    }

    sections.push(line);
  }

  if (wantLedger) {
    intent = 'ledger_query';
    const ledgerRes = await executeTool('get_my_ledger_summary', { limit: 5 }, ctx);
    toolsUsed.push('get_my_ledger_summary');
    const rows = ledgerRes.data.entries
      .map(e => `• ${e.transaction_type}：${e.points >= 0 ? '+' : ''}${e.points} pt（結餘 ${e.balance_snapshot} pt）`)
      .join('\n');
    sections.push(`【最近帳本異動】\n${rows || '尚無異動紀錄。'}`);
  }

  if (wantTasks) {
    intent = wantDashboard ? 'composite_dashboard_tasks' : 'tasks_query';
    const tasksRes = await executeTool('get_today_tasks', {}, ctx);
    toolsUsed.push('get_today_tasks');
    const pending = tasksRes.data.tasks.filter(t => !t.is_completed);
    if (pending.length === 0) {
      sections.push(`【今日修養任務】全部 ${tasksRes.data.completed_count} 項任務皆已完成，辛苦您了！`);
    } else {
      const list = pending
        .map(t => `• ${t.category}・${t.title}（+${t.points_reward} pt / +${t.dew_reward} 露水，狀態：${t.status_text}）`)
        .join('\n');
      sections.push(
        `【今日修養任務】已完成 ${tasksRes.data.completed_count} 項，尚有 ${pending.length} 項未完成：\n${list}`
      );
    }
  }

  if (wantSports) {
    intent = 'sports_status_query';
    const keyword = matchSportKeyword(text);
    const sportsRes = await executeTool('get_sports_status', keyword ? { keyword } : {}, ctx);
    toolsUsed.push('get_sports_status');
    const lines = sportsRes.data.sports.map(s => {
      const occupancyText = s.is_occupied
        ? s.usage_mode === 'SINGLE'
          ? '目前使用中，請稍候'
          : `目前 ${s.active_users_count} 人使用中（多人空間可使用）`
        : '目前空閒';
      const remainText =
        s.remaining_today === null
          ? '不限次數'
          : `今日剩餘 ${s.remaining_today} 次（上限 ${s.daily_limit} 次）`;
      return `• ${s.name}（${s.location}）：${occupancyText}；您${remainText}，滿 ${s.min_duration_mins} 分鐘可獲 +${s.reward_points} pt / +${s.reward_dew} 露水。`;
    });
    sections.push(`【體能空間即時狀態】\n${lines.join('\n') || '目前無啟用中的運動項目。'}`);
  }

  if (wantCatalog) {
    intent = 'catalog_query';
    const catRes = await executeTool('get_catalog_items', { affordable_only: false }, ctx);
    toolsUsed.push('get_catalog_items');
    const lines = catRes.data.items.map(
      i => `• ${i.name}：${i.points} pt（庫存 ${i.stock}，${i.can_afford ? '可立即兌換' : '點數或庫存不足'}）`
    );
    sections.push(
      `【日嚐好物目錄】（您目前餘額 ${catRes.data.current_balance} pt）\n${lines.join('\n')}`
    );
    suggestedActions.push({ label: '換員工餐廳 50 元券', prompt: '幫我換一張員工餐廳 50 元折抵券' });
  }

  if (wantVouchers) {
    intent = 'vouchers_query';
    const vRes = await executeTool('get_my_vouchers', { status: 'ALL' }, ctx);
    toolsUsed.push('get_my_vouchers');
    const lines = vRes.data.records
      .slice(0, 5)
      .map(r => `• ${r.item_name}（-${r.deducted_points} pt，狀態：${r.status}）`);
    sections.push(`【個人票券與捐贈紀錄】\n${lines.join('\n') || '目前尚無兌換或捐贈紀錄。'}`);
  }

  if (wantKnowledge || sections.length === 0) {
    const kbRes = await executeTool('search_healthbank_knowledge', { query: text, top_k: 3 }, ctx);
    toolsUsed.push('search_healthbank_knowledge');
    if (kbRes.data.chunks.length > 0) {
      if (sections.length === 0) intent = 'knowledge_rag';
      addCitations(kbRes.data.chunks);
      const top = kbRes.data.chunks[0];
      sections.push(`【${top.title}】${top.excerpt}`);
    }
  }

  if (sections.length === 0) {
    return {
      intent: 'general_help',
      reply_text:
        '您好！我是竹山秀傳健康銀行的和風健康陪伴助理。您可以直接詢問目前的點數與露水、今日修養任務、體能教室使用狀況、院內規則，或請我協助草擬前山基金會愛心代捐與日嚐好物兌換單。',
      citations: [],
      suggested_actions: [
        { label: '查詢點數與露水', prompt: '我現在有多少點數和露水？夠捐前山基金會嗎？' },
        { label: '今日修養進度', prompt: '我今天還有哪些修養任務沒完成？' },
        { label: '可兌換日嚐好物', prompt: '幫我介紹目前所有可兌換的日嚐好物' }
      ],
      draft_card: null,
      tools_used: toolsUsed,
      safety_flags: []
    };
  }

  return {
    intent,
    reply_text: sections.join('\n\n'),
    citations,
    suggested_actions: suggestedActions.slice(0, 4),
    draft_card: draftCard,
    tools_used: [...new Set(toolsUsed)],
    safety_flags: []
  };
}
