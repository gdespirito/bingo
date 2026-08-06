import 'fake-indexeddb/auto'
import { Blob as NodeBlob } from 'node:buffer'
import { Blob as HappyDomBlob } from 'happy-dom'
import { beforeEach, vi } from 'vitest'

// heic2any uses Web Workers which are not available in happy-dom
vi.mock('heic2any', () => ({ default: vi.fn() }))

// happy-dom's Blob isn't recognized by Node's structuredClone, which fake-indexeddb
// uses internally to store values. Without this, putting a Blob into IndexedDB
// silently drops its binary data. Node's own Blob clones correctly.
globalThis.Blob = NodeBlob as unknown as typeof Blob

// The override above breaks the other direction: happy-dom's own FormData
// (used when the app posts a voice ZIP as multipart) checks `value instanceof`
// against ITS internal Blob class, not the one now sitting at globalThis.Blob,
// so a real Blob gets silently stringified instead of attached as a file. Link
// both classes so `instanceof` recognizes either one regardless of which
// global was in scope when the object was created. One direction can reuse
// the real prototype chain; the other needs a custom hasInstance because two
// prototype chains can't point at each other (cyclic __proto__ throws).
Object.setPrototypeOf(NodeBlob.prototype, HappyDomBlob.prototype)
Object.defineProperty(NodeBlob, Symbol.hasInstance, {
  configurable: true,
  value: (instance: unknown) =>
    NodeBlob.prototype.isPrototypeOf(instance as object) ||
    HappyDomBlob.prototype.isPrototypeOf(instance as object),
})

beforeEach(() => {
  localStorage.clear()
})
