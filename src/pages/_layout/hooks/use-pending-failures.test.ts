import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { showNotice } from '@/services/notice-service'

import { usePendingFailures } from './use-pending-failures'

const failures = vi.hoisted(() => [
  {
    code: 'SYSPROXY_ENABLE_FAILED',
    detail: 'boom',
    operation: 'systemProxyEnable' as const,
    sequence: 5,
  },
])

const isVisible = vi.hoisted(() => vi.fn(() => Promise.resolve(false)))
const isMinimized = vi.hoisted(() => vi.fn(() => Promise.resolve(false)))

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ isVisible, isMinimized }),
}))
vi.mock('@/services/notice-service', () => ({
  showNotice: { error: vi.fn() },
  syncSidecarFailure: vi.fn(),
}))
vi.mock('@/store/app-store-context', () => ({
  usePendingFailureList: () => failures,
  useSidecarFailure: () => null,
}))

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const winListeners = new Map<string, Set<() => void>>()
const docListeners = new Map<string, Set<() => void>>()
let cleanups: Array<() => void> = []

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useRef: <T>(initial: T) => ({ current: initial }),
    useEffect: (effect: () => void | (() => void)) => {
      const cleanup = effect()
      if (typeof cleanup === 'function') cleanups.push(cleanup)
    },
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  cleanups = []
  winListeners.clear()
  docListeners.clear()
  isVisible.mockResolvedValue(false)
  isMinimized.mockResolvedValue(false)
  vi.stubGlobal('window', {
    addEventListener: (ev: string, fn: () => void) => {
      const set = winListeners.get(ev) ?? new Set()
      set.add(fn)
      winListeners.set(ev, set)
    },
    removeEventListener: (ev: string, fn: () => void) => {
      winListeners.get(ev)?.delete(fn)
    },
  })
  vi.stubGlobal('document', {
    addEventListener: (ev: string, fn: () => void) => {
      const set = docListeners.get(ev) ?? new Set()
      set.add(fn)
      docListeners.set(ev, set)
    },
    removeEventListener: (ev: string, fn: () => void) => {
      docListeners.get(ev)?.delete(fn)
    },
  })
})

afterEach(() => {
  for (const cleanup of cleanups) cleanup()
  vi.unstubAllGlobals()
})

it('shows pending toast after window becomes watched even when list ref is unchanged', async () => {
  usePendingFailures()
  await flush()
  expect(showNotice.error).not.toHaveBeenCalled()

  isVisible.mockResolvedValue(true)
  winListeners.get('focus')?.forEach((fn) => fn())
  await flush()

  expect(showNotice.error).toHaveBeenCalledTimes(1)
  expect(showNotice.error).toHaveBeenCalledWith({
    code: 'SYSPROXY_ENABLE_FAILED',
    detail: 'boom',
  })

  winListeners.get('focus')?.forEach((fn) => fn())
  await flush()
  expect(showNotice.error).toHaveBeenCalledTimes(1)
})
