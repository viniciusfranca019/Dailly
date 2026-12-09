import { describe, expect, it } from 'vitest'
import { ApiError, ApiUnreachableError } from './errors.js'
import { httpImagesClient } from './http-images-client.js'

const config = { baseUrl: '/api' }
const URL_OF = `/api/images/${'a'.repeat(64)}.png`

describe('o adapter de imagens', () => {
  it('C1: manda os bytes com o tipo do arquivo e devolve a URL guardada', async () => {
    let sent: { url: string; init: RequestInit } | undefined
    const fetch = (async (url: string, init: RequestInit) => {
      sent = { url, init }
      return { ok: true, status: 201, json: async () => ({ url: URL_OF }) }
    }) as unknown as typeof globalThis.fetch
    const file = new Blob([new Uint8Array([1, 2])], { type: 'image/png' })

    const url = await httpImagesClient({ config, fetch }).upload(file)

    expect(url).toBe(URL_OF)
    expect(sent?.url).toBe('/api/images')
    expect(sent?.init.method).toBe('POST')
    expect(sent?.init.body).toBe(file)
    expect((sent?.init.headers as Record<string, string>)['content-type']).toBe('image/png')
  })

  it('C4: a recusa do servidor chega com a mensagem dele', async () => {
    const fetch = (async () => ({ ok: false, status: 415, json: async () => ({ error: 'só imagens PNG, JPEG, GIF ou WebP' }) })) as unknown as typeof globalThis.fetch

    await expect(httpImagesClient({ config, fetch }).upload(new Blob(['x']))).rejects.toBeInstanceOf(ApiError)
  })

  it('C4: uma resposta sem URL é erro, não uma imagem quebrada no quadro', async () => {
    const fetch = (async () => ({ ok: true, status: 201, json: async () => ({}) })) as unknown as typeof globalThis.fetch

    await expect(httpImagesClient({ config, fetch }).upload(new Blob(['x']))).rejects.toThrow()
  })

  it('C4: sem API, o erro é o de ninguém atendeu', async () => {
    const fetch = (async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof globalThis.fetch

    await expect(httpImagesClient({ config, fetch }).upload(new Blob(['x']))).rejects.toBeInstanceOf(ApiUnreachableError)
  })
})
