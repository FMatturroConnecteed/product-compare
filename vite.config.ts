import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin, type PreviewServer, type ViteDevServer } from 'vite'
import tailwindcss from '@tailwindcss/vite'
import { createApiHandler } from './server/handler.ts'

// Mounts the /api routes on the Vite dev and preview servers,
// so API keys stay server-side and marketplace calls avoid CORS.
function api(env: Record<string, string>): Plugin {
  const handler = createApiHandler(env)
  const mount = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(async (req, res, next) => {
      if (!(await handler(req, res))) next()
    })
  }
  return { name: 'comparo-api', configureServer: mount, configurePreviewServer: mount }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), api(loadEnv(mode, process.cwd(), ''))],
}))
