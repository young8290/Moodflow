<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { commands, unwrap, type ImeScheme } from '@/api'
import { errorText, t } from '@/i18n'

const schemes = ref<ImeScheme[]>([])
const active = ref('')
const busy = ref(false)
const error = ref('')
const activeIsListed = computed(() => schemes.value.some((scheme) => scheme.id === active.value))

async function load(): Promise<void> {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const [listed, current] = await Promise.all([
      unwrap(commands.imeSchemes()),
      unwrap(commands.imeActiveScheme()),
    ])
    schemes.value = listed
    active.value = current.id
  } catch (e) {
    error.value = errorText(e)
  } finally {
    busy.value = false
  }
}

async function switchScheme(event: Event): Promise<void> {
  if (busy.value) return
  const select = event.currentTarget as HTMLSelectElement
  const requested = select.value
  busy.value = true
  error.value = ''
  try {
    await unwrap(commands.imeSwitchScheme(requested))
    active.value = (await unwrap(commands.imeActiveScheme())).id
  } catch (e) {
    error.value = errorText(e)
  } finally {
    select.value = active.value
    busy.value = false
  }
}

onMounted(() => {
  void load()
  window.addEventListener('focus', load)
})
onUnmounted(() => window.removeEventListener('focus', load))
</script>

<template>
  <div class="scheme">
    <label for="ime-active-scheme">{{ t('ime.scheme') }}</label>
    <select
      id="ime-active-scheme"
      :value="active"
      :disabled="busy || schemes.length === 0"
      @change="switchScheme"
    >
      <option v-if="!activeIsListed" :value="active" disabled>{{ active || t('ime.scheme_empty') }}</option>
      <option v-for="scheme in schemes" :key="scheme.id" :value="scheme.id">{{ scheme.name }}</option>
    </select>
    <button v-if="error" type="button" :disabled="busy" @click="load">{{ t('common.retry') }}</button>
  </div>
  <p v-if="error" class="s-error" role="alert">{{ error }}</p>
</template>

<style scoped>
.scheme {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--mf-sp-2);
  padding: var(--mf-sp-3) var(--mf-sp-4);
  border: 1px solid color-mix(in srgb, var(--mf-primary) 35%, var(--mf-border));
  border-radius: var(--mf-radius-card);
  background: color-mix(in srgb, var(--mf-primary) 7%, var(--mf-surface));
}

.scheme label {
  font-weight: 600;
}

.scheme select {
  min-height: 36px;
  min-width: min(100%, 176px);
  max-width: 100%;
  padding-inline: var(--mf-sp-2);
  border: 1px solid var(--mf-border);
  border-radius: var(--mf-radius-sm);
  background: var(--mf-surface);
  color: var(--mf-text-1);
  font: inherit;
}
</style>
