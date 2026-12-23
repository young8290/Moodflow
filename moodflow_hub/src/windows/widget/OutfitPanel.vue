<script setup lang="ts">
// 换装（07 FR-WGT-08）：八件装扮，已解锁的可以点着穿上，同一时间只穿一件，“不穿”脱下。
// 上面写晴天值和下一件还差几点；不说“连续”“断签”，不催（DS-COPY-10）。Esc 关闭。
import { computed, onMounted, ref } from 'vue'
import type { CollectionView } from '@/api'
import SpriteOutfit from '@/components/SpriteOutfit.vue'
import { t, type CopyKey } from '@/i18n'

const props = defineProps<{ view: CollectionView; builtin: boolean }>()
const emit = defineEmits<{ equip: [item: string | null]; close: []; manage: [] }>()
const root = ref<HTMLElement | null>(null)

const name = (id: string) => t(`collection.item_${id}` as CopyKey)
const progress = computed(() => {
  const next = props.view.next_item
    ? t('collection.next', { need: props.view.next_need, item: name(props.view.next_item) })
    : t('collection.all_unlocked')
  return `${t('collection.points', { points: props.view.points })} · ${next}`
})

onMounted(() => root.value?.focus({ preventScroll: true }))
</script>

<template>
  <div
    ref="root"
    class="outfit-panel"
    role="dialog"
    tabindex="-1"
    :aria-label="t('collection.title')"
    @pointerdown.stop
    @keydown.esc.stop="emit('close')"
  >
    <p class="title">{{ t('collection.title') }}</p>
    <p v-if="view.enabled" class="points">{{ progress }}</p>
    <p v-else class="hint">{{ t('collection.disabled') }}</p>
    <ul v-if="view.enabled" class="items">
      <li v-for="i in view.items" :key="i.id">
        <button
          class="item"
          :disabled="!i.unlocked || !builtin"
          :aria-pressed="i.equipped"
          :aria-label="i.unlocked ? name(i.id) : t('collection.locked', { item: name(i.id) })"
          :title="i.unlocked ? name(i.id) : t('collection.locked', { item: name(i.id) })"
          @click.stop="emit('equip', i.equipped ? null : i.id)"
        >
          <SpriteOutfit :item="i.id" :size="28" />
          <span>{{ name(i.id) }}</span>
        </button>
      </li>
    </ul>
    <p v-if="view.enabled" class="hint">{{ t('collection.how') }}</p>
    <p v-if="!builtin" class="hint">{{ t('collection.builtin_only') }}</p>
    <div class="actions">
      <button v-if="view.equipped && builtin" class="compact" @click.stop="emit('equip', null)">
        {{ t('collection.none') }}
      </button>
      <button class="compact" @click.stop="emit('manage')">{{ t('collection.manage') }}</button>
      <button class="compact" @click.stop="emit('close')">{{ t('collection.done') }}</button>
    </div>
  </div>
</template>

<style scoped>
.outfit-panel {
  display: flex;
  flex-direction: column;
  gap: var(--mf-sp-2);
  padding: var(--mf-sp-1);
  outline: none;
}

.title,
.points,
.hint {
  margin: 0;
}

.title {
  font-weight: 600;
}

.points,
.hint {
  color: var(--mf-text-2);
  font-size: var(--mf-fs-xs);
}

.items {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: var(--mf-sp-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.item {
  display: grid;
  place-items: center;
  width: 100%;
  min-height: 46px;
  padding: 3px 1px;
  font-size: var(--mf-fs-xs);
}

.item[disabled] {
  opacity: 0.62;
}

.item[aria-pressed='true'] {
  outline: 2px solid var(--mf-focus);
}

.actions {
  display: flex;
  gap: var(--mf-sp-2);
  justify-content: flex-end;
}
</style>
