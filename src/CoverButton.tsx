import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Camera, CircleCheck, LoaderCircle, TriangleAlert, X } from 'lucide-react'
import { IconButton } from './components.tsx'
import { coverFilename, downloadCover, frameReady, renderCover } from './cover.ts'
import { sizes, timecode } from './project.ts'
import type { Video } from './render/video.ts'

type Notice =
  | { kind: 'coverWorking' | 'coverMissing' | 'coverChanged' | 'coverError' }
  | { kind: 'coverReady' | 'coverBlocked'; url: string; at: number }

type Props = {
  video: Video
  time: number
  empty: boolean
  preparing: boolean
}

export function CoverButton({ video, time, empty, preparing }: Props) {
  const { t, p } = video
  const [notice, setNotice] = useState<Notice>()
  const request = useRef(0)
  const working = notice?.kind === 'coverWorking'
  const url = notice && 'url' in notice ? notice.url : undefined

  // Editing, replacing assets or translating the demo invalidates an in-flight
  // result. Seeking and playback leave the frame captured at click time intact.
  useLayoutEffect(() => {
    setNotice((previous) =>
      previous?.kind === 'coverWorking' ? { kind: 'coverChanged' } : undefined,
    )
    return () => {
      request.current++
    }
  }, [video, preparing])
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url)
  }, [url])
  useEffect(() => {
    if (notice?.kind !== 'coverReady') return
    const timer = window.setTimeout(() => setNotice(undefined), 12000)
    return () => window.clearTimeout(timer)
  }, [notice])

  async function capture() {
    if (working || preparing || empty) return
    if (!frameReady(video, time)) {
      setNotice({ kind: 'coverMissing' })
      return
    }
    const id = ++request.current
    setNotice({ kind: 'coverWorking' })
    try {
      const png = await renderCover(video, time)
      if (id !== request.current) return
      const url = URL.createObjectURL(png)
      const started = downloadCover(url)
      // Browser policy may block an automatic download without throwing.
      // Offer the exact same blob as a direct link in either case.
      setNotice({ kind: started ? 'coverReady' : 'coverBlocked', url, at: time })
    } catch {
      if (id === request.current) setNotice({ kind: 'coverError' })
    }
  }

  const label = t(preparing ? 'coverWaiting' : working ? 'coverWorking' : 'exportCover')
  return (
    <div className="cover">
      <button
        type="button"
        className="plain cover-trigger"
        disabled={empty || preparing || working}
        aria-label={label}
        aria-busy={working || preparing}
        title={label + ' · ' + sizes[p.ratio].join(' × ')}
        onClick={capture}
      >
        {working || preparing ? <LoaderCircle size={16} className="spin" /> : <Camera size={16} />}
        <span>{t('exportCover')}</span>
        <span aria-hidden="true">PNG</span>
      </button>
      <div role="status" aria-live="polite" aria-atomic="true">
        {notice && !working && (
          <div className="cover-notice">
            {notice.kind === 'coverReady' ? <CircleCheck /> : <TriangleAlert />}
            <div>
              <strong>{t(notice.kind)}</strong>
              {'url' in notice ? (
                <>
                  <small>
                    {sizes[p.ratio].join(' × ')} · {timecode(notice.at)}
                  </small>
                  <a href={notice.url} download={coverFilename}>
                    {t('download')} PNG
                  </a>
                </>
              ) : (
                <button type="button" onClick={capture}>
                  {t('retry')}
                </button>
              )}
            </div>
            <IconButton label={t('close')} onClick={() => setNotice(undefined)}>
              <X size={15} />
            </IconButton>
          </div>
        )}
      </div>
    </div>
  )
}
