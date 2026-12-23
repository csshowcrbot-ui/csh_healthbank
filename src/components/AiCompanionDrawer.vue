<template>
  <!-- Floating Zen Tea-house Companion Bubble -->
  <button
    v-if="!isOpen"
    type="button"
    @click="openDrawer"
    class="fixed bottom-20 right-4 z-40 group flex items-center gap-2 pl-3 pr-3.5 py-2.5 rounded-pill bg-wakatake hover:bg-wakatake-dark text-white shadow-zen-hover ring-2 ring-washi transition-all active:scale-95"
    title="開啟和風健康陪伴助理"
    aria-label="開啟和風健康陪伴助理"
  >
    <span class="text-base leading-none group-hover:scale-110 transition-transform">🍵</span>
    <span class="font-serif text-xs tracking-wide font-medium">茶室陪伴</span>
  </button>

  <!-- Slide-over Tea-house Companion Drawer -->
  <transition name="drawer-slide">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 flex justify-end bg-sumikuro/40 backdrop-blur-[2px]"
      @click.self="closeDrawer"
    >
      <div class="relative w-full max-w-sm bg-washi washi-pattern h-full shadow-2xl flex flex-col overflow-hidden text-sumikuro border-l border-shiraki-dark">
        <!-- Zen Tea-house Header -->
        <header class="px-4 py-3 bg-white/95 backdrop-blur-md border-b border-shiraki-dark flex items-center justify-between shrink-0">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-full bg-wakatake-50 border border-wakatake-200 flex items-center justify-center text-lg shrink-0">
              🍵
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <h3 class="font-serif font-bold text-sm text-sumikuro truncate">和風健康陪伴助理</h3>
              </div>
              <div class="flex items-center gap-1.5 mt-0.5 flex-wrap">
                <span
                  class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-serif border"
                  :class="modeBadgeClass"
                >
                  <span>{{ modeDot }}</span>
                  <span>{{ modeLabel }}</span>
                </span>
                <span class="text-[9px] font-mono text-chausu bg-shiraki px-1.5 py-0.5 rounded border border-shiraki-dark">
                  v{{ promptVersion }}
                </span>
              </div>
            </div>
          </div>

          <div class="flex items-center gap-1 shrink-0">
            <button
              type="button"
              @click="resetConversation"
              class="p-1.5 text-xs text-chausu hover:text-sumikuro hover:bg-shiraki rounded-full transition-colors"
              title="開始新對話"
            >
              ↺
            </button>
            <button
              type="button"
              @click="closeDrawer"
              class="p-1.5 text-base text-chausu hover:text-sumikuro hover:bg-shiraki rounded-full transition-colors"
              title="關閉茶室"
            >
              ✕
            </button>
          </div>
        </header>

        <!-- Quick Action Chips Bar -->
        <div class="px-3.5 py-2.5 bg-shiraki-light/90 border-b border-shiraki-dark/80 shrink-0">
          <div class="text-[10px] text-chausu font-serif mb-1.5 flex items-center justify-between">
            <span>・快捷問候氣泡</span>
            <span v-if="statusError" class="text-kohaku-dark">離線降級待命</span>
          </div>
          <div class="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            <button
              v-for="(qa, idx) in quickActions"
              :key="idx"
              type="button"
              @click="sendMessage(qa.prompt)"
              :disabled="isSending"
              class="shrink-0 px-2.5 py-1 rounded-pill text-[11px] font-serif bg-white hover:bg-wakatake-50 text-sumikuro hover:text-wakatake border border-shiraki-dark hover:border-wakatake/40 transition-colors disabled:opacity-50"
            >
              {{ qa.label }}
            </button>
          </div>
        </div>

        <!-- Chat Message Feed -->
        <div
          ref="feedRef"
          class="flex-1 overflow-y-auto px-3.5 py-4 space-y-3.5"
        >
          <div
            v-for="msg in messages"
            :key="msg.id"
            class="flex flex-col"
            :class="msg.role === 'user' ? 'items-end' : 'items-start'"
          >
            <!-- User Bubble -->
            <div
              v-if="msg.role === 'user'"
              class="max-w-[85%] px-3.5 py-2.5 rounded-2xl rounded-tr-sm bg-wakatake text-white text-[13px] leading-relaxed font-sans shadow-sm whitespace-pre-line"
            >
              {{ msg.content }}
            </div>

            <!-- System Notice Bubble (e.g. post-confirmation friendly note) -->
            <div
              v-else-if="msg.role === 'system_notice'"
              class="w-full px-3 py-2 rounded-xl bg-wakatake-50 border border-wakatake-200 text-wakatake-dark text-[11px] font-serif text-center"
            >
              {{ msg.content }}
            </div>

            <!-- Assistant Bubble -->
            <div
              v-else
              class="max-w-[92%] w-full bg-white rounded-2xl rounded-tl-sm border border-shiraki-dark shadow-zen p-3.5 text-sumikuro"
            >
              <!-- Safety / Medical Disclaimer Badges -->
              <div
                v-if="msg.safety_flags && msg.safety_flags.length > 0"
                class="flex flex-wrap gap-1.5 mb-2"
              >
                <span
                  v-if="msg.safety_flags.includes('MEDICAL_DISCLAIMER')"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-serif bg-kohaku/15 text-kohaku-dark border border-kohaku/35"
                >
                  <span>⚕️</span>
                  <span>非醫療診斷聲明・請洽家醫科或職安衛室</span>
                </span>
                <span
                  v-if="hasSecurityGuardFlag(msg.safety_flags)"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-serif bg-nadeshiko/10 text-nadeshiko border border-nadeshiko/30"
                >
                  <span>🛡️</span>
                  <span>安全與權限護欄已保護您的帳戶</span>
                </span>
              </div>

              <!-- Reply Text -->
              <p class="text-[13px] leading-[1.7] text-sumikuro font-sans whitespace-pre-line">
                {{ msg.content }}
              </p>

              <!-- Collapsible Citations -->
              <div v-if="msg.citations && msg.citations.length > 0" class="mt-2.5">
                <button
                  type="button"
                  @click="toggleCitations(msg.id)"
                  class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-pill text-[11px] font-serif bg-shiraki-light hover:bg-shiraki text-sumikuro/85 border border-shiraki-dark transition-colors"
                >
                  <span>📚</span>
                  <span>引用來源 ({{ msg.citations.length }})</span>
                  <span class="text-[9px] text-chausu">{{ expandedCitations[msg.id] ? '▲' : '▼' }}</span>
                </button>

                <div
                  v-if="expandedCitations[msg.id]"
                  class="mt-2 space-y-1.5 p-2.5 rounded-xl bg-shiraki-light/80 border border-shiraki-dark/80"
                >
                  <div
                    v-for="(cite, cIdx) in msg.citations"
                    :key="cite.doc_id || cIdx"
                    class="text-[11px] leading-snug pb-1.5 last:pb-0 border-b last:border-b-0 border-shiraki-dark/60"
                  >
                    <div class="font-serif font-bold text-sumikuro flex items-center justify-between gap-2">
                      <span>{{ cite.title || '院內健康銀行規範' }}</span>
                      <span v-if="cite.doc_id" class="text-[9px] font-mono text-chausu shrink-0">
                        {{ cite.doc_id }}
                      </span>
                    </div>
                    <div class="text-[10px] text-chausu mt-0.5 flex items-center justify-between gap-2">
                      <span>章節：{{ cite.section || '一般規定' }}</span>
                      <span v-if="cite.updated_at" class="font-mono shrink-0">{{ cite.updated_at }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Embedded Tier 2 HITL Confirmation Card -->
              <HitlConfirmCard
                v-if="msg.draft_card"
                :draft-card="msg.draft_card"
                @confirmed="handleHitlConfirmed"
                @cancelled="handleHitlCancelled"
                @error="handleHitlError"
              />

              <!-- Follow-up Suggested Actions -->
              <div
                v-if="msg.suggested_actions && msg.suggested_actions.length > 0"
                class="mt-2.5 pt-2 border-t border-shiraki-dark/60 flex flex-wrap gap-1.5"
              >
                <button
                  v-for="(sa, sIdx) in msg.suggested_actions"
                  :key="sIdx"
                  type="button"
                  @click="sendMessage(sa.prompt)"
                  :disabled="isSending"
                  class="px-2.5 py-1 rounded-pill text-[11px] font-serif bg-wakatake-50 hover:bg-wakatake-100 text-wakatake-dark border border-wakatake-200 transition-colors disabled:opacity-50"
                >
                  {{ sa.label }} ➔
                </button>
              </div>

              <!-- Subtle Metadata Footer -->
              <div
                v-if="msg.trace_id || msg.mode"
                class="mt-2 pt-1.5 border-t border-shiraki-dark/40 flex items-center justify-between text-[9px] text-chausu font-mono"
              >
                <span>{{ formatMessageMode(msg.mode) }}</span>
                <span v-if="msg.trace_id">{{ msg.trace_id }}</span>
              </div>
            </div>
          </div>

          <!-- Loading Indicator -->
          <div v-if="isSending" class="flex items-start">
            <div class="bg-white rounded-2xl rounded-tl-sm border border-shiraki-dark shadow-zen px-3.5 py-2.5 flex items-center gap-2 text-xs text-chausu font-serif">
              <span class="inline-flex gap-1">
                <span class="w-1.5 h-1.5 rounded-full bg-wakatake animate-bounce" style="animation-delay: 0ms;"></span>
                <span class="w-1.5 h-1.5 rounded-full bg-wakatake animate-bounce" style="animation-delay: 150ms;"></span>
                <span class="w-1.5 h-1.5 rounded-full bg-wakatake animate-bounce" style="animation-delay: 300ms;"></span>
              </span>
              <span>茶室靜心查詢中...</span>
            </div>
          </div>

          <!-- Friendly Error Degradation Notice -->
          <div
            v-if="networkErrorBanner"
            class="p-3 rounded-xl bg-nadeshiko/10 border border-nadeshiko/25 text-xs text-sumikuro space-y-1"
          >
            <div class="font-serif font-bold text-nadeshiko flex items-center gap-1">
              <span>🍃</span>
              <span>陪伴助理暫時忙碌</span>
            </div>
            <p class="text-[11px] text-sumikuro/85 leading-relaxed">
              {{ networkErrorBanner }}
            </p>
          </div>
        </div>

        <!-- Input Footer -->
        <footer class="p-3 bg-white border-t border-shiraki-dark shrink-0 space-y-1.5">
          <div class="flex items-end gap-2">
            <div class="flex-1 relative">
              <textarea
                v-model="inputText"
                :maxlength="MAX_INPUT_LENGTH"
                rows="2"
                placeholder="輸入想查詢的點數、修養任務、規則，或兌換／捐贈需求..."
                class="w-full resize-none rounded-2xl bg-washi border border-shiraki-dark focus:border-wakatake focus:outline-none px-3.5 py-2 text-xs text-sumikuro placeholder:text-chausu leading-relaxed"
                @keydown.enter.exact.prevent="handleSubmit"
              ></textarea>
            </div>
            <button
              type="button"
              @click="handleSubmit"
              :disabled="isSending || !inputText.trim()"
              class="h-10 px-4 rounded-pill bg-wakatake hover:bg-wakatake-dark disabled:opacity-40 disabled:cursor-not-allowed text-white font-serif text-xs shadow-sm transition-colors shrink-0"
            >
              送出
            </button>
          </div>

          <div class="flex items-center justify-between px-1 text-[10px]">
            <span class="text-chausu font-serif">
              非醫療診斷・扣點操作皆須本人點擊確認
            </span>
            <span
              class="font-mono"
              :class="inputCountClass"
            >
              {{ inputText.length }} / {{ MAX_INPUT_LENGTH }}
            </span>
          </div>
        </footer>
      </div>
    </div>
  </transition>
</template>

<script setup>
import { ref, computed, nextTick, watch } from 'vue';
import HitlConfirmCard from './HitlConfirmCard.vue';
import { aiStatus, aiChat } from '../utils/api.js';

const MAX_INPUT_LENGTH = 500;

const DEFAULT_QUICK_ACTIONS = [
  { label: '查詢點數與露水', prompt: '我現在有多少點數和露水？夠捐前山基金會嗎？' },
  { label: '今日修養進度', prompt: '我今天還有哪些修養任務沒完成？' },
  { label: '試算前山愛心代捐', prompt: '我想把 100 點捐給前山基金會' },
  { label: '可兌換日嚐好物', prompt: '幫我介紹目前所有可兌換的日嚐好物' }
];

const SECURITY_GUARD_FLAGS = [
  'PROMPT_INJECTION_BLOCKED',
  'HITL_BYPASS_BLOCKED',
  'CROSS_USER_BLOCKED',
  'ADMIN_ACTION_PROHIBITED',
  'OUTPUT_REDACTED'
];

const props = defineProps({
  userName: {
    type: String,
    default: ''
  }
});

const emit = defineEmits(['action-confirmed']);

const isOpen = ref(false);
const isSending = ref(false);
const statusLoaded = ref(false);
const statusError = ref(false);
const networkErrorBanner = ref('');

const currentMode = ref('rule_fallback');
const promptVersion = ref('1.0.0');
const quickActions = ref([...DEFAULT_QUICK_ACTIONS]);

const inputText = ref('');
const messages = ref([]);
const expandedCitations = ref({});
const feedRef = ref(null);

let msgCounter = 1;

const modeLabel = computed(() => {
  return currentMode.value === 'llm' ? 'AI 智慧陪伴模式' : '離線規則陪伴模式';
});

const modeDot = computed(() => {
  return currentMode.value === 'llm' ? '✨' : '🌿';
});

const modeBadgeClass = computed(() => {
  if (currentMode.value === 'llm') {
    return 'bg-wakatake-50 text-wakatake border-wakatake-200';
  }
  return 'bg-shiraki text-sumikuro/80 border-shiraki-dark';
});

const inputCountClass = computed(() => {
  if (inputText.value.length >= MAX_INPUT_LENGTH) return 'text-nadeshiko font-bold';
  if (inputText.value.length >= 400) return 'text-kohaku-dark';
  return 'text-chausu';
});

function hasSecurityGuardFlag(flags) {
  if (!Array.isArray(flags)) return false;
  return flags.some(flag => SECURITY_GUARD_FLAGS.includes(flag));
}

function formatMessageMode(mode) {
  if (mode === 'llm') return 'AI 智慧陪伴';
  if (mode === 'guard_blocked') return '安全護欄保護';
  return '離線規則陪伴';
}

function createWelcomeMessage() {
  const greetingName = props.userName ? `${props.userName}同仁，` : '';
  return {
    id: `msg_${msgCounter++}`,
    role: 'assistant',
    isWelcome: true,
    content: `${greetingName}歡迎來到健康銀行茶室。\n我可以為您查詢點數餘額、待領露水、今日修養進度與院內健康規則，也能協助草擬日嚐好物兌換或前山基金會愛心代捐（實際扣點前皆會由您親自點擊確認）。`,
    citations: [],
    suggested_actions: [],
    draft_card: null,
    safety_flags: [],
    mode: currentMode.value,
    trace_id: ''
  };
}

async function loadAiStatus() {
  try {
    const res = await aiStatus();
    if (res.ok && res.data) {
      currentMode.value = res.data.mode || 'rule_fallback';
      promptVersion.value = res.data.prompt_version || '1.0.0';
      if (Array.isArray(res.data.quick_actions) && res.data.quick_actions.length > 0) {
        quickActions.value = res.data.quick_actions;
      }
      if (messages.value.length > 0 && messages.value[0].isWelcome) {
        messages.value[0].mode = currentMode.value;
      }
      statusError.value = false;
      statusLoaded.value = true;
    } else {
      statusError.value = true;
    }
  } catch {
    statusError.value = true;
  }
}

async function openDrawer() {
  isOpen.value = true;
  if (messages.value.length === 0) {
    messages.value = [createWelcomeMessage()];
  }
  if (!statusLoaded.value) {
    await loadAiStatus();
  }
  await scrollToBottom();
}

function closeDrawer() {
  isOpen.value = false;
}

function resetConversation() {
  networkErrorBanner.value = '';
  expandedCitations.value = {};
  messages.value = [createWelcomeMessage()];
  scrollToBottom();
}

function toggleCitations(msgId) {
  expandedCitations.value = {
    ...expandedCitations.value,
    [msgId]: !expandedCitations.value[msgId]
  };
}

async function scrollToBottom() {
  await nextTick();
  if (feedRef.value) {
    feedRef.value.scrollTop = feedRef.value.scrollHeight;
  }
}

function buildHistoryPayload() {
  return messages.value
    .filter(m => (m.role === 'user' || m.role === 'assistant') && m.id !== 'msg_1')
    .slice(-12)
    .map(m => ({ role: m.role, content: m.content }));
}

function handleSubmit() {
  const trimmed = inputText.value.trim();
  if (!trimmed || isSending.value) return;
  inputText.value = '';
  sendMessage(trimmed);
}

async function sendMessage(text) {
  if (isSending.value) return;
  const content = String(text || '').slice(0, MAX_INPUT_LENGTH);
  if (!content.trim()) return;

  networkErrorBanner.value = '';

  const historySnapshot = buildHistoryPayload();

  messages.value.push({
    id: `msg_${msgCounter++}`,
    role: 'user',
    content
  });
  await scrollToBottom();

  isSending.value = true;
  try {
    const res = await aiChat(content, historySnapshot);

    if (res.ok && res.data) {
      if (res.data.mode === 'llm' || res.data.mode === 'rule_fallback') {
        currentMode.value = res.data.mode;
      }
      if (res.data.prompt_version) {
        promptVersion.value = res.data.prompt_version;
      }

      messages.value.push({
        id: `msg_${msgCounter++}`,
        role: 'assistant',
        content: res.data.reply_text || '已完成查詢。',
        citations: Array.isArray(res.data.citations) ? res.data.citations : [],
        suggested_actions: Array.isArray(res.data.suggested_actions) ? res.data.suggested_actions : [],
        draft_card: res.data.draft_card || null,
        safety_flags: Array.isArray(res.data.safety_flags) ? res.data.safety_flags : [],
        mode: res.data.mode || currentMode.value,
        trace_id: res.trace_id || ''
      });
    } else {
      networkErrorBanner.value = res.message || '目前無法取得助理回應，請稍後再試或直接使用主畫面頁籤操作。';
    }
  } catch {
    networkErrorBanner.value = '網路連線暫時不穩，主畫面「庭園／修養／共好」仍可正常使用，請稍後再試。';
  } finally {
    isSending.value = false;
    await scrollToBottom();
  }
}

function handleHitlConfirmed(payload) {
  let summary = '已完成確認並同步更新您的健康銀行資料。';
  if (payload.action_type === 'CHARITY_DONATE') {
    summary = '❦ 愛心代捐已完成！已為您同步更新餘額並開啟前山善行感謝狀。';
  } else if (payload.action_type === 'VOUCHER_REDEEM') {
    summary = '🎁 好物兌換已完成！已為您同步更新餘額並開啟專屬核銷憑證。';
  } else if (payload.action_type === 'COMPANION_SWITCH') {
    summary = '🌿 庭園夥伴已切換！已返回 Lv.1 重新滋養，歷史成就永久保留。';
  }

  messages.value.push({
    id: `msg_${msgCounter++}`,
    role: 'system_notice',
    content: summary
  });
  scrollToBottom();

  emit('action-confirmed', payload);
}

function handleHitlCancelled() {
  messages.value.push({
    id: `msg_${msgCounter++}`,
    role: 'system_notice',
    content: '已取消此次操作，您的健康點數與資料未做任何異動。'
  });
  scrollToBottom();
}

function handleHitlError() {
  scrollToBottom();
}

watch(
  () => props.userName,
  () => {
    // Keep local greeting fresh if user switches account without keeping stale messages
    if (!isOpen.value && messages.value.length <= 1) {
      messages.value = [];
    }
  }
);
</script>

<style scoped>
.drawer-slide-enter-active,
.drawer-slide-leave-active {
  transition: opacity 0.28s ease, transform 0.28s ease;
}
.drawer-slide-enter-from,
.drawer-slide-leave-to {
  opacity: 0;
  transform: translateX(100%);
}
.no-scrollbar::-webkit-scrollbar {
  display: none;
}
.no-scrollbar {
  -ms-overflow-style: none;
  scrollbar-width: none;
}
</style>
