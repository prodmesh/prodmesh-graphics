// Content previews only. Never connected to cue delivery or on-air state.
import { get } from '../../lib/api'
import { authHeaders } from '../../lib/identity'
import type { Item, ItemDestination } from './types'

type Wasm = typeof import('../../wasm/pmg_wasm.js')
type Session = Awaited<ReturnType<Wasm['DesignSession']['create']>>
type Frame = { pixels: Uint8ClampedArray; width: number; height: number }
let modulePromise: Promise<Wasm> | undefined
let session: Session | undefined
let sessionFonts = ''
let tail: Promise<unknown> = Promise.resolve()
const frames = new Map<string, Promise<Frame>>()
const revisions = new Map<string, Promise<{ doc: Record<string, unknown>; fonts: Uint8Array[]; images: Record<string, Uint8Array>; fontKey: string }>>()

export function thumbnailKey(item: Item, destination?: ItemDestination): string {
  const data = Object.fromEntries(Object.entries(item.data ?? {}).sort(([a], [b]) => a.localeCompare(b)))
  return JSON.stringify([destination?.template_rev ?? item.template_rev, destination?.blank ?? false, data])
}

async function bytes(hash: string) {
  const response = await fetch('/cas/' + encodeURIComponent(hash), { headers: authHeaders(), signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw Error('A preview asset is unavailable.')
  const length = Number(response.headers.get('content-length') ?? 0)
  if (length > 32 * 1024 * 1024) throw Error('This asset is too large for an operator preview.')
  return new Uint8Array(await response.arrayBuffer())
}

async function wasm() {
  modulePromise ??= import('../../wasm/pmg_wasm.js').then(async m => { await m.default(); return m })
  return modulePromise
}

async function revision(rev: string) {
  let found = revisions.get(rev)
  if (!found) {
    found = (async () => {
      const info = await get<{ mirror_hash: string | null }>('/api/template-revisions/' + encodeURIComponent(rev))
      if (!info.mirror_hash) throw Error('This revision has no preview document.')
      const doc = JSON.parse(new TextDecoder().decode(await bytes(info.mirror_hash))) as Record<string, unknown>
      const m = await wasm()
      if (m.compile_template(JSON.stringify(doc)).template_rev !== rev) throw Error('Preview document does not match the pinned revision.')
      // Broadcast video and live timers are not still pictures; fail honestly,
      // rather than turning the designer's video plate into a claimed thumbnail.
      const encoded = JSON.stringify(doc)
      if (/"kind":"video"|"type":"timer"/.test(encoded)) throw Error('Video or timer preview unavailable; use confirmed program.')
      const assets = (doc.assets ?? []) as { hash: string; kind: string }[]
      const fontRefs = (doc.fonts ?? []) as { asset?: string }[]
      const hashes = [...new Set([...fontRefs.flatMap(f => f.asset ? [f.asset] : []), ...assets.filter(a => a.kind === 'font').map(a => a.hash)])]
      if (fontRefs.length && !hashes.length) throw Error('Preview needs the template’s bundled fonts.')
      const fonts = await Promise.all(hashes.map(bytes))
      const images = Object.fromEntries(await Promise.all(assets.filter(a => a.kind === 'image').map(async a => [a.hash, await bytes(a.hash)])))
      return { doc, fonts, images, fontKey: hashes.join(',') }
    })()
    revisions.set(rev, found)
    found.catch(() => revisions.delete(rev))
    if (revisions.size > 24) revisions.delete(revisions.keys().next().value!)
  }
  return found
}

export function renderThumbnail(item: Item, destination?: ItemDestination): Promise<Frame> {
  const key = thumbnailKey(item, destination)
  const hit = frames.get(key)
  if (hit) return hit
  const task = tail.catch(() => {}).then(async () => {
    if (destination?.blank) throw Error('This destination is deliberately blank.')
    const rev = destination?.template_rev ?? item.template_rev
    const { doc, fonts, images: templateImages, fontKey } = await revision(rev)
    const images = { ...templateImages }
    // Item-bound stills use the same CAS addresses as the node. Do not fetch
    // whole broadcast clips merely to make a card.
    const values = Object.values(item.data ?? {}).filter((v): v is string => typeof v === 'string' && v.startsWith('blake3:'))
    if (values.length) {
      const assets = await get<{ assets: { hash: string; kind: string }[] }>('/api/assets')
      for (const h of values) {
        if (assets.assets.find(a => a.hash === h)?.kind !== 'image') throw Error('Media preview unavailable; use confirmed program.')
        images[h] = await bytes(h)
      }
    }
    const data = JSON.stringify(Object.fromEntries(Object.entries(item.data ?? {}).map(([k,v]) => [k,String(v)])))
    const hashes = Object.keys(images)
    const blobs = hashes.map(h=>images[h]!)
    const m = await wasm()
    if (!session || fontKey !== sessionFonts) {
      session?.free(); session = undefined
      session = await m.DesignSession.create(JSON.stringify(doc), data, fonts, hashes, blobs)
      sessionFonts = fontKey
    } else session.rearm(JSON.stringify(doc), data, hashes, blobs)
    if (session.degraded) throw Error('Preview is incomplete; check its assets.')
    const raw = await session.renderFrame(undefined, 0)
    const width = 320
    const height = Math.max(1, Math.round(width * session.height / session.width))
    const pixels = new Uint8ClampedArray(width * height * 4)
    // Downsample raw renderer bytes; no canvas readback or color-profile round trip.
    for (let y=0;y<height;y++) for(let x=0;x<width;x++) {
      const from = (Math.floor(y * session.height / height) * session.width + Math.floor(x * session.width / width)) * 4
      pixels.set(raw.subarray(from,from+4),(y*width+x)*4)
    }
    return { pixels, width, height }
  })
  tail = task
  frames.set(key,task)
  task.catch(()=>frames.delete(key))
  if (frames.size>48) frames.delete(frames.keys().next().value!)
  return task
}
