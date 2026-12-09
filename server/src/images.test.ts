import { UTC } from '@dailly/periods'
import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from './shell/app.js'
import { openDatabase } from './shell/database.js'

/**
 * Pasted images over HTTP (C2, C3, C4), with the real manifest, a real SQLite
 * and a real directory on disk. At the root of `src/` because it builds the whole app.
 */

/** The smallest valid PNG: the signature plus enough bytes to be a file. */
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('png-body')])
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('jpeg-body')])
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.from('gif-body')])
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 0, 0, 0]), Buffer.from('WEBP'), Buffer.from('vp8')])

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

let dir: string
let app: ReturnType<typeof buildApp>

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'dailly-images-test-'))
  app = buildApp({ db: openDatabase(':memory:'), zone: UTC, imagesDir: dir })
})

const upload = (bytes: Buffer, type: string) =>
  app.inject({ method: 'POST', url: '/images', payload: bytes, headers: { 'content-type': type } })

describe('POST /images', () => {
  it('C2: stores a PNG as images/<sha256>.png and answers 201 with its URL', async () => {
    const response = await upload(PNG, 'image/png')

    expect(response.statusCode).toBe(201)
    expect(response.json()).toEqual({ url: `/api/images/${sha(PNG)}.png` })
    expect(readFileSync(join(dir, `${sha(PNG)}.png`))).toEqual(PNG)
  })

  it('C2: names the file after the bytes, not after the declared type', async () => {
    for (const [bytes, ext] of [[JPEG, 'jpg'], [GIF, 'gif'], [WEBP, 'webp']] as const) {
      const response = await upload(bytes, 'image/png')
      expect(response.statusCode).toBe(201)
      expect(response.json()).toEqual({ url: `/api/images/${sha(bytes)}.${ext}` })
    }
  })

  it('C2: the same bytes twice answer the same URL and leave one file', async () => {
    const first = await upload(PNG, 'image/png')
    const second = await upload(PNG, 'image/png')

    expect(second.statusCode).toBe(201)
    expect(second.json()).toEqual(first.json())
    expect(readdirSync(dir).filter((name) => !name.startsWith('.'))).toEqual([`${sha(PNG)}.png`])
  })

  it('C4: refuses a type that is not an image with 415, and writes nothing', async () => {
    const response = await upload(Buffer.from('hello'), 'text/plain')

    expect(response.statusCode).toBe(415)
    expect(readdirSync(dir)).toEqual([])
  })

  it('C4: refuses bytes that are no supported image (an SVG included) with 415', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    for (const [bytes, type] of [[Buffer.from('not an image'), 'image/png'], [svg, 'image/svg+xml']] as const) {
      expect((await upload(bytes, type)).statusCode).toBe(415)
    }
    expect(readdirSync(dir)).toEqual([])
  })

  it('C4: refuses an image above 10 MB with 413, and writes nothing', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)])
    const response = await upload(big, 'image/png')

    expect(response.statusCode).toBe(413)
    expect(readdirSync(dir)).toEqual([])
  })

  it('creates the directory on the first upload', async () => {
    const nested = join(dir, 'images')
    app = buildApp({ db: openDatabase(':memory:'), zone: UTC, imagesDir: nested })

    expect((await upload(PNG, 'image/png')).statusCode).toBe(201)
    expect(readdirSync(nested)).toEqual([`${sha(PNG)}.png`])
  })
})

describe('GET /images/:name', () => {
  it('C3: serves the stored bytes with their content-type, cached for good', async () => {
    const { url } = (await upload(JPEG, 'image/jpeg')).json() as { url: string }
    const response = await app.inject({ method: 'GET', url: url.replace('/api', '') })

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toBe('image/jpeg')
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(response.rawPayload).toEqual(JPEG)
  })

  it('C3: answers 400 for a name outside <sha256>.<ext>, a traversal included', async () => {
    for (const name of ['..%2F..%2Fetc%2Fpasswd', 'abc.png', `${sha(PNG)}.svg`, `${sha(PNG).toUpperCase()}.png`]) {
      const response = await app.inject({ method: 'GET', url: `/images/${name}` })
      expect(response.statusCode, name).toBe(400)
    }
  })

  it('C3: answers 404 for a well-formed name with no file', async () => {
    const response = await app.inject({ method: 'GET', url: `/images/${sha(PNG)}.png` })

    expect(response.statusCode).toBe(404)
    expect(response.json()).toEqual({ error: 'imagem não encontrada' })
  })
})
