import {
  Activity,
  ArrowDownUp,
  ArrowRight,
  BookOpen,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleX,
  Clock3,
  CopyPlus,
  FlaskConical,
  GitBranch,
  GitCommitHorizontal,
  Globe2,
  Layers,
  LoaderCircle,
  Monitor,
  Moon,
  Radio,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sun,
  Timer,
  Unplug,
  Wifi,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { stages, type Job, type Action, type Status } from '../shared/model.ts'
import { CopyButton, LogPanel, time } from './LogPanel.tsx'
import { duration, Stats } from './Stats.tsx'
import { api, request, useMonitor } from './useMonitor.ts'
import './style.css'

function Badge({ status }: { status: Status }) {
  const Icon = status === '진행 중' ? LoaderCircle : status === '성공' ? CircleCheck : CircleX
  return (
    <span className={`badge ${status === '진행 중' ? 'running' : status === '성공' ? 'success' : 'failed'}`}>
      <Icon size={13} />
      {status}
    </span>
  )
}
function Filter({
  label,
  value,
  options,
  set,
}: {
  label: string
  value: string
  options: string[]
  set: (v: string) => void
}) {
  return (
    <label className="filter">
      <select value={value} aria-label={label} onChange={(e) => set(e.target.value)}>
        <option value="">전체 {label}</option>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
      <ChevronDown size={14} />
    </label>
  )
}
function ago(job: Job, now: number) {
  const mins = Math.floor((now - job.start) / 60000)
  return mins < 1 ? '방금' : mins < 60 ? `${mins}분 전` : `${Math.floor(mins / 60)}시간 전`
}
function Timeline({ stage, status }: { stage: number; status: Status }) {
  return (
    <ol className="timeline" aria-label="배포 단계">
      {stages.map((name, i) => {
        const state =
          i < stage || status === '성공'
            ? 'done'
            : i > stage
              ? 'later'
              : status === '실패'
                ? 'fail'
                : 'active'
        return (
          <li key={name} className={state} aria-current={state === 'active' ? 'step' : undefined}>
            <span>
              {state === 'done' ? (
                <Check size={15} strokeWidth={3} />
              ) : state === 'fail' ? (
                <X size={15} />
              ) : (
                <i />
              )}
            </span>
            {name}
          </li>
        )
      })}
    </ol>
  )
}
function Guide() {
  const modal = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button
        className="guide"
        type="button"
        onClick={() => modal.current?.showModal()}
        aria-label="데모 가이드"
      >
        <BookOpen size={16} />
        <span>데모 가이드</span>
      </button>
      <dialog ref={modal} aria-labelledby="guide-title">
        <button type="button" className="icon close" aria-label="닫기" onClick={() => modal.current?.close()}>
          <X />
        </button>
        <div className="guide-mark">
          <Radio /> RELAY
        </div>
        <h2 id="guide-title">60초 만에 연결 복구 확인하기</h2>
        <p>이 화면은 가상 배포를 보여 줍니다. 로그와 연결 신호는 실제 SSE와 HTTP로 전송됩니다.</p>
        <ol>
          <li>
            <strong>진행 중인 배포를 선택하세요.</strong> 종료된 작업은 ‘다시 실행’으로 새 모의 작업을 만들 수
            있습니다.
          </li>
          <li>
            <strong>연결 중단</strong>을 누르면 서버가 실시간 신호를 멈춥니다. 약 3초 뒤 ‘증분 조회’로
            전환되어 새 로그만 가져옵니다.
          </li>
          <li>
            <strong>연결 복구</strong>를 누르세요. SSE가 돌아오면 주기 조회가 멈춥니다. 중복·역순 수신 횟수는
            시뮬레이터에서 확인하세요.
          </li>
        </ol>
        <p>
          상단 수치는 최근 24시간의 모의 작업 기준입니다. 성공률과 평균 시간은 종료된 작업만 집계합니다. 선은
          한 시간 간격으로 집계한 직전 4시간의 추이입니다.
        </p>
        <p>탭을 새로 열거나 새로고침하면 시연 기록이 초기화됩니다. 모든 시각은 한국 표준시입니다.</p>
      </dialog>
    </>
  )
}
function Top() {
  const [dark, setDark] = useState(false)
  return (
    <header className="top">
      <div className="wrap">
        <div className="brand">
          <svg viewBox="0 0 36 36" aria-hidden="true">
            <rect width="36" height="36" rx="11" fill="#674aea" />
            <path fill="white" d="M5 25 14 10H21L12 25Z M16 25 23 13H30L23 25Z" />
          </svg>
          Relay
        </div>
        <span className="divider" />
        <span className="workspace">
          <Layers size={16} />
          배포 워크스페이스
        </span>
        <span className="demo">
          <FlaskConical size={14} />
          모의 데이터
        </span>
        <Guide />
        <button
          className="icon theme"
          type="button"
          aria-label={dark ? '밝은 테마' : '어두운 테마'}
          onClick={() => {
            document.documentElement.classList.toggle('dark', !dark)
            setDark(!dark)
          }}
        >
          {dark ? <Sun /> : <Moon />}
        </button>
      </div>
    </header>
  )
}
function ErrorBox({ retry }: { retry: () => void }) {
  return (
    <div className="empty">
      <CircleAlert />
      데이터를 불러오지 못했습니다.
      <button className="btn" type="button" onClick={retry}>
        다시 시도
      </button>
    </div>
  )
}
function Detail({
  job,
  finish,
  restart,
  now,
}: {
  job: Job
  finish: (j: Job) => void
  restart: (j: Job) => void
  now: number
}) {
  const [retry, setRetry] = useState(0)
  const view = useMonitor(job, retry, finish)
  const [action, setAction] = useState<Action>()
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const [muted, setMuted] = useState<boolean>()
  const [warning, setWarning] = useState('')
  const paused = muted ?? view.paused
  const latest = view.rows.at(-1)
  const ended = Boolean(latest?.terminal)
  const status = latest?.terminal ?? job.status
  const connected = view.connection === '실시간'
  const busy = !!action
  const command = async (cmd: Action) => {
    const controller = new AbortController()
    pending.current = controller
    setAction(cmd)
    setWarning('')
    try {
      if (cmd === 'restart') {
        const next = await request<Job>(`/${job.id}/restart`, controller.signal, 'POST')
        if (!controller.signal.aborted) restart(next)
      } else {
        const result = await request<{ paused: boolean }>(`/${job.id}/${cmd}`, controller.signal, 'POST')
        setMuted(result.paused)
      }
    } catch {
      setWarning('요청이 실패했습니다. 배포 상태를 확인한 뒤 다시 시도하세요.')
    } finally {
      setAction(undefined)
    }
  }
  const Env = job.env === 'Production' ? Globe2 : Monitor
  return (
    <article className="panel detail" aria-label="선택한 배포">
      <div className="summary">
        <div className="detail-heading">
          <h2>{job.service}</h2>
          <span className="id">#{job.id}</span>
          <Badge status={status} />
          <button className="btn restart" type="button" onClick={() => command('restart')} disabled={busy}>
            <RotateCcw size={14} />
            다시 실행
          </button>
        </div>
        <div className="meta">
          <span>
            <Env />
            {job.env}
          </span>
          <span>
            <GitBranch />
            {job.branch}
          </span>
          <span>
            <GitCommitHorizontal />
            {job.hash}
            <CopyButton text={job.hash} label="커밋 해시 복사" />
          </span>
          <span>
            <Timer />
            {duration((job.end ?? now) - job.start)}
          </span>
        </div>
        {latest && <Timeline stage={latest.stage} status={status} />}
      </div>
      {view.error ? <ErrorBox retry={() => setRetry(retry + 1)} /> : null}
      {!view.error || latest ? <LogPanel id={job.id} rows={view.rows} connection={view.connection} /> : null}
      <section className="sim">
        <div className="sim-head">
          <Activity size={17} />
          <h3>장애 시뮬레이터</h3>
          <span className="counters">
            증분 조회 <b>{view.polls}</b> · 중복 <b>{view.duplicates}</b> · 역순 <b>{view.reordered}</b>
          </span>
        </div>
        <div className="actions">
          {ended ? (
            <p>수신이 종료되었습니다. 다시 실행하면 새 배포로 시연할 수 있습니다.</p>
          ) : (
            <>
              <button
                type="button"
                className={`btn ${paused ? 'resume' : 'cut'}`}
                disabled={busy || (!paused && !connected)}
                onClick={() => command(paused ? 'resume' : 'pause')}
              >
                {paused ? <Wifi /> : <Unplug />}
                {paused ? '연결 복구' : '연결 중단'}
              </button>
              <button
                type="button"
                className="btn"
                disabled={paused || busy || !connected}
                onClick={() => command('duplicate')}
              >
                <CopyPlus />
                중복 전송
              </button>
              <button
                type="button"
                className="btn"
                disabled={paused || busy || !connected}
                onClick={() => command('reverse')}
              >
                <Shuffle />
                역순 전송
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => command('finish')}>
                <CircleCheck />
                배포 완료
              </button>
            </>
          )}
        </div>
        {!ended && paused && (
          <p>
            {connected
              ? '신호를 중단했습니다. 약 3초 뒤 증분 조회로 전환합니다.'
              : 'SSE 중단 중 · 마지막 연속 순번 이후만 조회합니다.'}
          </p>
        )}
        {warning && <p role="alert">{warning}</p>}
      </section>
    </article>
  )
}
function App() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [selected, select] = useState('')
  const [env, setEnv] = useState('')
  const [status, setStatus] = useState('')
  const [now, clock] = useState(Date.now)
  const [error, setError] = useState(false)
  const [version, setVersion] = useState(0)
  const [loading, setLoading] = useState(true)
  const [updated, setUpdated] = useState(Date.now)
  const [mobile, setMobile] = useState(false)
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 800px)').matches)
  useEffect(() => {
    const media = matchMedia('(max-width: 800px)')
    const change = () => {
      setNarrow(media.matches)
      setMobile(false)
    }
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  const back = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [visit, setVisit] = useState(0)
  useEffect(() => {
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setVisit((value) => value + 1)
        setVersion((value) => value + 1)
      }
    }
    window.addEventListener('pageshow', show)
    return () => {
      window.removeEventListener('pageshow', show)
    }
  }, [])
  const filtered = jobs.filter((j) => (!status || status === j.status) && (!env || env === j.env))
  const current = mobile
    ? jobs.find((j) => j.id === selected)
    : (filtered.find((j) => j.id === selected) ?? filtered[0])
  const tracking = jobs.some((j) => !j.end) ? visit : null
  useEffect(() => {
    if (tracking === null) return
    const events = new EventSource(`${api}/updates`)
    const close = () => events.close()
    window.addEventListener('pagehide', close)
    events.onmessage = (event) => {
      const completed: Job[] = JSON.parse(event.data)
      setJobs((items) =>
        items.map((item) => (item.end ? item : (completed.find((done) => done.id === item.id) ?? item))),
      )
      setUpdated(Date.now())
    }
    return () => {
      window.removeEventListener('pagehide', close)
      close()
    }
  }, [tracking])
  const finish = useCallback(
    (job: Job) => setJobs((prev) => prev.map((j) => (j.id === job.id ? job : j))),
    [],
  )
  const reset = () => {
    setEnv('')
    setStatus('')
  }
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(false)
    request<Job[]>(`?refresh=${version}`, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        setJobs((prev) =>
          data.map((j) => {
            const item = prev.find((x) => x.id === j.id)
            return item?.end || item?.status === j.status ? item : j
          }),
        )
        select((id) => (data.some((j) => j.id === id) ? id : (data[0]?.id ?? '')))
        setUpdated(Date.now())
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [version])
  useEffect(() => {
    const id = setInterval(() => clock(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    if (mobile) {
      window.scrollTo(0, 0)
      back.current?.focus()
    }
  }, [mobile])
  const reload = () => setVersion((v) => v + 1)
  return (
    <>
      <Top />
      <main className={`wrap ${mobile ? 'show-detail' : ''}`}>
        <div className="heading">
          <h1>배포 모니터링</h1>
          <span className="period">
            <Clock3 size={14} />
            최근 24시간
          </span>
          <span className="updated">목록 갱신 {time(updated)}</span>
          <button
            type="button"
            className="btn refresh"
            disabled={loading}
            onClick={reload}
            aria-label="목록 새로고침"
          >
            <RefreshCw size={15} />
            <span>새로고침</span>
          </button>
        </div>
        {error ? (
          <ErrorBox retry={reload} />
        ) : !jobs.length ? (
          <div className="empty">{loading ? '배포 목록을 불러오는 중입니다.' : '배포 기록이 없습니다.'}</div>
        ) : (
          <>
            <Stats jobs={jobs} now={now} />
            <div className="columns">
              <aside className="panel">
                <div className="list-heading">
                  <h2>배포 목록</h2>
                  <span className="count">{filtered.length}</span>
                  <ArrowDownUp size={14} />
                  최신순
                </div>
                <div className="filters">
                  <Filter
                    label="환경"
                    options={['Production', 'Staging', 'Preview']}
                    value={env}
                    set={setEnv}
                  />
                  <Filter label="상태" options={['진행 중', '성공', '실패']} value={status} set={setStatus} />
                </div>
                <div className="job-list" ref={list}>
                  {filtered.map((j) => (
                    <button
                      type="button"
                      className="job"
                      key={j.id}
                      aria-current={j.id === current?.id}
                      onClick={() => {
                        select(j.id)
                        if (narrow) setMobile(true)
                      }}
                    >
                      <span className="job-top">
                        <Box size={16} />
                        <b>{j.service}</b>
                        <Badge status={j.status} />
                      </span>
                      <span className="job-sub">
                        <span>#{j.id}</span>
                        <i />
                        {j.env}
                        <time>{ago(j, now)}</time>
                      </span>
                      <ChevronRight className="mobile-arrow" size={16} />
                    </button>
                  ))}
                  {!filtered.length && (
                    <div className="empty">
                      조건에 맞는 배포가 없습니다.
                      <button type="button" className="btn" onClick={reset}>
                        필터 초기화
                      </button>
                    </div>
                  )}
                </div>
              </aside>
              <div className="right">
                <button
                  type="button"
                  ref={back}
                  className="back"
                  onClick={() => {
                    if (!filtered.some((j) => j.id === selected)) reset()
                    setMobile(false)
                    requestAnimationFrame(() =>
                      list.current?.querySelector<HTMLButtonElement>('[aria-current=true]')?.focus(),
                    )
                  }}
                >
                  <ArrowRight size={16} />
                  배포 목록
                </button>
                {!current && !narrow && <div className="panel empty">선택할 배포가 없습니다.</div>}
                {current && (!narrow || mobile) && (
                  <Detail
                    key={`${current.id}-${visit}`}
                    job={current}
                    now={now}
                    finish={finish}
                    restart={(job) => {
                      reset()
                      select(job.id)
                      setJobs((prev) => [job, ...prev].slice(0, 80))
                      list.current?.scrollTo(0, 0)
                    }}
                  />
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </>
  )
}
const mount = document.getElementById('root')
if (!mount) throw Error('화면 요소를 찾지 못했습니다.')
const root = createRoot(mount)
if (import.meta.env.MODE === 'benchmark' && location.search.includes('benchmark')) {
  import('./benchmark.tsx').then(({ Bench }) => root.render(<Bench />))
} else root.render(<App />)
