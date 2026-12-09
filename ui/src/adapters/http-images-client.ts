import type { ImagesPort } from '@shared'
import type { ApiConfig } from './api.js'
import { httpClient } from './http.js'

const IMAGE_URL = /^\/api\/images\/[0-9a-f]{64}\.(?:png|jpg|gif|webp)$/

/** As imagens sobre `POST /images`: os bytes crus, com o tipo do arquivo. */
export const httpImagesClient = (deps: { config: ApiConfig; fetch?: typeof globalThis.fetch }): ImagesPort => {
  const send = httpClient(deps)
  return {
    async upload(file) {
      const payload = await send('/images', {
        method: 'POST',
        body: file,
        // Overrides the client's JSON default: the body is the image itself.
        headers: { 'content-type': file.type || 'application/octet-stream' },
      })
      const url = (payload as { url?: unknown } | undefined)?.url
      if (typeof url !== 'string' || !IMAGE_URL.test(url)) throw new Error('a API guardou a imagem sem devolver a URL')
      return url
    },
  }
}
