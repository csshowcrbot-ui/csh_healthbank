<template>
  <div class="min-h-screen washi-pattern text-sumikuro flex justify-center antialiased">
    <main class="w-full max-w-md bg-washi min-h-screen flex flex-col justify-between px-6 py-8 shadow-2xl border-x border-shiraki-dark/50">
      <!-- Top Brand & Zen Greeting -->
      <div class="pt-4 text-center space-y-3">
        <div class="inline-flex items-center justify-center w-16 h-16 rounded-full bg-wakatake-50 border border-wakatake-200 shadow-zen-card mx-auto">
          <svg viewBox="0 0 48 48" class="w-9 h-9" fill="none" stroke="#4A7C59" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M24 38V14" />
            <path d="M24 26c-5-1-9-5-10-10 5 0 9 3 10 10Z" fill="#4A7C59" fill-opacity="0.14" />
            <path d="M24 20c5-1 9-5 10-10-5 0-9 3-10 10Z" fill="#4A7C59" fill-opacity="0.14" />
            <path d="M15 38h18" />
          </svg>
        </div>

        <div>
          <p class="text-[11px] tracking-[0.28em] text-chausu font-serif">
            竹 山 秀 傳 醫 院
          </p>
          <h1 class="font-serif text-2xl font-bold tracking-wider text-sumikuro mt-1">
            健康銀行
          </h1>
          <p class="text-xs text-chausu font-serif mt-2 leading-relaxed">
            「在繁忙的白色長廊間，留一片沉靜的綠意。」
          </p>
        </div>
      </div>

      <!-- OAuth Callback Processing Card -->
      <div
        v-if="isProcessingLineCallback"
        class="my-6 bg-white rounded-zen border border-shiraki-dark shadow-zen p-8 text-center space-y-4"
      >
        <div class="inline-flex items-center justify-center w-12 h-12 rounded-full bg-wakatake-50 border border-wakatake-200 mx-auto">
          <span class="w-6 h-6 rounded-full border-2 border-wakatake/30 border-t-wakatake animate-spin"></span>
        </div>
        <div class="space-y-1">
          <p class="font-serif text-sm font-semibold text-sumikuro">
            正在完成 LINE 驗證...
          </p>
          <p class="text-xs text-chausu font-serif">
            請稍候，正在為您核對同仁身份並開啟健康庭園
          </p>
        </div>
      </div>

      <!-- First-Time LINE Account Binding Card -->
      <div
        v-else-if="bindSession"
        class="my-6 bg-white rounded-zen border border-shiraki-dark shadow-zen p-6 space-y-5"
      >
        <div class="flex items-center justify-between border-b border-shiraki-dark pb-3">
          <span class="font-serif text-sm font-semibold text-sumikuro">
            ・首次 LINE 帳號綁定院內工號
          </span>
          <span class="text-[10px] font-sans font-medium px-2 py-0.5 rounded-full bg-[#06C755]/10 text-[#059e43] border border-[#06C755]/25">
            LINE OAuth
          </span>
        </div>

        <!-- LINE Profile Summary -->
        <div class="flex items-center gap-3.5 p-3.5 rounded-xl bg-washi border border-shiraki-dark">
          <img
            v-if="safeBindPictureUrl && !avatarLoadError"
            :src="safeBindPictureUrl"
            :alt="bindSession.display_name"
            @error="avatarLoadError = true"
            class="w-12 h-12 rounded-full object-cover border-2 border-[#06C755]/40 shrink-0 bg-white"
          />
          <div
            v-else
            class="w-12 h-12 rounded-full bg-[#06C755]/15 border border-[#06C755]/30 flex items-center justify-center shrink-0"
          >
            <span class="text-xs font-bold text-[#06C755]">LINE</span>
          </div>
          <div class="min-w-0">
            <p class="font-serif text-sm font-semibold text-sumikuro truncate">
              {{ bindSession.display_name }}
            </p>
            <p class="text-[11px] text-chausu font-serif mt-0.5 leading-relaxed">
              請驗證您的院內工號與密碼，完成後即可使用 LINE 一鍵登入
            </p>
          </div>
        </div>

        <form @submit.prevent="handleLineBindSubmit" class="space-y-4">
          <!-- Bind Employee Number -->
          <div class="space-y-1.5">
            <label for="bind-employee-no" class="block text-xs font-serif text-sumikuro">
              員工工號
            </label>
            <input
              id="bind-employee-no"
              v-model.trim="bindEmployeeNo"
              type="text"
              autocomplete="username"
              placeholder="請輸入院內工號（例：E2108）"
              class="w-full h-11 px-3.5 rounded-xl bg-washi border border-shiraki-dark text-sm text-sumikuro placeholder:text-chausu/70 focus:outline-none focus:border-wakatake focus:ring-2 focus:ring-wakatake/15 transition-all font-mono uppercase"
            />
          </div>

          <!-- Bind Password -->
          <div class="space-y-1.5">
            <label for="bind-password" class="block text-xs font-serif text-sumikuro">
              登入密碼
            </label>
            <div class="relative">
              <input
                id="bind-password"
                v-model="bindPassword"
                :type="showBindPassword ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="請輸入院內登入密碼"
                class="w-full h-11 pl-3.5 pr-12 rounded-xl bg-washi border border-shiraki-dark text-sm text-sumikuro placeholder:text-chausu/70 focus:outline-none focus:border-wakatake focus:ring-2 focus:ring-wakatake/15 transition-all"
              />
              <button
                type="button"
                @click="showBindPassword = !showBindPassword"
                class="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-chausu hover:text-sumikuro font-serif"
              >
                {{ showBindPassword ? '隱藏' : '顯示' }}
              </button>
            </div>
          </div>

          <!-- Bind Error Alert -->
          <div
            v-if="bindErrorMessage"
            class="p-2.5 rounded-xl bg-nadeshiko/10 border border-nadeshiko/30 text-nadeshiko text-xs font-serif"
          >
            {{ bindErrorMessage }}
          </div>

          <!-- Submit & Cancel Actions -->
          <div class="space-y-2.5 pt-1">
            <button
              type="submit"
              :disabled="isBinding"
              class="w-full h-12 rounded-pill bg-wakatake hover:bg-wakatake-dark disabled:opacity-50 text-white font-serif text-sm tracking-wider transition-all active:scale-[0.99]"
            >
              {{ isBinding ? '正在完成綁定...' : '確認綁定並登入' }}
            </button>
            <button
              type="button"
              @click="cancelLineBind"
              :disabled="isBinding"
              class="w-full h-11 rounded-pill bg-shiraki hover:bg-shiraki-dark/80 disabled:opacity-50 text-sumikuro border border-shiraki-dark font-serif text-xs tracking-wider transition-all"
            >
              取消返回
            </button>
          </div>
        </form>
      </div>

      <!-- Standard Login Card -->
      <div
        v-else
        class="my-6 bg-white rounded-zen border border-shiraki-dark shadow-zen p-6 space-y-5"
      >
        <div class="flex items-center justify-between border-b border-shiraki-dark pb-3">
          <span class="font-serif text-sm font-semibold text-sumikuro">
            ・同仁身份驗證
          </span>
          <span class="text-[10px] font-serif px-2 py-0.5 rounded-full bg-shiraki text-chausu border border-shiraki-dark">
            {{ lineConfig.oauth_enabled ? '院內 AD / LINE OAuth' : '院內 AD / LIFF' }}
          </span>
        </div>

        <form @submit.prevent="handleCredentialLogin" class="space-y-4">
          <!-- Employee Number -->
          <div class="space-y-1.5">
            <label for="employee-no" class="block text-xs font-serif text-sumikuro">
              員工工號
            </label>
            <input
              id="employee-no"
              v-model.trim="employeeNo"
              type="text"
              autocomplete="username"
              placeholder="請輸入工號（例：E2108）"
              class="w-full h-11 px-3.5 rounded-xl bg-washi border border-shiraki-dark text-sm text-sumikuro placeholder:text-chausu/70 focus:outline-none focus:border-wakatake focus:ring-2 focus:ring-wakatake/15 transition-all font-mono uppercase"
            />
          </div>

          <!-- Password -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label for="login-password" class="block text-xs font-serif text-sumikuro">
                登入密碼
              </label>
              <span v-if="!lineConfig.is_production" class="text-[11px] text-chausu">預設體驗密碼：csh1234</span>
            </div>
            <div class="relative">
              <input
                id="login-password"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="請輸入密碼"
                class="w-full h-11 pl-3.5 pr-12 rounded-xl bg-washi border border-shiraki-dark text-sm text-sumikuro placeholder:text-chausu/70 focus:outline-none focus:border-wakatake focus:ring-2 focus:ring-wakatake/15 transition-all"
              />
              <button
                type="button"
                @click="showPassword = !showPassword"
                class="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-chausu hover:text-sumikuro font-serif"
              >
                {{ showPassword ? '隱藏' : '顯示' }}
              </button>
            </div>
          </div>

          <!-- Error Alert -->
          <div
            v-if="errorMessage"
            class="p-2.5 rounded-xl bg-nadeshiko/10 border border-nadeshiko/30 text-nadeshiko text-xs font-serif"
          >
            {{ errorMessage }}
          </div>

          <!-- Primary Login Button (Wakatake #4A7C59, 48px, pill) -->
          <button
            type="submit"
            :disabled="isSubmitting"
            class="w-full h-12 rounded-pill bg-wakatake hover:bg-wakatake-dark disabled:opacity-50 text-white font-serif text-sm tracking-wider transition-all active:scale-[0.99]"
          >
            {{ isSubmitting ? '正在進入庭園...' : '進入健康庭園' }}
          </button>
        </form>

        <!-- Divider -->
        <div class="relative flex items-center py-1">
          <div class="flex-grow border-t border-shiraki-dark"></div>
          <span class="flex-shrink mx-3 text-[11px] text-chausu font-serif">
            {{ lineConfig.oauth_enabled ? '或使用 LINE 帳號快速登入' : '或使用 LINE LIFF 快速登入' }}
          </span>
          <div class="flex-grow border-t border-shiraki-dark"></div>
        </div>

        <!-- LINE Login Button & Mode Hint -->
        <div class="space-y-2">
          <button
            type="button"
            @click="handleLineLogin"
            :disabled="isSubmitting || (lineConfig.is_production && !lineConfig.oauth_enabled)"
            class="w-full h-11 rounded-pill bg-[#06C755] hover:bg-[#05b34c] disabled:opacity-50 text-white font-sans text-xs font-medium tracking-wide transition-all flex items-center justify-center gap-2 active:scale-[0.99]"
          >
            <span class="px-1.5 py-0.5 rounded bg-white text-[#06C755] font-bold text-[10px]">LINE</span>
            <span v-if="lineConfig.oauth_enabled" class="font-semibold">LINE 帳號一鍵登入</span>
            <span v-else-if="lineConfig.is_production" class="font-semibold">LINE 帳號登入尚未啟用</span>
            <span v-else>LINE 帳號一鍵登入（{{ selectedLineLabel }}）</span>
          </button>

          <p
            v-if="lineConfig.oauth_enabled"
            class="text-center text-[11px] text-wakatake font-serif flex items-center justify-center gap-1.5"
          >
            <span class="w-1.5 h-1.5 rounded-full bg-[#06C755]"></span>
            <span>已啟用 LINE Login OAuth 2.0 正式串接</span>
          </p>
          <p
            v-else-if="lineConfig.is_production"
            class="text-center text-[11px] text-chausu font-serif"
          >
            正式環境須設定 LINE Channel 憑證方可使用 LINE 登入
          </p>
          <p
            v-else
            class="text-center text-[11px] text-chausu font-serif"
          >
            模擬體驗模式（設定 LINE Channel 後自動切換正式 OAuth）
          </p>
        </div>

        <!-- Quick Demo Account Switcher -->
        <div v-if="demoAccounts.length > 0" class="pt-2 border-t border-shiraki-dark/70 space-y-2">
          <p class="text-[11px] text-chausu font-serif">
            快速代入測試帳號（點選即填入工號與密碼）：
          </p>
          <div class="grid grid-cols-1 gap-2">
            <button
              v-for="acc in demoAccounts"
              :key="acc.employee_no"
              type="button"
              @click="selectDemoAccount(acc)"
              class="w-full px-3 py-2 rounded-xl text-left transition-all flex items-center justify-between border"
              :class="
                employeeNo.toUpperCase() === acc.employee_no
                  ? 'bg-wakatake-50 border-wakatake text-sumikuro'
                  : 'bg-shiraki hover:bg-shiraki-dark/70 border-shiraki-dark text-sumikuro'
              "
            >
              <div>
                <div class="text-xs font-serif font-semibold">
                  {{ acc.name }}
                  <span class="font-mono text-[11px] text-wakatake ml-1">{{ acc.employee_no }}</span>
                </div>
                <div class="text-[10px] text-chausu">
                  {{ acc.dept_code }}
                </div>
              </div>
              <span
                class="text-[10px] px-2 py-0.5 rounded-full font-serif border"
                :class="
                  acc.role === 'ADMIN'
                    ? 'bg-kohaku/15 text-kohaku-dark border-kohaku/30'
                    : 'bg-white text-chausu border-shiraki-dark'
                "
              >
                {{ acc.role === 'ADMIN' ? '系統管理員 (ADMIN)' : '一般同仁 (STAFF)' }}
              </span>
            </button>
          </div>
        </div>
      </div>

      <!-- Footer -->
      <footer class="text-center space-y-1 pb-2">
        <p class="text-[11px] text-chausu font-serif">
          以心餵養・雙重記帳安全守護
        </p>
        <p class="text-[10px] text-chausu/80">
          竹山秀傳醫院 CSH-HealthBank v1.0.0
        </p>
      </footer>
    </main>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import {
  apiFetch,
  setAuthToken,
  getLineAuthConfig,
  exchangeLineTicket,
  getLineBindSession,
  bindLineAccount
} from '../utils/api.js';

const emit = defineEmits(['login-success']);

const employeeNo = ref('');
const password = ref('');
const showPassword = ref(false);
const errorMessage = ref('');
const isSubmitting = ref(false);
const demoAccounts = ref([]);

// LINE OAuth 2.0 state
const lineConfig = ref({
  oauth_enabled: false,
  mode: 'demo',
  callback_url: '',
  is_production: false
});
const isProcessingLineCallback = ref(false);

// First-time LINE binding state
const bindSession = ref(null);
const bindEmployeeNo = ref('');
const bindPassword = ref('');
const showBindPassword = ref(false);
const bindErrorMessage = ref('');
const isBinding = ref(false);
const avatarLoadError = ref(false);

const LINE_ERROR_MESSAGES = {
  ACCOUNT_DISABLED: '您的院內帳號目前已停用，請聯繫系統管理員協助處理。',
  access_denied: '您已取消 LINE 帳號授權，如需登入請再試一次。',
  INVALID_STATE: 'LINE 驗證狀態無效或已過期，請重新點選 LINE 登入。',
  STATE_EXPIRED: 'LINE 驗證已逾時，請重新點選 LINE 登入。',
  MISSING_CODE: '未收到 LINE 授權碼，請重新嘗試登入。',
  MISSING_PARAMS: 'LINE 回傳參數不完整，請重新嘗試登入。',
  TOKEN_EXCHANGE_FAILED: '與 LINE 伺服器交換權杖失敗，請稍後再試。',
  PROFILE_FETCH_FAILED: '無法取得 LINE 帳號資訊，請稍後再試。',
  OAUTH_NOT_CONFIGURED: '系統尚未啟用 LINE Login OAuth 設定，請改用工號密碼登入。'
};

const selectedDemo = computed(() => {
  const code = employeeNo.value.trim().toUpperCase();
  return demoAccounts.value.find(a => a.employee_no === code) || demoAccounts.value[0] || null;
});

const selectedLineLabel = computed(() => {
  if (!selectedDemo.value) return '陳小嵐';
  return `${selectedDemo.value.name.split(' ')[0]}・${selectedDemo.value.employee_no}`;
});

const safeBindPictureUrl = computed(() => {
  const raw = bindSession.value?.picture_url;
  if (typeof raw !== 'string') return '';
  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    return raw;
  }
  return '';
});

function clearLineQueryParams() {
  try {
    const url = new URL(window.location.href);
    const hadParams =
      url.searchParams.has('line_ticket') ||
      url.searchParams.has('line_bind_ticket') ||
      url.searchParams.has('line_error');
    if (!hadParams) return;
    url.searchParams.delete('line_ticket');
    url.searchParams.delete('line_bind_ticket');
    url.searchParams.delete('line_error');
    const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, '', cleanUrl);
  } catch (err) {
    console.error('Failed to clear URL query params:', err);
  }
}

function formatLineError(rawError) {
  const trimmed = String(rawError || '').trim();
  if (!trimmed) return 'LINE 登入驗證失敗，請稍後再試。';
  if (LINE_ERROR_MESSAGES[trimmed]) return LINE_ERROR_MESSAGES[trimmed];
  if (LINE_ERROR_MESSAGES[trimmed.toUpperCase()]) return LINE_ERROR_MESSAGES[trimmed.toUpperCase()];
  if (/[\u4e00-\u9fff]/.test(trimmed)) return trimmed;
  return `LINE 登入驗證未完成（${trimmed}），請重新嘗試登入。`;
}

async function handleLineOAuthCallback() {
  const params = new URLSearchParams(window.location.search);
  const lineTicket = params.get('line_ticket');
  const lineBindTicket = params.get('line_bind_ticket');
  const lineError = params.get('line_error');

  if (!lineTicket && !lineBindTicket && !lineError) {
    return;
  }

  if (lineError) {
    clearLineQueryParams();
    errorMessage.value = formatLineError(lineError);
    return;
  }

  isProcessingLineCallback.value = true;
  errorMessage.value = '';

  try {
    if (lineTicket) {
      clearLineQueryParams();
      const result = await exchangeLineTicket(lineTicket);
      if (result.ok && result.data?.token) {
        setAuthToken(result.data.token);
        emit('login-success', result.data.user);
        return;
      }
      errorMessage.value = result.message || 'LINE 登入憑證已過期或無效，請重新點選 LINE 登入。';
      return;
    }

    if (lineBindTicket) {
      const result = await getLineBindSession(lineBindTicket);
      if (result.ok && result.data) {
        avatarLoadError.value = false;
        bindSession.value = {
          ticket: lineBindTicket,
          display_name: result.data.display_name || 'LINE 同仁',
          picture_url: result.data.picture_url || '',
          expires_at: result.data.expires_at || null
        };
        bindEmployeeNo.value = '';
        bindPassword.value = '';
        bindErrorMessage.value = '';
        clearLineQueryParams();
        return;
      }
      clearLineQueryParams();
      errorMessage.value = result.message || 'LINE 綁定階段已過期或無效，請重新進行 LINE 登入。';
    }
  } catch (err) {
    clearLineQueryParams();
    errorMessage.value = 'LINE 驗證連線失敗，請稍後再試。';
  } finally {
    isProcessingLineCallback.value = false;
  }
}

async function fetchLineConfig() {
  try {
    const result = await getLineAuthConfig();
    if (result.ok && result.data) {
      lineConfig.value = {
        oauth_enabled: Boolean(result.data.oauth_enabled),
        mode: result.data.mode || (result.data.oauth_enabled ? 'oauth' : 'demo'),
        callback_url: result.data.callback_url || '',
        is_production: Boolean(result.data.is_production)
      };
    }
  } catch (err) {
    console.error('Failed to fetch LINE OAuth config:', err);
  }
}

async function fetchDemoAccounts() {
  try {
    const res = await apiFetch('/api/v1/auth/demo-accounts');
    const result = await res.json();
    if (result.code === 200) {
      demoAccounts.value = result.data || [];
    }
  } catch (err) {
    console.error('Failed to fetch demo accounts:', err);
  }
}

onMounted(async () => {
  await Promise.all([
    handleLineOAuthCallback(),
    fetchLineConfig(),
    fetchDemoAccounts()
  ]);
  if (!lineConfig.value.is_production && demoAccounts.value.length > 0 && !employeeNo.value) {
    employeeNo.value = demoAccounts.value[0].employee_no;
    password.value = 'csh1234';
  }
});

function selectDemoAccount(acc) {
  employeeNo.value = acc.employee_no;
  password.value = 'csh1234';
  errorMessage.value = '';
}

async function handleCredentialLogin() {
  errorMessage.value = '';
  if (!employeeNo.value || !password.value) {
    errorMessage.value = '請輸入員工工號與登入密碼';
    return;
  }

  isSubmitting.value = true;
  try {
    const res = await apiFetch('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        employee_no: employeeNo.value,
        password: password.value
      })
    });
    const result = await res.json();
    if (result.code === 200 && result.data?.token) {
      setAuthToken(result.data.token);
      emit('login-success', result.data.user);
    } else {
      errorMessage.value = result.message || '登入失敗，請確認工號與密碼';
    }
  } catch (err) {
    errorMessage.value = '連線失敗，請確認伺服器狀態';
  } finally {
    isSubmitting.value = false;
  }
}

async function handleLineLogin() {
  errorMessage.value = '';

  if (lineConfig.value.oauth_enabled) {
    isSubmitting.value = true;
    window.location.href = '/api/v1/auth/line/authorize';
    return;
  }

  if (lineConfig.value.is_production) {
    errorMessage.value = '正式環境尚未完成 LINE Login OAuth 憑證設定，請改用工號與密碼登入。';
    return;
  }

  isSubmitting.value = true;
  try {
    const targetAccount = selectedDemo.value;
    const res = await apiFetch('/api/v1/auth/line-login', {
      method: 'POST',
      body: JSON.stringify({
        line_user_id: targetAccount?.line_user_id || 'U1234567890abcdef',
        employee_no: employeeNo.value || targetAccount?.employee_no || 'E2108'
      })
    });
    const result = await res.json();
    if (result.code === 200 && result.data?.token) {
      setAuthToken(result.data.token);
      emit('login-success', result.data.user);
    } else {
      errorMessage.value = result.message || 'LINE 認證失敗';
    }
  } catch (err) {
    errorMessage.value = 'LINE 認證連線失敗，請稍後再試';
  } finally {
    isSubmitting.value = false;
  }
}

async function handleLineBindSubmit() {
  bindErrorMessage.value = '';
  if (!bindEmployeeNo.value || !bindPassword.value) {
    bindErrorMessage.value = '請輸入院內員工工號與登入密碼';
    return;
  }
  if (!bindSession.value?.ticket) {
    bindErrorMessage.value = '綁定憑證已失效，請返回重新進行 LINE 登入';
    return;
  }

  isBinding.value = true;
  try {
    const result = await bindLineAccount(
      bindSession.value.ticket,
      bindEmployeeNo.value,
      bindPassword.value
    );
    if (result.ok && result.data?.token) {
      clearLineQueryParams();
      setAuthToken(result.data.token);
      bindSession.value = null;
      emit('login-success', result.data.user);
    } else {
      bindErrorMessage.value = result.message || '綁定失敗，請確認工號與密碼是否正確';
    }
  } catch (err) {
    bindErrorMessage.value = '連線失敗，請稍後再試';
  } finally {
    isBinding.value = false;
  }
}

function cancelLineBind() {
  bindSession.value = null;
  bindEmployeeNo.value = '';
  bindPassword.value = '';
  bindErrorMessage.value = '';
  clearLineQueryParams();
}
</script>
