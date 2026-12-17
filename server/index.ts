import { createServer, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { actions, heartbeat, type Job, type Action } from '../shared/model.ts'
import { advance, batch, control, type Listener, restart, type Run, seed } from './simulator.ts'

export function createMonitor(root = 'dist', dev?: import('vite').ViteDevServer) {
  type Summary = (jobs: Job[]) => void
  const sessions = new Map<
    string,
    { runs: Run[]; listeners: Set<Listener>; summaries: Set<Summary>; last: number }
  >()

  function json(res: ServerResponse, value: unknown, status = 200) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(value))
  }
  const tick = setInterval(() => {
    const now = Date.now()
    for (const [key, s] of sessions) {
      if (!s.listeners.size && !s.summaries.size && now - s.last > 30 * 60 * 1000) {
        sessions.delete(key)
        continue
      }
      const changed: Job[] = []
      for (const run of s.runs) {
        if (run.job.end) continue
        advance(run, now)
        if (run.job.end) changed.push(run.job)
      }
      if (changed.length) for (const send of s.summaries) send(changed)
      for (const listener of s.listeners) {
        if (!listener.run.paused) {
          listener.send(batch(listener.run, listener.cursor))
          listener.cursor = listener.run.rows.length
        }
      }
    }
  }, heartbeat).unref()
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      const path = url.pathname
      if (!path.startsWith('/api/')) {
        if (dev) return dev.middlewares(req, res)
        const file = path === '/' ? 'index.html' : path.slice(1)
        if (file !== 'index.html' && !/^assets\/[\w.-]+$/.test(file)) return json(res, {}, 404)
        const type: Record<string, string> = {
          '.html': 'text/html; charset=utf-8',
          '.css': 'text/css',
          '.js': 'text/javascript',
          '.woff2': 'font/woff2',
          '.svg': 'image/svg+xml',
        }
        const content = await readFile(`${root}/${file}`).catch(() => null)
        if (!content) return json(res, {}, 404)
        res.writeHead(200, {
          'Content-Type': type[extname(file)] ?? 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
        })
        res.end(content)
        return
      }
      const [, , key, resource, id, method] = path.split('/')
      if (!/^[\da-f-]{36}$/.test(key) || resource !== 'jobs') return json(res, {}, 400)
      let s = sessions.get(key)
      if (!s) {
        if (sessions.size >= 100) return json(res, {}, 503)
        s = { runs: seed(), listeners: new Set(), summaries: new Set(), last: Date.now() }
        sessions.set(key, s)
      }
      s.last = Date.now()
      if (!id)
        return json(
          res,
          s.runs.map((r) => r.job),
        )
      if (id === 'updates') {
        if (s.summaries.size >= 4) return json(res, {}, 429)
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          'X-Accel-Buffering': 'no',
        })
        const send: Summary = (jobs) => res.write(`data: ${JSON.stringify(jobs)}\n\n`)
        s.summaries.add(send)
        res.on('close', () => s.summaries.delete(send))
        send(s.runs.map((r) => r.job).filter((j) => j.end))
        return
      }
      const run = s.runs.find((r) => r.job.id === id)
      if (!run) return json(res, {}, 404)
      const after = Number(url.searchParams.get('after') ?? 0)
      if (!Number.isSafeInteger(after) || after < 0 || after > run.rows.length) return json(res, {}, 400)
      if (method === 'history') return json(res, batch(run, after))
      if (method === 'stream') {
        if (s.listeners.size >= 8) return json(res, {}, 429)
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          'X-Accel-Buffering': 'no',
        })
        const listener: Listener = {
          run,
          cursor: after,
          send: (data) => res.write(`data: ${JSON.stringify(data)}\n\n`),
        }
        s.listeners.add(listener)
        res.on('close', () => s.listeners.delete(listener))
        res.write('retry: 2000\n\n')
        if (!run.paused) {
          listener.send(batch(run, after))
          listener.cursor = run.rows.length
        }
        return
      }
      const action = method as Action
      if (req.method === 'POST' && actions.includes(action)) {
        if (action === 'restart') return json(res, restart(s.runs, run.job).job)
        if (run.job.end) return json(res, {}, 409)
        control(run, action, s.listeners)
        if (run.job.end) for (const send of s.summaries) send([run.job])
        return json(res, { paused: run.paused })
      }
      return json(res, {}, 404)
    } catch {
      if (!res.headersSent) json(res, {}, 500)
      else res.end()
    }
  })
  server.on('close', () => clearInterval(tick))
  return server
}
if (import.meta.main) {
  const dev = process.argv.includes('--dev')
    ? await (await import('vite')).createServer({ server: { middlewareMode: true, hmr: false } })
    : undefined
  const server = createMonitor('dist', dev)
  server.listen(Number(process.env.PORT ?? 4180), process.env.HOST ?? '127.0.0.1', () =>
    console.log(`Relay http://${process.env.HOST ?? '127.0.0.1'}:${process.env.PORT ?? 4180}`),
  )
}
