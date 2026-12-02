// Offers typed in by hand from the site, for markets that cannot be read
// automatically (eBay, ManoMano, Temu…): the user looks the product up in their
// own browser and copies title, price and link here. Kept in a JSON file next
// to the ePRICE Excel and merged into every search they match.
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import type { Env, Offer } from './providers.ts'

export type ManualOffer = Offer & { manual: true; addedAt: string; query?: string; ean?: string }

const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')

function httpsUrl(v: unknown) {
  const s = clip(v, 2000)
  if (!s) return undefined
  try {
    const u = new URL(s)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined
  } catch {
    return undefined
  }
}

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Checks and cleans what the form sent; throws a readable message on bad input. */
export function parseManualOffer(input: unknown): Omit<ManualOffer, 'id' | 'addedAt'> {
  const o = (input ?? {}) as Record<string, unknown>
  const market = clip(o.market, 40)
  const title = clip(o.title, 200)
  const price = typeof o.price === 'number' ? o.price : Number(String(o.price ?? '').replace(/\./g, '').replace(',', '.'))
  if (!market) throw new Error('Indica il market')
  if (!title) throw new Error('Indica il nome del prodotto')
  if (!Number.isFinite(price) || price <= 0 || price > 1_000_000) throw new Error('Prezzo non valido')
  const ean = clip(o.ean, 14).replace(/\D/g, '')
  return {
    manual: true,
    market,
    title,
    price: Math.round(price * 100) / 100,
    currency: 'EUR',
    url: httpsUrl(o.url),
    image: httpsUrl(o.image),
    condition: clip(o.condition, 20) || undefined,
    query: clip(o.query, 120) || undefined,
    ean: ean.length >= 8 ? ean : undefined,
  }
}

export function createManualOffers(env: Env, root = process.cwd()) {
  const file = resolve(root, env.MANUAL_OFFERS_FILE || 'data/manual-offers.json')
  let cache: ManualOffer[] | null = null
  let queue: Promise<unknown> = Promise.resolve()

  async function load() {
    if (cache) return cache
    try {
      cache = JSON.parse(await readFile(file, 'utf8')) as ManualOffer[]
    } catch {
      cache = []
    }
    return cache
  }

  async function save(list: ManualOffer[]) {
    mkdirSync(dirname(file), { recursive: true })
    await writeFile(`${file}.tmp`, JSON.stringify(list, null, 1))
    await rename(`${file}.tmp`, file)
    cache = list
  }

  // One write at a time.
  function run<T>(op: () => Promise<T>): Promise<T> {
    const next = queue.then(op)
    queue = next.catch(() => {})
    return next
  }

  return {
    /** Offers for a search: added during the same search, or whose title has every word of it. */
    async match(q: string): Promise<ManualOffer[]> {
      const words = normalize(q).split(/\s+/).filter(Boolean)
      const query = normalize(q).trim()
      return (await load()).filter((o) => {
        if (o.query && normalize(o.query).trim() === query) return true
        const title = normalize(o.title)
        return words.length > 0 && words.every((w) => title.includes(w))
      })
    },

    add: (input: unknown) =>
      run(async () => {
        const offer: ManualOffer = { id: `manual-${randomUUID()}`, addedAt: new Date().toISOString(), ...parseManualOffer(input) }
        await save([...(await load()), offer])
        return offer
      }),

    remove: (id: string) =>
      run(async () => {
        const list = await load()
        await save(list.filter((o) => o.id !== id))
      }),
  }
}
