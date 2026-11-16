<template>
  <div
    v-if="isOpen"
    class="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
    @click.self="$emit('close')"
  >
    <div class="relative bg-washi rounded-3xl max-w-md w-full p-6 border border-shiraki-dark shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto">
      <button
        type="button"
        @click="$emit('close')"
        class="absolute top-4 right-4 text-chausu hover:text-sumikuro text-sm"
      >
        ✕
      </button>

      <!-- Header -->
      <div class="text-center space-y-1.5">
        <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-kohaku/15 border border-kohaku/30 text-kohaku-dark text-[11px] font-serif font-semibold">
          <span>✨</span> Lv.5 圓滿達成・夥伴解鎖
        </div>
        <h2 class="font-serif text-lg font-bold text-sumikuro">
          重新選擇您的成長夥伴
        </h2>
        <p class="text-xs text-chausu font-serif leading-relaxed">
          您已達成 Lv.5 圓滿境界！切換新夥伴後將恢復至 <strong class="text-sumikuro">Lv.1</strong> 重新開始餵養（保留既有健康點數與剩餘露水）。
        </p>
      </div>

      <!-- 4 Companion Cards -->
      <div class="grid grid-cols-2 gap-3">
        <button
          v-for="option in companionOptions"
          :key="option.key"
          type="button"
          @click="selectedKey = option.key"
          class="relative p-3.5 rounded-2xl border text-left transition-all flex flex-col items-center gap-2"
          :class="
            selectedKey === option.key
              ? 'bg-white border-2 border-wakatake shadow-md ring-2 ring-wakatake/15'
              : 'bg-white/80 hover:bg-white border-shiraki-dark'
          "
        >
          <span
            v-if="selectedKey === option.key"
            class="absolute top-2 right-2 w-5 h-5 rounded-full bg-wakatake text-white text-[11px] flex items-center justify-center font-bold"
          >
            ✓
          </span>

          <!-- Cute Mini SVG Preview -->
          <div class="w-16 h-16 flex items-center justify-center">
            <!-- BAMBOO -->
            <svg v-if="option.key === 'BAMBOO'" viewBox="0 0 80 80" class="w-14 h-14">
              <ellipse cx="40" cy="68" rx="22" ry="5" fill="#3E4145" />
              <line x1="37" y1="66" x2="38" y2="20" stroke="#4A7C59" stroke-width="4.5" stroke-linecap="round" />
              <line x1="45" y1="66" x2="44" y2="28" stroke="#619B73" stroke-width="3.5" stroke-linecap="round" />
              <path d="M38 35 C28 30 22 33 20 38 C28 39 34 38 38 35 Z" fill="#619B73" />
              <path d="M44 42 C54 37 60 40 62 45 C54 46 48 45 44 42 Z" fill="#7FB993" />
              <path d="M38 22 C33 14 38 9 43 16 C40 19 39 21 38 22 Z" fill="#8EC8A2" />
            </svg>

            <!-- CHICK -->
            <svg v-else-if="option.key === 'CHICK'" viewBox="0 0 80 80" class="w-14 h-14">
              <ellipse cx="40" cy="68" rx="20" ry="5" fill="#E6DCCB" />
              <circle cx="40" cy="44" r="18" fill="#FDE047" stroke="#EAB308" stroke-width="1.5" />
              <circle cx="40" cy="27" r="13" fill="#FEF08A" stroke="#EAB308" stroke-width="1.5" />
              <path d="M37 15 Q40 8 43 15" fill="none" stroke="#EAB308" stroke-width="2" stroke-linecap="round" />
              <circle cx="35" cy="25" r="2" fill="#2B2D2F" />
              <circle cx="45" cy="25" r="2" fill="#2B2D2F" />
              <polygon points="38,28 42,28 40,32" fill="#F97316" />
              <ellipse cx="29" cy="44" rx="5" ry="7" fill="#FACC15" transform="rotate(-15 29 44)" />
              <ellipse cx="51" cy="44" rx="5" ry="7" fill="#FACC15" transform="rotate(15 51 44)" />
            </svg>

            <!-- PUPPY -->
            <svg v-else-if="option.key === 'PUPPY'" viewBox="0 0 80 80" class="w-14 h-14">
              <ellipse cx="40" cy="68" rx="22" ry="5" fill="#E6DCCB" />
              <ellipse cx="40" cy="52" rx="14" ry="13" fill="#E6A15C" stroke="#B46927" stroke-width="1.5" />
              <circle cx="40" cy="31" r="14" fill="#EDA964" stroke="#B46927" stroke-width="1.5" />
              <polygon points="27,23 23,11 34,19" fill="#D98A3C" stroke="#B46927" stroke-width="1.2" />
              <polygon points="53,23 57,11 46,19" fill="#D98A3C" stroke="#B46927" stroke-width="1.2" />
              <ellipse cx="40" cy="35" rx="9" ry="7" fill="#FFF7ED" />
              <circle cx="34" cy="29" r="2" fill="#2B2D2F" />
              <circle cx="46" cy="29" r="2" fill="#2B2D2F" />
              <ellipse cx="40" cy="33" rx="2.5" ry="2" fill="#2B2D2F" />
              <path d="M31 44 Q40 48 49 44" fill="none" stroke="#4A7C59" stroke-width="3" stroke-linecap="round" />
            </svg>

            <!-- KITTEN -->
            <svg v-else viewBox="0 0 80 80" class="w-14 h-14">
              <ellipse cx="40" cy="68" rx="22" ry="5" fill="#E6DCCB" />
              <ellipse cx="40" cy="52" rx="13" ry="13" fill="#FFF8EE" stroke="#C8A98A" stroke-width="1.5" />
              <circle cx="40" cy="31" r="13.5" fill="#FFF8EE" stroke="#C8A98A" stroke-width="1.5" />
              <polygon points="28,23 25,11 35,19" fill="#F3D2B3" stroke="#C8A98A" stroke-width="1.2" />
              <polygon points="52,23 55,11 45,19" fill="#E79C65" stroke="#C8A98A" stroke-width="1.2" />
              <circle cx="35" cy="30" r="2" fill="#2B2D2F" />
              <circle cx="45" cy="30" r="2" fill="#2B2D2F" />
              <polygon points="38.5,33 41.5,33 40,35" fill="#F48FB1" />
              <line x1="25" y1="32" x2="31" y2="33" stroke="#9C846E" stroke-width="1" />
              <line x1="49" y1="33" x2="55" y2="32" stroke="#9C846E" stroke-width="1" />
              <circle cx="40" cy="43" r="2.5" fill="#F59E0B" />
            </svg>
          </div>

          <div class="text-center">
            <div class="font-serif font-bold text-sm text-sumikuro">
              {{ option.icon }} {{ option.label }}
            </div>
            <div class="text-[10px] text-wakatake font-serif mt-0.5">
              {{ option.stages }}
            </div>
            <p class="text-[10px] text-chausu font-serif mt-1 leading-snug">
              {{ option.desc }}
            </p>
          </div>
        </button>
      </div>

      <!-- Error -->
      <div v-if="errorMsg" class="p-2.5 rounded-xl bg-nadeshiko/10 border border-nadeshiko/30 text-nadeshiko text-xs font-serif text-center">
        {{ errorMsg }}
      </div>

      <!-- Confirm Button -->
      <div class="flex gap-2">
        <button
          type="button"
          @click="$emit('close')"
          class="px-4 h-11 rounded-pill bg-shiraki hover:bg-shiraki-dark text-sumikuro font-serif text-xs border border-shiraki-dark transition-all"
        >
          稍後再選
        </button>
        <button
          type="button"
          @click="confirmSelection"
          :disabled="isSubmitting"
          class="flex-1 h-11 rounded-pill bg-wakatake hover:bg-wakatake-dark disabled:opacity-50 text-white font-serif text-sm tracking-wider shadow-sm transition-all"
        >
          {{ isSubmitting ? '正在切換夥伴...' : `切換為「${selectedOption?.label}」` }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { apiFetch } from '../utils/api.js';

const props = defineProps({
  isOpen: Boolean,
  currentCompanion: {
    type: String,
    default: 'BAMBOO'
  }
});

const emit = defineEmits(['selected', 'close']);

const companionOptions = [
  {
    key: 'BAMBOO',
    icon: '🎋',
    label: '竹子',
    stages: '嫩芽 ➔ 結實金樹',
    desc: '沉靜堅韌的經典若竹，隨日常點滴節節高升。'
  },
  {
    key: 'CHICK',
    icon: '🐥',
    label: '小雞',
    stages: '破殼 ➔ 福氣鳳雛',
    desc: '元氣滿滿的小雞夥伴，陪您迎接每個晨光班別。'
  },
  {
    key: 'PUPPY',
    icon: '🐶',
    label: '小狗',
    stages: '奶狗 ➔ 金徽福犬',
    desc: '忠實溫暖的柴犬夥伴，靜靜守護您的健康日常。'
  },
  {
    key: 'KITTEN',
    icon: '🐱',
    label: '小貓',
    stages: '奶貓 ➔ 招福金貓',
    desc: '從容療癒的花貓夥伴，陪您在忙碌後喘口氣。'
  }
];

const selectedKey = ref('BAMBOO');
const isSubmitting = ref(false);
const errorMsg = ref('');

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      selectedKey.value = props.currentCompanion || 'BAMBOO';
      errorMsg.value = '';
    }
  }
);

const selectedOption = computed(() =>
  companionOptions.find(o => o.key === selectedKey.value) || companionOptions[0]
);

async function confirmSelection() {
  errorMsg.value = '';
  isSubmitting.value = true;
  try {
    const res = await apiFetch('/api/v1/tree/companion', {
      method: 'POST',
      body: JSON.stringify({ companion_type: selectedKey.value })
    });
    const result = await res.json();
    if (result.code === 200) {
      emit('selected', result.data);
    } else {
      errorMsg.value = result.message || '設定失敗，請稍後再試';
    }
  } catch (err) {
    errorMsg.value = '連線失敗，請稍後再試';
  } finally {
    isSubmitting.value = false;
  }
}
</script>

