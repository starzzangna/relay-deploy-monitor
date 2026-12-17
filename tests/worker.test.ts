import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../server/worker.ts'
import type { Batch, Job } from '../shared/model.ts'

function demo() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../drizzle/0000_sessions.sql', import.meta.url), 'utf8'))
  const DB = {
    prepare(query: string) {
      const sql = db.prepare(query)
      return {
        bind(...values: (string | number)[]) {
          return {
            async first() {
              return (sql.get(...values) ?? null) as { started: number; commands: string } | null
            },
            async run() {
              return { meta: { changes: Number(sql.run(...values).changes) } }
            },
          }
        },
      }
    },
  }
  return (key: string, path = '', method = 'GET') =>
    worker.fetch(new Request(`https://relay.test/api/${key}/jobs${path}`, { method }), { DB })
}

test('서버 간 세션 재생, 독립된 배포 상태 및 시뮬레이터 이력 유지', async () => {
  const api = demo()
  const a = crypto.randomUUID()
  const b = crypto.randomUUID()
  assert.equal((await api(a, '/2847/history')).status, 410)
  for (const id of [a, b]) assert.equal(((await (await api(id)).json()) as Job[]).length, 48)
  assert.equal((await api(a, '/2847/finish')).status, 405)
  assert.equal((await api(a, '/2847/history?after=-1')).status, 400)
  const read = async (id: string) => (await api(id, '/2847/history?after=13')).json() as Promise<Batch>
  for (const action of ['pause', 'resume', 'reverse', 'finish']) {
    assert.equal((await api(a, `/2847/${action}`, 'POST')).status, 200)
    const data = await read(a)
    assert.equal(data.paused, action === 'pause')
    if (action === 'reverse')
      assert.deepEqual(
        data.events.map((e) => e.seq),
        [14, 15],
      )
  }
  assert.equal((await read(a)).events.at(-1)?.terminal, '성공')
  assert.equal((await read(b)).head, 13)
  const next = (await (await api(a, '/2847/restart', 'POST')).json()) as Job
  const [first] = (await (await api(a)).json()) as Job[]
  assert.deepEqual(first, next)
  assert.equal((await api(b, '/2848/history')).status, 404)
})

test('공개 서버의 SSE가 증분 시작점과 완료 순번을 지킨다', async () => {
  const api = demo()
  const id = crypto.randomUUID()
  await api(id)
  const res = await api(id, '/2847/stream?after=12')
  assert.ok(res.body)
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  assert.match((await reader.read()).value ?? '', /retry/)
  assert.match((await reader.read()).value ?? '', /"seq":13/)
  await api(id, '/2847/finish', 'POST')
  const data = JSON.parse(((await reader.read()).value ?? '').slice(6)) as Batch
  assert.deepEqual(
    data.events.map((e) => e.seq),
    Array.from({ length: 11 }, (_, i) => 14 + i),
  )
  assert.equal(data.events.at(-1)?.terminal, '성공')
  assert.equal((await reader.read()).done, true)
})
