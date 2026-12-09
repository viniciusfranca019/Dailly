import type { FastifyInstance } from 'fastify'
import { IMAGE_NAME, IMAGE_TYPES, type ImageExtension, type ImageStore } from './image-store.js'

/** A screenshot of a 4K screen is a few MB; 10 MB leaves room without letting a video in. */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024

/**
 * The image routes: `POST /images` takes the raw bytes, `GET /images/:name` serves them.
 *
 * Registered in their own encapsulated scope, so the raw-bytes body parser
 * only exists here and no other route starts accepting `image/*`. Any
 * other content type gets Fastify's own 415, and a body above the limit its 413.
 */
export function registerImageRoutes(app: FastifyInstance, store: ImageStore): void {
  void app.register(async (scope) => {
    scope.addContentTypeParser(/^image\//, { parseAs: 'buffer', bodyLimit: MAX_IMAGE_BYTES }, (_request, body, done) =>
      done(null, body),
    )

    scope.post('/images', async (request, reply) => {
      // `text/plain` and JSON still reach here through the root's own parsers.
      const name = Buffer.isBuffer(request.body) ? store.save(request.body) : undefined
      if (!name) return reply.code(415).send({ error: 'só imagens PNG, JPEG, GIF ou WebP' })
      return reply.code(201).send({ url: `/api/images/${name}` })
    })

    scope.get<{ Params: { name: string } }>('/images/:name', async (request, reply) => {
      const { name } = request.params
      if (!IMAGE_NAME.test(name)) return reply.code(400).send({ error: 'nome de imagem inválido' })
      const bytes = store.read(name)
      if (!bytes) return reply.code(404).send({ error: 'imagem não encontrada' })
      const ext = name.slice(name.lastIndexOf('.') + 1) as ImageExtension
      return reply
        .header('content-type', IMAGE_TYPES[ext])
        .header('x-content-type-options', 'nosniff')
        // The name is the content's hash, so the bytes behind a URL never change.
        .header('cache-control', 'public, max-age=31536000, immutable')
        .send(bytes)
    })
  })
}
