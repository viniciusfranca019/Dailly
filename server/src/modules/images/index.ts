import type { ServerModule } from '../../shell/module.js'
import { fileImageStore, type ImageStore } from './image-store.js'
import { registerImageRoutes } from './routes.js'

/**
 * Images pasted into the whiteboard, kept as files next to the database and
 * not inside it: a screenshot is hundreds of KB, and every daily backup of the
 * SQLite would carry them all again. No table either: the entry's markdown
 * (`![](/api/images/<name>)`) is already the reference.
 */
export const imagesModule: ServerModule<ImageStore> = {
  id: 'images',
  migrations: [],
  provide: ({ imagesDir }) => fileImageStore(imagesDir),
  register: (app, _deps, store) => registerImageRoutes(app, store),
}
