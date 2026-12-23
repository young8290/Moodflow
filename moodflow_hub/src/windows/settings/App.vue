<script setup lang="ts">
// 设置中心（07 FR-SET-01～10，16 D-08）：左侧分类、右侧内容，分类顺序按 FR-SET-01：
// 输入法（FR-SET-02，ADR 0016）、插件（FR-SET-12）、常规、感知、关怀、提醒、日程与待办、温柔改写、AI 服务、隐私与关于。
// 每个分类修改即保存、底部短暂提示“已保存”，标题旁有“恢复默认”。地址栏的 #about 直接打开“隐私与关于”。
import { nextTick, onMounted, onUnmounted, ref, type Component } from 'vue'
import { t, type CopyKey } from '@/i18n'
import AboutSection from './AboutSection.vue'
import AgendaSection from './AgendaSection.vue'
import AiSection from './AiSection.vue'
import CareSection from './CareSection.vue'
import GeneralSection from './GeneralSection.vue'
import ImeSection from './ImeSection.vue'
import PluginsSection from './PluginsSection.vue'
import RestSection from './RestSection.vue'
import RewriteSection from './RewriteSection.vue'
import SenseSection from './SenseSection.vue'
import { onSettingsNav, takeSettingsPage, type SettingsPage } from '../shared/bus'
import './settings.css'

type SectionId =
  'ime' | 'plugins' | 'general' | 'sense' | 'care' | 'rest' | 'agenda' | 'rewrite' | 'ai' | 'privacy_about'

const SECTIONS: { id: SectionId; title: CopyKey; component: Component }[] = [
  { id: 'ime', title: 'settings.ime', component: ImeSection },
  { id: 'plugins', title: 'settings.plugins_nav', component: PluginsSection },
  { id: 'general', title: 'settings.general_nav', component: GeneralSection },
  { id: 'sense', title: 'settings.sense_nav', component: SenseSection },
  { id: 'care', title: 'settings.care_nav', component: CareSection },
  { id: 'rest', title: 'settings.rest_nav', component: RestSection },
  { id: 'agenda', title: 'settings.agenda_nav', component: AgendaSection },
  { id: 'rewrite', title: 'settings.rewrite_nav', component: RewriteSection },
  { id: 'ai', title: 'settings.ai_service', component: AiSection },
  { id: 'privacy_about', title: 'settings.privacy_about', component: AboutSection },
]

// 从托盘或桌宠打开设置时，默认先看“输入法”。
const current = ref<SectionId>(location.hash === '#about' ? 'privacy_about' : 'ime')
const page = ref<HTMLElement | null>(null)
let unlisten: (() => void) | undefined
let disposed = false

async function select(target: SectionId | SettingsPage): Promise<void> {
  current.value = target === 'pets' ? 'general' : target
  await nextTick()
  if (target === 'pets') page.value?.querySelector('[data-group="pet"]')?.scrollIntoView?.()
  else if (page.value) page.value.scrollTop = 0
}

onMounted(async () => {
  try {
    const initial = takeSettingsPage()
    if (initial) void select(initial)
    const off = await onSettingsNav(select)
    if (disposed) off()
    else {
      unlisten = off
      const pending = takeSettingsPage()
      if (pending) void select(pending)
    }
  } catch (e) {
    console.warn('订阅设置导航失败', e)
  }
})
onUnmounted(() => {
  disposed = true
  unlisten?.()
})
</script>

<template>
  <div class="layout">
    <nav class="nav" :aria-label="t('window.settings')">
      <button
        v-for="s in SECTIONS"
        :key="s.id"
        class="nav-item"
        :class="{ active: current === s.id }"
        :aria-current="current === s.id ? 'page' : undefined"
        @click="select(s.id)"
      >
        {{ t(s.title) }}
      </button>
    </nav>
    <main ref="page" class="page">
      <component :is="SECTIONS.find((s) => s.id === current)!.component" />
    </main>
  </div>
</template>

<style scoped>
.layout {
  display: flex;
  height: 100%;
  background: var(--mf-surface);
}

.nav {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 2px;
  width: clamp(150px, 23%, 184px);
  padding: var(--mf-sp-6) var(--mf-sp-3) var(--mf-sp-4);
  overflow: auto;
  background: color-mix(in srgb, var(--mf-surface-2) 60%, var(--mf-surface));
}

.nav-item {
  min-height: 38px;
  padding: var(--mf-sp-1) var(--mf-sp-3);
  border-color: transparent;
  background: transparent;
  color: var(--mf-text-2);
  text-align: left;
}

.nav-item:hover {
  background: var(--mf-surface-2);
  color: var(--mf-text-1);
}

.nav-item.active {
  background: color-mix(in srgb, var(--mf-primary) 18%, var(--mf-surface));
  color: var(--mf-text-1);
  font-weight: 600;
}

.page {
  flex: 1;
  min-width: 0;
  padding: var(--mf-sp-6) clamp(24px, 4.5vw, 48px);
  overflow: auto;
}

.page > :deep(section) {
  max-width: 640px;
  margin-inline: auto;
}

@media (forced-colors: active) {
  .nav-item.active {
    border-color: Highlight;
  }
}
</style>
