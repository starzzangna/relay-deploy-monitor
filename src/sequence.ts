import type { Log } from '../shared/model.ts'

export class Sequence {
  readonly job: string
  readonly rows: Log[] = []
  private pending = new Map<number, Log>()
  duplicates = 0
  reordered = 0
  constructor(job: string) {
    this.job = job
  }
  get cursor() {
    return this.rows.length
  }
  get last() {
    return this.rows.at(-1)
  }
  get gap() {
    return this.pending.size > 0
  }
  accept(events: Log[]) {
    for (const event of events) {
      if (event.job !== this.job || !Number.isSafeInteger(event.seq) || event.seq < 1) continue
      if (event.seq <= this.cursor || this.pending.has(event.seq)) {
        this.duplicates++
        continue
      }
      if (this.last?.terminal) break
      if (event.seq > this.cursor + 1) this.reordered++
      this.pending.set(event.seq, event)
      while (!this.last?.terminal) {
        const next = this.pending.get(this.cursor + 1)
        if (!next) break
        this.pending.delete(next.seq)
        this.rows.push(next)
      }
    }
  }
}
