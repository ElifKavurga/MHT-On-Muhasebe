import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  GOOGLE_TOKEN_ENDPOINT,
  OAuthFlowError,
  buildAuthUrl,
  createPkce,
  createState,
  exchangeCode,
  parseTokenResponse,
  startLoopbackReceiver
} from './oauth-flow'

const b64url = (buf: Buffer): string =>
  buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

async function reason(promise: Promise<unknown>): Promise<string> {
  const err = await promise.catch((e: unknown) => e)
  expect(err).toBeInstanceOf(OAuthFlowError)
  return (err as OAuthFlowError).reason
}

describe('PKCE ve state', () => {
  it('doğrulayıcı 43 karakter base64url, meydan okuma SHA-256 (S256)', () => {
    const { verifier, challenge } = createPkce()
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(challenge).toBe(b64url(createHash('sha256').update(verifier).digest()))
    expect(createPkce().verifier).not.toBe(verifier)
  })

  it('state 32 onaltılık karakter ve her seferinde farklı', () => {
    expect(createState()).toMatch(/^[0-9a-f]{32}$/)
    expect(createState()).not.toBe(createState())
  })
})

describe('buildAuthUrl', () => {
  it('Google giriş adresi: kod akışı, PKCE S256, offline, yalnızca verilen kapsam', () => {
    const url = new URL(
      buildAuthUrl({
        clientId: 'id.apps.googleusercontent.com',
        redirectUri: 'http://127.0.0.1:5555/oauth2callback',
        scopes: ['https://www.googleapis.com/auth/drive.file'],
        state: 's1',
        codeChallenge: 'c1'
      })
    )
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'id.apps.googleusercontent.com',
      redirect_uri: 'http://127.0.0.1:5555/oauth2callback',
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/drive.file',
      state: 's1',
      code_challenge: 'c1',
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'consent'
    })
    expect(url.searchParams.has('client_secret')).toBe(false)
  })
})

describe('startLoopbackReceiver', () => {
  it('yalnızca 127.0.0.1 üzerinde dinler; doğru state ile gelen kodu döndürür ve Türkçe sayfa gösterir', async () => {
    const receiver = await startLoopbackReceiver()
    try {
      expect(receiver.redirectUri).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/oauth2callback$/)
      const waiting = receiver.waitForCode('dogru', 5000, new AbortController().signal)
      const res = await fetch(`${receiver.redirectUri}?state=dogru&code=KOD123`)
      expect(res.status).toBe(200)
      expect(await res.text()).toContain('Bağlantı tamamlandı')
      expect(await waiting).toBe('KOD123')
    } finally {
      receiver.close()
    }
  })

  it('yanlış state ve başka yollar akışı bitirmez; sonra gelen doğru istek kabul edilir', async () => {
    const receiver = await startLoopbackReceiver()
    try {
      const waiting = receiver.waitForCode('dogru', 5000, new AbortController().signal)
      const base = receiver.redirectUri.replace('/oauth2callback', '')
      expect((await fetch(`${base}/favicon.ico`)).status).toBe(404)
      expect((await fetch(`${receiver.redirectUri}?state=yanlis&code=X`)).status).toBe(400)
      await fetch(`${receiver.redirectUri}?state=dogru&code=GERCEK`)
      expect(await waiting).toBe('GERCEK')
    } finally {
      receiver.close()
    }
  })

  it('kullanıcı izni reddederse ACCESS_DENIED', async () => {
    const receiver = await startLoopbackReceiver()
    try {
      const result = reason(receiver.waitForCode('s', 5000, new AbortController().signal))
      const res = await fetch(`${receiver.redirectUri}?state=s&error=access_denied`)
      expect(await res.text()).toContain('Bağlantı tamamlanamadı')
      expect(await result).toBe('ACCESS_DENIED')
    } finally {
      receiver.close()
    }
  })

  it('zaman aşımında TIMEOUT, vazgeçilince CANCELLED', async () => {
    const r1 = await startLoopbackReceiver()
    try {
      expect(await reason(r1.waitForCode('s', 30, new AbortController().signal))).toBe('TIMEOUT')
    } finally {
      r1.close()
    }
    const r2 = await startLoopbackReceiver()
    const abort = new AbortController()
    try {
      const waiting = r2.waitForCode('s', 5000, abort.signal)
      abort.abort()
      expect(await reason(waiting)).toBe('CANCELLED')
    } finally {
      r2.close()
    }
  })

  it('kapatıldıktan sonra port dinlenmez', async () => {
    const receiver = await startLoopbackReceiver()
    receiver.close()
    await expect(fetch(receiver.redirectUri)).rejects.toThrow()
  })
})

describe('exchangeCode', () => {
  const params = {
    clientId: 'id.apps.googleusercontent.com',
    clientSecret: 'GOCSPX-ornek',
    code: 'KOD',
    codeVerifier: 'v'.repeat(43),
    redirectUri: 'http://127.0.0.1:5555/oauth2callback'
  }

  it('istemci kimliği, sırrı ve PKCE doğrulayıcısıyla ister; yanıtı çözer', async () => {
    let sent: { url: string; body: string } | null = null
    const fetchImpl = (url: string, init: RequestInit) => {
      sent = { url, body: init.body as string }
      return Promise.resolve(
        Response.json({
          access_token: 'ERISIM',
          refresh_token: 'YENILEME',
          expires_in: 3599,
          scope: 'https://www.googleapis.com/auth/drive.file'
        })
      )
    }
    const tokens = await exchangeCode(params, fetchImpl, () => 1_000_000)
    expect(tokens).toEqual({
      accessToken: 'ERISIM',
      refreshToken: 'YENILEME',
      expiresAt: 1_000_000 + 3_599_000,
      scopes: ['https://www.googleapis.com/auth/drive.file']
    })
    expect(sent).not.toBeNull()
    const body = new URLSearchParams((sent as unknown as { body: string }).body)
    expect((sent as unknown as { url: string }).url).toBe(GOOGLE_TOKEN_ENDPOINT)
    expect(Object.fromEntries(body)).toEqual({
      client_id: params.clientId,
      client_secret: 'GOCSPX-ornek',
      code: 'KOD',
      code_verifier: params.codeVerifier,
      grant_type: 'authorization_code',
      redirect_uri: params.redirectUri
    })
  })

  it('ağ hatasında NETWORK', async () => {
    expect(await reason(exchangeCode(params, () => Promise.reject(new Error('ENOTFOUND'))))).toBe(
      'NETWORK'
    )
  })

  it('Google istemci sırrı isterse CLIENT_SECRET_REQUIRED, diğer retlerde TOKEN_REJECTED', async () => {
    const reply =
      (body: unknown, status = 400) =>
      () =>
        Promise.resolve(Response.json(body, { status }))
    expect(
      await reason(
        exchangeCode(
          params,
          reply({ error: 'invalid_request', error_description: 'client_secret is missing.' })
        )
      )
    ).toBe('CLIENT_SECRET_REQUIRED')
    expect(await reason(exchangeCode(params, reply({ error: 'invalid_grant' })))).toBe(
      'TOKEN_REJECTED'
    )
    expect(
      await reason(
        exchangeCode(params, () => Promise.resolve(new Response('html', { status: 500 })))
      )
    ).toBe('TOKEN_REJECTED')
  })

  it('yenileme belirteci gelmezse null, süre gelmezse 1 saat', async () => {
    const tokens = await parseTokenResponse(Response.json({ access_token: 'A' }), 0)
    expect(tokens).toEqual({
      accessToken: 'A',
      refreshToken: null,
      expiresAt: 3_600_000,
      scopes: []
    })
  })
})
