<script setup lang="ts">
// 换装（07 FR-WGT-08）：八件装扮，已解锁的可以点着穿上，同一时间只穿一件。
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
    <div class="panel-head">
      <p class="title">{{ t('collection.title') }}</p>
      <button
        class="close"
        type="button"
        :aria-label="t('collection.done')"
        @click.stop="emit('close')"
      ></button>
    </div>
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
          <SpriteOutfit :item="i.id" :size="34" preview />
          <span class="item-name">{{ name(i.id) }}</span>
          <span v-if="i.equipped" class="item-state">{{ t('collection.equipped') }}</span>
        </button>
      </li>
    </ul>
    <p v-if="view.enabled" class="hint">{{ t('collection.how') }}</p>
    <p v-if="!builtin" class="hint">{{ t('collection.builtin_only') }}</p>
    <div class="actions">
      <button v-if="view.equipped && builtin" type="button" @click.stop="emit('equip', null)">
        {{ t('collection.none') }}
      </button>
      <button type="button" @click.stop="emit('manage')">{{ t('collection.manage') }}</button>
    </div>
  </div>
</template>

<style scoped>
.outfit-panel {
  display: flex;
  flex-direction: column;
  gap: var(--mf-sp-2);
  padding: var(--mf-sp-1) 0 0;
  outline: none;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.title,
.points,
.hint {
  margin: 0;
}

.title {
  font-size: var(--mf-fs-lg);
  font-weight: 600;
  line-height: var(--mf-lh-lg);
}

.close {
  padding: 0;
  border-color: transparent;
  background: transparent;
  color: var(--mf-text-2);
  font-size: var(--mf-fs-xl);
}

.close::before {
  content: '×';
}

.close:hover,
.actions button:hover {
  background: var(--mf-surface-2);
}

.points,
.hint {
  color: var(--mf-text-2);
  font-size: var(--mf-fs-xs);
}

.points {
  padding: var(--mf-sp-2) var(--mf-sp-3);
  border-radius: var(--mf-radius-sm);
  background: var(--mf-surface-2);
}

.items {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--mf-sp-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.item {
  display: grid;
  grid-template-rows: 34px auto;
  align-content: start;
  place-items: center;
  width: 100%;
  min-width: 0;
  min-height: 65px;
  padding: var(--mf-sp-1);
  border-color: transparent;
  border-radius: var(--mf-radius-card);
  background: var(--mf-surface-2);
  font-size: var(--mf-fs-xs);
  line-height: var(--mf-lh-xs);
  transition:
    background var(--mf-dur-micro) var(--mf-ease),
    transform var(--mf-dur-micro) var(--mf-ease);
}

.item:hover:not([disabled]) {
  background: color-mix(in srgb, var(--mf-primary) 12%, var(--mf-surface-2));
  transform: translateY(-1px);
}

.item[disabled] {
  opacity: 1;
  color: var(--mf-text-2);
}

.item[disabled] .outfit {
  opacity: 0.45;
  filter: grayscale(0.65);
}

.item[aria-pressed='true'] {
  border-color: var(--mf-primary);
  background: color-mix(in srgb, var(--mf-primary) 16%, var(--mf-surface));
  box-shadow: inset 0 0 0 1px var(--mf-primary);
}

.item-name {
  overflow-wrap: anywhere;
}

.item-state {
  color: var(--mf-link);
  font-size: var(--mf-fs-xs);
}

.actions {
  display: flex;
  gap: var(--mf-sp-2);
  justify-content: flex-end;
}

.actions button {
  padding: 0 var(--mf-sp-2);
  border-color: transparent;
  background: transparent;
  font-size: var(--mf-fs-sm);
}

@media (forced-colors: active) {
  .item[aria-pressed='true'] {
    border-color: Highlight;
  }
}
</style>
