/**
 * zip.ts — the ~100 lines of ZIP needed to read a .docx / .odt.
 *
 * Both formats are a ZIP with one XML file that matters, so a dependency for
 * this would be a dependency for one file lookup. Deflate is done by the
 * platform (`DecompressionStream`, in every current browser and Node ≥ 18), so
 * what is left is the container: find the central directory, locate the entry,
 * hand back its bytes.
 *
 * Deliberately partial — this reads archives, it does not write them, and it
 * ignores ZIP64, encryption and multi-disk. An office document that needs any
 * of those is out of scope, and says so instead of half-working.
 */

const SIG_EOCD = 0x06054b50
const SIG_CENTRAL = 0x02014b50
const SIG_LOCAL = 0x04034b50

export interface ZipEntry {
  name: string
  /** 0 = stored, 8 = deflate. Anything else we refuse. */
  method: number
  offset: number
  compressedSize: number
  size: number
}

/** True when these bytes start like a ZIP archive (`PK\x03\x04`). */
export function looksLikeZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
}

/** The archive's table of contents, by entry name. */
export function readZipDirectory(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocd = findEocd(view)
  if (eocd < 0) throw new Error('not a zip archive')

  const count = view.getUint16(eocd + 10, true)
  let pos = view.getUint32(eocd + 16, true)
  const entries = new Map<string, ZipEntry>()

  for (let i = 0; i < count; i++) {
    if (pos + 46 > view.byteLength || view.getUint32(pos, true) !== SIG_CENTRAL) break
    const method = view.getUint16(pos + 10, true)
    const compressedSize = view.getUint32(pos + 20, true)
    const size = view.getUint32(pos + 24, true)
    const nameLen = view.getUint16(pos + 28, true)
    const extraLen = view.getUint16(pos + 30, true)
    const commentLen = view.getUint16(pos + 32, true)
    const offset = view.getUint32(pos + 42, true)
    const name = utf8(bytes.subarray(pos + 46, pos + 46 + nameLen))
    entries.set(name, { name, method, offset, compressedSize, size })
    pos += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

/** One entry's bytes, inflated when it needs to be. */
export async function readZipEntry(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(entry.offset, true) !== SIG_LOCAL) throw new Error(`broken entry: ${entry.name}`)
  const nameLen = view.getUint16(entry.offset + 26, true)
  const extraLen = view.getUint16(entry.offset + 28, true)
  const start = entry.offset + 30 + nameLen + extraLen
  const raw = bytes.subarray(start, start + entry.compressedSize)

  if (entry.method === 0) return raw
  if (entry.method !== 8) throw new Error(`unsupported compression (${entry.method}) in ${entry.name}`)
  return inflateRaw(raw)
}

/** Read one named entry as text, or null when the archive has no such file. */
export async function readZipText(bytes: Uint8Array, name: string): Promise<string | null> {
  const entry = readZipDirectory(bytes).get(name)
  if (!entry) return null
  return utf8(await readZipEntry(bytes, entry))
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('this runtime cannot inflate (no DecompressionStream)')
  }
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** The end-of-central-directory record, searched from the tail (it carries a
 *  comment of up to 64 KB after it). */
function findEocd(view: DataView): number {
  const min = Math.max(0, view.byteLength - 0xffff - 22)
  for (let i = view.byteLength - 22; i >= min; i--) {
    if (view.getUint32(i, true) === SIG_EOCD) return i
  }
  return -1
}

function utf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes)
}
