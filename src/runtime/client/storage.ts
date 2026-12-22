/**
 * Storage that never throws: private windows, blocked site data and some
 * messenger webviews throw on access instead of returning null.
 */
export const STORAGE_PREFIX = 'nuxt-miniapp:'

export function sessionGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(STORAGE_PREFIX + key)
  }
  catch {
    return null
  }
}

/** Whether the value was stored. */
export function sessionSet(key: string, value: string): boolean {
  try {
    window.sessionStorage.setItem(STORAGE_PREFIX + key, value)
    return true
  }
  catch {
    return false
  }
}

/** Read back only by the inline script of `earlyDetect`. */
export function localSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, value)
  }
  catch {
    // Nothing to do: the next launch starts without it.
  }
}
