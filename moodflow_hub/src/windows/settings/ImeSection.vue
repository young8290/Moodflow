<script setup lang="ts">
// 设置中心 · 输入法（07 FR-SET-02、ADR 0016）：经 ime_schema / ime_config_get / ime_config_set 读写 Moodflow 核心的配置。
// 常用项有中文名称（imeForm.ts 的清单），其余按 schema 生成、按键名第一段分组放进“高级”，打开哪组才渲染哪组。
// 修改即保存，核心跳过的项把原因显示在控件下方；需要重启才生效时显示横幅（FR-SET-01）。
// 跟着别处的改动刷新（ADR 0017）：收到 `ime_config:changed`、窗口重新获得焦点（核心自己的语言栏、菜单改配置不广播）、
// 保存之后都重新取一次整份配置；取的过程中再来信号，只在结束后补取一次。
// “恢复默认”按核心的出厂值（ime_config_defaults）写回和当前不同的项；`moodflow.*` 在“常规”“感知”“温柔改写”里管，这里不动。
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { CommandError, commands, events, unwrap, type ImeConfigChange, type ImeField } from '@/api'
import { errorText, t } from '@/i18n'
import ImeFieldControl from './ImeFieldControl.vue'
import ImeSchemes from './ImeSchemes.vue'
import SectionHead from './SectionHead.vue'
import InputTools from './InputTools.vue'
import { HOTKEY_KEYS, normalizeHotkey } from './hotkey'
import { advancedGroups, commonFields, effectiveField, fieldLabel, getPath } from './imeForm'
import { useNotice } from './useHubSettings'

type Phase = 'loading' | 'ready' | 'unavailable' | 'error'

const phase = ref<Phase>('loading')
const loadError = ref('')
const fields = ref<ImeField[]>([])
const values = ref<unknown>({})
/** 被核心跳过的项及原因 */
const errors = reactive<Record<string, string>>({})
const needsRestart = ref(false)
const saved = ref(false)
const restoreError = ref<string | null>(null)
const { notice, flash } = useNotice()
/** 已经展开过的高级分组（展开时才渲染里面的控件） */
const opened = reactive(new Set<string>())
let savedTimer: ReturnType<typeof setTimeout> | undefined
/** 正在取配置；期间又来了刷新信号时 `refetchAgain` 置位，取完再取一次 */
let fetching = false
let refetchAgain = false
let unlisten: (() => void) | undefined
let disposed = false

const common = computed(() => commonFields(fields.value).map((f) => effectiveField(f, values.value)))
const groups = computed(() => advancedGroups(fields.value))

/** 取 schema 和配置。`quiet`（后台触发的重新加载）时不切到“加载中”，原来的页面留到结果出来，不闪一下。 */
async function load(quiet = false): Promise<void> {
  if (!quiet) phase.value = 'loading'
  try {
    const [schema, config] = await Promise.all([
      unwrap(commands.imeSchema()),
      unwrap(commands.imeConfigGet()),
    ])
    fields.value = schema
    values.value = config.values
    phase.value = 'ready'
  } catch (e) {
    if (e instanceof CommandError && e.ui.code === 'ime.unavailable') {
      phase.value = 'unavailable'
    } else {
      loadError.value = errorText(e)
      phase.value = 'error'
    }
  }
}

/** 只重新取配置（核心可能把值规范化，或在别处被改过）。并发的信号合并成至多再取一次。 */
async function refresh(): Promise<void> {
  if (fetching) {
    refetchAgain = true
    return
  }
  fetching = true
  try {
    do {
      refetchAgain = false
      values.value = (await unwrap(commands.imeConfigGet())).values
    } while (refetchAgain)
  } catch {
    // 刷新失败（例如核心刚退出）不打断页面：下次信号或下次获得焦点再取
  } finally {
    fetching = false
  }
}

/** 别处可能改了配置：页面正常时只重取配置；核心刚连上、或页面停在“没运行 / 出错”时整页重新加载。 */
function onExternalChange(change?: ImeConfigChange): void {
  if (change?.needs_restart) needsRestart.value = true
  if (phase.value === 'ready' && change?.reason !== 'connected') void refresh()
  else if (phase.value !== 'loading') void load(true)
}

function onFocus(): void {
  onExternalChange()
}

async function save(key: string, value: unknown): Promise<void> {
  try {
    const r = await unwrap(commands.imeConfigSet([{ key, value }]))
    const skipped = r.skipped.find((s) => s.key === key)
    if (skipped) errors[key] = skipped.reason
    else delete errors[key]
    if (r.needs_restart) needsRestart.value = true
    if (!skipped) {
      saved.value = true
      clearTimeout(savedTimer)
      savedTimer = setTimeout(() => (saved.value = false), 2000)
    }
  } catch (e) {
    errors[key] = errorText(e)
    return
  }
  // 核心可能把值规范化（取整、改写），以它为准
  await refresh()
}

/** 候选数字键模板（`ctrl+number` 表示 Ctrl+1～9），录到 Ctrl+数字时也算重复 */
const NUMBER_TEMPLATE_KEYS = ['keys.pin_candidate', 'keys.delete_candidate']

/** 快捷键重复检测：`combo`（规范写法）已经给了别的哪一项，返回它的名称。 */
function takenBy(self: string, combo: string): string | null {
  for (const k of HOTKEY_KEYS) {
    if (k !== self && normalizeHotkey(getPath(values.value, k)) === combo) return fieldLabel(k)
  }
  const asTemplate = combo.replace(/\+\d$/, '+number')
  if (asTemplate !== combo) {
    for (const k of NUMBER_TEMPLATE_KEYS) {
      if (normalizeHotkey(getPath(values.value, k)) === asTemplate) return fieldLabel(k)
    }
  }
  return null
}

async function restoreDefaults(): Promise<void> {
  restoreError.value = null
  try {
    const defaults = (await unwrap(commands.imeConfigDefaults())).values
    const items = fields.value
      .filter((f) => !f.key.startsWith('moodflow.'))
      .map((f) => ({ key: f.key, value: getPath(defaults, f.key) }))
      .filter(
        (i) =>
          i.value !== undefined && JSON.stringify(i.value) !== JSON.stringify(getPath(values.value, i.key)),
      )
    if (items.length > 0) {
      const r = await unwrap(commands.imeConfigSet(items))
      for (const k of Object.keys(errors)) delete errors[k]
      for (const sk of r.skipped) errors[sk.key] = sk.reason
      if (r.needs_restart) needsRestart.value = true
    }
    flash(t('settings.restored'))
  } catch (e) {
    restoreError.value = errorText(e)
  }
  await refresh()
}

function onToggle(prefix: string, e: Event): void {
  if ((e.target as HTMLDetailsElement).open) opened.add(prefix)
}

onMounted(async () => {
  window.addEventListener('focus', onFocus)
  void load()
  try {
    const off = await events.imeConfigChanged.listen((e) => onExternalChange(e.payload))
    // 订阅完成前组件已经卸载：立刻退订
    if (disposed) off()
    else unlisten = off
  } catch {
    // 浏览器预览里没有 Tauri 事件：只靠焦点和保存后的刷新
  }
})

onUnmounted(() => {
  disposed = true
  window.removeEventListener('focus', onFocus)
  unlisten?.()
  clearTimeout(savedTimer)
})
</script>

<template>
  <section>
    <SectionHead :title="t('settings.ime')" :restorable="phase === 'ready'" @restore="restoreDefaults" />
    <div class="input-entry">
      <ImeSchemes v-if="phase === 'ready'" />
      <div class="windows-switch">
        <h2>{{ t('ime.windows_switch') }}</h2>
        <p class="s-hint">{{ t('ime.windows_switch_hint', { shortcut: 'Win + 空格' }) }}</p>
        <details class="registration-help">
          <summary>{{ t('ime.windows_register') }}</summary>
          <p class="s-hint">{{ t('ime.windows_register_hint') }}</p>
        </details>
      </div>
    </div>
    <p v-if="restoreError" class="error" role="alert">{{ restoreError }}</p>

    <p v-if="phase === 'unavailable'" class="notice" role="status">
      {{ t('error.ime_unavailable') }}
      <button class="compact" @click="load()">{{ t('common.retry') }}</button>
    </p>
    <p v-else-if="phase === 'error'" class="error" role="alert">
      {{ loadError }}
      <button class="compact" @click="load()">{{ t('common.retry') }}</button>
    </p>

    <template v-else-if="phase === 'ready'">
      <InputTools />
      <p v-if="needsRestart" class="banner" role="status">{{ t('error.restart_banner') }}</p>

      <h2>{{ t('ime.common') }}</h2>
      <ImeFieldControl
        v-for="f in common"
        :key="f.key"
        :field="f"
        :value="getPath(values, f.key)"
        :error="errors[f.key]"
        :taken-by="(combo: string) => takenBy(f.key, combo)"
        @save="save(f.key, $event)"
      />

      <h2>{{ t('ime.advanced') }}</h2>
      <p class="muted">{{ t('ime.advanced_hint') }}</p>
      <details v-for="g in groups" :key="g.prefix" class="group" @toggle="onToggle(g.prefix, $event)">
        <summary>
          <span class="prefix">{{ g.prefix }}</span>
          <span class="count">{{ g.fields.length }}</span>
        </summary>
        <template v-if="opened.has(g.prefix)">
          <ImeFieldControl
            v-for="f in g.fields"
            :key="f.key"
            :field="f"
            :value="getPath(values, f.key)"
            :error="errors[f.key]"
            :taken-by="(combo: string) => takenBy(f.key, combo)"
            @save="save(f.key, $event)"
          />
        </template>
      </details>
    </template>

    <p v-if="notice" class="saved" role="status">{{ notice }}</p>
    <p v-else-if="saved" class="saved" role="status">{{ t('settings.saved') }}</p>
  </section>
</template>

<style scoped>
.input-entry {
  display: grid;
  gap: var(--mf-sp-3);
  margin-bottom: var(--mf-sp-5);
}

.windows-switch {
  padding: var(--mf-sp-3) var(--mf-sp-4);
  border-radius: var(--mf-radius-card);
  background: color-mix(in srgb, var(--mf-surface-2) 72%, var(--mf-surface));
}

.windows-switch h2 {
  margin: 0 0 var(--mf-sp-1);
  font-size: var(--mf-fs-md);
  font-weight: 600;
}

.registration-help {
  margin-top: var(--mf-sp-1);
  font-size: var(--mf-fs-sm);
}

.registration-help summary {
  width: fit-content;
  padding-block: 6px;
  color: var(--mf-link);
  cursor: pointer;
}

.registration-help[open] p {
  margin-top: var(--mf-sp-1);
}

h2 {
  margin-top: var(--mf-sp-5);
}

.notice,
.banner {
  display: flex;
  gap: var(--mf-sp-3);
  align-items: center;
  padding: var(--mf-sp-3) var(--mf-sp-4);
  border-radius: var(--mf-radius-sm);
  background: var(--mf-surface-2);
}

.error {
  color: var(--mf-danger);
}

.compact {
  padding: 0 var(--mf-sp-3);
}

.group {
  border-bottom: 1px solid var(--mf-border);
}

.group summary {
  display: flex;
  gap: var(--mf-sp-2);
  align-items: center;
  min-height: 40px;
  cursor: pointer;
}

.prefix {
  font-family: ui-monospace, Consolas, monospace;
}

.count {
  color: var(--mf-text-3);
  font-size: var(--mf-fs-xs);
}

/* 底部短暂提示“已保存”（FR-SET-01） */
.saved {
  position: fixed;
  bottom: var(--mf-sp-4);
  left: 50%;
  margin: 0;
  padding: var(--mf-sp-1) var(--mf-sp-4);
  border-radius: var(--mf-radius-sm);
  background: var(--mf-surface-2);
  box-shadow: var(--mf-shadow-float);
  transform: translateX(-50%);
}
</style>
