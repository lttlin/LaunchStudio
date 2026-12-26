import type { Project } from './project.ts'

// The cut point belongs to the edit, not the portable project. Crossing that
// edit in either direction should stay at the cut even in scene-loop mode.
type Entry = { project: Project; splitAt?: number }

export class EditHistory {
  readonly past: Entry[] = []
  readonly future: Entry[] = []
  private group?: string
  private stamp = 0

  record(project: Project, group?: string, splitAt?: number) {
    const now = Date.now()
    if (!group || group !== this.group || now - this.stamp > 700) {
      this.past.push({ project, splitAt })
      if (this.past.length > 35) this.past.shift()
    }
    this.group = group
    this.stamp = now
    this.future.length = 0
  }

  travel(project: Project, undo: boolean) {
    const target = (undo ? this.past : this.future).pop()
    if (!target) return
    this.group = undefined
    const destination = undo ? this.future : this.past
    destination.push({ project, splitAt: target.splitAt })
    return target
  }
}
