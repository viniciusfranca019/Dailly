import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** The formats a screenshot or a photo comes in. SVG stays out: it is a document that runs script. */
export const IMAGE_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
} as const

export type ImageExtension = keyof typeof IMAGE_TYPES

/** `<sha256>.<ext>`: the only shape a stored image's name ever has. */
export const IMAGE_NAME = /^[0-9a-f]{64}\.(png|jpg|gif|webp)$/

export interface ImageStore {
  /** Stores the bytes and answers the file's name; `undefined` when they are no supported image. */
  save(bytes: Buffer): string | undefined
  /** The bytes of a stored image, or `undefined` when there is none by that name. */
  read(name: string): Buffer | undefined
}

/**
 * The extension from the bytes' own signature, never from the declared type:
 * the header is the client's word, the bytes are the file.
 */
export function sniffImage(bytes: Buffer): ImageExtension | undefined {
  const starts = (signature: readonly number[] | string, at = 0) =>
    bytes.subarray(at, at + signature.length).equals(Buffer.from(signature as never))
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png'
  if (starts([0xff, 0xd8, 0xff])) return 'jpg'
  if (starts('GIF87a') || starts('GIF89a')) return 'gif'
  if (starts('RIFF') && starts('WEBP', 8)) return 'webp'
  return undefined
}

/**
 * Images as files in one directory, named after the sha256 of their content.
 *
 * The name being the content is what makes the backup simple: a file never
 * changes once written, so a backup only ever adds, and the same screenshot
 * pasted twice is one file. The write goes to a temporary name first and is
 * renamed in place, so a crash never leaves half an image under a real name.
 */
export function fileImageStore(dir: string): ImageStore {
  return {
    save(bytes) {
      const ext = sniffImage(bytes)
      if (!ext) return undefined
      const name = `${createHash('sha256').update(bytes).digest('hex')}.${ext}`
      mkdirSync(dir, { recursive: true })
      const partial = join(dir, `.${name}.partial`)
      writeFileSync(partial, bytes)
      renameSync(partial, join(dir, name))
      return name
    },
    read(name) {
      if (!IMAGE_NAME.test(name)) return undefined
      try {
        return readFileSync(join(dir, name))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
        throw error
      }
    },
  }
}
