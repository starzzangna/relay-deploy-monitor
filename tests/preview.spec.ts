import { test, expect } from './fixture.ts'
test('포트폴리오용 화면과 작은 화면 배치 검증', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('/')
  await expect(page.getByText('SSE 연결')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'docs/dashboard.png', fullPage: true })
  for (const width of [1280, 1024, 820, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width > 800 ? 720 : 844 })
    if (width <= 800) await expect(page.getByRole('article', { name: '선택한 배포' })).toBeHidden()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    expect(overflow).toBeFalsy()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: /storefront-web.*2847/ }).click()
  await page.getByRole('button', { name: '연결 중단' }).click()
  await expect(page.getByText('증분 조회', { exact: true })).toBeVisible({ timeout: 6500 })
  await page.screenshot({ path: 'docs/mobile.png', fullPage: true })
  await page.getByRole('button', { name: '연결 복구' }).click()
  await expect(page.getByText('SSE 연결')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 690 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  expect(errors).toEqual([])
})
