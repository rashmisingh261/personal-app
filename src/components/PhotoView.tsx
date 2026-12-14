import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { backend } from '../data'

export function PhotoView({ path, alt }: { path: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    setUrl(null); setFailed(false)
    backend.photoUrl(path).then((u) => live && setUrl(u)).catch(() => live && setFailed(true))
    return () => { live = false }
  }, [path])
  if (failed) return <div className="mt-3 flex h-24 items-center justify-center gap-2 rounded-lg bg-stone-100 text-xs text-stone-500"><ImageOff className="h-4 w-4" /> Photo unavailable</div>
  if (!url) return <div className="mt-3 h-40 animate-pulse rounded-lg bg-stone-100" aria-label="Loading photo" />
  return <img src={url} alt={alt} loading="lazy" className="mt-3 max-h-72 w-full rounded-lg object-cover" />
}
