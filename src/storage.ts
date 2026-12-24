import type { Project } from './project.ts'
import type { Assets } from './render/video.ts'
const database = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('launchstudio', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('projects')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})
export async function readProject() {
  const db = await database
  return new Promise<Project | undefined>((resolve, reject) => {
    const request = db.transaction('projects').objectStore('projects').get('current')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
export async function persist(p: Project) {
  const db = await database
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite')
    tx.objectStore('projects').put(p, 'current')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}
export async function hydrate(p: Project, assets: Assets) {
  for (const url of [p.logo, ...p.images]) {
    if (url.startsWith('data:image/') && !assets.has(url)) {
      const img = new Image()
      img.src = url
      await img.decode()
      assets.set(url, img)
    }
  }
}
export async function prepare(file: File, logo: boolean, assets: Assets) {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw Error()
  const img = await createImageBitmap(file)
  try {
    const scale = Math.min(1, (logo ? 1000 : 2400) / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    const url = canvas.toDataURL(logo ? 'image/png' : 'image/webp', 0.94)
    assets.set(url, canvas)
    return url
  } finally {
    img.close()
  }
}
