import { describe, expect, it, vi } from 'vitest'
import { sendNotification } from '../src/notify.js'

describe('sendNotification', () => {
  it('posts title and content to every notification url', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }))

    await sendNotification({
      urls: ['https://example.com/a', 'https://example.com/b'],
      title: '塔吉多每日签到',
      content: '签到完成',
      fetch: fetchMock,
    })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://example.com/a',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ title: '塔吉多每日签到', content: '签到完成' }),
      }),
    )
  })

  it('posts Server Chan notifications as url encoded title and desp fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }))

    await sendNotification({
      urls: ['https://sctapi.ftqq.com/SCT123.send'],
      title: '塔吉多每日签到',
      content: '签到完成',
      fetch: fetchMock,
    })

    expect(fetchMock).toHaveBeenCalledWith(
      'https://sctapi.ftqq.com/SCT123.send',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: new URLSearchParams({
          title: '塔吉多每日签到',
          desp: '签到完成',
        }).toString(),
      }),
    )
  })

  it('returns failed notification urls while continuing later sends', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('bad', { status: 500 }))
      .mockResolvedValueOnce(new Response('ok', { status: 200 }))

    const errors = await sendNotification({
      urls: ['https://example.com/a', 'https://example.com/b'],
      title: '塔吉多每日签到',
      content: '签到完成',
      fetch: fetchMock,
    })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(errors).toEqual([{
      url: 'https://example.com/***',
      error: 'HTTP 状态码 500',
    }])
  })

  it('redacts secrets from failed notification urls and logs', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('bad', { status: 500 }))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      const errors = await sendNotification({
        urls: [
          'https://sctapi.ftqq.com/SCTSENDKEYSECRET.send',
          'https://hook.example.com/notify?token=QUERYSECRET',
        ],
        title: '塔吉多每日签到',
        content: '签到完成',
        fetch: fetchMock,
      })

      expect(errors).toEqual([
        { url: 'https://sctapi.ftqq.com/***send', error: 'HTTP 状态码 500' },
        { url: 'https://hook.example.com/***tify?***', error: 'HTTP 状态码 500' },
      ])
      const logged = errorSpy.mock.calls.flat().map(String).join('\n')
      expect(logged).not.toContain('SCTSENDKEYSECRET')
      expect(logged).not.toContain('QUERYSECRET')
      expect(JSON.stringify(errors)).not.toContain('SCTSENDKEYSECRET')
      expect(JSON.stringify(errors)).not.toContain('QUERYSECRET')
      // 真实请求仍然使用带密钥的原始地址
      expect(fetchMock).toHaveBeenNthCalledWith(1, 'https://sctapi.ftqq.com/SCTSENDKEYSECRET.send', expect.anything())
      expect(fetchMock).toHaveBeenNthCalledWith(2, 'https://hook.example.com/notify?token=QUERYSECRET', expect.anything())
    }
    finally {
      errorSpy.mockRestore()
    }
  })

  it('gives up on hanging notification requests after timeoutMs', async () => {
    const hangingFetch: typeof fetch = (_input, init) => new Promise((_resolve, reject) => {
      const signal = init?.signal
      if (!signal) {
        reject(new Error('missing abort signal'))
        return
      }
      signal.addEventListener('abort', () => reject(signal.reason))
    })
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      const errors = await sendNotification({
        urls: ['https://sctapi.ftqq.com/SCTSENDKEYSECRET.send'],
        title: '塔吉多每日签到',
        content: '签到完成',
        fetch: hangingFetch,
        timeoutMs: 20,
      })

      expect(errors).toHaveLength(1)
      expect(errors[0]?.error).toContain('请求超时（20ms）')
      expect(errors[0]?.url).toBe('https://sctapi.ftqq.com/***send')
    }
    finally {
      errorSpy.mockRestore()
    }
  })
})
