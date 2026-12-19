export interface RetryOptions {
  baseDelayMs?: number
  maxDelayMs?: number
  /**
   * 返回 false 时不再重试、立即抛出当前错误。
   *
   * 不传时保持旧行为（所有错误都重试）；账号签到流程必须传，否则 402 / 密码错误
   * 这类确定性失败会被重试放大成多次登录请求。
   */
  shouldRetry?: (error: unknown, attempt: number) => boolean
}

export async function withRetries<T>(
  operation: () => Promise<T>,
  maxAttempts: number,
  options: RetryOptions = {},
): Promise<T> {
  let lastError: unknown
  const attempts = Math.max(1, maxAttempts)
  const baseDelayMs = options.baseDelayMs ?? 1000
  const maxDelayMs = options.maxDelayMs ?? 30_000

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await operation()
    }
    catch (error) {
      lastError = error
      if (options.shouldRetry && !options.shouldRetry(error, attempt)) {
        throw error
      }
      if (attempt < attempts) {
        await delay(Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1)))
      }
    }
  }

  throw lastError
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
