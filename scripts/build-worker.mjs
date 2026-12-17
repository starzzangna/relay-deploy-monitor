import { build } from 'vite'
import { copyFile, cp, mkdir, readFile, readdir } from 'node:fs/promises'

const dir = 'dist-worker'
await build({ build: { outDir: `${dir}/client`, emptyOutDir: true } })
const assets = {}
for (const path of [
  'index.html',
  ...(await readdir(`${dir}/client/assets`)).map((name) => `assets/${name}`),
]) {
  const content = await readFile(`${dir}/client/${path}`)
  assets[`/${path}`] = content.toString(path.endsWith('.woff2') ? 'base64' : 'utf8')
}
await build({
  define: { __FILES__: JSON.stringify(assets) },
  build: {
    outDir: `${dir}/server`,
    emptyOutDir: true,
    target: 'es2022',
    lib: { entry: 'server/worker.ts', formats: ['es'], fileName: () => 'index.js' },
  },
})
await mkdir(`${dir}/.openai`, { recursive: true })
await cp('drizzle', `${dir}/.openai/drizzle`, { recursive: true })
if (process.argv.includes('--hosted')) {
  await copyFile('.openai/hosting.json', `${dir}/.openai/hosting.json`)
  await cp(`${dir}/server`, 'dist/server', { recursive: true })
  await cp(`${dir}/.openai`, 'dist/.openai', { recursive: true })
}
