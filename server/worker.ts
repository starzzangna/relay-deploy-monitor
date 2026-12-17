import { actions, heartbeat, type Action, type Job, type Batch } from '../shared/model.ts'
import { advance, batch, control, restart, seed } from './simulator.ts'

declare const __FILES__: Record<string, string>
const files = typeof __FILES__ === 'undefined' ? ({} as Record<string, string>) : __FILES__
const lifetime = 30 * 60_000
type Command = { id: string; action: Action; at: number }
type Session = { started: number; commands: string }
type DB = {
  prepare(sql: string): {
    bind(...args: (string | number)[]): {
      first(): Promise<Session | null>
      run(): Promise<{ meta: { changes: number } }>
    }
  }
}
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })

// 시작 시각과 조작 순서만 저장한다. 스트림이 다른 인스턴스에 연결돼도 같은 이력이 만들어진다.
function replay(session: Session, now: number) {
  const runs = seed(session.started)
  const commands: Command[] = JSON.parse(session.commands)
  for (const { id, action, at } of commands) {
    const run = runs.find((r) => r.job.id === id)
    if (!run) continue
    advance(run, at)
    if (action === 'restart') restart(runs, run.job, at)
    else control(run, action, new Set(), at)
  }
  for (const run of runs) advance(run, now)
  return { runs, commands }
}

function subscribe(read: () => Promise<Session | null>, initial: Session, id: string, after: number) {
  let closed = false
  let previous = initial.commands
  let seen = (JSON.parse(previous) as Command[]).length
  let cursor = after
  let runs = replay(initial, Date.now()).runs
  const completed = new Set<string>()
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      function send(data: Batch | Job[]) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
      }
      controller.enqueue(encoder.encode('retry: 1500\n\n'))
      let session: Session | null = initial
      // 연결 시간을 제한하고 재연결 시 브라우저의 순번 버퍼로 중복을 제거한다.
      for (let tick = 0; tick < 165 && !closed && session; tick++) {
        let added: Command[] = []
        if (session.commands !== previous) {
          const next = replay(session, Date.now())
          runs = next.runs
          added = next.commands.slice(seen).filter((c) => c.id === id)
          seen = next.commands.length
          previous = session.commands
        } else {
          for (const run of runs) if (!run.job.end) advance(run)
        }
        if (id === 'updates') {
          const done = runs.filter((r) => r.job.end && !completed.has(r.job.id)).map((r) => r.job)
          for (const job of done) completed.add(job.id)
          if (done.length) send(done)
          else if (tick % 10 === 0) controller.enqueue(encoder.encode(': heartbeat\n\n'))
          if (runs.every((r) => r.job.end)) break
        } else {
          const run = runs.find((r) => r.job.id === id)
          if (!run) break
          if (!run.paused) {
            const data = batch(run, cursor)
            if (added.some((c) => c.action === 'reverse')) data.events.reverse()
            if (added.some((c) => c.action === 'duplicate')) data.events.push(...run.rows.slice(-1))
            send(data)
            cursor = data.head
            if (run.job.end) break
          } else if (run.job.end) {
            // 직후의 증분 조회가 종료 로그를 수신하도록 잠시 기다린다.
            await new Promise((resolve) => setTimeout(resolve, 5000))
            break
          }
        }
        await new Promise((resolve) => setTimeout(resolve, heartbeat))
        if (!closed) session = await read()
      }
      if (!closed) controller.close()
    },
    cancel() {
      closed = true
    },
  })
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
}

export default {
  async fetch(req: Request, env: { DB: DB }) {
    const url = new URL(req.url)
    const path = url.pathname
    if (!path.startsWith('/api/')) {
      const file = path === '/' ? '/index.html' : path
      if (!Object.hasOwn(files, file)) return json({}, 404)
      const font = file.endsWith('.woff2')
      const type = font
        ? 'font/woff2'
        : file.endsWith('.js')
          ? 'text/javascript'
          : file.endsWith('.css')
            ? 'text/css'
            : 'text/html'
      const body = font ? Uint8Array.from(atob(files[file]), (char) => char.charCodeAt(0)) : files[file]
      return new Response(body, {
        headers: {
          'Content-Type': type + (font ? '' : '; charset=utf-8'),
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': file.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        },
      })
    }
    const match =
      /^\/api\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\/jobs(?:\/(updates|\d{4})(?:\/([a-z]+))?)?$/.exec(
        path,
      )
    if (!match) return json({}, 404)
    const [, key, id, method] = match
    const action = method as Action
    const write = actions.includes(action)
    if (req.method !== (write ? 'POST' : 'GET')) return json({}, 405)
    if (write && req.headers.get('Sec-Fetch-Site') === 'cross-site') return json({}, 403)
    const sql = (q: string, ...values: (string | number)[]) => env.DB.prepare(q).bind(...values)
    const now = Date.now()
    const read = () =>
      sql(
        'SELECT started,commands FROM demo_sessions WHERE id=? AND touched>?',
        key,
        Date.now() - lifetime,
      ).first()
    if (!id) {
      await sql('DELETE FROM demo_sessions WHERE touched<=?', now - lifetime).run()
      await sql(
        'INSERT INTO demo_sessions(id,started,touched) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET touched=excluded.touched',
        key,
        now,
        now,
      ).run()
    }
    const session = await read()
    if (!session) return json({}, 410)
    if (id === 'updates' && !method) return subscribe(read, session, id, 0)
    const { runs, commands } = replay(session, now)
    if (!id) return json(runs.map((r) => r.job))
    const run = runs.find((r) => r.job.id === id)
    if (!run) return json({}, 404)
    const after = Number(url.searchParams.get('after') ?? 0)
    if (!Number.isSafeInteger(after) || after < 0 || after > run.rows.length) return json({}, 400)
    if (method === 'history') return json(batch(run, after))
    if (method === 'stream') return subscribe(read, session, id, after)
    if (!write) return json({}, 404)
    if (commands.length >= 120) return json({}, 429)
    if (run.job.end && action !== 'restart') return json({}, 409)
    commands.push({ id, action, at: now })
    const change = await sql(
      'UPDATE demo_sessions SET commands=?,touched=? WHERE id=? AND commands=?',
      JSON.stringify(commands),
      now,
      key,
      session.commands,
    ).run()
    if (change.meta.changes !== 1) return json({}, 409)
    if (action === 'restart') return json(restart(runs, run.job, now).job)
    control(run, action, new Set(), now)
    return json({ paused: run.paused })
  },
}
