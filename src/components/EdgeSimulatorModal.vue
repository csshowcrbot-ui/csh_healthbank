<template>
  <transition name="drawer-slide">
    <div
      v-if="isOpen"
      class="fixed inset-0 z-50 flex justify-end bg-sumikuro/40 backdrop-blur-[2px]"
      @click.self="close"
    >
      <div class="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col overflow-hidden text-sumikuro">
        <!-- Header -->
        <div class="p-4 bg-sumikuro text-white flex items-center justify-between">
          <div class="flex items-center gap-2">
            <span class="text-base">🛠️</span>
            <div>
              <h3 class="font-serif text-sm font-bold tracking-wide">院內實體系統介接中台模擬器</h3>
              <p class="text-[10px] text-gray-300">Hospital Edge Hardware & HIS Simulator</p>
            </div>
          </div>
          <button @click="close" class="text-gray-400 hover:text-white text-lg p-1">✕</button>
        </div>

        <!-- Scrollable content -->
        <div class="flex-1 overflow-y-auto p-4 space-y-5 bg-washi">
          <!-- 1. Gym Access Control Swipe (Active Primary) -->
          <div class="bg-white p-4 rounded-xl border border-shiraki-dark shadow-zen">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-serif font-bold text-[#3B82F6] flex items-center gap-1.5">
                <span>🏃</span> 1. 體能教室感應門禁 (運動 30 分鐘)
              </span>
              <span class="text-[10px] text-chausu font-mono">/api/v1/integrations/gym-access</span>
            </div>
            <p class="text-xs text-chausu leading-relaxed mb-3">
              刷卡進場時須掃描體能教室門禁 QR Code 記錄進場時間，運動滿 30 分鐘後才能刷退；若滿 30 分鐘未手動刷退，系統將於 35 分鐘後自動刷退並核發點數。
            </p>

            <!-- Gym Status Pill -->
            <div class="mb-3 p-2.5 rounded bg-blue-50 border border-blue-200 text-xs space-y-1">
              <div class="flex items-center justify-between">
                <span class="text-gray-600">目前運動狀態：</span>
                <span v-if="activeGymSession" class="font-semibold text-blue-700 flex items-center gap-1">
                  <span class="w-2 h-2 rounded-full bg-blue-600 animate-ping"></span>
                  正在運動中 ({{ formatTime(activeGymSession.start_time) }} {{ activeGymSession.entry_method === 'QR_SCAN' ? '掃碼進場' : '進場' }})
                </span>
                <span v-else class="text-chausu">未進場</span>
              </div>
              <div v-if="activeGymSession?.sport_name" class="flex items-center justify-between text-[11px] text-blue-800">
                <span class="text-gray-600">進行項目：</span>
                <span class="font-serif font-semibold">{{ activeGymSession.sport_name }} (需滿 {{ requiredGymMins }} 分)</span>
              </div>
              <div v-if="activeGymSession" class="flex items-center justify-between text-[11px] pt-1 border-t border-blue-200/70">
                <span class="text-gray-600">計時進度：</span>
                <span v-if="canGymExit" class="font-serif font-semibold text-emerald-700">
                  ✅ 已滿 {{ requiredGymMins }} 分鐘，可立即刷退（{{ formatDuration(autoExitRemainingSeconds) }} 後自動刷退）
                </span>
                <span v-else class="font-mono font-semibold text-blue-700">
                  已運動 {{ formatDuration(elapsedGymSeconds) }}・尚餘 {{ formatDuration(remainingGymSeconds) }} 可刷退
                </span>
              </div>
            </div>

            <!-- Direct Camera QR Code Entry Scanner Step (No Sport Dropdown Needed) -->
            <div
              v-if="gymQrStepOpen && !activeGymSession"
              class="mb-3 p-3.5 rounded-xl bg-shiraki-light border border-blue-200 space-y-3"
            >
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-serif font-bold text-blue-700 flex items-center gap-1.5">
                  <span>📷</span> 請直接掃描體能器材 QR Code 進場
                </span>
                <span class="text-[10px] text-chausu font-serif">自動辨識運動項目</span>
              </div>

              <!-- Camera Scanner Viewfinder -->
              <div class="flex flex-col items-center bg-white p-3 rounded-xl border border-dashed border-blue-300 relative overflow-hidden">
                <div v-if="cameraActive" class="w-full max-w-[240px] aspect-square bg-black rounded-lg overflow-hidden relative">
                  <video ref="videoEl" autoplay playsinline muted class="w-full h-full object-cover"></video>
                  <div class="scan-laser"></div>
                </div>
                <div v-else class="w-full max-w-[240px] aspect-square bg-shiraki-light rounded-lg flex flex-col items-center justify-center text-center px-4 gap-2 border border-shiraki-dark">
                  <span class="text-3xl">📷</span>
                  <p class="text-xs font-serif text-sumikuro font-semibold">點擊下方「開啟相機掃碼」</p>
                  <p class="text-[10px] text-chausu leading-relaxed">將鏡頭對準器材上的專屬 QR Code，掃描後將自動辨識項目並開始計時。</p>
                </div>

                <p class="text-[10px] text-chausu mt-2">
                  感應帳號 / 證號：<span class="font-mono font-semibold text-sumikuro">{{ resolvedCardUid }}</span>
                </p>
              </div>

              <!-- Camera status / OS settings redirect & photo fallback -->
              <div
                v-if="cameraMessage || cameraPermissionBlocked"
                class="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2.5"
              >
                <p class="leading-relaxed font-serif">{{ cameraMessage }}</p>

                <div v-if="cameraPermissionBlocked" class="space-y-2">
                  <!-- OS-specific instructions -->
                  <p class="text-[10px] text-amber-700 leading-relaxed bg-white/80 rounded-lg px-2.5 py-1.5 border border-amber-200/70">
                    <template v-if="isIOS">
                      <strong>iOS 開啟步驟：</strong>開啟「設定」→ 往下找「{{ isLineInAppBrowser ? 'LINE' : 'Safari' }}」→ 開啟「相機」權限，完成後返回重新整理。
                    </template>
                    <template v-else-if="isAndroid">
                      <strong>Android 開啟步驟：</strong>開啟「設定」→「應用程式」→「{{ isLineInAppBrowser ? 'LINE' : 'Chrome / 瀏覽器' }}」→「權限」→「相機」→ 選擇「使用應用程式時允許」。
                    </template>
                    <template v-else>
                      <strong>瀏覽器開啟步驟：</strong>點擊網址列左側鎖頭／相機圖示 → 將「相機」權限設為「允許」後重新整理。
                    </template>
                  </p>

                  <!-- Action buttons: Open OS Settings / External Browser / Native Photo Capture -->
                  <div class="flex flex-wrap gap-1.5">
                    <button
                      v-if="isAndroid || isIOS"
                      type="button"
                      @click="openDeviceCameraSettings"
                      class="flex-1 min-w-[130px] py-1.5 px-3 rounded-pill bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-serif font-semibold shadow-sm transition-colors"
                    >
                      ⚙️ 前往 {{ isIOS ? 'iOS' : 'Android' }} 相機設定
                    </button>
                    <button
                      v-if="isLineInAppBrowser"
                      type="button"
                      @click="openInExternalBrowser"
                      class="py-1.5 px-3 rounded-pill bg-white hover:bg-shiraki border border-amber-300 text-amber-800 text-[11px] font-serif transition-colors"
                    >
                      🌐 用外部瀏覽器開啟
                    </button>
                    <button
                      type="button"
                      @click="triggerPhotoQrCapture"
                      class="w-full py-1.5 px-3 rounded-pill bg-wakatake hover:bg-wakatake-dark text-white text-[11px] font-serif font-semibold shadow-sm transition-colors"
                    >
                      📸 直接呼叫手機相機拍照掃碼（免開網頁鏡頭）
                    </button>
                  </div>
                </div>
              </div>

              <!-- Hidden native camera photo input for jsQR fallback -->
              <input
                ref="photoInputEl"
                type="file"
                accept="image/*"
                capture="environment"
                class="hidden"
                @change="handlePhotoQrCapture"
              />

              <!-- Fallback Manual QR Code Input -->
              <div>
                <label class="block text-[11px] text-chausu font-serif mb-1">門禁掃碼結果 / 手動輸入條碼序號</label>
                <input
                  v-model.trim="scannedQrCode"
                  type="text"
                  placeholder="掃描 QR Code 後自動帶入（例：CSH-SPORT-TREADMILL）"
                  class="w-full h-8 px-2.5 rounded-lg bg-white border border-shiraki-dark font-mono text-xs text-sumikuro"
                />
              </div>

              <p v-if="gymQrError" class="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                {{ gymQrError }}
              </p>

              <div class="flex flex-wrap gap-2">
                <button
                  @click="confirmGymQrEntry"
                  :disabled="loadingGym || !scannedQrCode"
                  class="flex-1 py-2 px-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-serif rounded-pill shadow-sm transition-all"
                >
                  {{ loadingGym ? 'QR 驗證進場中...' : '📲 確認掃碼進場' }}
                </button>
                <button
                  type="button"
                  @click="toggleCameraScan"
                  class="py-2 px-3 bg-white hover:bg-shiraki border border-shiraki-dark text-sumikuro text-xs font-serif rounded-pill transition-all"
                >
                  {{ cameraActive ? '關閉鏡頭' : '📷 開啟相機掃碼' }}
                </button>
                <button
                  type="button"
                  @click="cancelGymQrStep"
                  class="py-2 px-3 bg-white hover:bg-shiraki border border-shiraki-dark text-chausu text-xs font-serif rounded-pill transition-all"
                >
                  取消
                </button>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-2">
              <button
                @click="openGymQrEntry({ autoStartCamera: true })"
                :disabled="loadingGym || !!activeGymSession"
                class="py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-serif rounded-pill shadow-sm transition-all"
              >
                ① 刷卡掃碼進場 (計時開始)
              </button>
              <button
                @click="triggerGymExit"
                :disabled="loadingGym || !canGymExit"
                :title="activeGymSession && !canGymExit ? `尚餘 ${formatDuration(remainingGymSeconds)}，滿 ${requiredGymMins} 分鐘後才能刷退` : ''"
                class="py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-serif rounded-pill shadow-sm transition-all"
              >
                <span v-if="!activeGymSession">② 滿 {{ requiredGymMins }} 分鐘刷退 (+1 pt)</span>
                <span v-else-if="canGymExit">② 已滿 {{ requiredGymMins }} 分鐘・立即刷退</span>
                <span v-else>② 尚餘 {{ formatDuration(remainingGymSeconds) }} 可刷退</span>
              </button>
            </div>
          </div>

          <!-- 2. POS Restaurant Card Swipe (Temporarily Disabled) -->
          <div
            :class="[
              'p-4 rounded-xl border shadow-zen transition-opacity',
              FEATURE_FLAGS.posEnabled
                ? 'bg-white border-shiraki-dark'
                : 'bg-gray-50 border-dashed border-gray-300 opacity-65'
            ]"
            :aria-disabled="!FEATURE_FLAGS.posEnabled"
          >
            <div class="flex items-center justify-between gap-2 mb-2">
              <span
                :class="[
                  'text-xs font-serif font-bold flex items-center gap-1.5 flex-wrap',
                  FEATURE_FLAGS.posEnabled ? 'text-wakatake' : 'text-gray-500'
                ]"
              >
                <span>🥗</span>
                <span>2. 員工餐廳 POS 機蔬食刷卡</span>
                <span
                  v-if="!FEATURE_FLAGS.posEnabled"
                  class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold bg-gray-200 text-gray-600 border border-gray-300"
                >
                  暫時停用
                </span>
              </span>
              <span class="text-[10px] text-chausu font-mono shrink-0">/api/v1/integrations/pos-event</span>
            </div>
            <p class="text-xs text-chausu leading-relaxed mb-3">
              週一、二蔬食日，同仁於餐檯感應員工 RFID 識別證。POS Webhook 自動帶入流水單號與防重入 Hash。
            </p>
            <div class="space-y-2 mb-3">
              <div class="flex items-center justify-between text-xs bg-shiraki-light px-2.5 py-1.5 rounded border border-shiraki-dark">
                <span class="text-chausu">感應證號：</span>
                <span class="font-mono font-semibold">{{ currentEmployee.card_uid }} ({{ currentEmployee.name }})</span>
              </div>
              <div class="flex items-center justify-between text-xs bg-shiraki-light px-2.5 py-1.5 rounded border border-shiraki-dark">
                <span class="text-chausu">入帳回饋：</span>
                <span :class="FEATURE_FLAGS.posEnabled ? 'text-wakatake font-semibold' : 'text-gray-500 font-semibold'">+1 點 (健康點數) ＆ +1 滴晨露</span>
              </div>
            </div>
            <button
              @click="triggerPosEvent"
              :disabled="!FEATURE_FLAGS.posEnabled || loadingPos"
              :class="[
                'w-full py-2 text-xs font-serif rounded-pill transition-all flex items-center justify-center gap-2',
                FEATURE_FLAGS.posEnabled
                  ? 'bg-wakatake hover:bg-wakatake-dark text-white shadow-sm'
                  : 'bg-gray-300 text-gray-500 cursor-not-allowed'
              ]"
            >
              <span>{{ FEATURE_FLAGS.posEnabled ? '💳' : '⏸️' }}</span>
              <span>
                {{
                  !FEATURE_FLAGS.posEnabled
                    ? '暫時停用中（員工餐廳 POS 模擬已關閉）'
                    : loadingPos
                      ? '感應訊號發送中...'
                      : '模擬同仁感應 RFID 刷卡 (POS Webhook)'
                }}
              </span>
            </button>
          </div>

          <!-- 3. HIS Cancer Screen & Checkup Batch ETL (Temporarily Disabled) -->
          <div
            :class="[
              'p-4 rounded-xl border shadow-zen transition-opacity',
              FEATURE_FLAGS.hisEnabled
                ? 'bg-white border-shiraki-dark'
                : 'bg-gray-50 border-dashed border-gray-300 opacity-65'
            ]"
            :aria-disabled="!FEATURE_FLAGS.hisEnabled"
          >
            <div class="flex items-center justify-between gap-2 mb-2">
              <span
                :class="[
                  'text-xs font-serif font-bold flex items-center gap-1.5 flex-wrap',
                  FEATURE_FLAGS.hisEnabled ? 'text-nadeshiko' : 'text-gray-500'
                ]"
              >
                <span>🩺</span>
                <span>3. 檢驗科 HIS 凌晨 02:00 ETL 排程</span>
                <span
                  v-if="!FEATURE_FLAGS.hisEnabled"
                  class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-sans font-semibold bg-gray-200 text-gray-600 border border-gray-300"
                >
                  暫時停用
                </span>
              </span>
              <span class="text-[10px] text-chausu font-mono shrink-0">/api/v1/integrations/his-sync</span>
            </div>
            <p class="text-xs text-chausu leading-relaxed mb-3">
              每日凌晨自動排程對接院內 HIS 副本庫，查核昨日四癌篩檢（子宮頸抹片、乳房攝影、大腸便潛血、口腔）與年度健檢完成名單。
            </p>
            <button
              @click="triggerHisSync"
              :disabled="!FEATURE_FLAGS.hisEnabled || loadingHis"
              :class="[
                'w-full py-2 text-xs font-serif rounded-pill transition-all flex items-center justify-center gap-2',
                FEATURE_FLAGS.hisEnabled
                  ? 'bg-nadeshiko hover:bg-nadeshiko-dark text-white shadow-sm'
                  : 'bg-gray-300 text-gray-500 cursor-not-allowed'
              ]"
            >
              <span>{{ FEATURE_FLAGS.hisEnabled ? '⚙️' : '⏸️' }}</span>
              <span>
                {{
                  !FEATURE_FLAGS.hisEnabled
                    ? '暫時停用中（檢驗科 HIS 模擬已關閉）'
                    : loadingHis
                      ? 'ETL 資料同步中...'
                      : '手動觸發 HIS 健檢與癌篩 ETL 同步 (+2 pt)'
                }}
              </span>
            </button>
          </div>

          <!-- 4. Live Edge Webhook Raw Logs -->
          <div class="bg-white p-4 rounded-xl border border-shiraki-dark shadow-zen">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-serif font-bold text-sumikuro flex items-center gap-1.5">
                <span>📜</span> 實體中台日誌流 (Edge Logs)
              </span>
              <button @click="fetchLogs" class="text-[11px] text-wakatake hover:underline">
                重新整理
              </button>
            </div>
            <div class="bg-gray-900 text-gray-200 font-mono text-[11px] p-3 rounded-lg max-h-48 overflow-y-auto space-y-2">
              <div v-if="logs.length === 0" class="text-gray-500 text-center py-4">
                尚無事件記錄
              </div>
              <div
                v-for="log in logs"
                :key="log.id"
                class="border-b border-gray-800 pb-1.5 last:border-0 last:pb-0"
              >
                <div class="flex items-center justify-between text-gray-400 text-[10px]">
                  <span>[{{ log.source }}]</span>
                  <span>{{ formatTime(log.created_at) }}</span>
                </div>
                <div class="text-emerald-400 mt-0.5">{{ log.message }}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
import jsQR from 'jsqr';
import { apiFetch } from '../utils/api.js';

const props = defineProps({
  isOpen: Boolean,
  currentEmployee: {
    type: Object,
    default: () => ({
      name: '陳小嵐',
      employee_no: 'E2108',
      card_uid: 'CARD-CSH-8821'
    })
  },
  activeGymSession: Object
});

const emit = defineEmits(['close', 'hardware-triggered']);

// 暫時停用旗標：保留既有結構，日後如需重新啟用 POS 或 HIS 模擬，將對應旗標改為 true 即可
const FEATURE_FLAGS = {
  posEnabled: false,
  hisEnabled: false
};

const loadingPos = ref(false);
const loadingGym = ref(false);
const loadingHis = ref(false);
const logs = ref([]);
const sportItems = ref([]);
const selectedSportId = ref('');

const gymQrStepOpen = ref(false);
const scannedQrCode = ref('');
const gymQrError = ref('');
const cameraActive = ref(false);
const cameraMessage = ref('');
const cameraPermissionBlocked = ref(false);
const videoEl = ref(null);
const photoInputEl = ref(null);
const nowTick = ref(Date.now());
let mediaStream = null;
let scanInterval = null;
let countdownTimer = null;
let scanCanvas = null;
let autoSettingsRedirectAttempted = false;

const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
const isIOS = /iPhone|iPad|iPod/i.test(ua);
const isAndroid = /Android/i.test(ua);
const isLineInAppBrowser = /Line\//i.test(ua);

const resolvedCardUid = computed(
  () => props.currentEmployee?.card_uid || props.currentEmployee?.employee_no || 'CARD-CSH-8821'
);

const requiredGymMins = computed(() => Number(props.activeGymSession?.min_duration_mins || 30));

const elapsedGymSeconds = computed(() => {
  if (!props.activeGymSession?.start_time) return 0;
  const startMs = Date.parse(props.activeGymSession.start_time);
  if (Number.isNaN(startMs)) return 0;
  return Math.max(0, Math.floor((nowTick.value - startMs) / 1000));
});

const remainingGymSeconds = computed(() => {
  if (!props.activeGymSession) return requiredGymMins.value * 60;
  return Math.max(0, requiredGymMins.value * 60 - elapsedGymSeconds.value);
});

const autoExitRemainingSeconds = computed(() => {
  if (!props.activeGymSession) return (requiredGymMins.value + 5) * 60;
  return Math.max(0, (requiredGymMins.value + 5) * 60 - elapsedGymSeconds.value);
});

const canGymExit = computed(() => Boolean(props.activeGymSession) && remainingGymSeconds.value <= 0);
let autoExitSyncTriggered = false;

function startCountdownTimer() {
  if (countdownTimer) return;
  nowTick.value = Date.now();
  countdownTimer = setInterval(async () => {
    nowTick.value = Date.now();
    if (props.activeGymSession && autoExitRemainingSeconds.value <= 0 && !autoExitSyncTriggered) {
      autoExitSyncTriggered = true;
      await Promise.all([fetchLogs(), fetchSports()]);
      emit('hardware-triggered', {
        code: 200,
        message: `運動已滿 ${requiredGymMins.value + 5} 分鐘，系統已自動完成刷退`
      });
    } else if (!props.activeGymSession) {
      autoExitSyncTriggered = false;
    }
  }, 1000);
}

function stopCountdownTimer() {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

function formatDuration(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

onMounted(() => {
  fetchLogs();
  fetchSports();
  if (props.isOpen) {
    startCountdownTimer();
    if (!props.activeGymSession) {
      openGymQrEntry({ autoStartCamera: true });
    }
  }
});

onUnmounted(() => {
  stopCamera();
  stopCountdownTimer();
});

watch(
  () => props.isOpen,
  async (val) => {
    if (val) {
      startCountdownTimer();
      await Promise.all([fetchLogs(), fetchSports()]);
      if (!props.activeGymSession) {
        await openGymQrEntry({ autoStartCamera: true });
      }
    } else {
      stopCamera();
      stopCountdownTimer();
    }
  }
);

async function fetchSports() {
  try {
    const res = await apiFetch('/api/v1/integrations/sports');
    const result = await res.json();
    if (result.code === 200) {
      sportItems.value = result.data || [];
      if (sportItems.value.length > 0 && !sportItems.value.some(s => s.id === selectedSportId.value)) {
        selectedSportId.value = sportItems.value[0].id;
      }
    }
  } catch (err) {
    console.error('Failed to fetch sport items:', err);
  }
}

async function fetchLogs() {
  try {
    const res = await apiFetch('/api/v1/integrations/logs');
    const result = await res.json();
    if (result.code === 200) {
      logs.value = result.data || [];
    }
  } catch (err) {
    console.error('Failed to fetch hardware logs:', err);
  }
}

async function triggerPosEvent() {
  if (!FEATURE_FLAGS.posEnabled) return;
  loadingPos.value = true;
  try {
    const res = await apiFetch('/api/v1/integrations/pos-event', {
      method: 'POST',
      body: JSON.stringify({
        terminal_id: 'POS-CANTEEN-02',
        receipt_no: `REC-${Date.now().toString().slice(-6)}`,
        card_uid: props.currentEmployee.card_uid,
        date: new Date().toISOString().slice(0, 10),
        meal_name: '週二和風彩蔬定食'
      })
    });
    const result = await res.json();
    await Promise.all([fetchLogs(), fetchSports()]);
    emit('hardware-triggered', result);
  } catch (err) {
    alert('POS Webhook 失敗: ' + err.message);
  } finally {
    loadingPos.value = false;
  }
}

async function openGymQrEntry(options = {}) {
  const autoStartCamera = options?.autoStartCamera !== false;
  gymQrError.value = '';
  cameraMessage.value = '';
  cameraPermissionBlocked.value = false;
  autoSettingsRedirectAttempted = false;
  scannedQrCode.value = '';
  gymQrStepOpen.value = true;
  if (autoStartCamera && !cameraActive.value) {
    await nextTick();
    await startCameraScan();
  }
}

async function confirmGymQrEntry() {
  if (!scannedQrCode.value) {
    gymQrError.value = '請先掃描或輸入門禁 QR Code 序號';
    return;
  }
  loadingGym.value = true;
  gymQrError.value = '';
  try {
    const res = await apiFetch('/api/v1/integrations/gym-access', {
      method: 'POST',
      body: JSON.stringify({
        action: 'ENTRY',
        card_uid: resolvedCardUid.value,
        entry_method: 'QR_SCAN',
        qr_code: scannedQrCode.value
      })
    });
    const result = await res.json();
    await Promise.all([fetchLogs(), fetchSports()]);
    if (result.code === 200) {
      cancelGymQrStep();
      emit('hardware-triggered', result);
    } else {
      gymQrError.value = result.message || 'QR Code 驗證失敗';
    }
  } catch (err) {
    gymQrError.value = '門禁掃碼進場失敗: ' + err.message;
  } finally {
    loadingGym.value = false;
  }
}

async function toggleCameraScan() {
  if (cameraActive.value) {
    stopCamera();
    return;
  }
  await startCameraScan();
}

function openDeviceCameraSettings() {
  if (isAndroid) {
    const pkg = isLineInAppBrowser
      ? 'jp.naver.line.android'
      : /Chrome/i.test(ua)
        ? 'com.android.chrome'
        : '';
    if (pkg) {
      window.location.href = `intent:#Intent;action=android.settings.APPLICATION_DETAILS_SETTINGS;scheme=package;S.package=${pkg};end`;
      setTimeout(() => {
        window.location.href = 'intent:#Intent;action=android.settings.SETTINGS;end';
      }, 600);
    } else {
      window.location.href = 'intent:#Intent;action=android.settings.SETTINGS;end';
    }
    return;
  }

  if (isIOS) {
    // iOS WebView/Safari restricts automatic OS settings deep links; attempt app-settings: and keep clear manual steps visible
    window.location.href = 'app-settings:';
  }
}

function openInExternalBrowser() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('openExternalBrowser', '1');
    window.location.href = url.toString();
  } catch {
    window.open(window.location.href, '_blank');
  }
}

function triggerPhotoQrCapture() {
  if (photoInputEl.value) {
    photoInputEl.value.value = '';
    photoInputEl.value.click();
  }
}

async function handlePhotoQrCapture(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;

  gymQrError.value = '';
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('無法讀取相片'));
      reader.readAsDataURL(file);
    });

    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('相片格式無法解析'));
      image.src = dataUrl;
    });

    const maxDim = 1200;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));

    if (!scanCanvas) {
      scanCanvas = document.createElement('canvas');
    }
    scanCanvas.width = w;
    scanCanvas.height = h;
    const ctx = scanCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    const decoded = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });

    if (decoded && decoded.data) {
      scannedQrCode.value = decoded.data.trim();
      await confirmGymQrEntry();
    } else {
      gymQrError.value = '相片中未辨識到清楚的 QR Code，請對準器材條碼再拍一次，或手動輸入序號。';
    }
  } catch (err) {
    gymQrError.value = `相片掃碼失敗：${err.message}`;
  }
}

async function startCameraScan() {
  if (cameraActive.value) return;
  cameraMessage.value = '';
  cameraPermissionBlocked.value = false;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    cameraPermissionBlocked.value = true;
    cameraMessage.value = '目前環境不支援即時網頁鏡頭，正在引導開啟設定，您也可直接點下方「拍照掃碼」。';
    if ((isAndroid || isIOS) && !autoSettingsRedirectAttempted) {
      autoSettingsRedirectAttempted = true;
      setTimeout(() => openDeviceCameraSettings(), 350);
    }
    return;
  }

  try {
    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } }
      });
    } catch (primaryErr) {
      if (primaryErr?.name === 'NotAllowedError' || primaryErr?.name === 'PermissionDeniedError') {
        throw primaryErr;
      }
      mediaStream = await navigator.mediaDevices.getUserMedia({ video: true });
    }
    cameraActive.value = true;
    await nextTick();
    if (videoEl.value) {
      videoEl.value.srcObject = mediaStream;
      await videoEl.value.play();
    }

    if ('BarcodeDetector' in window) {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      scanInterval = setInterval(async () => {
        if (!videoEl.value || videoEl.value.readyState < 2) return;
        try {
          const codes = await detector.detect(videoEl.value);
          if (codes.length > 0 && codes[0].rawValue) {
            scannedQrCode.value = codes[0].rawValue.trim();
            stopCamera();
            await confirmGymQrEntry();
          }
        } catch {
          // Ignore transient frame detection errors
        }
      }, 300);
    } else {
      // Universal canvas + jsQR fallback (supports iOS Safari & LINE in-app browser)
      if (!scanCanvas) {
        scanCanvas = document.createElement('canvas');
      }
      const ctx = scanCanvas.getContext('2d', { willReadFrequently: true });
      scanInterval = setInterval(async () => {
        if (!videoEl.value || videoEl.value.readyState < 2 || !ctx) return;
        const w = videoEl.value.videoWidth;
        const h = videoEl.value.videoHeight;
        if (!w || !h) return;
        scanCanvas.width = w;
        scanCanvas.height = h;
        ctx.drawImage(videoEl.value, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const decoded = jsQR(imageData.data, w, h, { inversionAttempts: 'dontInvert' });
        if (decoded && decoded.data) {
          scannedQrCode.value = decoded.data.trim();
          stopCamera();
          await confirmGymQrEntry();
        }
      }, 250);
    }
  } catch {
    stopCamera();
    cameraPermissionBlocked.value = true;
    cameraMessage.value = '無法開啟相機鏡頭（無攝影機或權限未開啟），已嘗試導向系統權限設定；您也可點擊下方「前往設定」或直接「拍照掃碼」。';
    if ((isAndroid || isIOS) && !autoSettingsRedirectAttempted) {
      autoSettingsRedirectAttempted = true;
      setTimeout(() => openDeviceCameraSettings(), 350);
    }
  }
}

function stopCamera() {
  if (scanInterval) {
    clearInterval(scanInterval);
    scanInterval = null;
  }
  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
  }
  cameraActive.value = false;
}

function cancelGymQrStep() {
  stopCamera();
  gymQrStepOpen.value = false;
  gymQrError.value = '';
  cameraMessage.value = '';
}

async function triggerGymExit() {
  if (!canGymExit.value) {
    alert(`運動時間尚未滿 ${requiredGymMins.value} 分鐘（尚餘 ${formatDuration(remainingGymSeconds.value)}），滿 ${requiredGymMins.value} 分鐘後才能刷退。`);
    return;
  }
  loadingGym.value = true;
  try {
    const res = await apiFetch('/api/v1/integrations/gym-access', {
      method: 'POST',
      body: JSON.stringify({
        action: 'EXIT',
        card_uid: resolvedCardUid.value
      })
    });
    const result = await res.json();
    await Promise.all([fetchLogs(), fetchSports()]);
    if (result.code === 200) {
      emit('hardware-triggered', result);
    } else {
      alert(result.message || '尚未達到刷退門檻');
    }
  } catch (err) {
    alert('門禁刷退感應失敗: ' + err.message);
  } finally {
    loadingGym.value = false;
  }
}

async function triggerHisSync() {
  if (!FEATURE_FLAGS.hisEnabled) return;
  loadingHis.value = true;
  try {
    const res = await apiFetch('/api/v1/integrations/his-sync', {
      method: 'POST',
      body: JSON.stringify({
        batch_date: new Date().toISOString().slice(0, 10),
        sync_type: 'ALL'
      })
    });
    const result = await res.json();
    await Promise.all([fetchLogs(), fetchSports()]);
    emit('hardware-triggered', result);
  } catch (err) {
    alert('HIS ETL 失敗: ' + err.message);
  } finally {
    loadingHis.value = false;
  }
}

function formatTime(isoStr) {
  if (!isoStr) return '';
  return new Date(isoStr).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' });
}

function close() {
  stopCamera();
  emit('close');
}
</script>

<style scoped>
.drawer-slide-enter-active,
.drawer-slide-leave-active {
  transition: opacity 0.3s ease, transform 0.3s ease;
}
.drawer-slide-enter-from,
.drawer-slide-leave-to {
  opacity: 0;
  transform: translateX(100%);
}
.scan-laser {
  position: absolute;
  left: 6px;
  right: 6px;
  height: 2px;
  background: linear-gradient(90deg, transparent, #2563eb, transparent);
  box-shadow: 0 0 8px rgba(37, 99, 235, 0.8);
  animation: qr-scan-sweep 2s ease-in-out infinite;
  pointer-events: none;
}
@keyframes qr-scan-sweep {
  0%,
  100% {
    top: 10%;
  }
  50% {
    top: 88%;
  }
}
</style>

