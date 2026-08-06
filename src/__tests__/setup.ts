import 'fake-indexeddb/auto'
import { Blob as NodeBlob } from 'node:buffer'
import { beforeEach, vi } from 'vitest'

// heic2any uses Web Workers which are not available in happy-dom
vi.mock('heic2any', () => ({ default: vi.fn() }))

// happy-dom's Blob isn't recognized by Node's structuredClone, which fake-indexeddb
// uses internally to store values. Without this, putting a Blob into IndexedDB
// silently drops its binary data. Node's own Blob clones correctly.
globalThis.Blob = NodeBlob as unknown as typeof Blob

beforeEach(() => {
  localStorage.clear()
})
