import { describe, expect, it } from 'vitest'
import { createBackButtonStack } from '../../src/runtime/client/backButton'

function fakeButton() {
  const button = {
    visible: false,
    handler: null as (() => void) | null,
    show: () => {
      button.visible = true
    },
    hide: () => {
      button.visible = false
    },
    onClick: (callback: () => void) => {
      button.handler = callback
    },
    offClick: (callback: () => void) => {
      if (button.handler === callback) button.handler = null
    },
    press: () => button.handler?.(),
  }
  return button
}

function stackWithButton() {
  const button = fakeButton()
  const stack = createBackButtonStack()
  stack.connect(button)
  return { button, stack }
}

describe('createBackButtonStack', () => {
  it('gives the button to the top layer and back on release', () => {
    const { button, stack } = stackWithButton()
    const pressed: string[] = []

    const releasePage = stack.push(() => pressed.push('page'))
    const releaseModal = stack.push(() => pressed.push('modal'))
    button.press()
    releaseModal()
    button.press()

    expect(pressed).toEqual(['modal', 'page'])
    expect(button.visible).toBe(true)

    releasePage()
    expect(button.visible).toBe(false)
    expect(button.handler).toBeNull()
  })

  it('keeps the top layer when one below is released first', () => {
    const { button, stack } = stackWithButton()
    const pressed: string[] = []

    const releasePage = stack.push(() => pressed.push('page'))
    stack.push(() => pressed.push('modal'))
    releasePage()
    button.press()

    expect(pressed).toEqual(['modal'])
    expect(button.visible).toBe(true)
  })

  it('treats the same handler pushed twice as two layers, and a double release as one', () => {
    const { button, stack } = stackWithButton()
    const handler = () => {}

    const first = stack.push(handler)
    stack.push(handler)
    first()
    first()

    expect(button.visible).toBe(true)
  })

  it('gives the layers their button when the SDK comes after them', () => {
    const stack = createBackButtonStack()
    const pressed: string[] = []
    const releaseEarly = stack.push(() => pressed.push('closed before the SDK came'))
    stack.push(() => pressed.push('page'))
    releaseEarly()

    const button = fakeButton()
    stack.connect(button)
    expect(button.visible).toBe(true)
    button.press()
    expect(pressed).toEqual(['page'])
  })

  it('leaves the button of the messenger alone while nobody needs it', () => {
    const { button, stack } = stackWithButton()
    expect(button.handler).toBeNull()
    expect(() => stack.connect(undefined)).not.toThrow()
  })
})
