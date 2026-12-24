import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from 'react'
import { ChevronDown, X } from 'lucide-react'
import { translator, type Translate } from './i18n.ts'
import { draw, type Video } from './render/video.ts'
import { sizes, type Scene } from './project.ts'

export const Language = createContext<Translate>(translator('en'))
export const useT = () => useContext(Language)
export function IconButton({
  label,
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      className={'icon ' + className}
      aria-label={label}
      title={label}
      {...rest}
    >
      {children}
    </button>
  )
}

export function Selector({
  label,
  value,
  displayValue,
  options,
  onChange,
  children,
  className = '',
}: {
  label: string
  value: string
  displayValue?: string
  options: Record<string, string>
  onChange: (value: string) => void
  children?: ReactNode
  className?: string
}) {
  return (
    <label className={'selector ' + className} title={label}>
      {children}
      <span>{displayValue ?? options[value]}</span>
      <ChevronDown size={14} />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(options).map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Thumb({ video, scene }: { video: Video; scene: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [w, h] = sizes[video.p.ratio]
  useEffect(() => {
    const original = document.createElement('canvas')
    original.width = Math.round(w * 0.35)
    original.height = Math.round(h * 0.35)
    draw(original.getContext('2d')!, video, 0, scene)
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const resize = () => {
      const W = (canvas.width = canvas.clientWidth * 2),
        H = (canvas.height = canvas.clientHeight * 2)
      if (!W || !H) return
      const fit = Math.min(W / original.width, H / original.height)
      const fill = Math.max(W / original.width, H / original.height)
      const hero = scene.layout === 'intro' || scene.layout === 'outro'
      const scale = Math.min(fill, fit * (hero && w > h ? 1.56 : 1.08))
      const sw = scale * original.width,
        sh = scale * original.height
      if (scale < fill) {
        const bw = original.width * fill * 1.4,
          bh = original.height * fill * 1.4
        ctx.save()
        ctx.filter = 'blur(16px) brightness(.7)'
        ctx.drawImage(original, (W - bw) / 2, (H - bh) / 2, bw, bh)
        ctx.restore()
      }
      ctx.drawImage(original, (W - sw) / 2, (H - sh) / 2, sw, sh)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [video, scene, w, h])
  return <canvas ref={ref} aria-hidden />
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const t = useT()
  useEffect(() => {
    ref.current!.showModal()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-content">
        <div className="row spread">
          <h2>{title}</h2>
          <IconButton label={t('close')} onClick={close}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Range({
  value,
  min,
  max,
  step = 1,
  label,
  onChange,
}: {
  value: number
  min: number
  max: number
  step?: number
  label: string
  onChange: (value: number) => void
}) {
  return (
    <input
      type="range"
      aria-label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(+e.target.value)}
      style={{ backgroundSize: ((value - min) / (max - min)) * 100 + '% 100%' }}
    />
  )
}
