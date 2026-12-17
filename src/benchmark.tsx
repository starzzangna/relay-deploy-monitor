import { useState } from 'react'
import { LogList } from './LogPanel.tsx'
import { Sequence } from './sequence.ts'
import type { Log } from '../shared/model.ts'

const seq = new Sequence('bench')
const input: Log[] = Array.from({ length: 10000 }, (_, i) => ({
  job: 'bench',
  seq: i + 1,
  stage: 1,
  at: i * 1000,
  level: 'INFO',
  text: `번들 처리 중 · 청크 ${i + 1}`,
}))
seq.accept(input)
export function Bench() {
  const [mode, setMode] = useState('')
  const [result, setResult] = useState('')
  function measure(next: string) {
    const start = performance.now()
    setMode(next)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const node = document.querySelector('.log-scroll')
        if (!node) return
        const ms = performance.now() - start
        const unique = new Set(seq.rows.map((r) => r.seq))
        setResult(
          JSON.stringify({
            ms: Math.round(ms * 10) / 10,
            dom: node.querySelectorAll('[data-row]').length,
            missing: input.filter((r) => !unique.has(r.seq)).length,
            duplicates: seq.cursor - unique.size,
          }),
        )
      }),
    )
  }
  return (
    <main>
      <button type="button" onClick={() => measure('all')}>
        일반
      </button>
      <button type="button" onClick={() => measure('virtual')}>
        가상화
      </button>
      <button
        type="button"
        onClick={() => {
          setMode('')
          setResult('')
        }}
      >
        초기화
      </button>
      <output>{result}</output>
      {mode && (
        <div className="terminal">
          <LogList rows={seq.rows} follow={true} virtual={mode === 'virtual'} />
        </div>
      )}
    </main>
  )
}
