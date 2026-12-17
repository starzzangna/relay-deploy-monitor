import { test, expect } from './fixture.ts'
import { writeFileSync } from 'node:fs'
test('동일한 1만 건 일반 목록과 가상화의 화면 표시 비교', async ({ page, browser }) => {
  test.setTimeout(120000)
  await page.goto('/?benchmark')
  const output = page.locator('output')
  const records: { mode: string; n: number; ms: number; dom: number; missing: number; duplicates: number }[] =
    []
  for (let n = 0; n < 6; n++) {
    for (const mode of n % 2 ? ['일반', '가상화'] : ['가상화', '일반']) {
      await page.getByRole('button', { name: mode }).click()
      await expect(output).toContainText('ms')
      const result = JSON.parse(await output.innerText())
      expect(result.missing + result.duplicates).toBe(0)
      await expect(page.locator('[data-row="10000"]')).toBeInViewport()
      if (n > 0) records.push({ mode, n, ...result })
      await page.getByText('초기화').click()
      await expect(output).toBeEmpty()
    }
  }
  const median = ['일반', '가상화'].map((mode) => ({
    mode,
    ms: records
      .filter((x) => x.mode === mode)
      .map((x) => x.ms)
      .sort((a, b) => a - b)[2],
  }))
  const summary = { browser: browser.version(), viewport: page.viewportSize(), median, records }
  console.log(summary)
  writeFileSync('docs/benchmark.json', `${JSON.stringify(summary, null, 2)}\n`)
})
