import { createEntry, deleteEntry, queryEntries, systemClock, updateEntry, uuidIds } from '@dailly/domain'
import { UTC } from '@dailly/periods'
import { API_CONFIG } from '../adapters/api.js'
import { httpEntryRepository } from '../adapters/http-entry-repository.js'
import { httpLabelsClient } from '../adapters/http-labels-client.js'
import { httpPropertiesClient } from '../adapters/http-properties-client.js'
import { httpRequestsClient } from '../adapters/http-requests-client.js'
import { httpImagesClient } from '../adapters/http-images-client.js'
import { httpTasksClient } from '../adapters/http-tasks-client.js'
import { httpProgramsClient } from '../adapters/http-programs-client.js'
import { httpVaultClient } from '../adapters/http-vault-client.js'
import { mountShell } from './mount.js'
import { MODULES } from './modules.js'
import './styles.css'

/**
 * The composition root of the renderer.
 *
 * This is the only file that knows every concrete choice at once: that the
 * store is reached over HTTP, that ids are UUIDs, that time comes from the
 * system. Everything below it receives those choices and could receive others —
 * which is what makes the modules testable without a server and the domain
 * testable without either.
 */
const host = document.querySelector<HTMLElement>('#app')!

async function boot(): Promise<void> {
  const config = API_CONFIG
  /** One labels client for every module that puts the global labels on an Entry (card #46). */
  const labels = httpLabelsClient({ config })
  // One client for both editors that take a pasted image: the Daily Log and the Tasks.
  const images = httpImagesClient({ config })
  const entries = httpEntryRepository({ config })

  // The zone belongs to the API process (ADR 0007), so the renderer asks rather
  // than assumes. If the API is not up we fall back to UTC and carry on: a
  // timeline in the wrong zone is bad, a blank screen is worse, and the
  // indicator on screen will not be claiming something false for long — the
  // first request will fail visibly.
  let zone = UTC
  try {
    const health = (await fetch(`${config.baseUrl}/health`)).json() as Promise<{ zone?: string }>
    zone = (await health).zone ?? UTC
  } catch {
    zone = UTC
  }

  await mountShell(host, {
    modules: MODULES,
    deps: {
      shared: { zone, now: systemClock.now },
      own: {
        'daily-log': {
          createEntry: createEntry({ entries, clock: systemClock, ids: uuidIds }),
          queryEntries: queryEntries({ entries }),
          updateEntry: updateEntry({ entries, clock: systemClock }),
          deleteEntry: deleteEntry({ entries }),
          labels,
          properties: httpPropertiesClient({ config }),
          images,
        },
        requests: {
          requests: httpRequestsClient({ config }),
          ids: uuidIds,
          vault: httpVaultClient({ config }),
        },
        // The Daily Log's labels: one client, the same labels on entries and tasks (RN13).
        tasks: { tasks: httpTasksClient({ config }), labels, programs: httpProgramsClient({ config }), images },
      },
    },
  })
}

void boot()
