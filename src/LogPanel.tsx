import {
  ArrowDown,
  Check,
  Copy,
  Download,
  Maximize2,
  Minimize2,
  Search,
  SquareTerminal,
  X,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Log } from '../shared/model.ts'

export function time(ms: number) {
  return new Date(ms + 9 * 3600000).toISOString().slice(11, 19)
}
const height = 30
export function LogList({
  rows,
  follow,
  virtual = true,
  onFollow,
}: {
  rows: Log[]
  follow: boolean
  virtual?: boolean
  onFollow?: (value: boolean) => void
}) {
  const ref = useRef<HTMLElement>(null)
  const [pos, setPos] = useState(0)
  const [size, setSize] = useState(300)
  const windowed = virtual && rows.length > 100
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new ResizeObserver(() => setSize(node.clientHeight))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    if (follow && size > 0 && rows.length) {
      node.scrollTop = node.scrollHeight
      setPos(node.scrollTop)
    }
  }, [rows, follow, size])
  const start = windowed ? Math.max(0, Math.min(Math.floor(pos / height) - 6, rows.length - 1)) : 0
  const end = windowed ? start + Math.ceil(size / height) + 14 : rows.length
  return (
    <section
      className="log-scroll"
      ref={ref}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: 키보드로 긴 로그를 스크롤하려면 초점을 받아야 한다.
      tabIndex={0}
      aria-label="배포 로그 목록"
      onScroll={(e) => {
        const el = e.currentTarget
        setPos(el.scrollTop)
        if (follow && el.scrollHeight - el.clientHeight - el.scrollTop > 4) onFollow?.(false)
      }}
    >
      <div style={{ paddingTop: start * height, paddingBottom: Math.max(0, rows.length - end) * height }}>
        {rows.slice(start, end).map((row) => (
          <div className="log-line" key={row.seq} data-row={row.seq}>
            <span className="line-no">{row.seq}</span>
            <span className="timestamp">{time(row.at)}</span>
            <span className={row.level}>{row.level}</span>
            <span>{row.text}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [message, set] = useState('')
  useEffect(() => {
    if (!message) return
    const id = setTimeout(() => set(''), 1400)
    return () => clearTimeout(id)
  }, [message])
  return (
    <button
      type="button"
      className="icon copy"
      title={label}
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          set('복사 완료')
        } catch {
          set('복사 실패')
        }
      }}
    >
      {message === '복사 완료' ? <Check /> : <Copy />}
      {message && <span role="status">{message}</span>}
    </button>
  )
}
export function LogPanel({ id, rows, connection }: { id: string; rows: Log[]; connection: string }) {
  const [follow, setFollow] = useState(true)
  const [search, setSearch] = useState(false)
  const [term, setTerm] = useState('')
  const [full, setFull] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (search) field.current?.focus()
  }, [search])
  useEffect(() => {
    if (!full) return
    const page = document.body
    page.style.overflow = 'hidden'
    const handle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFull(false)
        toggle.current?.focus()
      }
      if (e.key !== 'Tab') return
      if (!panel.current) return
      const focusables = panel.current.querySelectorAll<HTMLElement>('button,input,[tabindex="0"]')
      const first = focusables[0],
        last = focusables[focusables.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handle)
    return () => {
      page.style.overflow = ''
      document.removeEventListener('keydown', handle)
    }
  }, [full])
  const visible = term
    ? rows.filter((r) => (time(r.at) + r.level + r.text).toLowerCase().includes(term.toLowerCase()))
    : rows
  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([rows.map((r) => [r.seq, time(r.at), r.level, r.text].join('  ')).join('\n')], {
        type: 'text/plain',
      }),
    )
    link.download = `relay-${id}.log`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  return (
    <section ref={panel} aria-label="실시간 로그" className={`terminal ${full ? 'fullscreen' : ''}`}>
      <header>
        <SquareTerminal size={18} />
        <h3>실시간 로그</h3>
        <span
          className={`live ${connection === '실시간' ? 'good' : connection === '수신 완료' ? 'idle' : 'waiting'}`}
          role="status"
        >
          <i />
          {connection === '실시간' ? 'SSE 연결' : connection}
        </span>
        <button
          type="button"
          className="switch"
          role="switch"
          aria-checked={follow}
          onClick={() => setFollow(!follow)}
        >
          <b />
          자동 스크롤
        </button>
        <button
          type="button"
          className="icon"
          title="로그 검색"
          aria-label="로그 검색"
          aria-expanded={search}
          onClick={() => {
            setSearch(!search)
            setTerm('')
          }}
        >
          {search ? <X /> : <Search />}
        </button>
        <button
          type="button"
          className="icon"
          title="로그 다운로드"
          aria-label="로그 다운로드"
          onClick={download}
        >
          <Download />
        </button>
        <button
          ref={toggle}
          type="button"
          className="icon"
          title={full ? '전체 화면 닫기' : '로그 전체 화면'}
          aria-label={full ? '전체 화면 닫기' : '로그 전체 화면'}
          onClick={() => setFull(!full)}
        >
          {full ? <Minimize2 /> : <Maximize2 />}
        </button>
      </header>
      {search && (
        <div className="log-search">
          <input
            ref={field}
            placeholder="메시지, 시각, 레벨 검색"
            aria-label="검색어"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
          <span>{visible.length}건</span>
        </div>
      )}
      {visible.length ? (
        <LogList rows={visible} follow={follow} onFollow={setFollow} />
      ) : (
        <div className="empty">{term ? '일치하는 로그가 없습니다.' : '로그를 기다리는 중입니다.'}</div>
      )}
      {!follow && (
        <button type="button" className="down" onClick={() => setFollow(true)}>
          <ArrowDown size={14} />
          최신 로그
        </button>
      )}
    </section>
  )
}
