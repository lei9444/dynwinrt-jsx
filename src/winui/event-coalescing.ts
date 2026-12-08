import type {
  CoalescingScheduler,
} from '../core/coalescing'

export type CompositionTargetBinding<Token = unknown> =
  | {
      onRendering(callback: () => void): () => void
    }
  | {
      add_Rendering(callback: () => void): Token
      remove_Rendering(token: Token): void
    }

export function createCompositionFrameScheduler<Token = unknown>(
  compositionTarget: CompositionTargetBinding<Token>,
): CoalescingScheduler {
  return (flush) => {
    let active = true
    if ('onRendering' in compositionTarget) {
      let unsubscribe: (() => void) | undefined
      const cancel = () => {
        if (!active) {
          return
        }
        active = false
        const dispose = unsubscribe
        unsubscribe = undefined
        dispose?.()
      }
      unsubscribe = compositionTarget.onRendering(() => {
        cancel()
        flush()
      })
      if (!active) {
        const dispose = unsubscribe
        unsubscribe = undefined
        dispose?.()
      }
      return cancel
    }

    let token: Token | undefined
    const cancel = () => {
      if (!active) {
        return
      }
      active = false
      if (token !== undefined) {
        const currentToken = token
        token = undefined
        compositionTarget.remove_Rendering(currentToken)
      }
    }
    token = compositionTarget.add_Rendering(() => {
      cancel()
      flush()
    })
    if (!active && token !== undefined) {
      const currentToken = token
      token = undefined
      compositionTarget.remove_Rendering(currentToken)
    }
    return cancel
  }
}
