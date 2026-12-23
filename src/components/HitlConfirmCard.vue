<template>
  <div
    class="mt-2.5 rounded-2xl border p-3.5 shadow-zen transition-all"
    :class="cardTheme.containerClass"
  >
    <!-- Header & Action Badge -->
    <div class="flex items-start justify-between gap-2 pb-2.5 border-b" :class="cardTheme.dividerClass">
      <div class="flex items-center gap-2 min-w-0">
        <span
          class="w-7 h-7 rounded-full flex items-center justify-center text-sm shrink-0"
          :class="cardTheme.iconBgClass"
        >
          {{ cardTheme.icon }}
        </span>
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span
              class="text-[10px] font-serif font-bold px-1.5 py-0.5 rounded-full border"
              :class="cardTheme.badgeClass"
            >
              {{ cardTheme.badgeText }}
            </span>
            <span class="text-[10px] text-chausu font-mono">HITL 二次確認</span>
          </div>
          <h4 class="font-serif font-bold text-xs text-sumikuro mt-0.5 leading-snug">
            {{ draftCard.title || cardTheme.defaultTitle }}
          </h4>
        </div>
      </div>

      <!-- Status / Countdown Pill -->
      <div class="shrink-0 text-right">
        <span
          v-if="cardStatus === 'PENDING'"
          class="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full border"
          :class="remainingSeconds <= 60 ? 'bg-nadeshiko/10 text-nadeshiko border-nadeshiko/30' : 'bg-shiraki text-sumikuro border-shiraki-dark'"
        >
          <span>⏳</span>
          <span>{{ formattedCountdown }}</span>
        </span>
        <span
          v-else-if="cardStatus === 'PROCESSING'"
          class="inline-flex items-center gap-1 text-[10px] font-serif px-2 py-0.5 rounded-full bg-kohaku/15 text-kohaku-dark border border-kohaku/30"
        >
          執行中...
        </span>
        <span
          v-else-if="cardStatus === 'CONFIRMED'"
          class="hanko-stamp px-1.5 py-0.5 text-[10px] text-wakatake border-wakatake"
        >
          已確認
        </span>
        <span
          v-else-if="cardStatus === 'CANCELLED'"
          class="inline-block text-[10px] font-serif px-2 py-0.5 rounded-full bg-shiraki text-chausu border border-shiraki-dark"
        >
          已取消
        </span>
        <span
          v-else-if="cardStatus === 'EXPIRED'"
          class="inline-block text-[10px] font-serif px-2 py-0.5 rounded-full bg-shiraki text-chausu border border-shiraki-dark"
        >
          已過期
        </span>
        <span
          v-else-if="cardStatus === 'ERROR'"
          class="inline-block text-[10px] font-serif px-2 py-0.5 rounded-full bg-nadeshiko/10 text-nadeshiko border border-nadeshiko/30"
        >
          未完成
        </span>
      </div>
    </div>

    <!-- Operation Summary -->
    <p v-if="draftCard.summary" class="text-xs text-sumikuro/90 font-serif leading-relaxed mt-2.5">
      {{ draftCard.summary }}
    </p>

    <!-- Structured Details Preview -->
    <div class="mt-2.5 rounded-xl bg-white/85 border border-shiraki-dark/80 p-2.5 space-y-1.5 text-[11px]">
      <!-- CHARITY_DONATE details -->
      <template v-if="normalizedType === 'CHARITY_DONATE'">
        <div class="flex items-center justify-between">
          <span class="text-chausu font-serif">受益單位</span>
          <span class="font-serif font-medium text-sumikuro text-right max-w-[65%] truncate" :title="beneficiaryName">
            {{ beneficiaryName }}
          </span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-chausu font-serif">擬扣除點數</span>
          <span class="font-mono font-bold text-nadeshiko">-{{ pointsCost }} pt</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-chausu font-serif">醫院 1:2 加碼代捐</span>
          <span class="font-mono font-bold text-wakatake">NT$ {{ matchingFund }}</span>
        </div>
        <div v-if="hasBalancePreview" class="flex items-center justify-between pt-1.5 border-t border-shiraki-dark/60">
          <span class="text-chausu font-serif">點數餘額預覽</span>
          <span class="font-mono text-sumikuro">
            {{ currentBalance }} pt <span class="text-chausu mx-0.5">➔</span>
            <strong class="text-wakatake">{{ projectedBalance }} pt</strong>
          </span>
        </div>
      </template>

      <!-- VOUCHER_REDEEM / REDEEM_COUPON details -->
      <template v-else-if="normalizedType === 'VOUCHER_REDEEM'">
        <div v-if="itemName" class="flex items-center justify-between">
          <span class="text-chausu font-serif">兌換好物</span>
          <span class="font-serif font-bold text-sumikuro text-right">{{ itemName }}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-chausu font-serif">擬扣除點數</span>
          <span class="font-mono font-bold text-kohaku-dark">-{{ pointsCost }} pt</span>
        </div>
        <div v-if="cashValue !== null" class="flex items-center justify-between">
          <span class="text-chausu font-serif">等值折抵</span>
          <span class="font-mono font-medium text-wakatake">NT$ {{ cashValue }}</span>
        </div>
        <div v-if="hasBalancePreview" class="flex items-center justify-between pt-1.5 border-t border-shiraki-dark/60">
          <span class="text-chausu font-serif">點數餘額預覽</span>
          <span class="font-mono text-sumikuro">
            {{ currentBalance }} pt <span class="text-chausu mx-0.5">➔</span>
            <strong class="text-wakatake">{{ projectedBalance }} pt</strong>
          </span>
        </div>
      </template>

      <!-- COMPANION_SWITCH / SWITCH_COMPANION details -->
      <template v-else-if="normalizedType === 'COMPANION_SWITCH'">
        <div class="flex items-center justify-between">
          <span class="text-chausu font-serif">目標滋養夥伴</span>
          <span class="font-serif font-bold text-wakatake">{{ targetCompanionLabel }}</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-chausu font-serif">成長進度變更</span>
          <span class="font-serif font-medium text-nadeshiko">經驗歸零，從 Lv.1 重新滋養</span>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-chausu font-serif">歷史達成紀錄</span>
          <span class="font-serif text-sumikuro">永久保留</span>
        </div>
      </template>
    </div>

    <!-- Warning Text -->
    <div
      v-if="draftCard.warning_text && cardStatus === 'PENDING'"
      class="mt-2 px-2.5 py-1.5 rounded-lg bg-kohaku/10 border border-kohaku/25 text-[10px] text-sumikuro/85 leading-relaxed flex items-start gap-1.5"
    >
      <span class="text-kohaku-dark shrink-0">⚠</span>
      <span>{{ draftCard.warning_text }}</span>
    </div>

    <!-- Action Buttons (Strictly locked when not PENDING) -->
    <div v-if="cardStatus === 'PENDING' || cardStatus === 'PROCESSING'" class="mt-3 flex items-center gap-2">
      <button
        type="button"
        @click="handleDecision('CANCEL')"
        :disabled="isLocked"
        class="px-3.5 py-2 rounded-pill text-xs font-serif bg-shiraki hover:bg-shiraki-dark disabled:opacity-50 disabled:cursor-not-allowed text-sumikuro border border-shiraki-dark transition-colors"
      >
        取消
      </button>
      <button
        type="button"
        @click="handleDecision('CONFIRM')"
        :disabled="isLocked"
        class="flex-1 py-2 px-4 rounded-pill text-xs font-serif text-white shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-1.5"
        :class="cardTheme.confirmBtnClass"
      >
        <span v-if="cardStatus === 'PROCESSING'" class="inline-block w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin"></span>
        <span>{{ cardStatus === 'PROCESSING' ? '安全核驗執行中...' : cardTheme.confirmText }}</span>
      </button>
    </div>

    <!-- Resolved State Feedback -->
    <div v-else class="mt-2.5 pt-2 border-t border-shiraki-dark/60 text-[11px] font-serif">
      <div v-if="cardStatus === 'CONFIRMED'" class="text-wakatake flex items-center justify-between gap-2">
        <span>✓ {{ statusMessage || '已完成確認並更新您的健康銀行資料。' }}</span>
      </div>
      <div v-else-if="cardStatus === 'CANCELLED'" class="text-chausu">
        ✕ 已取消此筆草稿，未扣除任何點數或更動資料。
      </div>
      <div v-else-if="cardStatus === 'EXPIRED'" class="text-chausu">
        ⏳ 確認憑證已超過 5 分鐘有效時限（未扣點），如需操作請重新向助理提出。
      </div>
      <div v-else-if="cardStatus === 'ERROR'" class="text-nadeshiko leading-relaxed">
        ⚠ {{ statusMessage || '無法完成此操作，請確認點數餘額或重新向助理提出。' }}
      </div>

      <div v-if="resolvedTraceId" class="mt-1 text-[9px] font-mono text-chausu/80">
        Trace: {{ resolvedTraceId }}
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { aiConfirm } from '../utils/api.js';

const props = defineProps({
  draftCard: {
    type: Object,
    required: true
  },
  initialStatus: {
    type: String,
    default: 'PENDING'
  }
});

const emit = defineEmits(['confirmed', 'cancelled', 'error']);

const cardStatus = ref(props.initialStatus || 'PENDING');
const statusMessage = ref('');
const resolvedTraceId = ref('');
const nowTs = ref(Date.now());
let timerId = null;

// Per-card client idempotency key to prevent duplicate execution on retries
const clientIdempotencyKey = `UI-HITL-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const normalizedType = computed(() => {
  const raw = String(props.draftCard?.action_type || '').toUpperCase();
  if (raw === 'CHARITY_DONATE') return 'CHARITY_DONATE';
  if (raw === 'VOUCHER_REDEEM' || raw === 'REDEEM_COUPON') return 'VOUCHER_REDEEM';
  if (raw === 'COMPANION_SWITCH' || raw === 'SWITCH_COMPANION') return 'COMPANION_SWITCH';
  return raw;
});

const details = computed(() => props.draftCard?.details || {});

const pointsCost = computed(() => {
  const d = details.value;
  return d.points_cost ?? d.points_to_donate ?? d.points ?? 0;
});

const matchingFund = computed(() => {
  const d = details.value;
  return d.hospital_matching_fund ?? d.matching_fund ?? (pointsCost.value * 2);
});

const beneficiaryName = computed(() => {
  return details.value.beneficiary || '財團法人南投縣私立前山社會福利慈善事業基金會';
});

const itemName = computed(() => {
  return details.value.item_name || details.value.name || '';
});

const cashValue = computed(() => {
  const v = details.value.cash_value ?? details.value.actual_cash_value;
  return typeof v === 'number' ? v : null;
});

const currentBalance = computed(() => details.value.current_balance);
const projectedBalance = computed(() => details.value.projected_balance);
const hasBalancePreview = computed(() => {
  return typeof currentBalance.value === 'number' && typeof projectedBalance.value === 'number';
});

const COMPANION_LABELS = {
  BAMBOO: '🌿 翠綠若竹',
  CHICK: '🐥 晨光小雞',
  PUPPY: '🐶 忠心柴犬',
  KITTEN: '🐱 靜謐三花貓'
};

const targetCompanionLabel = computed(() => {
  const d = details.value;
  if (d.to_companion_label || d.companion_label) {
    return d.to_companion_label || d.companion_label;
  }
  const code = String(d.to_companion_type || d.companion_type || d.target_companion || '').toUpperCase();
  return COMPANION_LABELS[code] || code || '新夥伴';
});

const expiresAtMs = computed(() => {
  if (!props.draftCard?.expires_at) return null;
  const parsed = Date.parse(props.draftCard.expires_at);
  return Number.isNaN(parsed) ? null : parsed;
});

const remainingSeconds = computed(() => {
  if (!expiresAtMs.value) return 300;
  return Math.max(0, Math.floor((expiresAtMs.value - nowTs.value) / 1000));
});

const formattedCountdown = computed(() => {
  const sec = remainingSeconds.value;
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
});

const isLocked = computed(() => {
  return cardStatus.value !== 'PENDING' || remainingSeconds.value <= 0;
});

const cardTheme = computed(() => {
  if (normalizedType.value === 'CHARITY_DONATE') {
    return {
      icon: '❦',
      badgeText: 'Tier 2・愛心代捐',
      defaultTitle: '前山基金會・愛心倍增代捐確認',
      confirmText: '確認呈獻愛心',
      containerClass: 'bg-gradient-to-br from-[#FFF9F8] to-[#FAF1ED] border-nadeshiko/35',
      dividerClass: 'border-nadeshiko/20',
      iconBgClass: 'bg-nadeshiko/12 text-nadeshiko',
      badgeClass: 'bg-nadeshiko/10 text-nadeshiko border-nadeshiko/30',
      confirmBtnClass: 'bg-nadeshiko hover:bg-nadeshiko-dark'
    };
  }
  if (normalizedType.value === 'VOUCHER_REDEEM') {
    return {
      icon: '🎁',
      badgeText: 'Tier 2・好物兌換',
      defaultTitle: '日嚐好物・點數兌換確認',
      confirmText: '確認執行兌換',
      containerClass: 'bg-gradient-to-br from-[#FFFDF8] to-[#F8F3E8] border-kohaku/40',
      dividerClass: 'border-kohaku/25',
      iconBgClass: 'bg-kohaku/15 text-kohaku-dark',
      badgeClass: 'bg-kohaku/15 text-kohaku-dark border-kohaku/35',
      confirmBtnClass: 'bg-wakatake hover:bg-wakatake-dark'
    };
  }
  return {
    icon: '🌿',
    badgeText: 'Tier 2・夥伴切換',
    defaultTitle: 'Lv.5 庭園夥伴切換確認',
    confirmText: '確認切換夥伴',
    containerClass: 'bg-gradient-to-br from-[#F7FBF8] to-[#EEF5F0] border-wakatake/35',
    dividerClass: 'border-wakatake/20',
    iconBgClass: 'bg-wakatake/15 text-wakatake',
    badgeClass: 'bg-wakatake-50 text-wakatake border-wakatake-200',
    confirmBtnClass: 'bg-wakatake hover:bg-wakatake-dark'
  };
});

function stopTimer() {
  if (timerId) {
    clearInterval(timerId);
    timerId = null;
  }
}

onMounted(() => {
  if (cardStatus.value === 'PENDING' && expiresAtMs.value) {
    if (Date.now() >= expiresAtMs.value) {
      cardStatus.value = 'EXPIRED';
      return;
    }
    timerId = setInterval(() => {
      nowTs.value = Date.now();
      if (cardStatus.value === 'PENDING' && expiresAtMs.value && nowTs.value >= expiresAtMs.value) {
        cardStatus.value = 'EXPIRED';
        stopTimer();
      }
    }, 1000);
  }
});

onUnmounted(() => {
  stopTimer();
});

async function handleDecision(decision) {
  if (isLocked.value) return;

  if (!props.draftCard?.confirmation_token) {
    cardStatus.value = 'ERROR';
    statusMessage.value = '缺少確認憑證，請重新向助理提出需求。';
    return;
  }

  cardStatus.value = 'PROCESSING';
  stopTimer();

  try {
    const res = await aiConfirm(
      props.draftCard.confirmation_token,
      decision,
      clientIdempotencyKey
    );

    resolvedTraceId.value = res.trace_id || '';

    if (res.ok) {
      if (decision === 'CANCEL' || res.data?.status === 'CANCELLED') {
        cardStatus.value = 'CANCELLED';
        statusMessage.value = res.message || '已取消操作';
        emit('cancelled', {
          action_type: normalizedType.value,
          trace_id: resolvedTraceId.value,
          draftCard: props.draftCard
        });
      } else {
        cardStatus.value = 'CONFIRMED';
        statusMessage.value = res.message || '已確認執行成功';
        emit('confirmed', {
          action_type: normalizedType.value,
          raw_action_type: res.data?.action_type || props.draftCard.action_type,
          result: res.data?.result || {},
          message: res.message,
          trace_id: resolvedTraceId.value,
          draftCard: props.draftCard
        });
      }
      return;
    }

    // Handle specific HTTP error semantics from ARCHITECTURE.md §6.2
    if (res.status === 410 || res.error_code === 'TOKEN_EXPIRED' || (res.message && res.message.includes('過期'))) {
      cardStatus.value = 'EXPIRED';
      statusMessage.value = res.message || '確認憑證已過期';
    } else if (res.status === 409) {
      cardStatus.value = 'ERROR';
      statusMessage.value = res.message || '此確認憑證已使用或已取消，請勿重複執行。';
    } else if (res.status === 403) {
      cardStatus.value = 'ERROR';
      statusMessage.value = res.message || '權限驗證不符，僅限本人帳號確認此操作。';
    } else {
      cardStatus.value = 'ERROR';
      statusMessage.value = res.message || '操作執行失敗，請確認點數餘額與庫存狀態。';
    }

    emit('error', {
      status: res.status,
      message: statusMessage.value,
      trace_id: resolvedTraceId.value,
      draftCard: props.draftCard
    });
  } catch (err) {
    cardStatus.value = 'ERROR';
    statusMessage.value = '網路連線異常，未確認是否扣點，請重新整理帳本確認。';
    emit('error', {
      status: 0,
      message: err?.message || statusMessage.value,
      trace_id: resolvedTraceId.value,
      draftCard: props.draftCard
    });
  }
}
</script>
