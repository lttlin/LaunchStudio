import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react'
import {
  Plus,
  Minus,
  GalleryHorizontalEnd,
  ChevronsRight,
  Blend,
  ZoomIn,
  Scissors,
} from 'lucide-react'
import { maxScenes, timeline, timecode, transitions, type Transition } from './project.ts'
import { isSplitShortcut, splitPlan } from './split.ts'
import { IconButton, Range, Thumb } from './components.tsx'
import type { Video } from './render/video.ts'

interface Props {
  video: Video
  time: number
  seek: (to: number) => void
  select: (i: number) => void
  index: number
  add: () => void
  split: () => string | undefined
  preparing: boolean
  shortcuts: boolean
  transition: (i: number, value: Transition) => void
  playing: boolean
  sceneLoop: boolean
  loopControl: ReactNode
}
export function Timeline({
  video,
  time,
  seek,
  select,
  index,
  split,
  preparing,
  shortcuts,
  add,
  transition,
  playing,
  sceneLoop,
  loopControl,
}: Props) {
  const { p, t } = video
  const [zoom, setZoom] = useState(1)
  const [menu, setMenu] = useState(-1)
  const ref = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const start = useRef<number | null>(null)
  const clips = timeline(p)
  const plan = splitPlan(p, time, preparing)
  const [splitId, setSplitId] = useState<string>()
  const splitButton = useRef<HTMLButtonElement>(null)
  const justSplit = splitId === plan.clip.scene.id && time === plan.clip.start
  const number = String(index + 1).padStart(2, '0')
  const percent = (time / p.duration) * 100
  const step = p.duration === 30 && zoom < 2 ? 2 : 1
  function at(e: PointerEvent) {
    const rect = ref.current!.getBoundingClientRect()
    seek(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * p.duration)
  }
  function doSplit() {
    const selected = split()
    if (!selected) return
    setMenu(-1)
    setSplitId(selected)
    bar.current?.focus({ preventScroll: true })
  }
  useLayoutEffect(() => {
    if (splitId && !justSplit) setSplitId(undefined)
  }, [justSplit, splitId])
  // The same button guards pointer, keyboard and shortcut activation. In
  // particular it cannot split again at the newly created boundary.
  useEffect(() => {
    if (!shortcuts || menu !== -1) return
    function onKey(e: KeyboardEvent) {
      if (!isSplitShortcut(e)) return
      if (
        e.target instanceof Element &&
        e.target.closest('input, textarea, select, [contenteditable], [role="textbox"]')
      )
        return
      e.preventDefault()
      splitButton.current?.click()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [shortcuts, menu])
  const count = clips.length
  const lastCount = useRef(count)
  useLayoutEffect(() => {
    const resized = lastCount.current !== count
    lastCount.current = count
    if (!playing && !sceneLoop && !resized && document.activeElement !== bar.current) return
    const r = ref.current!
    const parent = r.parentElement!
    const x = (r.offsetWidth * percent) / 100 - parent.scrollLeft
    if (x > parent.clientWidth - (resized ? 100 : 28) || x < 0)
      parent.scrollLeft += x - parent.clientWidth * 0.25
  }, [percent, playing, sceneLoop, count])
  useEffect(() => {
    if (menu === -1) return
    function close(e: Event) {
      if (!(e.target as Element).closest('.joint')) setMenu(-1)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        setMenu(-1)
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', escape, true)
    }
  }, [menu])
  const full = p.scenes.length >= maxScenes
  return (
    <section className="timeline" aria-label={t('timeline')}>
      <div className="row spread timeline-title">
        <div className="row timeline-heading">
          <h2>
            <GalleryHorizontalEnd />
            {t('timeline')}
          </h2>
          {loopControl}
        </div>
        <div className="row split-tool">
          <button
            ref={splitButton}
            type="button"
            className="plain split-scene"
            aria-label={t('splitAt')}
            title={t('splitAt') + ' (S)'}
            aria-keyshortcuts="S"
            aria-describedby="split-info"
            disabled={!!plan.reason}
            onClick={doSplit}
          >
            <Scissors size={15} />
            {t('split')}
            <kbd aria-hidden="true">S</kbd>
          </button>
          <div className="split-info" id="split-info">
            <span role="status" className="split-result">
              {justSplit && t('splitDone').replace('{n}', number)}
            </span>
            {plan.reason ? (
              <>
                <span className="split-reason">{t(plan.reason)}</span>
                {plan.reason === 'splitEdge' && !playing && !justSplit && (
                  <button
                    type="button"
                    className="split-midpoint"
                    onClick={() => {
                      seek(plan.clip.start + plan.clip.length / 2)
                      bar.current?.focus({ preventScroll: true })
                    }}
                  >
                    {t('splitCenter')}
                  </button>
                )}
              </>
            ) : (
              <>
                <strong className="split-lengths">
                  {plan.before.toFixed(2)}
                  {t('seconds')} + {plan.after.toFixed(2)}
                  {t('seconds')}
                </strong>
                <span>{t(p.motion ? 'splitMotion' : 'splitCut')}</span>
              </>
            )}
          </div>
        </div>
        <div className="row controls">
          <button
            className="plain add"
            aria-label={t('add')}
            disabled={full}
            title={full ? t('maxScenes') : t('add')}
            onClick={add}
          >
            <Plus size={15} />
            <span>{t('add')}</span>
          </button>
          <div className="row zoom">
            <IconButton
              label={t('out')}
              disabled={zoom === 1}
              onClick={() => setZoom(Math.max(1, zoom - 0.25))}
            >
              <Minus size={15} />
            </IconButton>
            <Range
              label={t('timelineZoom')}
              value={zoom}
              min={1}
              max={3}
              step={0.25}
              onChange={setZoom}
            />
            <IconButton
              label={t('in')}
              disabled={zoom === 3}
              onClick={() => setZoom(Math.min(3, zoom + 0.25))}
            >
              <Plus size={15} />
            </IconButton>
          </div>
        </div>
      </div>
      <div className="scroller">
        <div
          className="track"
          ref={ref}
          style={{
            width: zoom * 100 + '%',
            minWidth:
              Math.max(
                516,
                Math.ceil((65 * p.duration) / Math.min(...clips.map((x) => x.length))),
              ) * zoom,
          }}
        >
          <div
            className="ruler"
            ref={bar}
            role="slider"
            tabIndex={0}
            aria-label={t('seek')}
            aria-describedby="split-info"
            aria-valuenow={Number(time.toFixed(2))}
            aria-valuetext={timecode(time)}
            aria-valuemin={0}
            aria-valuemax={p.duration}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              at(e)
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e)
            }}
            onKeyDown={(e) => {
              const to = (
                {
                  ArrowLeft: time - 0.1,
                  ArrowRight: time + 0.1,
                  Home: 0,
                  End: p.duration,
                } as Record<string, number>
              )[e.key]
              if (to !== undefined) {
                e.preventDefault()
                seek(to)
              }
            }}
          >
            {sceneLoop && (
              <div
                aria-hidden="true"
                className="loop-band"
                style={{
                  left: (clips[index].start / p.duration) * 100 + '%',
                  width: (clips[index].length / p.duration) * 100 + '%',
                }}
              />
            )}
            {Array.from({ length: p.duration * 4 + 1 }, (_, i) => (
              <i key={i} style={{ left: (i / (4 * p.duration)) * 100 + '%' }}>
                {i % (step * 4) === 0 && (
                  <span>
                    {i / 4}
                    {t('seconds')}
                  </span>
                )}
              </i>
            ))}
          </div>
          <div className="clips">
            {clips.map(({ scene, length, end }, i) => {
              const Icon = { slide: ChevronsRight, zoom: ZoomIn, fade: Blend, cut: Scissors }[
                scene.transition
              ]
              return (
                <div
                  className="slot"
                  style={{ width: (length / p.duration) * 100 + '%' }}
                  key={scene.id}
                >
                  <button
                    className="clip"
                    aria-pressed={index === i}
                    onPointerDown={(e) => {
                      start.current = e.clientX
                      e.currentTarget.setPointerCapture(e.pointerId)
                    }}
                    onPointerMove={(e) => {
                      if (
                        e.currentTarget.hasPointerCapture(e.pointerId) &&
                        (start.current === null || Math.abs(e.clientX - start.current) > 4)
                      ) {
                        start.current = null
                        at(e)
                      }
                    }}
                    onClick={(e) => {
                      if (e.detail === 0 || start.current !== null) select(i)
                    }}
                  >
                    <div className="mini">
                      <Thumb video={video} scene={scene} />
                    </div>
                    <div className="clip-label">
                      <span>{String(i + 1).padStart(2, '0')}</span>
                      <b>{t(scene.layout)}</b>
                      <span>
                        {Number(length.toFixed(2))}
                        {t('seconds')}
                      </span>
                    </div>
                  </button>
                  {end < p.duration && (
                    <div className={'joint ' + (menu === i ? 'open' : '')}>
                      <IconButton
                        label={t('transition') + ' ' + (i + 1) + ' · ' + t(scene.transition)}
                        onClick={() => setMenu(menu === i ? -1 : i)}
                        aria-expanded={menu === i}
                      >
                        <Icon size={13} />
                      </IconButton>
                      {menu === i && (
                        <div className="popup">
                          {transitions.map((tr) => (
                            <button
                              key={tr}
                              aria-pressed={tr === scene.transition}
                              onClick={() => {
                                transition(i, tr)
                                setMenu(-1)
                              }}
                            >
                              {t(tr)}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <div className="needle" style={{ left: percent + '%' }}>
            <div
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                at(e)
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e)
              }}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
