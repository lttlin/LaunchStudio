import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Check,
  Clapperboard,
  Copy,
  ImagePlus,
  Link2,
  LoaderCircle,
  Palette,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  backgrounds,
  captionOf,
  layouts,
  maxImages,
  maxScenes,
  minSceneSeconds,
  palette,
  retime,
  taglineOf,
  timeline,
  transitions,
  typefaces,
  usesScreenshot,
  type Project,
  type Scene,
} from './project.ts'
import { artwork } from './render/art.ts'
import { fonts, type Video } from './render/video.ts'
import { IconButton, Range, Selector, useT } from './components.tsx'
import { importProduct, suggestName, withoutParameters } from './import.ts'
import { prepare } from './storage.ts'
import type { Key } from './i18n.ts'

export const tabs = ['product', 'scene', 'style'] as const
export type Tab = (typeof tabs)[number]
type Change = (patch: Partial<Project>, group?: string) => Project
type Batch = { project: Project; files: File[]; logo: boolean }
type Common = { video: Video; change: Change }
type Props = Common & {
  uploads: Video['assets']
  pause: () => void
  setPreparing: (pending: boolean) => void
  tab: Tab
  setTab: (v: Tab) => void
  index: number
  edit: (patch: Partial<Scene>, group?: string) => void
  arrange: (action: 'moveLeft' | 'moveRight' | 'duplicate' | 'delete') => void
}
function Field({
  title,
  action,
  children,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="field">
      <div className="row spread field-label">
        <span>{title}</span>
        {action}
      </div>
      {children}
    </div>
  )
}
function Color({ video, change }: Common) {
  const { p, t } = video
  const [hex, setHex] = useState<string>()
  return (
    <Field title={t('color')}>
      <div className="row colors">
        <div className="hex row">
          <label style={{ backgroundColor: p.color }}>
            <input
              type="color"
              aria-label={t('color')}
              value={p.color}
              onChange={(e) => change({ color: e.target.value.toUpperCase() }, 'color')}
            />
          </label>
          <input
            value={hex ?? p.color}
            maxLength={7}
            aria-label={t('color') + ' HEX'}
            onChange={(e) => {
              const val = e.target.value.toUpperCase()
              setHex(val)
              if (/^#?[A-F0-9]{6}$/.test(val)) change({ color: '#' + val.slice(-6) }, 'hex')
            }}
            onBlur={() => setHex(undefined)}
          />
        </div>
        {palette.slice(1).map((color) => (
          <button
            type="button"
            aria-label={color}
            key={color}
            className="swatch"
            style={{ backgroundColor: color }}
            onClick={() => change({ color })}
          >
            {p.color === color && <Check size={14} />}
          </button>
        ))}
      </div>
    </Field>
  )
}
const thumbnails = new WeakMap<HTMLCanvasElement, string>()
function source(item: HTMLCanvasElement | HTMLImageElement | undefined, key: string) {
  if (!(item instanceof HTMLCanvasElement) || key.startsWith('data:')) return key
  if (!thumbnails.has(item)) thumbnails.set(item, item.toDataURL())
  return thumbnails.get(item)!
}
function appendScreenshots(p: Project, items: string[]) {
  const existing = p.images.filter((src) => !src.startsWith('demo'))
  const images = [...existing, ...items]
  let slot = 0
  const scenes = p.scenes.map((scene) => {
    if (!usesScreenshot(scene)) {
      // Title shots can switch back to a screenshot layout after the demo is replaced.
      return scene.image < images.length ? scene : { ...scene, image: 0 }
    }
    const index = slot++
    // Only advance the automatic rotation. Keep a different user selection.
    if (existing.length && scene.image < existing.length && scene.image !== index % existing.length)
      return scene
    return { ...scene, image: index % images.length }
  })
  return { images, scenes }
}

function Product({ video, change, uploads, setPreparing }: Props) {
  const { p, t, assets } = video
  const [url, setUrl] = useState('')
  const [status, message] = useState<Key>()
  const [waiting, busy] = useState(false)
  const [batches, setBatches] = useState<Batch[]>([])
  const batch = batches[0]
  const uploading = !!batch
  const [error, warn] = useState<Key>()
  const [over, setOver] = useState(false)
  const request = useRef<AbortController | null>(null)
  const logoInput = useRef<HTMLInputElement>(null),
    imageInput = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    setPreparing(waiting || uploading)
    return () => setPreparing(false)
  }, [waiting, uploading, setPreparing])
  useEffect(() => () => request.current?.abort(), [p])
  const suggestion = status === 'importError' ? suggestName(url) : ''
  function applyProduct(name: string, tagline?: string) {
    change({
      name,
      tagline,
      demo: false,
      logo: p.logo === 'orbit' ? '' : p.logo,
      images: p.images.filter((s) => !s.startsWith('demo')),
    })
    message('imported')
  }
  async function load() {
    const job = new AbortController()
    request.current = job
    setUrl(withoutParameters(url))
    busy(true)
    message(undefined)
    try {
      const result = await importProduct(url, job.signal)
      if (job.signal.aborted) return
      applyProduct(result.name, result.tagline)
    } catch (e) {
      if (!job.signal.aborted)
        message(e instanceof Error && e.message === 'invalidUrl' ? 'invalidUrl' : 'importError')
    } finally {
      busy(false)
    }
  }
  function files(list: File[], logo: boolean) {
    if (!list.length || waiting) return
    const existing = p.images.filter((s) => !s.startsWith('demo')).length
    const queued = batches.reduce((n, b) => n + (b.logo ? 0 : b.files.length), 0)
    if (!logo && existing + queued + list.length > maxImages) {
      warn('maxImages')
      return
    }
    if (!uploading) warn(undefined)
    setBatches((prev) => [...prev, { project: p, files: list, logo }])
  }

  // Process each selection as its own undo step. Only the preceding batch can
  // advance the queue to a new project revision. Any other edit cancels it.
  useLayoutEffect(() => {
    if (!batch) return
    if (batch.project !== p) {
      setBatches([])
      return
    }
    let cancelled = false
    async function run() {
      let next = p
      try {
        const staged: Video['assets'] = new Map()
        const items: string[] = []
        for (const file of batch.files) {
          items.push(await prepare(file, batch.logo, staged))
          if (cancelled) return
        }
        staged.forEach((image, key) => uploads.set(key, image))
        next = change(batch.logo ? { logo: items[0] } : appendScreenshots(p, items))
      } catch {
        if (!cancelled) warn('imageError')
      } finally {
        if (!cancelled) {
          setBatches((all) => all.slice(1).map((b) => ({ ...b, project: next })))
        }
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [batch, p, uploads])

  function remove(i: number) {
    const images = p.images.filter((_, n) => n !== i)
    change({
      images,
      scenes: p.scenes.map((s) => ({
        ...s,
        image: s.image > i ? s.image - 1 : Math.max(0, Math.min(s.image, images.length - 1)),
      })),
    })
    warn(undefined)
  }

  return (
    <>
      <form
        className="import"
        onSubmit={(e) => {
          e.preventDefault()
          void load()
        }}
      >
        <Field title={t('url')}>
          <div className="url row">
            <Link2 size={17} />
            <input
              aria-label={t('url')}
              aria-describedby={/[?#]/.test(url) ? 'url-privacy' : undefined}
              autoComplete="off"
              spellCheck={false}
              value={url}
              placeholder={t('urlHint')}
              onChange={(e) => {
                setUrl(e.target.value)
                message(undefined)
              }}
              disabled={waiting}
            />
            <IconButton
              type="submit"
              label={t('import')}
              disabled={waiting || uploading}
              className="fetch"
            >
              {waiting ? <LoaderCircle className="spin" /> : <ArrowRight />}
            </IconButton>
          </div>
          {/[?#]/.test(url) && <small id="url-privacy">{t('urlPrivacy')}</small>}
          {status && (
            <small role="status" className={status === 'imported' ? 'success' : 'error'}>
              {t(status)}
            </small>
          )}
          {suggestion && (
            <button
              type="button"
              className="suggest"
              onClick={() => applyProduct(suggestion, p.tagline)}
            >
              {t('useName').replace('{name}', () => suggestion)}
            </button>
          )}
        </Field>
      </form>
      <fieldset disabled={waiting || uploading}>
        <label>
          {t('name')}
          <input
            value={p.name}
            maxLength={48}
            placeholder={t('nameHint')}
            onChange={(e) => change({ name: e.target.value }, 'name')}
          />
        </label>
        <label>
          {t('tag')}
          <input
            value={taglineOf(p, t)}
            maxLength={120}
            placeholder={t('tagHint')}
            onChange={(e) => change({ tagline: e.target.value }, 'tag')}
          />
        </label>
        <Color video={video} change={change} />
        <Field title={t('logo')}>
          <input
            hidden
            ref={logoInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label={t('uploadLogo')}
            onChange={(e) => {
              files(Array.from(e.target.files || []), true)
              e.target.value = ''
            }}
          />
          <div className="row logo">
            {p.logo && (
              <div className="logo-image" style={{ background: p.color }}>
                <img alt={t('logo')} src={source(assets.get(p.logo), p.logo)} />
              </div>
            )}
            <button
              className="plain"
              title={t('formats')}
              onClick={() => logoInput.current?.click()}
            >
              <Upload size={15} />
              {t(p.logo ? 'change' : 'uploadLogo')}
            </button>
            {p.logo && (
              <IconButton label={t('removeLogo')} onClick={() => change({ logo: '' })}>
                <Trash2 size={16} />
              </IconButton>
            )}
          </div>
        </Field>
      </fieldset>
      <fieldset disabled={waiting}>
        <Field
          title={t('images')}
          action={
            <span className="counter">
              {p.images.length} / {maxImages}
            </span>
          }
        >
          <input
            hidden
            multiple
            ref={imageInput}
            aria-label={t('addImage')}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              files(Array.from(e.target.files || []), false)
              e.target.value = ''
            }}
          />
          <div
            className={'shots ' + (over ? 'over' : '')}
            onDragOver={(e) => {
              e.preventDefault()
              setOver(true)
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setOver(false)
              files(Array.from(e.dataTransfer.files), false)
            }}
          >
            {p.images.map((src, i) => (
              <div key={i} className="shot">
                <img src={source(assets.get(src), src)} alt={t('image') + ' ' + (i + 1)} />
                <IconButton
                  label={t('removeImage') + ' ' + (i + 1)}
                  disabled={uploading}
                  onClick={() => remove(i)}
                >
                  <X size={12} />
                </IconButton>
              </div>
            ))}
            {p.images.length < maxImages && (
              <button
                className={'drop ' + (!p.images.length ? 'empty' : '')}
                aria-label={t('addImage')}
                title={t('imageHint')}
                onClick={() => imageInput.current?.click()}
              >
                {p.images.length ? (
                  <Plus />
                ) : (
                  <>
                    <ImagePlus />
                    {t('imageHint')}
                  </>
                )}
              </button>
            )}
          </div>
          <small>{t('formats')}</small>
        </Field>
      </fieldset>
      {error && (
        <small className="error" role="alert">
          {t(error)}
        </small>
      )}
    </>
  )
}
function ScenePanel({ video, index, edit, change, arrange, setTab, pause }: Props) {
  const { p, t, assets } = video
  const { scene: s, length } = timeline(p)[index]
  const hasImage = usesScreenshot(s)
  const last = index === p.scenes.length - 1
  return (
    <>
      <div className="row spread scene-actions">
        <strong>
          {t('scene')} {String(index + 1).padStart(2, '0')}
        </strong>
        <div className="row">
          <IconButton label={t('moveLeft')} disabled={!index} onClick={() => arrange('moveLeft')}>
            <ArrowLeft />
          </IconButton>
          <IconButton label={t('moveRight')} disabled={last} onClick={() => arrange('moveRight')}>
            <ArrowRight />
          </IconButton>
          <IconButton
            label={t('duplicate')}
            disabled={p.scenes.length === maxScenes}
            onClick={() => arrange('duplicate')}
          >
            <Copy />
          </IconButton>
          <IconButton
            label={t('delete')}
            disabled={p.scenes.length < 2}
            onClick={() => arrange('delete')}
          >
            <Trash2 />
          </IconButton>
        </div>
      </div>
      <Field title={t('layout')}>
        <Selector
          label={t('layout')}
          value={s.layout}
          options={Object.fromEntries(layouts.map((k) => [k, t(k)]))}
          onChange={(layout) => edit({ layout: layout as Scene['layout'] })}
        />
      </Field>
      <Field
        title={t('caption')}
        action={
          s.caption !== undefined && (
            <IconButton label={t('restore')} onClick={() => edit({ caption: undefined })}>
              <RotateCcw size={14} />
            </IconButton>
          )
        }
      >
        <textarea
          rows={3}
          aria-label={t('caption')}
          onFocus={pause}
          value={captionOf(p, s, t)}
          placeholder={t('captionHint')}
          maxLength={120}
          onChange={(e) => edit({ caption: e.target.value }, 'caption')}
        />
      </Field>
      {hasImage && !!p.images.length && (
        <>
          <Field title={t('image')}>
            <div className="shots">
              {p.images.map((img, i) => (
                <button
                  key={i}
                  className="shot"
                  aria-pressed={s.image === i}
                  onClick={() => edit({ image: i })}
                >
                  <img alt={t('image') + ' ' + (i + 1)} src={source(assets.get(img), img)} />
                </button>
              ))}
            </div>
          </Field>
          <Field title={t('scale')} action={<span>{Math.round(s.scale * 100)}%</span>}>
            <Range
              label={t('scale')}
              value={s.scale}
              min={0.5}
              max={1.6}
              step={0.01}
              onChange={(scale) => edit({ scale }, 'scale')}
            />
          </Field>
        </>
      )}
      {hasImage && !p.images.length && (
        <button className="plain" onClick={() => setTab('product')}>
          {t('addImage')}
        </button>
      )}
      {p.scenes.length > 1 && (
        <Field
          title={t('duration')}
          action={
            <span>
              {length.toFixed(2)} {t('seconds')}
            </span>
          }
        >
          <Range
            label={t('duration')}
            min={minSceneSeconds}
            max={p.duration - (p.scenes.length - 1) * minSceneSeconds}
            step={0.1}
            value={length}
            onChange={(v) => change({ scenes: retime(p, index, v) }, 'duration')}
          />
        </Field>
      )}
      {!last && (
        <Field title={t('transition')}>
          <Selector
            label={t('transition')}
            value={s.transition}
            options={Object.fromEntries(transitions.map((k) => [k, t(k)]))}
            onChange={(v) => edit({ transition: v as Scene['transition'] })}
          />
        </Field>
      )}
    </>
  )
}

function StylePanel({ video, change }: Common) {
  const { p, t } = video
  return (
    <>
      <Field title={t('background')}>
        <div className="styles">
          {backgrounds.map((background) => (
            <button
              key={background}
              aria-pressed={p.background === background}
              onClick={() => change({ background })}
            >
              <img src={source(artwork(180, 110, p.color, background), background)} alt="" />
              {t(background)}
            </button>
          ))}
        </div>
      </Field>
      <Color video={video} change={change} />
      <Field title={t('font')}>
        <div className="styles">
          {typefaces.map((font) => (
            <button key={font} aria-pressed={p.font === font} onClick={() => change({ font })}>
              <span style={{ fontFamily: fonts[font] }}>Aa</span>
              {t(font)}
            </button>
          ))}
        </div>
      </Field>
      <div className="row spread">
        <span>{t('motion')}</span>
        <button
          className="switch"
          role="switch"
          aria-label={t('motion')}
          aria-checked={p.motion}
          onClick={() => change({ motion: !p.motion })}
        >
          <span />
        </button>
      </div>
    </>
  )
}
export function Inspector(props: Props) {
  const t = useT()
  const { tab, setTab } = props
  return (
    <aside>
      <nav>
        {tabs.map((id, i) => {
          const Icon = [Box, Clapperboard, Palette][i]
          return (
            <button aria-pressed={id === tab} key={id} onClick={() => setTab(id)}>
              <Icon size={16} />
              {t(id)}
            </button>
          )
        })}
      </nav>
      <div className="fields">
        <div hidden={tab !== 'product'}>
          <Product {...props} />
        </div>
        {tab === 'scene' && <ScenePanel {...props} />}
        {tab === 'style' && <StylePanel {...props} />}
      </div>
    </aside>
  )
}
