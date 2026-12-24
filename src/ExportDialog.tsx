import { useEffect, useState } from 'react'
import { CircleCheck, Download, TriangleAlert } from 'lucide-react'
import { Dialog } from './components.tsx'
import { fps, sizes } from './project.ts'
import type { Video } from './render/video.ts'

export function ExportDialog({ video, close }: { video: Video; close: () => void }) {
  const { p, t } = video
  const [progress, setProgress] = useState(0)
  const [failure, setFailure] = useState<'unsupported' | 'exportError'>()
  const [result, ready] = useState<{ url: string; ext: string }>()
  const [run, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let url = ''
    async function render() {
      try {
        const { encode } = await import('./export.ts')
        const { blob, ext } = await encode(video, controller.signal, setProgress)
        if (!controller.signal.aborted) {
          url = URL.createObjectURL(blob)
          ready({ url, ext })
        }
      } catch (e) {
        if (controller.signal.aborted) return
        setFailure(
          e instanceof Error && e.message === 'unsupported' ? 'unsupported' : 'exportError',
        )
      }
    }
    void render()
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [video, run])
  const filename = p.name.replace(/[^\p{L}\p{N}_-]/gu, '-') || 'LaunchStudio'
  return (
    <Dialog title={t(result ? 'done' : failure ? 'export' : 'exporting')} close={close}>
      <p>
        {sizes[p.ratio].join(' × ')} · {fps} fps · {p.duration}
        {t('seconds')}
      </p>
      <small>{t('exportHint')}</small>
      {failure ? (
        <p className="error">
          <TriangleAlert /> {t(failure)}
        </p>
      ) : result ? (
        <div className="row spread result">
          <CircleCheck />
          <a
            className="primary"
            href={result.url}
            download={filename + '-' + p.duration + 's.' + result.ext}
          >
            <Download />
            {t('download')} {result.ext.toUpperCase()}
          </a>
        </div>
      ) : (
        <div className="row result">
          <progress value={progress} max={1} />
          {Math.floor(progress * 100)}%
        </div>
      )}
      {!result && (
        <div className="row end">
          <button className="plain" onClick={close}>
            {t('cancel')}
          </button>
          {failure === 'exportError' && (
            <button
              className="primary"
              onClick={() => {
                setFailure(undefined)
                setProgress(0)
                retry(run + 1)
              }}
            >
              {t('retry')}
            </button>
          )}
        </div>
      )}
    </Dialog>
  )
}
