declare global {
  interface Window {
    __navigations: string[]
    __miniApp: ReturnType<typeof useMiniApp>
  }
}

export {}
