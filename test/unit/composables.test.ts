import { createApp, defineComponent, h, KeepAlive, nextTick, ref } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import { createPendingSdk } from '../../src/runtime/client/adapters/pending'
import { createTelegramSdk } from '../../src/runtime/client/adapters/telegram'
import { createWebSdk } from '../../src/runtime/client/adapters/web'
import { setSdk } from '../../src/runtime/client/state'
import { useMiniAppBackButton } from '../../src/runtime/composables/useMiniAppBackButton'
import { useMiniAppClosingConfirmation } from '../../src/runtime/composables/useMiniAppClosingConfirmation'

function fakeTelegram() {
  const button = { visible: false, handler: null as (() => void) | null }
  const calls: string[] = []
  const sdk = createTelegramSdk({
    initData: '',
    ready: () => calls.push('ready'),
    expand: () => calls.push('expand'),
    enableClosingConfirmation: () => calls.push('confirm closing'),
    disableClosingConfirmation: () => calls.push('close at once'),
    disableVerticalSwipes: () => calls.push('no swipes'),
    BackButton: {
      show: () => {
        button.visible = true
      },
      hide: () => {
        button.visible = false
      },
      onClick: (callback) => {
        button.handler = callback
      },
      offClick: () => {
        button.handler = null
      },
    },
  }, null)
  return { sdk, button, calls }
}

function mount(setup: () => void) {
  const app = createApp(defineComponent({ setup: () => {
    setup()
    return () => h('div')
  } }))
  app.mount(document.createElement('div'))
  return app
}

afterEach(() => setSdk(createWebSdk()))

describe('useMiniAppBackButton', () => {
  it('holds the button while mounted and enabled', async () => {
    const { sdk, button } = fakeTelegram()
    setSdk(sdk)
    const enabled = ref(false)
    let pressed = 0

    const app = mount(() => useMiniAppBackButton(() => pressed++, { enabled }))
    expect(button.visible).toBe(false)

    enabled.value = true
    await nextTick()
    button.handler?.()
    expect(button.visible).toBe(true)
    expect(pressed).toBe(1)

    app.unmount()
    expect(button.visible).toBe(false)
  })

  it('lets go of the button while its page is kept alive but hidden', async () => {
    const { sdk, button } = fakeTelegram()
    setSdk(sdk)
    const Page = defineComponent({ setup: () => {
      useMiniAppBackButton(() => {})
      return () => h('div')
    } })
    const Other = defineComponent({ render: () => h('div') })
    const showPage = ref(true)

    const app = createApp({ render: () => h(KeepAlive, null, [showPage.value ? h(Page) : h(Other)]) })
    app.mount(document.createElement('div'))
    expect(button.visible).toBe(true)

    showPage.value = false
    await nextTick()
    expect(button.visible).toBe(false)

    showPage.value = true
    await nextTick()
    expect(button.visible).toBe(true)
    app.unmount()
  })
})

describe('useMiniAppClosingConfirmation', () => {
  it('stays on while any component still asks for it', () => {
    const { sdk, calls } = fakeTelegram()
    setSdk(sdk)

    const form = mount(() => useMiniAppClosingConfirmation(true))
    const payment = mount(() => useMiniAppClosingConfirmation(true))
    form.unmount()
    expect(calls).toEqual(['confirm closing'])

    payment.unmount()
    expect(calls).toEqual(['confirm closing', 'close at once'])
  })
})

describe('an SDK that comes late', () => {
  it('gets what the page has asked for meanwhile', () => {
    const pending = createPendingSdk()
    setSdk(pending.sdk)
    pending.sdk.expand()
    pending.sdk.setVerticalSwipes(false)
    pending.sdk.ready()
    const page = mount(() => {
      useMiniAppBackButton(() => {})
      useMiniAppClosingConfirmation(true)
    })
    const closed = mount(() => useMiniAppBackButton(() => {}))
    closed.unmount()

    const { sdk, button, calls } = fakeTelegram()
    setSdk(sdk)
    pending.handOver(sdk)
    expect(calls).toEqual(['expand', 'no swipes', 'ready', 'confirm closing'])
    expect(button.visible).toBe(true)

    page.unmount()
    expect(calls.at(-1)).toBe('close at once')
    expect(button.visible).toBe(false)
  })
})
