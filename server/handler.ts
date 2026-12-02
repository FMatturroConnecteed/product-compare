import type { IncomingMessage, ServerResponse } from 'node:http'
import { listProviders, searchAll, type Env } from './providers.ts'
import { isImageUrlAllowed, isProductUrlAllowed, scrapeProduct } from './scraper.ts'
import { draftFromOffer, getCategory, parseRow, searchCategories } from './eprice.ts'
import { createStore, type ItemMeta } from './epriceStore.ts'
import { createManualOffers } from './manualOffers.ts'
import type { Offer } from './providers.ts'

async function readBody(req: IncomingMessage, max: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > max) throw new Error('Richiesta troppo grande')
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks)
}

// JSON request body, at most 2 MB.
const readJson = async (req: IncomingMessage): Promise<unknown> =>
  JSON.parse((await readBody(req, 2_000_000)).toString('utf8') || 'null')

const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : undefined)

// Only the fields the site sets, as plain strings.
function parseMeta(v: unknown): ItemMeta {
  const m = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const by = m.categoryBy
  return {
    key: str(m.key),
    market: str(m.market, 100),
    url: str(m.url),
    title: str(m.title, 500),
    breadcrumb: Array.isArray(m.breadcrumb) ? m.breadcrumb.slice(0, 8).map((c) => String(c).slice(0, 100)) : undefined,
    categoryPath: str(m.categoryPath, 300),
    categoryBy: by === 'claude' || by === 'local' || by === 'manual' ? by : undefined,
  }
}

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

// Handles /api/* requests. Returns false when the URL is not an API route.
export function createApiHandler(env: Env) {
  const store = createStore(env)
  const manual = createManualOffers(env)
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
        const [found, extra] = await Promise.all([searchAll(q, env), manual.match(q)])
        send(res, 200, { ...found, offers: [...found.offers, ...extra] })
      } catch (err) {
        send(res, 500, { error: String(err) })
      }
      return true
    }

    // Same-origin copy of a market's product photo, so the page can read its
    // colours (most shop CDNs send no CORS headers). Other hosts: plain redirect.
    if (url.pathname === '/api/img') {
      const target = url.searchParams.get('u') ?? ''
      if (!isImageUrlAllowed(target)) {
        if (/^https?:\/\//.test(target)) {
          res.statusCode = 302
          res.setHeader('Location', target)
          res.end()
        } else send(res, 400, { error: 'URL immagine non valido' })
        return true
      }
      try {
        const r = await fetch(target, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', Accept: 'image/*' },
          signal: AbortSignal.timeout(10_000),
        })
        const type = r.headers.get('content-type') ?? ''
        if (!r.ok || !type.startsWith('image/')) throw new Error(`HTTP ${r.status} ${type}`)
        const body = Buffer.from(await r.arrayBuffer())
        if (body.length > 8 * 1024 * 1024) throw new Error('immagine troppo grande')
        res.statusCode = 200
        res.setHeader('Content-Type', type)
        res.setHeader('Cache-Control', 'public, max-age=86400')
        res.end(body)
      } catch {
        res.statusCode = 302 // let the browser try the original
        res.setHeader('Location', target)
        res.end()
      }
      return true
    }

    // Offers typed in by hand.
    if (url.pathname === '/api/manual-offers' && req.method === 'POST') {
      try {
        send(res, 200, { offer: await manual.add(await readJson(req)) })
      } catch (err) {
        send(res, 400, { error: err instanceof Error ? err.message : String(err) })
      }
      return true
    }
    const manualPath = url.pathname.match(/^\/api\/manual-offers\/([\w-]+)$/)
    if (manualPath && req.method === 'DELETE') {
      await manual.remove(manualPath[1])
      send(res, 200, { ok: true })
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

    // ePRICE Excel: draft a row from one market's product page.
    if (url.pathname === '/api/excel/draft' && req.method === 'POST') {
      try {
        const offer = ((await readJson(req)) as { offer?: Offer } | null)?.offer
        if (!offer || typeof offer.title !== 'string' || typeof offer.market !== 'string') {
          send(res, 400, { error: 'Offerta mancante' })
          return true
        }
        send(res, 200, await draftFromOffer(offer, env))
      } catch (err) {
        send(res, 502, { error: err instanceof Error ? err.message : String(err) })
      }
      return true
    }

    if (url.pathname === '/api/excel/categories') {
      const id = url.searchParams.get('id')
      if (id) {
        const cat = getCategory(id)
        send(res, cat ? 200 : 404, cat ?? { error: 'Categoria non trovata' })
      } else {
        send(res, 200, { categories: searchCategories((url.searchParams.get('q') ?? '').slice(0, 120)) })
      }
      return true
    }

    // The shared ePRICE file: list, add, edit, delete, import, download.
    if (url.pathname === '/api/excel/file') {
      try {
        const file = await store.download()
        res.statusCode = 200
        res.setHeader('Content-Type', XLSX)
        res.setHeader('Content-Disposition', 'attachment; filename="Template_Products.xlsx"')
        res.end(file)
      } catch (err) {
        send(res, 500, { error: err instanceof Error ? err.message : String(err) })
      }
      return true
    }

    if (url.pathname === '/api/excel/import' && req.method === 'POST') {
      try {
        send(res, 200, await store.importFile(await readBody(req, 15_000_000)))
      } catch (err) {
        send(res, 400, { error: err instanceof Error ? `File non valido: ${err.message}` : String(err) })
      }
      return true
    }

    if (url.pathname === '/api/excel/items/delete' && req.method === 'POST') {
      try {
        const ids = ((await readJson(req)) as { ids?: unknown } | null)?.ids
        if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'string')) {
          send(res, 400, { error: 'Nessun prodotto selezionato' })
          return true
        }
        send(res, 200, { removed: await store.removeMany(ids as string[]) })
      } catch (err) {
        send(res, 500, { error: err instanceof Error ? err.message : String(err) })
      }
      return true
    }

    const itemPath = url.pathname.match(/^\/api\/excel\/items(?:\/([\w-]+))?$/)
    if (itemPath) {
      const id = itemPath[1]
      try {
        if (req.method === 'GET' && !id) {
          send(res, 200, { items: await store.list(), file: store.file })
        } else if (req.method === 'POST' && !id) {
          const body = (await readJson(req)) as { meta?: unknown; row?: unknown } | null
          send(res, 200, await store.add(parseMeta(body?.meta), parseRow(body?.row)))
        } else if (req.method === 'PATCH' && id) {
          const body = (await readJson(req)) as { patch?: Record<string, unknown>; meta?: unknown } | null
          const patch = Object.fromEntries(
            Object.entries(parseRow(body?.patch)).filter(([k]) => body?.patch && k in body.patch),
          )
          const meta = Object.fromEntries(Object.entries(parseMeta(body?.meta)).filter(([, v]) => v !== undefined))
          const item = await store.update(id, patch, meta)
          send(res, item ? 200 : 404, item ?? { error: 'Prodotto non trovato' })
        } else if (req.method === 'DELETE' && id) {
          await store.remove(id)
          send(res, 200, { ok: true })
        } else if (req.method === 'DELETE') {
          await store.clear()
          send(res, 200, { ok: true })
        } else {
          send(res, 405, { error: 'Metodo non supportato' })
        }
      } catch (err) {
        send(res, 500, { error: err instanceof Error ? err.message : String(err) })
      }
      return true
    }

    send(res, 404, { error: 'Not found' })
    return true
  }
}
