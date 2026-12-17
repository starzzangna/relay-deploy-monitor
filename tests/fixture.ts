import { test as base } from '@playwright/test'
import { once } from 'node:events'
import { createMonitor } from '../server/index.ts'
export { expect } from '@playwright/test'
export const test = base.extend({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright는 사용하지 않는 픽스처에도 구조 분해를 요구한다.
  baseURL: async ({}, use, info) => {
    if (process.env.RELAY_URL) {
      await use(process.env.RELAY_URL)
      return
    }
    const root = info.file.endsWith('performance.spec.ts') ? 'dist-bench' : 'dist'
    const server = createMonitor(root)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('테스트 서버 시작 실패')
    try {
      await use(`http://127.0.0.1:${address.port}`)
    } finally {
      server.close()
      server.closeAllConnections()
    }
  },
})
