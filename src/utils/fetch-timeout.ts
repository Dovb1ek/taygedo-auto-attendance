export const DEFAULT_FETCH_TIMEOUT_MS = 20_000

/**
 * 超时中止时作为 abort reason 使用的错误。
 *
 * name 固定为 TimeoutError，runner 的瞬时错误分类靠它识别超时可重试。
 */
export class FetchTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`请求超时（${timeoutMs}ms）`)
    this.name = 'TimeoutError'
  }
}

/**
 * 给 fetch 包一层总时长超时。
 *
 * 外部请求默认没有超时：本地 CLI / Docker / Actions 里一条半开连接会让整轮任务无限挂起。
 * 这里用 AbortController 而不是 AbortSignal.timeout，避免旧运行时与测试 mock 不兼容。
 */
export function withFetchTimeout(
  fetchImpl: typeof fetch,
  timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS,
): typeof fetch {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error('timeoutMs 必须是正数')
  }

  return (input, init) => {
    const controller = new AbortController()
    const outerSignal = init?.signal
    const abortFromOuter = () => controller.abort(outerSignal?.reason)

    if (outerSignal) {
      if (outerSignal.aborted) {
        controller.abort(outerSignal.reason)
      }
      else {
        outerSignal.addEventListener('abort', abortFromOuter, { once: true })
      }
    }

    const timer = setTimeout(() => {
      controller.abort(new FetchTimeoutError(timeoutMs))
    }, timeoutMs)

    return fetchImpl(input, { ...init, signal: controller.signal }).finally(() => {
      clearTimeout(timer)
      outerSignal?.removeEventListener('abort', abortFromOuter)
    })
  }
}
