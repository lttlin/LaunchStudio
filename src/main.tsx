import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChevronDown,
  Clock3,
  CloudCheck,
  CloudOff,
  Download,
  FilePlus2,
  FolderOpen,
  Globe2,
  Maximize,
  Minimize,
  Monitor,
  Pause,
  Pencil,
  Play,
  Redo2,
  Repeat,
  Repeat1,
  RotateCcw,
  Save,
  SkipBack,
  SkipForward,
  Smartphone,
  Square,
  Undo2,
  X,
} from 'lucide-react'
import { detect, localeKey, names, translator, type Locale } from './i18n.ts'
import {
  alignFrame,
  frameAt,
  retime,
  captionOf,
  sceneId,
  createScene,
  newProject,
  timeline,
  sizes,
  timecode,
  lengths,
  titleOf,
  type Project,
  type Ratio,
  type Scene,
} from './project.ts'
import { advancePreview, followScene } from './preview.ts'
import { EditHistory } from './history.ts'
import { splitAtPlayhead } from './split.ts'
import { readProject, persist, hydrate } from './storage.ts'
import { draw, type Assets } from './render/video.ts'
import { demoScreen } from './render/demo.ts'
import { logoCanvas } from './render/art.ts'
import { Selector, IconButton, Language, Dialog } from './components.tsx'
import { Inspector, type Tab } from './Inspector.tsx'
import { Timeline } from './Timeline.tsx'
import { CoverButton } from './CoverButton.tsx'
import { ExportDialog } from './ExportDialog.tsx'
import { ProjectDialog, type ProjectAction } from './ProjectDialog.tsx'
import { projectFields } from './projectFile.ts'
import './app.css'

const uploads: Assets = new Map()
const screenNames = ['demo0', 'demo1', 'demo2']
type Modal = 'new' | 'reset' | 'rename' | 'export' | ProjectAction | null

function initialPreference(): Locale | 'auto' {
  try {
    const saved = localStorage.getItem(localeKey)
    if (saved && Object.hasOwn(names, saved)) return saved as Locale
  } catch {
    /* Private session */
  }
  return 'auto'
}
const browserLanguage = () => detect(navigator.languages ?? [], navigator.language)
function App({ initial, storage }: { initial: Project; storage: boolean }) {
  const [preference, setPreference] = useState(initialPreference)
  const [automatic, setAutomatic] = useState(browserLanguage)
  const locale = preference === 'auto' ? automatic : preference
  useEffect(() => {
    const refresh = () => setAutomatic(browserLanguage())
    window.addEventListener('languagechange', refresh)
    return () => window.removeEventListener('languagechange', refresh)
  }, [])
  const t = useMemo(() => translator(locale), [locale])
  // Even undo and redo of the same object create a distinct write. Never display
  // a previous transaction's success while this version is waiting for its turn.
  const [revision, setRevision] = useState({ project: initial })
  const p = revision.project
  const [written, setWritten] = useState<{ revision: typeof revision; ok: boolean }>()
  const status = !storage
    ? 'unsaved'
    : written?.revision !== revision
      ? 'saving'
      : written.ok
        ? 'saved'
        : 'unsaved'
  function setProject(project: Project) {
    setRevision({ project })
  }
  const [history] = useState(() => new EditHistory())
  const { past, future } = history
  const [tab, setTab] = useState<Tab>('product')
  const [generation, resetPanel] = useState(0)
  const [menu, setMenu] = useState(false)
  const [modal, show] = useState<Modal>(null)
  const [preparing, setPreparing] = useState(false)
  const [expanded, expand] = useState(false)
  const expandButton = useRef<HTMLButtonElement>(null)
  const [speed, setSpeed] = useState(1)
  const [loop, setLoop] = useState<'off' | 'video' | 'scene'>('off')
  const [playing, play] = useState(false)
  const [time, setTime] = useState(0)
  const cursor = useRef(0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [width, height] = sizes[p.ratio]
  const { index, clip, progress } = frameAt(p, time)
  const sceneLoop = loop === 'scene'
  const start = sceneLoop ? clip.start : 0
  const end = sceneLoop ? clip.end : p.duration
  const demoAssets = useMemo(() => {
    const items: Assets = new Map([['orbit', logoCanvas()]])
    screenNames.forEach((key, i) => items.set(key, demoScreen(i, t, locale)))
    return items
  }, [t, locale])
  const video = useMemo(() => {
    const assets = new Map(demoAssets)
    for (const id of [p.logo, ...p.images]) {
      const item = uploads.get(id)
      if (item) assets.set(id, item)
    }
    return { p, t, assets, locale }
  }, [demoAssets, p, t, locale])
  useLayoutEffect(() => {
    document.documentElement.lang = locale
    document.title = titleOf(p, t) + ' · LaunchStudio'
  }, [locale, p, t])
  useLayoutEffect(() => {
    draw(canvas.current!.getContext('2d')!, video, time)
  }, [video, time])
  useEffect(() => {
    const referenced = new Set(
      [{ project: p }, ...past, ...future].flatMap(({ project }) => [
        project.logo,
        ...project.images,
      ]),
    )
    for (const key of uploads.keys()) if (!referenced.has(key)) uploads.delete(key)
    if (!storage) return
    let active = true
    persist(p)
      .then(() => {
        if (active) setWritten({ revision, ok: true })
      })
      .catch(() => {
        if (active) setWritten({ revision, ok: false })
      })
    return () => {
      active = false
    }
  }, [revision, storage])
  // Cancel the previous frame before painting a new range or a paused seek.
  useLayoutEffect(() => {
    if (!playing) return
    let id = 0,
      prev = performance.now()
    function tick(now: number) {
      const elapsed = ((now - prev) * speed) / 1000
      prev = now
      cursor.current = advancePreview(cursor.current, elapsed, start, end, loop !== 'off')
      setTime(cursor.current)
      if (cursor.current >= end) play(false)
      else id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [playing, loop, start, end, speed])
  function seek(to: number, duration = p.duration) {
    play(false)
    cursor.current = alignFrame(Math.max(0, Math.min(duration, to)))
    setTime(cursor.current)
  }
  function toggle() {
    if (!playing && time >= end) seek(start)
    play(!playing)
  }
  function toggleSceneLoop() {
    if (!sceneLoop && time >= clip.end) seek(clip.start)
    setLoop(sceneLoop ? 'off' : 'scene')
    play(!sceneLoop)
  }
  function change(patch: Partial<Project>, group?: string, selected?: number, splitAt?: number) {
    history.record(p, group, splitAt)
    const current = { ...p, ...patch }
    if ((patch.duration || patch.scenes) && timeline(current).some((clip) => clip.length < 0.49999))
      current.scenes = retime(current)
    setProject(current)
    if (selected !== undefined || group === 'duration')
      seek(timeline(current)[selected ?? index].start, current.duration)
    else if (patch.duration) {
      const relative = (time / p.duration) * current.duration
      const position = sceneLoop ? followScene(current, clip.scene.id, progress) : relative
      seek(position ?? relative, current.duration)
    } else play(false)
    return current
  }
  function travel(undo: boolean) {
    const entry = history.travel(p, undo)
    if (!entry) return
    const target = entry.project
    setProject(target)
    const position =
      entry.splitAt ?? (sceneLoop ? followScene(target, clip.scene.id, progress) : time)
    if (position === undefined) setLoop('off')
    seek(position ?? time, target.duration)
  }
  function split() {
    const result = splitAtPlayhead(p, time, preparing)
    if (!result) return
    change({ scenes: result.scenes }, undefined, result.selected, result.at)
    setTab('scene')
    return result.scenes[result.selected].id
  }
  function edit(patch: Partial<Scene>, group?: string, i = index) {
    const scenes = p.scenes.map((s, j) => (i === j ? { ...s, ...patch } : s))
    change({ scenes }, group ? group + scenes[i].id : undefined)
  }
  function arrange(action: 'moveLeft' | 'moveRight' | 'duplicate' | 'add' | 'delete') {
    const scenes = p.scenes.slice()
    let target = index
    if (action === 'delete') {
      if (sceneLoop) setLoop('off')
      scenes.splice(index, 1)
      target = Math.min(index, scenes.length - 1)
    } else if (action === 'duplicate' || action === 'add') {
      const fresh =
        action === 'duplicate' ? { ...scenes[index], id: sceneId() } : createScene('overview')
      fresh.weight = scenes.reduce((sum, s) => sum + s.weight, 0) / scenes.length
      target++
      scenes.splice(target, 0, fresh)
    } else {
      target += action === 'moveLeft' ? -1 : 1
      scenes.splice(target, 0, ...scenes.splice(index, 1))
    }
    change({ scenes }, undefined, target)
    setTab('scene')
  }
  function open(which: Modal) {
    play(false)
    setMenu(false)
    show(which)
  }
  function replaceProject(next: Project, assets?: Assets) {
    assets?.forEach((asset, id) => uploads.set(id, asset))
    setLoop('off')
    change(next, undefined, 0)
    resetPanel(generation + 1)
    setTab('product')
    show(null)
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (modal) return
      const target = e.target as HTMLElement
      if (e.key === 'Escape' && (expanded || menu)) {
        if (expanded) expandButton.current?.focus()
        expand(false)
        setMenu(false)
        return
      }
      if (target.matches('input,textarea,select,[contenteditable]')) return
      if (e.key === 'Escape' && sceneLoop && !e.defaultPrevented) {
        toggleSceneLoop()
      }
      if (e.code === 'Space' && !target.closest('button,a')) {
        e.preventDefault()
        if (!e.repeat) toggle()
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        travel(!e.shiftKey)
      }
    }
    function away(e: Event) {
      if (!(e.target as Element).closest('.project')) setMenu(false)
    }
    document.addEventListener('keydown', keys)
    document.addEventListener('pointerdown', away)
    return () => {
      document.removeEventListener('keydown', keys)
      document.removeEventListener('pointerdown', away)
    }
  })
  const Aspect = p.ratio === '16:9' ? Monitor : p.ratio === '1:1' ? Square : Smartphone
  function go(i: number) {
    seek(timeline(p)[i].start)
    if (sceneLoop && playing) play(true)
  }
  const title = titleOf(p, t)
  const empty =
    !p.name.trim() &&
    !p.logo &&
    !p.images.length &&
    !p.scenes.some((s) => captionOf(p, s, t).trim())
  useLayoutEffect(() => {
    if (empty && sceneLoop) {
      setLoop('off')
      play(false)
    }
  }, [empty, sceneLoop])
  const sceneControl = (
    <div className="scene-loop-control">
      <button
        type="button"
        className="plain scene-loop"
        aria-label={t('loopScene')}
        title={t(empty ? 'empty' : sceneLoop ? 'exitSceneLoop' : 'loopScene')}
        aria-pressed={sceneLoop}
        aria-describedby={sceneLoop ? 'loop-range' : undefined}
        disabled={empty}
        onClick={toggleSceneLoop}
      >
        <Repeat1 size={16} />
        {t('loopScene')}
        {sceneLoop && <X size={13} />}
      </button>
      <span className="loop-range" id="loop-range" role="status" aria-atomic="true">
        {sceneLoop && (
          <>
            <span>
              {t('scene')} {String(index + 1).padStart(2, '0')} ·{' '}
            </span>
            {timecode(start)} – {timecode(end)}
          </>
        )}
      </span>
    </div>
  )
  return (
    <Language.Provider value={t}>
      <header>
        <div className="row left">
          <div className="wordmark">
            <img src="./mark.svg" alt="" />
            LaunchStudio
          </div>
          <div className="row history">
            <IconButton label={t('undo')} disabled={!past.length} onClick={() => travel(true)}>
              <Undo2 />
            </IconButton>
            <IconButton label={t('redo')} disabled={!future.length} onClick={() => travel(false)}>
              <Redo2 />
            </IconButton>
          </div>
        </div>
        <div className="project">
          <button
            className="project-label"
            aria-label={title + ' · ' + t('project')}
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <span>{title}</span>
            <ChevronDown size={14} />
          </button>
          {menu && (
            <div className="popup">
              <button onClick={() => open('rename')}>
                <Pencil />
                {t('rename')}
              </button>
              <button onClick={() => open('saveProject')}>
                <Save />
                {t('saveProject')}
              </button>
              <button onClick={() => open('openProject')}>
                <FolderOpen />
                {t('openProject')}
              </button>
              <button onClick={() => open('new')}>
                <FilePlus2 />
                {t('new')}
              </button>
              <button onClick={() => open('reset')}>
                <RotateCcw />
                {t('reset')}
              </button>
            </div>
          )}
        </div>
        <div className="row right">
          <span
            role="status"
            className={'status ' + status}
            title={t(status === 'unsaved' ? 'storageError' : status)}
          >
            {status === 'unsaved' ? <CloudOff /> : <CloudCheck />}
            <span>{t(status)}</span>
          </span>
          <Selector
            className="language"
            label={t('language')}
            value={preference}
            displayValue={names[locale]}
            options={{ auto: t('autoLanguage') + ' · ' + names[automatic], ...names }}
            onChange={(lang) => {
              setPreference(lang as Locale | 'auto')
              try {
                if (lang === 'auto') localStorage.removeItem(localeKey)
                else localStorage.setItem(localeKey, lang)
              } catch {
                /* Session only */
              }
            }}
          >
            <Globe2 size={16} />
          </Selector>
          <button
            className="primary export"
            disabled={empty}
            aria-label={t('export')}
            title={t('export')}
            onClick={() => open('export')}
          >
            <Download size={16} />
            <span>{t('export')}</span>
          </button>
        </div>
      </header>
      <main>
        <Inspector
          key={generation}
          pause={() => play(false)}
          {...{ video, uploads, change, edit, index, arrange, tab, setTab, setPreparing }}
        />
        <div className={'stage ' + (expanded ? 'expanded' : '')}>
          <div className="toolbar row spread">
            <div className="row">
              <Selector
                label={t('ratio')}
                value={p.ratio}
                options={{ '16:9': '16:9', '9:16': '9:16', '1:1': '1:1' }}
                onChange={(ratio) => change({ ratio: ratio as Ratio })}
              >
                <Aspect size={16} />
              </Selector>
              <Selector
                label={t('duration')}
                value={String(p.duration)}
                options={Object.fromEntries(lengths.map((n) => [n, n + t('seconds')]))}
                onChange={(s) => change({ duration: +s as Project['duration'] })}
              >
                <Clock3 size={15} />
              </Selector>
            </div>
            <div className="row">
              <CoverButton video={video} time={time} empty={empty} preparing={preparing} />
              <IconButton
                ref={expandButton}
                label={t(expanded ? 'collapse' : 'expand')}
                onClick={() => expand(!expanded)}
              >
                {expanded ? <Minimize /> : <Maximize />}
              </IconButton>
            </div>
          </div>
          <div className="screen">
            {empty && (
              <button
                className="hint"
                onClick={() => {
                  expand(false)
                  setTab('product')
                  document.querySelector<HTMLInputElement>('fieldset label input')?.focus()
                }}
              >
                {t('empty')}
              </button>
            )}
            <canvas
              aria-label={t('preview')}
              ref={canvas}
              width={width}
              height={height}
              onClick={toggle}
            />
          </div>
          {expanded && sceneControl}
          <div className="transport row spread">
            <div className="time">
              <b>{timecode(time)}</b>
              <span>/</span>
              {timecode(p.duration)}
            </div>
            <div className="row playback">
              <IconButton
                label={t('previous')}
                disabled={index === 0 && time === 0}
                onClick={() => go(Math.max(0, index - 1))}
              >
                <SkipBack fill="currentColor" size={15} />
              </IconButton>
              <IconButton label={t(playing ? 'pause' : 'play')} className="play" onClick={toggle}>
                {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
              </IconButton>
              <IconButton
                label={t('next')}
                disabled={index === p.scenes.length - 1}
                onClick={() => go(index + 1)}
              >
                <SkipForward fill="currentColor" size={15} />
              </IconButton>
            </div>
            <div className="row settings">
              <Selector
                label={t('speed')}
                options={{ '0.5': '0.5×', '1': '1×', '1.5': '1.5×', '2': '2×' }}
                value={String(speed)}
                onChange={(v) => setSpeed(+v)}
              />
              <IconButton
                className="video-loop"
                label={t('loop')}
                aria-pressed={loop === 'video'}
                onClick={() => setLoop(loop === 'video' ? 'off' : 'video')}
              >
                <Repeat size={16} />
              </IconButton>
            </div>
          </div>
        </div>
        <Timeline
          {...{ video, time, seek, index, playing, sceneLoop, preparing, split }}
          shortcuts={!modal && !expanded && !menu}
          loopControl={expanded ? null : sceneControl}
          select={(i) => {
            go(i)
            setTab('scene')
          }}
          add={() => arrange('add')}
          transition={(i, value) => edit({ transition: value }, undefined, i)}
        />
      </main>
      {modal === 'export' && <ExportDialog video={video} close={() => show(null)} />}
      {(modal === 'openProject' || modal === 'saveProject') && (
        <ProjectDialog
          action={modal}
          project={p}
          close={() => show(null)}
          restore={replaceProject}
        />
      )}
      {(modal === 'rename' || modal === 'new' || modal === 'reset') && (
        <Dialog title={t(modal)} close={() => show(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (modal === 'rename') {
                change({ title: String(new FormData(e.currentTarget).get('title')).trim() })
                show(null)
              } else replaceProject(newProject(modal === 'reset'))
            }}
          >
            {modal === 'rename' ? (
              <input
                aria-label={t('rename')}
                autoFocus
                name="title"
                defaultValue={title}
                maxLength={64}
              />
            ) : (
              <p>{t('replace')}</p>
            )}
            <div className="row end">
              <button type="button" onClick={() => show(null)} className="plain">
                {t('cancel')}
              </button>
              <button type="submit" className="primary">
                {t(modal === 'rename' ? 'save' : modal)}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </Language.Provider>
  )
}

async function start() {
  let initial = newProject()
  let storage = true
  try {
    const saved = await readProject()
    if (saved) {
      const checked = projectFields(saved)
      await hydrate(checked, uploads)
      initial = checked
    }
  } catch {
    storage = false
  }
  createRoot(document.getElementById('root')!).render(<App initial={initial} storage={storage} />)
}
void start()
