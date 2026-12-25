import { useEffect, useRef, useState } from 'react'
import { Download, FolderOpen } from 'lucide-react'
import { Dialog, useT } from './components.tsx'
import { openProjectFile, projectFile, usedAssets } from './projectFile.ts'
import { titleOf, type Project } from './project.ts'
import { hydrate } from './storage.ts'
import type { Assets } from './render/video.ts'

export type ProjectAction = 'openProject' | 'saveProject'

function problem(error: unknown, fallback: 'invalidProject' | 'saveProjectError') {
  return error instanceof Error && error.message === 'projectTooLarge'
    ? 'projectTooLarge'
    : fallback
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
  const [usedOnly, setUsedOnly] = useState(false)
  const [download, setDownload] = useState<{ url: string; project: Project; usedOnly: boolean }>()
  // Never offer the previous backup while a different copy is being prepared.
  const url = download?.project === project && download.usedOnly === usedOnly ? download.url : ''
  const { indices, logo } = usedAssets(project)
  const excluded = usedOnly ? project.images.length - indices.length : 0
  const [error, setError] = useState<ReturnType<typeof problem>>()
  const [reading, setReading] = useState(false)
  const [ready, setReady] = useState<{ project: Project; assets: Assets }>()
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (opening) return
    let link = ''
    try {
      link = URL.createObjectURL(projectFile(project, usedOnly))
      setDownload({ url: link, project, usedOnly })
      setError(undefined)
    } catch (err) {
      setDownload(undefined)
      setError(problem(err, 'saveProjectError'))
    }
    return () => {
      if (link) URL.revokeObjectURL(link)
    }
  }, [opening, project, usedOnly])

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
      setError(problem(err, 'invalidProject'))
    } finally {
      setReading(false)
    }
  }
  const info = opening ? ready?.project : project
  return (
    <Dialog title={t(action)} close={close}>
      <div className="project-file">
        {opening && (
          <>
            <p>{t('replace')}</p>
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
        {!opening && (
          <label className="row used-only">
            <input
              type="checkbox"
              checked={usedOnly}
              aria-describedby="asset-usage"
              onChange={(e) => setUsedOnly(e.target.checked)}
            />
            {t('usedOnly')}
          </label>
        )}
        <div role="status" aria-live="polite">
          {reading && <p>{t('readingProject')}</p>}
          {error && <p className="error">{t(error)}</p>}
          {info && (
            <div className="file-details">
              <strong dir="auto">{titleOf(info, t)}</strong>
              <span>
                {info.ratio} · {info.duration}
                {t('seconds')} ·{' '}
                {opening
                  ? t('images') + ' ' + info.images.length
                  : t(usedOnly ? 'sharingCopy' : 'fullBackup')}
              </span>
              {!opening && (
                <div id="asset-usage">
                  <span>
                    {t('screenshotUsage')
                      .replace('{used}', String(indices.length))
                      .replace('{total}', String(project.images.length))
                      .replace('{excluded}', String(excluded))}
                  </span>
                  {project.logo && (
                    <span>{t(!usedOnly || logo ? 'logoIncluded' : 'logoExcluded')}</span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        {!opening && <p className="project-privacy">{t('projectPrivacy')}</p>}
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
              <a
                href={url}
                className="primary"
                download={
                  usedOnly ? 'LaunchStudio-share.launchstudio' : 'LaunchStudio.launchstudio'
                }
              >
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
