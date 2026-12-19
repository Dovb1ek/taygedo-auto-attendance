import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createDefaultService, runLocalCli } from '../src/runtimes/local-cli.js'

describe('runLocalCli', () => {
  it('runs attendance from a local accounts file', async () => {
    const service = {
      runAttendance: vi.fn().mockResolvedValue({ summary: 'ok' }),
      runLogin: vi.fn(),
      sendLoginCode: vi.fn(),
      updateDevices: vi.fn(),
    }

    await runLocalCli(['attendance', '--accounts-file', 'accounts.json'], { service })

    expect(service.runAttendance).toHaveBeenCalledWith(expect.objectContaining({
      accountsFile: 'accounts.json',
    }))
  })

  it('passes the force flag to local attendance', async () => {
    const service = {
      runAttendance: vi.fn().mockResolvedValue({ summary: 'ok' }),
      runLogin: vi.fn(),
      sendLoginCode: vi.fn(),
      updateDevices: vi.fn(),
    }

    await runLocalCli(['attendance', '--accounts-file', 'accounts.json', '--force'], { service })

    expect(service.runAttendance).toHaveBeenCalledWith(expect.objectContaining({
      accountsFile: 'accounts.json',
      forceRun: true,
    }))
  })

  it('runs password login from CLI arguments', async () => {
    const service = {
      runAttendance: vi.fn(),
      runLogin: vi.fn().mockResolvedValue(undefined),
      sendLoginCode: vi.fn(),
      updateDevices: vi.fn(),
    }

    await runLocalCli([
      'login',
      '--mode',
      'password',
      '--phone',
      '13800138000',
      '--password',
      'secret-password',
      '--account-id',
      'main',
      '--accounts-file',
      'accounts.json',
    ], { service })

    expect(service.runLogin).toHaveBeenCalledWith(expect.objectContaining({
      mode: 'password',
      phone: '13800138000',
      password: 'secret-password',
      accountId: 'main',
      accountsFile: 'accounts.json',
    }))
  })

  it('uses the login password from env when CLI password is omitted', async () => {
    const originalPassword = process.env.TAYGEDO_LOGIN_PASSWORD
    process.env.TAYGEDO_LOGIN_PASSWORD = 'env-password'
    const service = {
      runAttendance: vi.fn(),
      runLogin: vi.fn().mockResolvedValue(undefined),
      sendLoginCode: vi.fn(),
      updateDevices: vi.fn(),
    }

    try {
      await runLocalCli([
        'login',
        '--mode',
        'password',
        '--phone',
        '13800138000',
        '--account-id',
        'main',
        '--accounts-file',
        'accounts.json',
      ], { service })
    }
    finally {
      if (originalPassword === undefined) {
        delete process.env.TAYGEDO_LOGIN_PASSWORD
      }
      else {
        process.env.TAYGEDO_LOGIN_PASSWORD = originalPassword
      }
    }

    expect(service.runLogin).toHaveBeenCalledWith(expect.objectContaining({
      password: 'env-password',
    }))
  })

  it('falls back to the legacy password env when login password env is blank', async () => {
    const originalLoginPassword = process.env.TAYGEDO_LOGIN_PASSWORD
    const originalPassword = process.env.TAYGEDO_PASSWORD
    process.env.TAYGEDO_LOGIN_PASSWORD = ''
    process.env.TAYGEDO_PASSWORD = 'legacy-env-password'
    const service = {
      runAttendance: vi.fn(),
      runLogin: vi.fn().mockResolvedValue(undefined),
      sendLoginCode: vi.fn(),
      updateDevices: vi.fn(),
    }

    try {
      await runLocalCli([
        'login',
        '--mode',
        'password',
        '--phone',
        '13800138000',
        '--account-id',
        'main',
        '--accounts-file',
        'accounts.json',
      ], { service })
    }
    finally {
      if (originalLoginPassword === undefined) {
        delete process.env.TAYGEDO_LOGIN_PASSWORD
      }
      else {
        process.env.TAYGEDO_LOGIN_PASSWORD = originalLoginPassword
      }
      if (originalPassword === undefined) {
        delete process.env.TAYGEDO_PASSWORD
      }
      else {
        process.env.TAYGEDO_PASSWORD = originalPassword
      }
    }

    expect(service.runLogin).toHaveBeenCalledWith(expect.objectContaining({
      password: 'legacy-env-password',
    }))
  })

  it('passes a credential key file option to password login', async () => {
    const service = {
      runAttendance: vi.fn(),
      runLogin: vi.fn().mockResolvedValue(undefined),
      sendLoginCode: vi.fn(),
      updateDevices: vi.fn(),
    }

    await runLocalCli([
      'login',
      '--mode',
      'password',
      '--phone',
      '13800138000',
      '--password',
      'secret-password',
      '--account-id',
      'main',
      '--accounts-file',
      'accounts.json',
      '--credential-key-file',
      'data/credential-key',
    ], { service })

    expect(service.runLogin).toHaveBeenCalledWith(expect.objectContaining({
      credentialKeyPath: 'data/credential-key',
    }))
  })

  it('passes the new-device flag to login', async () => {
    const service = {
      runAttendance: vi.fn(),
      runLogin: vi.fn().mockResolvedValue(undefined),
      sendLoginCode: vi.fn(),
      updateDevices: vi.fn(),
    }

    await runLocalCli([
      'login',
      '--mode',
      'password',
      '--phone',
      '13800138000',
      '--password',
      'secret-password',
      '--account-id',
      'main',
      '--accounts-file',
      'accounts.json',
      '--new-device',
    ], { service })

    expect(service.runLogin).toHaveBeenCalledWith(expect.objectContaining({
      newDevice: true,
    }))
  })

  it('runs the device command for selected accounts', async () => {
    const service = {
      runAttendance: vi.fn(),
      runLogin: vi.fn(),
      sendLoginCode: vi.fn(),
      updateDevices: vi.fn().mockResolvedValue(undefined),
    }

    await runLocalCli([
      'device',
      '--accounts-file',
      'accounts.json',
      '--account-id',
      'main',
      '--force',
      '--print',
    ], { service })

    expect(service.updateDevices).toHaveBeenCalledWith({
      accountsFile: 'accounts.json',
      accountId: 'main',
      force: true,
      print: true,
    })
  })

  it('runs attendance at the daily time from TAYGEDO_RUN_AT', async () => {
    vi.useFakeTimers()
    const originalRunAt = process.env.TAYGEDO_RUN_AT
    const originalLoopSeconds = process.env.TAYGEDO_LOOP_SECONDS
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      vi.setSystemTime(new Date('2026-10-18T05:00:00Z')) // 13:00 Asia/Shanghai
      process.env.TAYGEDO_RUN_AT = ' 09:30 '
      process.env.TAYGEDO_LOOP_SECONDS = '86400'
      const service = {
        runAttendance: vi.fn().mockResolvedValue({ summary: 'ok' }),
        runLogin: vi.fn(),
        sendLoginCode: vi.fn(),
        updateDevices: vi.fn(),
      }

      await runLocalCli(['attendance', '--accounts-file', 'accounts.json'], { service })

      expect(service.runAttendance).toHaveBeenCalledTimes(1)
      const messages = log.mock.calls.map(call => String(call[0])).join('\n')
      expect(messages).toContain('定时模式：每日 09:30')
      expect(messages).not.toContain('循环模式')

      await vi.advanceTimersByTimeAsync(20.5 * 60 * 60 * 1000)

      expect(service.runAttendance).toHaveBeenCalledTimes(2)
    } finally {
      log.mockRestore()
      if (originalRunAt === undefined) {
        delete process.env.TAYGEDO_RUN_AT
      } else {
        process.env.TAYGEDO_RUN_AT = originalRunAt
      }
      if (originalLoopSeconds === undefined) {
        delete process.env.TAYGEDO_LOOP_SECONDS
      } else {
        process.env.TAYGEDO_LOOP_SECONDS = originalLoopSeconds
      }
      vi.useRealTimers()
    }
  })
})

describe('local-cli device command', () => {
  it('writes updated devices without printing tokens by default', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'taygedo-cli-device-'))
    const accountsFile = join(dir, 'accounts.json')
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})

    try {
      await writeFile(accountsFile, JSON.stringify([
        {
          id: 'main',
          name: '主账号',
          uid: '1',
          deviceId: 'device-1',
          refreshToken: 'refresh-token-secret',
          accessToken: 'access-token-secret',
          laohuToken: 'laohu-token-secret',
        },
      ]), 'utf8')

      await createDefaultService().updateDevices({ accountsFile })

      const logs = logSpy.mock.calls.flat().map(String).join('\n')
      expect(logs).toContain('已更新设备标识')
      expect(logs).not.toContain('refresh-token-secret')
      expect(logs).not.toContain('access-token-secret')
      expect(logs).not.toContain('laohu-token-secret')

      const written = JSON.parse(await readFile(accountsFile, 'utf8')) as Array<Record<string, unknown>>
      expect(written[0]).toMatchObject({
        id: 'main',
        deviceId: 'device-1',
        refreshToken: 'refresh-token-secret',
      })
      expect(typeof written[0]?.openudid).toBe('string')
      expect(typeof written[0]?.vendorid).toBe('string')
    }
    finally {
      logSpy.mockRestore()
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('prints the account payload only with print enabled and leaves the file untouched', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'taygedo-cli-device-print-'))
    const accountsFile = join(dir, 'accounts.json')
    const original = JSON.stringify([
      {
        id: 'main',
        name: '主账号',
        uid: '1',
        deviceId: 'device-1',
        refreshToken: 'refresh-token-secret',
      },
    ])
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})

    try {
      await writeFile(accountsFile, original, 'utf8')

      await createDefaultService().updateDevices({ accountsFile, print: true })

      const printed = JSON.parse(String(logSpy.mock.calls.at(-1)?.[0])) as Array<Record<string, unknown>>
      expect(printed[0]).toMatchObject({ id: 'main', deviceId: 'device-1', refreshToken: 'refresh-token-secret' })
      expect(typeof printed[0]?.openudid).toBe('string')
      await expect(readFile(accountsFile, 'utf8')).resolves.toBe(original)
    }
    finally {
      logSpy.mockRestore()
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('local-cli login credentials via environment', () => {
  const originalCaptcha = process.env.TAYGEDO_LOGIN_CAPTCHA

  function createLoginService() {
    return {
      runAttendance: vi.fn(),
      runLogin: vi.fn().mockResolvedValue(undefined),
      sendLoginCode: vi.fn(),
      updateDevices: vi.fn(),
    }
  }

  it('reads the captcha from env when no CLI captcha argument is given', async () => {
    process.env.TAYGEDO_LOGIN_CAPTCHA = '654321'
    const service = createLoginService()

    try {
      await runLocalCli([
        'login',
        '--mode',
        'login',
        '--phone',
        '13800138000',
        '--accounts-file',
        'accounts.json',
      ], { service })

      expect(service.runLogin).toHaveBeenCalledWith(expect.objectContaining({
        mode: 'login',
        captcha: '654321',
      }))
    }
    finally {
      if (originalCaptcha === undefined) {
        delete process.env.TAYGEDO_LOGIN_CAPTCHA
      }
      else {
        process.env.TAYGEDO_LOGIN_CAPTCHA = originalCaptcha
      }
    }
  })

  it('prefers an explicit CLI captcha argument over env', async () => {
    process.env.TAYGEDO_LOGIN_CAPTCHA = 'env-captcha'
    const service = createLoginService()

    try {
      await runLocalCli([
        'login',
        '--mode',
        'login',
        '--phone',
        '13800138000',
        '--captcha',
        '123456',
        '--accounts-file',
        'accounts.json',
      ], { service })

      expect(service.runLogin).toHaveBeenCalledWith(expect.objectContaining({
        captcha: '123456',
      }))
    }
    finally {
      if (originalCaptcha === undefined) {
        delete process.env.TAYGEDO_LOGIN_CAPTCHA
      }
      else {
        process.env.TAYGEDO_LOGIN_CAPTCHA = originalCaptcha
      }
    }
  })
})
