import { describe, expect, it } from 'vitest'
import { ApiError, ApiUnreachableError } from './errors.js'
import { httpImagesClient } from './http-images-client.js'

const config = { baseUrl: '/api' }
const URL_OF = `/api/images/${'a'.repeat(64)}.png`

describe('the images adapter', () => {
  it('C1: sends the bytes with the file type and answers the stored URL', async () => {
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

  it('C4: turns the 413 and 415 Fastify answers in English into the person\'s words', async () => {
    for (const [status, message] of [[415, 'só imagens PNG, JPEG, GIF ou WebP'], [413, 'a imagem passa de 10 MB']] as const) {
      const fetch = (async () => ({ ok: false, status, json: async () => ({ message: 'Payload Too Large' }) })) as unknown as typeof globalThis.fetch
      await expect(httpImagesClient({ config, fetch }).upload(new Blob(['x']))).rejects.toMatchObject({ status, message })
    }
  })

  it('C4: an answer without a URL is an error, not a broken image on the board', async () => {
    const fetch = (async () => ({ ok: true, status: 201, json: async () => ({}) })) as unknown as typeof globalThis.fetch

    await expect(httpImagesClient({ config, fetch }).upload(new Blob(['x']))).rejects.toThrow()
  })

  it('C4: with no API, the error is the nobody-answered one', async () => {
    const fetch = (async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof globalThis.fetch

    await expect(httpImagesClient({ config, fetch }).upload(new Blob(['x']))).rejects.toBeInstanceOf(ApiUnreachableError)
  })
})
