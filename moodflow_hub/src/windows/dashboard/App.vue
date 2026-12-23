<script setup lang="ts">
// 情绪看板（07 FR-DSH-01～06，16 D-07）：左侧导航六页，右侧内容，布局与设置中心一致。
// 看板不展示用户在别的程序里打的字（FR-DSH-01，库里本来也没有）；日记与对话是用户在 Moodflow 里写的，按 FR-DIA-03 查看。
// 别的窗口要看板打开某一页（底栏、卡片层、一句话区）时经 shared/bus.ts 传 `{ page, edit?, letter? }`；
// 地址栏 #weekly 等也能直接打开对应页。
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref, type Component } from 'vue'
import type { UnlistenFn } from '@tauri-apps/api/event'
import { commands, unwrap } from '@/api'
import { errorText, t, type CopyKey } from '@/i18n'
import CalendarPage from './CalendarPage.vue'
import ChatDiaryPage from './ChatDiaryPage.vue'
import MailboxPage from './MailboxPage.vue'
import PracticePage from './PracticePage.vue'
import LibraryPage from './LibraryPage.vue'
import TranslationPage from './TranslationPage.vue'
import VaultPage from './VaultPage.vue'
import ClipboardPage from './ClipboardPage.vue'
import CapturePage from './CapturePage.vue'
import SchedulePage from './SchedulePage.vue'
import TodayPage from './TodayPage.vue'
import WeeklyPage from './WeeklyPage.vue'
import {
  onDashboardNav,
  openSettings,
  takeDashboardNav,
  type DashboardNav,
  type DashboardPage,
} from '../shared/bus'
import './dashboard.css'

const WorkspacePage = defineAsyncComponent(() => import('./WorkspacePage.vue'))
const SyncPage = defineAsyncComponent(() => import('./SyncPage.vue'))
const AiToolsPage = defineAsyncComponent(() => import('./AiToolsPage.vue'))

const PAGES: { id: DashboardPage; title: CopyKey; component: Component }[] = [
  { id: 'today', title: 'dashboard.nav.today', component: TodayPage },
  { id: 'calendar', title: 'dashboard.nav.calendar', component: CalendarPage },
  { id: 'weekly', title: 'dashboard.nav.weekly', component: WeeklyPage },
  { id: 'schedule', title: 'dashboard.nav.schedule', component: SchedulePage },
  { id: 'mailbox', title: 'dashboard.nav.mailbox', component: MailboxPage },
  { id: 'chat_diary', title: 'dashboard.nav.chat_diary', component: ChatDiaryPage },
  { id: 'practice', title: 'dashboard.nav.practice', component: PracticePage },
  { id: 'library', title: 'library.title', component: LibraryPage },
  { id: 'translation', title: 'translate.title', component: TranslationPage },
  { id: 'vault', title: 'vault.title', component: VaultPage },
  { id: 'clipboard', title: 'clipboard.title', component: ClipboardPage },
  { id: 'capture', title: 'capture.title', component: CapturePage },
  { id: 'workspace', title: 'workspace.title', component: WorkspacePage },
  { id: 'sync', title: 'sync.title', component: SyncPage },
  { id: 'ai_tools', title: 'ai_tools.title', component: AiToolsPage },
]

const fromHash = PAGES.find((p) => `#${p.id}` === location.hash)?.id
const initial = takeDashboardNav()
const current = ref<DashboardPage>(initial?.page ?? fromHash ?? 'today')
const settingsError = ref<string | null>(null)
const activePage = ref<{ canLeave?: () => Promise<boolean> } | null>(null)
/** 跳页时带来的定位（打开哪条日程的编辑框、哪封信）；只给对应的页 */
const nav = ref<DashboardNav | null>(initial)
let unlisten: UnlistenFn | null = null

const page = () => PAGES.find((p) => p.id === current.value)!

function pageProps(): Record<string, unknown> {
  const n = nav.value
  if (!n || n.page !== current.value) return {}
  if (n.page === 'schedule' && n.edit) return { edit: n.edit }
  if (n.page === 'mailbox' && n.letter) return { letter: n.letter }
  return {}
}

async function go(id: DashboardPage): Promise<void> {
  if (activePage.value?.canLeave && !(await activePage.value.canLeave())) return
  current.value = id
  nav.value = null
}

async function launchSettings(open: () => Promise<unknown>): Promise<void> {
  settingsError.value = null
  try {
    await open()
  } catch (e) {
    settingsError.value = errorText(e)
  }
}

const openMoodflowSettings = () => launchSettings(() => openSettings('general'))
const openImeSettings = () => launchSettings(() => unwrap(commands.openImeSettings()))

onMounted(async () => {
  try {
    unlisten = await onDashboardNav(async (n) => {
      if (activePage.value?.canLeave && !(await activePage.value.canLeave())) return
      current.value = n.page
      nav.value = n
    })
  } catch (e) {
    console.warn('订阅看板跳页失败', e)
  }
})

onBeforeUnmount(() => unlisten?.())
</script>

<template>
  <div class="layout">
    <aside class="sidebar">
      <nav class="nav" :aria-label="t('window.dashboard')">
        <button
          v-for="p in PAGES"
          :key="p.id"
          class="nav-item"
          :class="{ active: current === p.id }"
          :aria-current="current === p.id ? 'page' : undefined"
          @click="go(p.id)"
        >
          {{ t(p.title) }}
        </button>
      </nav>
      <div class="settings-links">
        <button class="nav-item" type="button" @click="openMoodflowSettings">
          {{ t('window.settings') }}
        </button>
        <button class="nav-item" type="button" @click="openImeSettings">
          {{ t('dashboard.settings.ime') }}
        </button>
      </div>
    </aside>
    <main class="page">
      <p v-if="settingsError" class="d-error" role="alert">{{ settingsError }}</p>
      <component :is="page().component" :key="current" ref="activePage" v-bind="pageProps()" />
    </main>
  </div>
</template>

<style scoped>
.layout {
  display: flex;
  height: 100%;
}

.sidebar {
  display: flex;
  flex: none;
  flex-direction: column;
  width: 180px;
  padding: var(--mf-sp-4) var(--mf-sp-3);
  border-right: 1px solid var(--mf-border);
  background: var(--mf-surface-2);
}

.nav,
.settings-links {
  display: flex;
  flex-direction: column;
  gap: var(--mf-sp-1);
}

.nav {
  flex: 1;
  overflow-y: auto;
}

.settings-links {
  margin-top: var(--mf-sp-2);
  padding-top: var(--mf-sp-2);
  border-top: 1px solid var(--mf-border);
}

.nav-item {
  justify-content: flex-start;
  padding: var(--mf-sp-2) var(--mf-sp-3);
  border-color: transparent;
  background: transparent;
  text-align: left;
}

.nav-item.active,
.settings-links .nav-item:hover {
  background: var(--mf-surface);
}

.page {
  flex: 1;
  min-width: 0;
  padding: var(--mf-sp-5);
  overflow: auto;
}
</style>
