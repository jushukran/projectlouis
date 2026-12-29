import { unpack, type Packed } from '@/lib/move-pack'

/** Reads the files of moves3d/: the format of docs/FORMAT.md, packed (changed here, see src/lib/move-pack.ts). */

export type Sex = 'male' | 'female'
export type Vec3 = [number, number, number]

export interface Framing {
  center: Vec3
  from: Vec3
  height: number
  width: number
  radius?: number
}

export interface Header {
  layout: Record<string, [offset: number, bytes: number]>
  counts: number[]
  colors: number[]
}

export interface ClipHeader extends Header {
  rig: string
  fps: number
  steps: number[][]
  paths: Record<string, string>
  offsets?: string[]
  timings?: Record<string, string>
  overheadSwitch?: string
  prop?: string
  propJoints?: string[]
  stationary?: string
  /** Machines that stand still: name, position, and turn as a quaternion. */
  pieces?: [string, number, number, number, number, number, number, number][]
  /** Machine parts that move as they are. Their places are in the section `<path>Rigid`. */
  rigid?: string[]
  parts?: number[][]
  /** Height of a water surface. */
  water?: number
  shadows?: [number, number, number, number][]
  bounds?: [Vec3, Vec3]
  camera: Framing
  guides?: Record<string, Framing>
}

export interface RigHeader extends Header {
  joints: string[]
}

type Numbers = Float32Array | Uint16Array | Uint8Array
type Maker<T extends Numbers> = {
  new (buffer: ArrayBuffer, offset: number, length: number): T
  BYTES_PER_ELEMENT: number
}

export class Asset<H extends Header = Header> {
  constructor(
    readonly header: H,
    private readonly bytes: ArrayBuffer,
    private readonly start = 0,
  ) {}

  has(key: string) {
    return key in this.header.layout
  }

  array<T extends Numbers>(key: string, Type: Maker<T>): T {
    const span = this.header.layout[key]
    if (!span) throw new Error(`Missing section "${key}"`)
    const [offset, size] = span
    const from = this.start + offset
    if (offset < 0 || from + size > this.bytes.byteLength || size % Type.BYTES_PER_ELEMENT) {
      throw new Error(`Damaged section "${key}"`)
    }
    return new Type(this.bytes, from, size / Type.BYTES_PER_ELEMENT)
  }

  floats(key: string) {
    return this.array(key, Float32Array)
  }
}

export type Load = (url: string, signal?: AbortSignal) => Promise<Response>

async function get(load: Load, url: string, signal?: AbortSignal) {
  const response = await load(url, signal)
  if (!response.ok) throw new Error(`${response.status} for ${url}`)
  return response
}

async function read<H extends Header>(load: Load, path: string, signal?: AbortSignal) {
  const packed = (await get(load, `${path}.pack`, signal)).body!.pipeThrough(new DecompressionStream('gzip'))
  const { header, bytes } = unpack<H & Packed>(await new Response(packed).arrayBuffer())
  return new Asset<H>(header, bytes)
}

/** Fetches clips, and keeps the rigs and equipment that many clips share. */
export class Library {
  private readonly shared = new Map<string, Promise<Asset>>()

  constructor(
    readonly base: string,
    private readonly load: Load = (url, signal) => fetch(url, { signal }),
  ) {}

  clip(id: string, sex: Sex, signal?: AbortSignal) {
    return read<ClipHeader>(this.load, `${this.base}/clips/${id}-${sex}`, signal)
  }

  rig(name: string) {
    return this.pair('rigs', name) as Promise<Asset<RigHeader>>
  }

  equipment(name: string) {
    return this.pair('equipment', name)
  }

  async picture(sex: Sex) {
    return (await get(this.load, `${this.base}/skins/${sex}.jpg`)).blob()
  }

  private pair(folder: string, name: string) {
    const path = `${this.base}/${folder}/${name}`
    let asset = this.shared.get(path)
    if (!asset) {
      asset = read<Header>(this.load, path)
      // A failed download may be tried again.
      asset.catch(() => this.shared.delete(path))
      this.shared.set(path, asset)
    }
    return asset
  }
}
