import type { EventListenerOptions, Unsubscribe } from '../types/events'
import { bindAbortSignal } from './ResourceLifecycle'

const NOOP_UNSUBSCRIBE: Unsubscribe = () => undefined

/**
 * 事件总线监听器错误回调。
 *
 * Error callback invoked when a listener throws during event dispatch.
 */
export type EventBusErrorHandler<TMap extends object> = <K extends keyof TMap>(
  error: unknown,
  type: K,
  listener: (event: TMap[K]) => void
) => void

/**
 * {@link TypedEventBus} 构造选项。
 *
 * Options for constructing a {@link TypedEventBus}.
 */
export interface TypedEventBusOptions<TMap extends object> {
  /**
   * 单个监听器抛出异常时的隔离回调。
   *
   * Isolation callback invoked when a single listener throws during dispatch.
   */
  onError?: EventBusErrorHandler<TMap>
}

interface ListenerEntry<TEvent> {
  readonly listener: (event: TEvent) => void
  readonly once: boolean
  active: boolean
  detachAbort: () => void
}

/**
 * 强类型事件总线，支持幂等退订、`once`、`AbortSignal` 自动清理、快照派发与监听器异常隔离。
 * 不补发历史事件。
 *
 * Strongly typed event bus supporting idempotent unsubscribe, `once`,
 * `AbortSignal` auto-cleanup, snapshot dispatch, and listener error isolation.
 * Historical events are never replayed.
 */
export class TypedEventBus<TMap extends object> {
  private readonly buckets = new Map<keyof TMap, Map<unknown, ListenerEntry<unknown>>>()
  private readonly onError?: EventBusErrorHandler<TMap>

  constructor(options: TypedEventBusOptions<TMap> = {}) {
    this.onError = options.onError
  }

  /**
   * 注册持久事件监听器并返回幂等退订函数。
   *
   * Registers a persistent event listener and returns an idempotent unsubscribe function.
   */
  on<K extends keyof TMap>(
    type: K,
    listener: (event: TMap[K]) => void,
    options?: EventListenerOptions
  ): Unsubscribe {
    return this.addListener(type, listener, false, options)
  }

  /**
   * 注册单次事件监听器（触发一次后自动移除）并返回幂等退订函数。
   *
   * Registers a one-shot event listener that removes itself after firing once,
   * returning an idempotent unsubscribe function.
   */
  once<K extends keyof TMap>(
    type: K,
    listener: (event: TMap[K]) => void,
    options?: EventListenerOptions
  ): Unsubscribe {
    return this.addListener(type, listener, true, options)
  }

  /**
   * 移除指定事件类型上的监听器。
   *
   * Removes a listener registered for the specified event type.
   */
  off<K extends keyof TMap>(type: K, listener: (event: TMap[K]) => void): void {
    const bucket = this.buckets.get(type)
    if (!bucket) return

    const entry = bucket.get(listener)
    if (!entry) return

    this.removeEntry(type, bucket, entry)
  }

  /**
   * 按注册快照顺序派发事件；回调内增删监听器不影响本次派发，单个监听器抛错不会中断其余监听器。
   *
   * Dispatches an event over a listener snapshot. Additions or removals during
   * callbacks do not affect the current dispatch, and a throwing listener does
   * not interrupt remaining listeners.
   */
  emit<K extends keyof TMap>(type: K, event: TMap[K]): void {
    const bucket = this.buckets.get(type)
    if (!bucket || bucket.size === 0) return

    const snapshot = Array.from(bucket.values())
    for (let index = 0; index < snapshot.length; index += 1) {
      const entry = snapshot[index]
      if (entry.once && entry.active) {
        this.removeEntry(type, bucket, entry)
      }
      try {
        entry.listener(event)
      } catch (error) {
        if (this.onError) {
          try {
            this.onError(error, type, entry.listener as (event: TMap[K]) => void)
          } catch {
            // Never let the error handler break remaining listener dispatch.
          }
        }
      }
    }
  }

  /**
   * 返回指定事件类型当前注册的监听器数量。
   *
   * Returns the current number of registered listeners for the given event type.
   */
  listenerCount<K extends keyof TMap>(type: K): number {
    return this.buckets.get(type)?.size ?? 0
  }

  /**
   * 清空指定事件类型或全部事件的监听器，并解除所有绑定的 `AbortSignal` 监听。
   *
   * Clears listeners for the given event type (or all types when omitted) and
   * detaches all bound `AbortSignal` listeners.
   */
  clear(type?: keyof TMap): void {
    if (type !== undefined) {
      const bucket = this.buckets.get(type)
      if (!bucket) return
      for (const entry of bucket.values()) {
        entry.active = false
        entry.detachAbort()
      }
      bucket.clear()
      this.buckets.delete(type)
      return
    }

    for (const bucket of this.buckets.values()) {
      for (const entry of bucket.values()) {
        entry.active = false
        entry.detachAbort()
      }
      bucket.clear()
    }
    this.buckets.clear()
  }

  private addListener<K extends keyof TMap>(
    type: K,
    listener: (event: TMap[K]) => void,
    once: boolean,
    options?: EventListenerOptions
  ): Unsubscribe {
    const signal = options?.signal
    if (signal?.aborted) {
      return NOOP_UNSUBSCRIBE
    }

    let bucket = this.buckets.get(type)
    if (!bucket) {
      bucket = new Map()
      this.buckets.set(type, bucket)
    }

    const existing = bucket.get(listener)
    if (existing) {
      existing.active = false
      existing.detachAbort()
    }

    const entry: ListenerEntry<unknown> = {
      listener: listener as (event: unknown) => void,
      once,
      active: true,
      detachAbort: NOOP_UNSUBSCRIBE
    }

    const unsubscribe: Unsubscribe = () => {
      if (!entry.active) return
      const currentBucket = this.buckets.get(type)
      if (!currentBucket || currentBucket.get(listener) !== entry) {
        entry.active = false
        entry.detachAbort()
        return
      }
      this.removeEntry(type, currentBucket, entry)
    }

    entry.detachAbort = bindAbortSignal(signal, unsubscribe)
    bucket.set(listener, entry)
    return unsubscribe
  }

  private removeEntry<K extends keyof TMap>(
    type: K,
    bucket: Map<unknown, ListenerEntry<unknown>>,
    entry: ListenerEntry<unknown>
  ): void {
    entry.active = false
    entry.detachAbort()
    bucket.delete(entry.listener)
    if (bucket.size === 0) {
      this.buckets.delete(type)
    }
  }
}
