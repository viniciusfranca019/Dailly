import type { ImageBlock } from '../blocks.js'
import type { BlockDefinition } from '../registry.js'

/**
 * An image pasted into the board: `![alt](/api/images/<sha256>.<ext>)`.
 *
 * Only images the diary's own API stored are a block. Any other `![](…)` stays
 * a paragraph, as text: an image from another origin would be loaded every
 * time the entry opens, telling that server when the diary is read.
 */
const IMAGE = /^!\[([^\]]*)\]\((\/api\/images\/[0-9a-f]{64}\.(?:png|jpg|gif|webp))\)$/

export const imageDefinition: BlockDefinition<ImageBlock> = {
  type: 'image',
  priority: 5,
  match: (line) => IMAGE.exec(line.trimEnd()),
  parse: ({ match, children, nextId }) => ({
    type: 'image',
    id: nextId(),
    text: match[1]!,
    src: match[2]!,
    children,
    collapsed: false,
  }),
  serialize: (block) => `![${block.text}](${block.src})`,
}
