import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBackButtonStack } from '../../src/runtime/client/backButton'

/** The messenger's button: `calls` is what it was told, `press` is a tap on it. */
function fakeButton() {
  const handlers: Array<() => void> = []
  const calls: string[] = []
  return {
    calls,
    show: () => void calls.push('show'),
    hide: () => void calls.push('hide'),
    onClick: (callback: () => void) => void handlers.push(callback),
    // Like the messengers' scripts: a handler added during a press is called, too.
    press: () => {
      for (let i = 0; i < handlers.length; i++) handlers[i]!()
    },
  }
}

function stackWithButton() {
  const button = fakeButton()
  const stack = createBackButtonStack()
  stack.connect(button)
  button.calls.length = 0
  return { button, stack }
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('createBackButtonStack', () => {
  it('gives a press to the top layer, and to the one below after its release', () => {
    const { button, stack } = stackWithButton()
    const pressed: string[] = []

    const releasePage = stack.push(() => pressed.push('page'))
    const releaseModal = stack.push(() => pressed.push('modal'))
    button.press()
    releaseModal()
    button.press()
    expect(pressed).toEqual(['modal', 'page'])

    releasePage()
    button.press()
    vi.runAllTimers()
    expect(pressed).toEqual(['modal', 'page'])
    expect(button.calls).toEqual(['show', 'hide'])
  })

  it('takes one layer away with one press', () => {
    const { button, stack } = stackWithButton()
    const pressed: string[] = []
    stack.push(() => pressed.push('page'))
    const releaseModal = stack.push(() => {
      pressed.push('modal')
      releaseModal()
    })

    button.press()
    expect(pressed).toEqual(['modal'])
  })

  it('keeps the top layer when one below is released first', () => {
    const { button, stack } = stackWithButton()
    const pressed: string[] = []

    const releasePage = stack.push(() => pressed.push('page'))
    stack.push(() => pressed.push('modal'))
    releasePage()
    button.press()
    vi.runAllTimers()

    expect(pressed).toEqual(['modal'])
    expect(button.calls).toEqual(['show'])
  })

  it('treats the same handler pushed twice as two layers, and a double release as one', () => {
    const { button, stack } = stackWithButton()
    const handler = () => {}

    const release = stack.push(handler)
    stack.push(handler)
    release()
    release()
    vi.runAllTimers()

    expect(button.calls).toEqual(['show'])
  })

  it('leaves the button shown while one page gives way to another', () => {
    const { button, stack } = stackWithButton()

    const release = stack.push(() => {})
    release()
    vi.advanceTimersByTime(400)
    stack.push(() => {})
    vi.runAllTimers()

    expect(button.calls).toEqual(['show'])
  })

  it('gives the layers their button when the SDK comes after them', () => {
    const stack = createBackButtonStack()
    const pressed: string[] = []
    const releaseEarly = stack.push(() => pressed.push('closed before the SDK came'))
    stack.push(() => pressed.push('page'))
    releaseEarly()

    const button = fakeButton()
    stack.connect(button)
    button.press()
    expect(button.calls).toEqual(['show'])
    expect(pressed).toEqual(['page'])
  })

  it('hides what the page before has left shown, once: from then on the button is for the app as well', () => {
    const button = fakeButton()
    createBackButtonStack().connect(button)
    vi.runAllTimers()
    expect(button.calls).toEqual(['hide'])
  })
})
