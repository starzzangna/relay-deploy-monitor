import type { Page } from '@playwright/test'
import { test, expect } from './fixture.ts'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const screen = (page: Page) => page.getByRole('article', { name: '선택한 배포' })
const live = (p: Page) => p.getByText('SSE 연결', { exact: true })
test('모의 서버 신호 중지 → 증분 조회 → 복구 후 정지 → 중복·역순 → 완료', async ({ page }) => {
  const polls: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/history?after=') && !r.url().includes('after=0')) polls.push(r.url())
  })
  await page.goto('/')
  await expect(live(page)).toBeVisible()
  const heights = await page.evaluate(() => [
    document.querySelector('aside')?.clientHeight,
    document.querySelector('.detail')?.clientHeight,
  ])
  expect(heights[0]).toBe(heights[1])
  await button(page, '연결 중단').click()
  await expect(screen(page).locator('.live')).toHaveText('증분 조회', { timeout: 6500 })
  await expect.poll(() => polls.length).toBeGreaterThan(1)
  await expect(page.locator('[data-row="14"]')).toHaveCount(1, { timeout: 4500 })
  await button(page, '연결 복구').click()
  await expect(live(page)).toBeVisible()
  const count = polls.length
  await button(page, '중복 전송').click()
  await expect(screen(page).locator('.counters b').nth(1)).toHaveText(/[1-9]/)
  await button(page, '역순 전송').click()
  await expect(screen(page)).toContainText(/역순 [1-9]/)
  await page.waitForTimeout(2100)
  expect(polls.length).toBe(count)
  await button(page, '배포 완료').click()
  await expect(screen(page)).toContainText('수신 완료')
  await expect(screen(page)).toContainText('성공')
  const rows = await page
    .locator('[data-row]')
    .evaluateAll((lines) => lines.map((line) => Number(line.getAttribute('data-row'))))
  expect(rows).toEqual(Array.from({ length: 24 }, (_, i) => i + 1))
  await page.waitForTimeout(2000)
  expect(polls.length).toBe(count)
  await button(page, '다시 실행').click()
  await expect(screen(page)).toContainText('#2848')
  await expect(live(page)).toBeVisible()
})
test('느린 A 이력 도착 전에 B를 선택하면 B 로그만 남는다', async ({ page }) => {
  let release = () => {}
  const pending = new Promise<void>((done) => {
    release = done
  })
  let started = false
  await page.route('**/2847/history?*', async (route) => {
    const response = await route.fetch()
    started = true
    await pending
    await route.fulfill({ response })
  })
  await page.goto('/')
  await expect.poll(() => started).toBeTruthy()
  await page.getByRole('button', { name: /payment-api.*2846/ }).click()
  await expect(live(page)).toBeVisible()
  release()
  await expect(screen(page)).toContainText('develop ·')
  await expect(screen(page)).not.toContainText('main ·')
})
test('목록 실패 복구, 빈 필터, 실패 로그, 검색과 키보드', async ({ page }) => {
  await page.route('**/jobs?refresh=0', (r) => r.fulfill({ status: 503 }))
  await page.goto('/')
  await button(page, '다시 시도').click()
  await page.getByLabel('환경', { exact: true }).selectOption('Preview')
  await page.getByLabel('상태', { exact: true }).selectOption('진행 중')
  await button(page, '필터 초기화').click()
  await page.getByRole('button', { name: /auth-service.*2844/ }).click()
  await expect(screen(page)).toContainText('ERROR')
  await button(page, '로그 검색').click()
  await page.getByLabel('검색어').fill('없는문장')
  await expect(page.getByText('일치하는 로그가 없습니다.')).toBeVisible()
  await button(page, '로그 검색').click()
  const follow = page.getByRole('switch')
  await follow.press('Space')
  await expect(follow).toHaveAttribute('aria-checked', 'false')
  await follow.press('Space')
  await expect(follow).toHaveAttribute('aria-checked', 'true')
  await button(page, '로그 전체 화면').click()
  await page.keyboard.press('Escape')
  await expect(button(page, '로그 전체 화면')).toBeFocused()
})
test('모바일에서 조회 중 완료, 목록 복귀와 포커스', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  const item = page.getByRole('button', { name: /storefront-web.*2847/ })
  await item.click()
  await expect(live(page)).toBeVisible()
  await button(page, '연결 중단').click()
  await expect(screen(page).locator('.live')).toHaveText('증분 조회', { timeout: 6500 })
  await button(page, '배포 완료').click()
  await expect(screen(page)).toContainText('수신 완료')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await button(page, '배포 목록').click()
  await expect(item).toBeFocused()
})
test('상세 이력 실패를 재시도하고 작업 전환 시 이전 작업 폴링을 정리한다', async ({ page }) => {
  let polls = 0
  page.on('request', (r) => {
    if (r.url().includes('/2847/history?after=') && !r.url().includes('after=0')) polls++
  })
  await page.route('**/2847/history?after=0&attempt=0', (route) => route.fulfill({ status: 503 }))
  await page.goto('/')
  await button(page, '다시 시도').click()
  await expect(live(page)).toBeVisible()
  await button(page, '연결 중단').click()
  await expect.poll(() => polls, { timeout: 6000 }).toBeGreaterThan(0)
  await page.getByRole('button', { name: /payment-api.*2846/ }).click()
  await expect(screen(page)).toContainText('develop ·')
  const before = polls
  await page.waitForTimeout(2100)
  expect(polls).toBe(before)
})
test('상태 필터는 상세 선택과 동기화되며 도움말과 테마를 키보드로 조작한다', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('상태', { exact: true }).selectOption('실패')
  await expect(screen(page)).toContainText('#2844')
  await expect(screen(page)).toContainText('수신 완료')
  await button(page, '데모 가이드').press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, '어두운 테마').press('Enter')
  await expect(button(page, '밝은 테마')).toBeVisible()
})
