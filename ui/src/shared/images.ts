/**
 * A port das imagens coladas no whiteboard: guarda os bytes e devolve a URL
 * que a linha `![](url)` aponta. Comum a todo módulo que tem um editor (o
 * Daily Log e o Tasks), por isso mora no `SharedDeps`.
 */
export interface ImagesPort {
  /** Rejeita quando o servidor recusa (tipo, tamanho) ou não atende. */
  upload(file: Blob): Promise<string>
}

/**
 * What a screen hands the whiteboard as `pasteImage`: the upload, with its
 * failure turned into a line the screen shows (`report`) instead of a
 * rejection nobody catches. `report(null)` clears the line on success.
 */
export function pasteImageWith(
  images: ImagesPort,
  report: (message: string | null) => void,
): (file: File) => Promise<string | undefined> {
  return async (file) => {
    try {
      const url = await images.upload(file)
      report(null)
      return url
    } catch (cause) {
      report(`não consegui colar a imagem: ${cause instanceof Error ? cause.message : String(cause)}`)
      return undefined
    }
  }
}
