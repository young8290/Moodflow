import { describe, expect, it } from 'vitest'
import type { StatusSnapshot } from '@/api'
import { menuEntries } from './menu'

const snap: StatusSnapshot = {
  state: 'fluent',
  weather: 'sunny',
  prob: null,
  offline: false,
  paused: false,
  connected: true,
  baseline_progress: 100,
}

describe('menuEntries', () => {
  it('有待确认的日程与待办时带上数量', () => {
    expect(menuEntries(snap, 3)).toContainEqual({ id: 'pending', text: '待确认日程与待办（3）' })
  })

  it('已暂停时换成“恢复感知”', () => {
    expect(menuEntries({ ...snap, paused: true })).toContainEqual({ id: 'resume', text: '恢复感知' })
  })

  it('还没拿到状态时按未暂停处理', () => {
    expect(menuEntries(null).some((e) => e.id === 'pause')).toBe(true)
  })

  it('始终可以打开换装查看解锁进度', () => {
    expect(menuEntries(null)).toContainEqual({ id: 'outfit', text: '换装' })
  })

  it('专注中换成“结束专注”（FR-RST-10）', () => {
    expect(menuEntries(snap, 0, true)).toContainEqual({ id: 'focus_stop', text: '结束专注' })
  })
})
