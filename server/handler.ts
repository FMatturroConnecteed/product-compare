import type { IncomingMessage, ServerResponse } from 'node:http'
import { listProviders, searchAll, type Env } from './providers.ts'
import { isProductUrlAllowed, scrapeProduct } from './scraper.ts'

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

// Handles /api/* requests. Returns false when the URL is not an API route.
export function createApiHandler(env: Env) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (!url.pathname.startsWith('/api/')) return false

    if (url.pathname === '/api/markets') {
      send(res, 200, { markets: listProviders(env) })
      return true
    }

    if (url.pathname === '/api/search') {
      const q = (url.searchParams.get('q') ?? '').trim().slice(0, 120)
      if (!q) {
        send(res, 400, { error: 'Parametro q mancante' })
        return true
      }
      try {
        send(res, 200, await searchAll(q, env))
      } catch (err) {
        send(res, 500, { error: String(err) })
      }
      return true
    }

    if (url.pathname === '/api/product') {
      const target = url.searchParams.get('url') ?? ''
      if (!isProductUrlAllowed(target)) {
        send(res, 400, { error: 'Dettagli non disponibili per questo market' })
        return true
      }
      try {
        send(res, 200, await scrapeProduct(target, env))
      } catch (err) {
        send(res, 502, { error: err instanceof Error ? err.message : String(err) })
      }
      return true
    }

    send(res, 404, { error: 'Not found' })
    return true
  }
}
