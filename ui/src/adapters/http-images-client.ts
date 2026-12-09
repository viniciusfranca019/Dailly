import type { ImagesPort } from '@shared'
import type { ApiConfig } from './api.js'
import { ApiError } from './errors.js'
import { httpClient } from './http.js'

const IMAGE_URL = /^\/api\/images\/[0-9a-f]{64}\.(?:png|jpg|gif|webp)$/

/** Fastify answers these two in English; the screen says them in the person's words. */
const REFUSALS: Readonly<Record<number, string | undefined>> = {
  413: 'a imagem passa de 10 MB',
  415: 'só imagens PNG, JPEG, GIF ou WebP',
}

/** Images over `POST /images`: the raw bytes, with the file's own type. */
export const httpImagesClient = (deps: { config: ApiConfig; fetch?: typeof globalThis.fetch }): ImagesPort => {
  const send = httpClient(deps)
  return {
    async upload(file) {
      let payload: unknown
      try {
        payload = await send('/images', {
          method: 'POST',
          body: file,
          // Overrides the client's JSON default: the body is the image itself.
          headers: { 'content-type': file.type || 'application/octet-stream' },
        })
      } catch (error) {
        const refusal = error instanceof ApiError ? REFUSALS[error.status] : undefined
        if (error instanceof ApiError && refusal) throw new ApiError(error.status, refusal)
        throw error
      }
      const url = (payload as { url?: unknown } | undefined)?.url
      if (typeof url !== 'string' || !IMAGE_URL.test(url)) throw new Error('a API guardou a imagem sem devolver a URL')
      return url
    },
  }
}
