import { useEffect, useState, useEffectEvent } from 'react'
import { deadline, pollDelay, type Batch, type Job, type Log } from '../shared/model.ts'
import { Sequence } from './sequence.ts'

export const api = `/api/${crypto.randomUUID()}/jobs`
export async function request<T>(path: string, signal?: AbortSignal, method = 'GET'): Promise<T> {
  const timeout = AbortSignal.timeout(6000)
  const res = await fetch(api + path, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    method,
  })
  if (!res.ok) throw Error(`HTTP ${res.status}`)
  return res.json()
}
type Connection = '연결 중' | '실시간' | '증분 조회' | '재시도 중' | '수신 완료'
type View = {
  id: string
  rows: Log[]
  connection: Connection
  paused: boolean
  duplicates: number
  reordered: number
  polls: number
  error: boolean
}
const initial = (id: string): View => ({
  id,
  rows: [],
  connection: '연결 중',
  paused: false,
  duplicates: 0,
  reordered: 0,
  polls: 0,
  error: false,
})
export function useMonitor(job: Job | undefined, retry: number, finished: (job: Job) => void) {
  const id = job?.id ?? ''
  const [view, setView] = useState(() => initial(id))
  const onTerminal = useEffectEvent((event: Log) => {
    if (job && !job.end && event.terminal) finished({ ...job, status: event.terminal, end: event.at })
  })
  useEffect(() => {
    if (!id) return
    const path = `/${id}`
    const seq = new Sequence(id)
    let state = initial(id)
    let stopped = false,
      stream: EventSource | undefined,
      timer: number | undefined
    let lastSignal = Date.now(),
      lastPoll = 0
    const scope = new AbortController()
    let inFlight: AbortController | undefined
    function publish(patch: Partial<View>) {
      if (stopped) return
      state = { ...state, ...patch, duplicates: seq.duplicates, reordered: seq.reordered }
      setView(state)
    }
    function stop() {
      stopped = true
      scope.abort()
      inFlight?.abort()
      stream?.close()
      clearInterval(timer)
    }
    function merge(data: Batch, connection: Connection) {
      if (stopped) return
      const before = seq.cursor
      seq.accept(data.events)
      const last = seq.last
      const terminal = last?.terminal
      publish({
        rows: before === seq.cursor ? state.rows : [...seq.rows],
        paused: data.paused,
        connection: terminal ? '수신 완료' : connection,
        error: false,
      })
      if (terminal) {
        stop()
        onTerminal(last)
      }
    }
    async function poll() {
      if (stopped || inFlight) return
      lastPoll = Date.now()
      const controller = new AbortController()
      inFlight = controller
      publish({ polls: state.polls + 1, connection: '증분 조회' })
      try {
        const data = await request<Batch>(`${path}/history?after=${seq.cursor}`, controller.signal)
        if (!controller.signal.aborted) merge(data, '증분 조회')
      } catch {
        if (!controller.signal.aborted) publish({ connection: '재시도 중', error: true })
      } finally {
        if (inFlight === controller) inFlight = undefined
      }
    }
    async function start() {
      publish({})
      try {
        const history = await request<Batch>(`${path}/history?after=0&attempt=${retry}`, scope.signal)
        merge(history, '연결 중')
      } catch {
        publish({ error: true, connection: '재시도 중' })
        return
      }
      if (stopped) return
      lastSignal = Date.now()
      stream = new EventSource(`${api + path}/stream?after=${seq.cursor}`)
      stream.onmessage = (e) => {
        if (stopped) return
        lastSignal = Date.now()
        const data: Batch = JSON.parse(e.data)
        merge(data, '실시간')
        if (!seq.gap && seq.cursor >= data.head) {
          inFlight?.abort()
          inFlight = undefined
        }
        if (seq.gap || seq.cursor < data.head) void poll()
      }
      stream.onerror = () => {
        lastSignal = 0
        void poll()
      }
      timer = window.setInterval(() => {
        if (Date.now() - lastSignal >= deadline && Date.now() - lastPoll >= pollDelay) void poll()
      }, 200)
    }
    const leave = () => stop()
    window.addEventListener('pagehide', leave)
    void start()
    return () => {
      window.removeEventListener('pagehide', leave)
      stop()
    }
  }, [id, retry])
  return view.id === id ? view : initial(id)
}
