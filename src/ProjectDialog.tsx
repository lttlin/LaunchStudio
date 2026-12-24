import { useEffect, useRef, useState } from 'react'
import { Download, FolderOpen } from 'lucide-react'
import { Dialog, useT } from './components.tsx'
import { openProjectFile, projectFile } from './projectFile.ts'
import { titleOf, type Project } from './project.ts'
import { hydrate } from './storage.ts'
import type { Assets } from './render/video.ts'

export type ProjectAction = 'openProject' | 'saveProject'

function problem(error: unknown) {
  return error instanceof Error && error.message === 'projectTooLarge'
    ? 'projectTooLarge'
    : 'invalidProject'
}

export function ProjectDialog({
  action,
  project,
  restore,
  close,
}: {
  action: ProjectAction
  project: Project
  restore: (loaded: Project, assets: Assets) => void
  close: () => void
}) {
  const t = useT()
  const opening = action === 'openProject'
  const [url, setUrl] = useState('')
  const [error, setError] = useState<ReturnType<typeof problem>>()
  const [reading, setReading] = useState(false)
  const [ready, setReady] = useState<{ project: Project; assets: Assets }>()
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (opening) return
    let link = ''
    try {
      link = URL.createObjectURL(projectFile(project))
      setUrl(link)
      setError(undefined)
    } catch (err) {
      setUrl('')
      setError(problem(err))
    }
    return () => {
      if (link) URL.revokeObjectURL(link)
    }
  }, [opening, project])

  async function inspect(file: File) {
    setReading(true)
    setReady(undefined)
    setError(undefined)
    try {
      const loaded = await openProjectFile(file)
      // Decode separately. A cancelled or corrupt import must never change the editor.
      const assets: Assets = new Map()
      await hydrate(loaded, assets)
      setReady({ project: loaded, assets })
    } catch (err) {
      setError(problem(err))
    } finally {
      setReading(false)
    }
  }
  const info = opening ? ready?.project : project
  return (
    <Dialog title={t(action)} close={close}>
      <div className="project-file">
        <p>{t(opening ? 'replace' : 'projectPrivacy')}</p>
        {opening && (
          <>
            <input
              hidden
              ref={picker}
              type="file"
              accept=".launchstudio,application/json"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void inspect(file)
              }}
            />
            <button className="plain" disabled={reading} onClick={() => picker.current?.click()}>
              <FolderOpen size={16} />
              {t('chooseProject')}
            </button>
          </>
        )}
        <div role="status" aria-live="polite">
          {reading && <p>{t('readingProject')}</p>}
          {error && <p className="error">{t(error)}</p>}
          {info && !error && (
            <div className="file-details">
              <strong dir="auto">{titleOf(info, t)}</strong>
              <span>
                {info.ratio} · {info.duration}
                {t('seconds')} · {t('images')} {info.images.length}
              </span>
            </div>
          )}
        </div>
        <div className="row end">
          <button className="plain" onClick={close}>
            {t('cancel')}
          </button>
          {opening ? (
            <button
              className="primary"
              disabled={!ready}
              onClick={() => ready && restore(ready.project, ready.assets)}
            >
              {t('openProject')}
            </button>
          ) : (
            url && (
              <a href={url} className="primary" download="LaunchStudio.launchstudio">
                <Download size={16} />
                {t('download')}
              </a>
            )
          )}
        </div>
      </div>
    </Dialog>
  )
}
