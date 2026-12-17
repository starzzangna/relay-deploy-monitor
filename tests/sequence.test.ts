import test from 'node:test'
import assert from 'node:assert/strict'
import { Sequence } from '../src/sequence.ts'
import type { Log } from '../shared/model.ts'
import { advance, batch, control, seed, restart } from '../server/simulator.ts'

const row = (seq: number): Log => ({
  seq,
  job: 'a',
  at: 0,
  level: 'INFO',
  stage: 0,
  text: '테스트',
  terminal: seq === 4 ? '성공' : undefined,
})
test('중복·역순·완료 선도착 처리', () => {
  const s = new Sequence('a')
  s.accept([1, 2, 4, 2].map(row))
  assert.equal(s.cursor, 2)
  assert.equal(s.gap, true)
  assert.equal(s.last?.terminal, undefined)
  s.accept([row(3)])
  assert.deepEqual(
    s.rows.map((x) => x.seq),
    [1, 2, 3, 4],
  )
  assert.equal(s.last?.terminal, '성공')
  assert.equal(s.reordered, 1)
  assert.equal(s.duplicates, 1)
})
test('다른 작업, 잘못된 순번, 완료 이후 메시지 폐기', () => {
  const s = new Sequence('a')
  s.accept([{ ...row(1), job: 'b' }, row(0), row(1.5), row(2)])
  assert.equal(s.cursor, 0)
  s.accept([1, 3, 4, 5].map(row))
  assert.equal(s.cursor, 4)
})
test('첫 이력 이후 생성된 로그는 다음 요청에 포함된다', () => {
  const run = seed()[0]
  const head = batch(run, 0).head
  advance(run, run.next)
  assert.deepEqual(
    batch(run, head).events.map((r) => r.seq),
    [head + 1],
  )
})
test('연결 중단은 작업 실패가 아니며 종료 시점과 재시작 ID가 분리된다', () => {
  const jobs = seed()
  const run = jobs[0]
  control(run, 'pause', new Set())
  assert.equal(run.job.status, '진행 중')
  control(run, 'finish', new Set())
  assert.equal(run.job.status, '성공')
  assert.ok(run.job.end && run.job.end <= Date.now())
  assert.notEqual(restart(jobs, run.job).job.id, run.job.id)
  assert.equal(jobs[4].job.status, '실패')
})
