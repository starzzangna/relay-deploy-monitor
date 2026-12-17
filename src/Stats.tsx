import { Boxes, CircleCheckBig, Timer, CircleX } from 'lucide-react'
import { useId } from 'react'
import type { Job } from '../shared/model.ts'

export function duration(ms: number) {
  const value = Math.max(0, Math.floor(ms / 1000))
  return `${(value >= 60 ? `${Math.floor(value / 60)}분 ` : '') + (value % 60)}초`
}
function Spark({ series, label }: { series: number[]; label: string }) {
  const id = useId()
  const min = Math.min(...series),
    range = Math.max(1, Math.max(...series) - min)
  const points = series.map((v, i) => [(i * 116) / (series.length - 1), 37 - ((v - min) / range) * 31])
  const curve = points
    .map(([x, y], i) => {
      if (!i) return `M${x} ${y}`
      const [px, py] = points[i - 1],
        mid = (x + px) / 2
      return `C${mid} ${py},${mid} ${y},${x} ${y}`
    })
    .join(' ')
  return (
    <svg viewBox="0 0 120 48" className="spark" role="img" aria-label={label}>
      <title>{label}</title>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".24" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
        </linearGradient>
      </defs>
      <path d={`${curve} L116 48 H0Z`} fill={`url(#${id})`} />
      <path
        d={curve}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
export function Stats({ jobs, now }: { jobs: Job[]; now: number }) {
  const stats = (group: Job[]) => {
    const done = group.filter((j) => j.end)
    const failures = done.filter((j) => j.status === '실패').length
    return [
      group.length,
      done.length ? ((done.length - failures) * 100) / done.length : 0,
      done.reduce((s, j) => s + ((j.end ?? j.start) - j.start), 0) / (done.length || 1),
      failures,
    ]
  }
  const values = stats(jobs.filter((j) => j.start >= now - 86400000))
  const series = Array.from({ length: 16 }, (_, i) => {
    const end = now - (15 - i) * 3600000
    return stats(jobs.filter((job) => job.start <= end && job.start > end - 4 * 3600000))
  })
  return (
    <div className="stats">
      {['전체 배포', '배포 성공률', '평균 소요 시간', '실패한 배포'].map((label, i) => {
        const Icon = [Boxes, CircleCheckBig, Timer, CircleX][i]
        return (
          <article key={label} className={`stat tone${i}`}>
            <div>
              <span className="stat-icon">
                <Icon size={18} />
              </span>
              {label}
            </div>
            <strong>
              {i === 1 ? (
                <>
                  {values[i].toFixed(1)}
                  <small>%</small>
                </>
              ) : i === 2 ? (
                <>
                  {Math.floor(values[i] / 60000)}
                  <small>분</small> {Math.floor(values[i] / 1000) % 60}
                  <small>초</small>
                </>
              ) : (
                <>
                  {values[i]}
                  <small>건</small>
                </>
              )}
            </strong>
            <Spark
              series={series.map((s) => s[i])}
              label={`${label} · 4시간 구간별 추이 (1시간 간격, 시작 시각 기준)`}
            />
          </article>
        )
      })}
    </div>
  )
}
