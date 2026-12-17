import type { Action, Batch, Job, Log, Status } from '../shared/model.ts'

const services = [
  'storefront-web',
  'payment-api',
  'admin-console',
  'auth-service',
  'order-worker',
  'catalog-api',
  'edge-gateway',
  'design-system',
]
const messages = [
  ['배포 작업을 시작합니다', '저장소에서 소스 코드 가져오는 중', '체크아웃 완료', '실행 환경 준비 완료'],
  [
    '의존성 캐시 복원 중',
    '패키지 무결성 확인 완료',
    'TypeScript 타입 검사 시작',
    '타입 검사 통과',
    '프로덕션 번들 생성 중',
    '정적 리소스 최적화 중',
    '빌드 완료',
  ],
  [
    '단위 테스트 실행 중',
    '단위 테스트 128개 통과',
    '통합 테스트 실행 중',
    '통합 테스트 24개 통과',
    '전체 테스트 완료',
  ],
  [
    '배포 아티팩트 업로드 시작',
    '아티팩트 업로드 완료',
    '새 인스턴스 시작 중',
    '라우팅 설정 적용 중',
    '배포 대상 전환 완료',
  ],
  ['상태 확인 요청 전송', '응답 코드 200 확인', '서비스 검증 완료'],
]
const steps = messages.flatMap((list, stage) => list.map((text) => ({ stage, text })))
export type Run = { job: Job; rows: Log[]; paused: boolean; next: number; failure: boolean; tick: number }
export function advance(run: Run, now = Date.now()) {
  while (run.job.status === '진행 중' && run.next <= now) {
    const { job, rows, next } = run
    const seq = rows.length + 1
    const step = steps[seq - 1]
    const failed = run.failure && seq === 14
    const terminal = failed ? '실패' : seq === steps.length ? '성공' : undefined
    const text = failed
      ? `${job.service} 통합 테스트 실패 · 응답 시간 초과`
      : seq === 2
        ? `${job.branch} · ${job.hash} 체크아웃 중`
        : seq === 5
          ? '패키지 캐시 복원 중 · pnpm'
          : step.text
    const level = failed ? 'ERROR' : /완료|통과|확인$/.test(text) ? 'DONE' : 'INFO'
    rows.push({ seq, job: job.id, stage: step.stage, level, at: next, text, terminal })
    if (terminal) {
      job.status = terminal
      job.end = next
    }
    run.next += run.tick
  }
}
function makeRun(index: number, start: number, status: Status, now: number, source?: Job): Run {
  const env =
    source?.env ??
    (
      [
        'Production',
        'Staging',
        'Production',
        'Production',
        'Staging',
        'Preview',
        'Production',
        'Staging',
      ] as const
    )[index % 8]
  const service = source?.service ?? services[index % services.length]
  const branch =
    source?.branch ?? (env === 'Production' ? 'main' : env === 'Staging' ? 'develop' : 'feat/search')
  const job: Job = {
    id: String(2847 - index),
    service,
    env,
    branch,
    hash: source?.hash ?? ((0x42a9eff + index * 17461373) >>> 0).toString(16).padStart(7, '0').slice(-7),
    start,
    status: '진행 중',
  }
  const run: Run = {
    job,
    next: start,
    rows: [],
    paused: false,
    failure: status === '실패',
    tick: status === '진행 중' ? 6000 : 3000 + (index % 7) * 900,
  }
  advance(run, now)
  return run
}
export function seed(now = Date.now()) {
  const minutes = [
    0, 1, 5, 12, 18, 26, 37, 45, 56, 67, 94, 118, 177, 190, 198, 220, 288, 319, 327, 345, 356, 412, 464, 475,
    488, 500, 544, 567, 652, 670, 705, 742, 800, 832, 859, 880, 887, 898, 929, 950, 998, 1036, 1090, 1125,
    1150, 1214, 1260, 1312,
  ]
  return minutes.map((m, i) =>
    makeRun(
      i,
      now - (i === 0 ? 72000 : i === 1 ? 87000 : m * 60000),
      i < 2 ? '진행 중' : [3, 12, 26, 41].includes(i) ? '실패' : '성공',
      now,
    ),
  )
}
export function restart(runs: Run[], job: Job, now = Date.now()) {
  const run = makeRun(2846 - Number(runs[0].job.id), now, '진행 중', now, job)
  runs.unshift(run)
  if (runs.length > 80) runs.pop()
  return run
}
export function batch(run: Run, after: number): Batch {
  return { events: run.rows.slice(after), head: run.rows.length, paused: run.paused }
}
export type Listener = { run: Run; cursor: number; send: (data: Batch) => void }
export function control(run: Run, action: Action, listeners: Set<Listener>, at = Date.now()) {
  if (action === 'pause') run.paused = true
  if (action === 'resume') run.paused = false
  if (action === 'finish') {
    run.next = at
    const tick = run.tick
    run.tick = 0
    advance(run, run.next)
    run.tick = tick
  }
  if (action === 'duplicate' || action === 'reverse') {
    const count = run.rows.length
    if (action === 'reverse') {
      run.next = at
      advance(run, at)
      if (!run.job.end) {
        run.next = at
        advance(run, at)
      }
    }
    const events = action === 'duplicate' ? run.rows.slice(-1) : run.rows.slice(count).reverse()
    for (const listener of listeners) {
      if (listener.run !== run || run.paused) continue
      listener.send({ events, head: run.rows.length, paused: false })
      listener.cursor = run.rows.length
    }
  }
}
