/**
 * The port for images pasted into a whiteboard: stores the bytes and answers
 * the URL the `![](url)` line points at. The Daily Log and the Tasks each
 * declare it in their own deps; the root builds one client for both.
 */
export interface ImagesPort {
  /** Rejects when the server refuses (type, size) or does not answer. */
  upload(file: Blob): Promise<string>
}

/**
 * What a screen hands the whiteboard as `pasteImage`: the upload, with its
 * failure turned into a line the screen shows (`report`) instead of a
 * rejection nobody catches. A success leaves the screen's error line alone:
 * it may be about something else.
 */
export function pasteImageWith(
  images: ImagesPort,
  report: (message: string) => void,
): (file: File) => Promise<string | undefined> {
  return async (file) => {
    try {
      return await images.upload(file)
    } catch (cause) {
      report(`não consegui colar a imagem: ${cause instanceof Error ? cause.message : String(cause)}`)
      return undefined
    }
  }
}
