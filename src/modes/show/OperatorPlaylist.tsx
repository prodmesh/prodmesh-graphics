import { useEffect, useRef, useState } from 'react'
import type { SectionedItem } from './useRundown'
import type { ItemDestination } from './types'
import { renderThumbnail, thumbnailKey } from './thumbnail'

export type OperatorView = 'advanced' | 'songs' | 'message'

function Thumbnail({ item, destination }: { item: SectionedItem; destination?: ItemDestination }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const key = thumbnailKey(item, destination)
  useEffect(() => {
    let cancelled = false
    setProblem(null); setReady(false)
    const generate = () => {
      void renderThumbnail(item, destination).then(frame => {
        if (cancelled || !canvas.current) return
        canvas.current.width = frame.width; canvas.current.height = frame.height
        const context = canvas.current.getContext('2d')
        if (!context) throw Error('Content preview is unavailable in this browser.')
        context.putImageData(new ImageData(new Uint8ClampedArray(frame.pixels),frame.width,frame.height),0,0)
        setReady(true)
      }).catch(e=>{ if(!cancelled) setProblem(String(e instanceof Error ? e.message : e)) })
    }
    let observer: IntersectionObserver | undefined
    if (typeof IntersectionObserver === 'undefined') generate()
    else {
      observer = new IntersectionObserver(entries=>{
        if(entries.some(e=>e.isIntersecting)){ observer?.disconnect(); generate() }
      },{rootMargin:'100px'})
      if(canvas.current) observer.observe(canvas.current)
    }
    return ()=>{cancelled=true;observer?.disconnect()}
    // Content identity is canonicalized separately; rebuilt array/object props
    // must not repeatedly create GPU work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[key])
  return <div className="operator-thumbnail">
    <canvas ref={canvas} aria-label={`Content preview: ${item.label}`} style={{ visibility: ready ? 'visible' : 'hidden' }}/>
    {!ready && <span>{problem ?? 'Generating content preview…'}</span>}
  </div>
}

export function OperatorPlaylist({ items, view, cursor, onAir, follow, reachable, outputName, onSelect }: {
  items: SectionedItem[]; view: Exclude<OperatorView,'advanced'>; cursor: string | null | undefined
  onAir: Set<string>; follow: boolean; reachable: boolean; outputName: string
  onSelect: (entry: string)=>void
}) {
  const [treatment, setTreatment] = useState(0)
  const choices = items.find(i=>i.destinations?.length)?.destinations ?? []
  return <section className={`operator-playlist operator-playlist--${view}`} aria-label={`${view === 'songs' ? 'Songs' : 'Message'} playlist`}>
    <div className="operator-playlist__heading">
      <span>{view === 'songs' ? 'Read the words. Follow the arrangement.' : 'Content previews · not confirmed output'}</span>
      {view === 'message' && choices.length>1 && <label>Preview treatment <select aria-label="Preview treatment" value={treatment}
        onChange={e=>setTreatment(Number(e.target.value))}>
        {choices.map((d,i)=><option key={i} value={i}>{d.screen_name ?? `${d.output} · ${d.layer}`}{d.mode==='on_request' ? ' · on request':''}</option>)}
      </select></label>}
    </div>
    <div className="operator-playlist__cards">
      {items.map((item,i)=>{
        const selected=cursor===item.entry_id
        const live=onAir.has(item.id)
        const words=Object.values(item.data ?? {}).filter(v=>typeof v==='string' && !v.startsWith('blake3:')).join('\n')
        const destination=item.destinations?.[treatment] ?? item.destinations?.[0]
        return <button key={item.entry_id} type="button" disabled={!reachable}
          className={`operator-card${selected ? ' operator-card--selected':''}`}
          aria-label={`${follow ? 'Take' : 'Select'} ${item.label}`}
          aria-pressed={selected} onClick={()=>onSelect(item.entry_id)}>
          <span className="operator-card__top"><span>{String(i+1).padStart(2,'0')} · {item.section ?? 'Slide'}</span>
            {live && <span className="operator-card__live">Confirmed on {outputName}</span>}
          </span>
          {view === 'message' ? <Thumbnail item={item} destination={destination}/> : <span className="operator-card__words">{words || item.label}</span>}
          <strong>{item.label}</strong>
          <span className="operator-card__foot">{selected ? (follow ? 'Selected · navigation takes' : 'Selected · press Take') : (follow ? 'Click to take' : 'Click to select')}
            {view==='message' && <span>Preview: {destination?.screen_name ?? destination?.output ?? outputName}{destination?.blank ? ' · blank':''}</span>}
          </span>
        </button>
      })}
    </div>
  </section>
}
