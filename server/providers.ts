// Marketplace providers. Each one turns a query into a list of normalized offers.
// Keyed providers run only when their env vars are set; the scrapers need Brave.
import { scraperProviders } from './scraper.ts'

export type Offer = {
  id: string
  market: string
  title: string
  price: number
  currency: string
  image?: string
  url?: string
  rating?: number
  reviews?: number
  condition?: string
  /** Typed in by hand from the site (markets that cannot be read automatically). */
  manual?: boolean
  addedAt?: string
  ean?: string
}

export type Env = Record<string, string | undefined>

export type Provider = {
  id: string
  name: string
  keyHint?: string
  enabled: (env: Env) => boolean
  search: (q: string, env: Env) => Promise<Offer[]>
}

const TIMEOUT_MS = 10_000

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as T
}

let ebayToken: { value: string; expires: number } | undefined

async function getEbayToken(env: Env) {
  if (ebayToken && ebayToken.expires > Date.now()) return ebayToken.value
  const basic = Buffer.from(`${env.EBAY_CLIENT_ID}:${env.EBAY_CLIENT_SECRET}`).toString('base64')
  const data = await getJson<{ access_token: string; expires_in: number }>(
    'https://api.ebay.com/identity/v1/oauth2/token',
    {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope',
    },
  )
  ebayToken = { value: data.access_token, expires: Date.now() + (data.expires_in - 60) * 1000 }
  return ebayToken.value
}

const ebay: Provider = {
  id: 'ebay',
  name: 'eBay',
  keyHint: 'EBAY_CLIENT_ID + EBAY_CLIENT_SECRET (developer.ebay.com, gratuito)',
  enabled: (env) => Boolean(env.EBAY_CLIENT_ID && env.EBAY_CLIENT_SECRET),
  async search(q, env) {
    type R = {
      itemSummaries?: {
        itemId: string
        title: string
        price?: { value: string; currency: string }
        image?: { imageUrl: string }
        itemWebUrl: string
        condition?: string
      }[]
    }
    const token = await getEbayToken(env)
    const data = await getJson<R>(
      `https://api.ebay.com/buy/browse/v1/item_summary/search?q=${encodeURIComponent(q)}&limit=30`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-EBAY-C-MARKETPLACE-ID': env.EBAY_MARKETPLACE || 'EBAY_IT',
        },
      },
    )
    return (data.itemSummaries ?? [])
      .filter((i) => i.price)
      .map((i) => ({
        id: `ebay-${i.itemId}`,
        market: this.name,
        title: i.title,
        price: Number(i.price!.value),
        currency: i.price!.currency,
        image: i.image?.imageUrl,
        url: i.itemWebUrl,
        condition: i.condition,
      }))
  },
}

// Google Shopping via SerpApi: one call returns offers from many stores
// (Amazon, MediaWorld, Unieuro, ...). Each store becomes its own market.
const googleShopping: Provider = {
  id: 'google-shopping',
  name: 'Google Shopping',
  keyHint: 'SERPAPI_KEY (serpapi.com, piano gratuito)',
  enabled: (env) => Boolean(env.SERPAPI_KEY),
  async search(q, env) {
    type R = {
      shopping_results?: {
        product_id?: string
        position: number
        title: string
        source?: string
        extracted_price?: number
        thumbnail?: string
        link?: string
        product_link?: string
        rating?: number
        reviews?: number
        second_hand_condition?: string
      }[]
    }
    const params = new URLSearchParams({
      engine: 'google_shopping',
      q,
      gl: env.SERPAPI_GL || 'it',
      hl: env.SERPAPI_HL || 'it',
      api_key: env.SERPAPI_KEY!,
    })
    const data = await getJson<R>(`https://serpapi.com/search.json?${params}`)
    return (data.shopping_results ?? [])
      .filter((r) => typeof r.extracted_price === 'number')
      .map((r) => ({
        id: `gs-${r.product_id ?? r.position}-${r.source}`,
        market: r.source || this.name,
        title: r.title,
        price: r.extracted_price!,
        currency: env.SERPAPI_CURRENCY || 'EUR',
        image: r.thumbnail,
        url: r.link ?? r.product_link,
        rating: r.rating,
        reviews: r.reviews,
        condition: r.second_hand_condition,
      }))
  },
}

export const providers: Provider[] = [googleShopping, ebay, ...scraperProviders]

export type SourceStatus = { id: string; name: string; ok: boolean; count: number; error?: string }

export async function searchAll(q: string, env: Env) {
  const active = providers.filter((p) => p.enabled(env))
  const settled = await Promise.allSettled(active.map((p) => p.search(q, env)))
  const offers: Offer[] = []
  const sources: SourceStatus[] = settled.map((r, i) => {
    const p = active[i]
    if (r.status === 'fulfilled') {
      offers.push(...r.value)
      return { id: p.id, name: p.name, ok: true, count: r.value.length }
    }
    return { id: p.id, name: p.name, ok: false, count: 0, error: String(r.reason?.message ?? r.reason) }
  })
  return { query: q, offers, sources }
}

export function listProviders(env: Env) {
  return providers.map((p) => ({ id: p.id, name: p.name, enabled: p.enabled(env), keyHint: p.keyHint }))
}
