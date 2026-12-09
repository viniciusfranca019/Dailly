import { describe, expect, it } from 'vitest'
import { WhiteboardDocument, parse, serialize } from './index.js'
import type { ImageBlock } from './index.js'

/** The image block (C1, C5): one markdown line that points at a pasted image. */
const SHA = 'a'.repeat(64)
const SRC = `/api/images/${SHA}.png`
const LINE = `![](${SRC})`

describe('the image block', () => {
  it('C5: parses a line pointing at a pasted image into an image block', () => {
    const [block] = parse(`![print do erro](${SRC})`) as [ImageBlock]

    expect(block).toMatchObject({ type: 'image', src: SRC, text: 'print do erro' })
  })

  it('C5: writes the same line back, so opening and saving changes nothing', () => {
    const source = ['antes', LINE, `![alt](/api/images/${'b'.repeat(64)}.webp)`, 'depois'].join('\n')

    expect(serialize(parse(source))).toBe(source)
  })

  it('leaves an image of any other origin as a paragraph: the diary loads nothing from outside', () => {
    for (const line of ['![](https://example.com/x.png)', '![](/api/images/../x.png)', `![](/api/images/${SHA}.svg)`, `texto ${LINE}`]) {
      expect(parse(line)[0]!.type, line).toBe('paragraph')
    }
  })

  it('C1: insertAfter puts the parsed line right below the block and answers its id', () => {
    const doc = new WhiteboardDocument('primeiro\nsegundo')
    const first = doc.blocks[0]!.id

    const id = doc.insertAfter(first, LINE)

    expect(doc.toMarkdown()).toBe(['primeiro', LINE, 'segundo'].join('\n'))
    expect(doc.find(id!)).toMatchObject({ type: 'image', src: SRC })
  })

  it('insertAfter keeps the indent of a nested block', () => {
    const doc = new WhiteboardDocument('- pai\n  - filho')
    const child = doc.blocks[0]!.children[0]!.id

    doc.insertAfter(child, LINE)

    expect(doc.toMarkdown()).toBe(['- pai', '  - filho', `  ${LINE}`].join('\n'))
  })

  it('Backspace at the start of the block below an image removes the image, not its text', () => {
    const doc = new WhiteboardDocument(['antes', LINE, 'depois'].join('\n'))
    const after = doc.blocks[2]!

    const caret = doc.mergeWithPrevious(after.id)

    expect(doc.toMarkdown()).toBe('antes\ndepois')
    expect(caret).toEqual({ id: after.id, offset: 0 })
  })

  it('Backspace below an image nested at the end of the block above removes the image, never folds text into the alt', () => {
    const doc = new WhiteboardDocument(['- pai', '  - filho', `  ${LINE}`, 'depois'].join('\n'))
    const after = doc.blocks[1]!

    const caret = doc.mergeWithPrevious(after.id)

    expect(doc.toMarkdown()).toBe(['- pai', '  - filho', 'depois'].join('\n'))
    expect(caret).toEqual({ id: after.id, offset: 0 })
  })

  it('Backspace in the first child of an image changes nothing: the text stays a block of its own', () => {
    const source = [LINE, '  filho da imagem'].join('\n')
    const doc = new WhiteboardDocument(source)
    const child = doc.blocks[0]!.children[0]!

    const caret = doc.mergeWithPrevious(child.id)

    expect(doc.toMarkdown()).toBe(source)
    expect(caret).toEqual({ id: child.id, offset: 0 })
  })

  it('Backspace below a collapsed image removes only the image: its hidden children stay', () => {
    const doc = new WhiteboardDocument([LINE, '  filho importante', 'depois'].join('\n'))
    doc.setCollapsed(doc.blocks[0]!.id, true)
    const after = doc.blocks[1]!

    doc.mergeWithPrevious(after.id)

    expect(doc.toMarkdown()).toBe('filho importante\ndepois')
  })

  it('C5: a body that ends in an image reopens with an empty paragraph after it to type in, and the markdown is unchanged', () => {
    for (const source of [LINE, `antes\n${LINE}`]) {
      const doc = new WhiteboardDocument(source)

      expect(doc.blocks.at(-1)).toMatchObject({ type: 'paragraph', text: '' })
      expect(doc.toMarkdown()).toBe(source)
    }
  })

  it('C1: an image pasted into the last block gets an empty paragraph below it', () => {
    const doc = new WhiteboardDocument('texto')

    doc.insertAfter(doc.blocks[0]!.id, LINE)

    expect(doc.blocks.map((block) => block.type)).toEqual(['paragraph', 'image', 'paragraph'])
    expect(doc.toMarkdown()).toBe(`texto\n${LINE}`)
  })

  it('text typed into the paragraph after the image is kept', () => {
    const doc = new WhiteboardDocument(LINE)

    doc.setText(doc.blocks[1]!.id, 'nota')

    expect(doc.toMarkdown()).toBe(`${LINE}\nnota`)
  })

  it('C1: in a block with visible children, the image goes right under it, as its first child', () => {
    const doc = new WhiteboardDocument('- pai\n  - filho')

    doc.insertAfter(doc.blocks[0]!.id, LINE)

    expect(doc.toMarkdown()).toBe(['- pai', `  ${LINE}`, '  - filho'].join('\n'))
  })

  it('C1: pasted into an empty paragraph, the image takes its place instead of leaving a blank line', () => {
    const doc = new WhiteboardDocument(LINE)
    const second = `![](/api/images/${'b'.repeat(64)}.png)`

    doc.insertAfter(doc.blocks[1]!.id, second)

    expect(doc.toMarkdown()).toBe(`${LINE}\n${second}`)
    expect(doc.blocks.map((block) => block.type)).toEqual(['image', 'image', 'paragraph'])
  })
})
