import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Runs api/extract.ts on the local server, so the screens can be used without the Vercel CLI. */
function localApi(): Plugin {
  return {
    name: 'local-api',
    configureServer(server) {
      // Reading with AI uses the shared daily limit, so it is on only when asked for: npm run dev:ai.
      if (process.env.USE_GROQ !== '1') delete process.env.GROQ_API_KEY
      server.middlewares.use('/api/extract', async (req, res) => {
        try {
          const api = await server.ssrLoadModule('/api/extract.ts') as typeof import('./api/extract')
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk as Buffer)
          const headers = Object.fromEntries(['x-ai-key', 'x-ai-provider', 'sec-fetch-site'].flatMap((h) => (req.headers[h] ? [[h, String(req.headers[h])]] : [])))
          const answer = req.method === 'POST'
            ? await api.POST(new Request('http://localhost/api/extract', { method: 'POST', body: Buffer.concat(chunks), headers }))
            : api.GET()
          res.statusCode = answer.status
          answer.headers.forEach((value, name) => res.setHeader(name, value))
          res.end(await answer.text())
        } catch (error) {
          server.config.logger.error(String(error))
          res.statusCode = 500
          res.end()
        }
      })
    },
  }
}

export default defineConfig({ plugins: [react(), localApi()] })
