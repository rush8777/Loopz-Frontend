import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rmdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

const previewModes = new Map([
  ['sdk-theme-preview.min.js', 'theme-preview-minify'],
  ['sdk-flow-authoring.min.js', 'flow-authoring-minify'],
  ['sdk-canvas-editor.min.js', 'canvas-editor-minify'],
  ['sdk-surveys.min.js', 'surveys-minify'],
])
const previewDirectory = process.env.MOVCUES_SDK_PREVIEW_DIR
const execute = promisify(execFile)
const sdkDirectories = ['Loopz', 'sdk'].map(name => path.resolve(import.meta.dirname, '../../../', name))
const sdkDirectory = sdkDirectories.find(directory => existsSync(path.join(directory, 'vite.config.ts'))) ?? sdkDirectories[1]
const sdkSource = path.join(sdkDirectory, 'src')

async function buildLocalPreview(file: string, mode: string) {
  const vite = path.join(sdkDirectory, 'node_modules/vite/bin/vite.js')
  const directory = await mkdtemp(path.join(tmpdir(), 'movcues-dashboard-preview-'))
  const artifact = path.join(directory, file)
  try {
    await execute(process.execPath, [vite, 'build', '--mode', mode, '--outDir', directory], {
      cwd: sdkDirectory, windowsHide: true,
    })
    return await readFile(artifact)
  } finally {
    await unlink(artifact).catch(() => {})
    await rmdir(directory).catch(() => {})
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'movcues-local-theme-preview',
    configureServer(server) {
      const bundles = new Map<string, Promise<Buffer>>()
      if (!previewDirectory) {
        server.watcher.add(sdkSource)
        server.watcher.on('change', file => {
          const relative = path.relative(sdkSource, file)
          if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) bundles.clear()
        })
      }
      server.middlewares.use(async (request, response, next) => {
        const route = new URL(request.url ?? '/', 'http://localhost').pathname
        const file = route.startsWith('/__movcues/') ? route.slice('/__movcues/'.length) : ''
        const mode = previewModes.get(file)
        if (!mode || (request.method !== 'GET' && request.method !== 'HEAD')) return next()
        try {
          let pending = bundles.get(file)
          if (!pending) {
            pending = previewDirectory ? readFile(path.join(previewDirectory, file)) : buildLocalPreview(file, mode)
            bundles.set(file, pending)
          }
          const bundle = await pending
          response.setHeader('Content-Type', 'text/javascript; charset=utf-8')
          response.setHeader('Cache-Control', 'no-store')
          response.end(request.method === 'HEAD' ? undefined : bundle)
        } catch (error) {
          bundles.delete(file)
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return next(error)
          response.statusCode = 404
          response.end()
        }
      })
    },
  }],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
})
