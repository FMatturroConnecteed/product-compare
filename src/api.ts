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

export type SourceStatus = { id: string; name: string; ok: boolean; count: number; error?: string }

export type SearchResponse = { query: string; offers: Offer[]; sources: SourceStatus[] }

export type MarketInfo = { id: string; name: string; enabled: boolean; keyHint?: string }

export async function searchProducts(q: string, signal?: AbortSignal): Promise<SearchResponse> {
  const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal })
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Errore ${res.status}`)
  return res.json()
}

export type ProductDetails = {
  url: string
  title?: string
  description?: string
  brand?: string
  gtin?: string
  images: string[]
  rating?: number
  reviews?: number
  highlights: string[]
  specs: { name: string; value: string }[]
}

export async function getProductDetails(url: string, signal?: AbortSignal): Promise<ProductDetails> {
  const res = await fetch(`/api/product?url=${encodeURIComponent(url)}`, { signal })
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Errore ${res.status}`)
  return res.json()
}

export type ManualOfferInput = {
  market: string
  title: string
  price: string
  url?: string
  image?: string
  ean?: string
  condition?: string
  query?: string
}

/** Saves an offer typed in by hand; it shows up in every search it matches. */
export async function addManualOffer(input: ManualOfferInput): Promise<Offer> {
  const res = await fetch('/api/manual-offers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.error ?? `Errore ${res.status}`)
  return body.offer
}

export async function deleteManualOffer(id: string) {
  const res = await fetch(`/api/manual-offers/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`Errore ${res.status}`)
}

export async function getMarkets(): Promise<MarketInfo[]> {
  const res = await fetch('/api/markets')
  if (!res.ok) return []
  return (await res.json()).markets
}

const formatters = new Map<string, Intl.NumberFormat>()

export function formatPrice(value: number, currency: string, locale = 'it-IT') {
  const key = `${locale}:${currency}`
  let f = formatters.get(key)
  if (!f) {
    f = new Intl.NumberFormat(locale, { style: 'currency', currency })
    formatters.set(key, f)
  }
  return f.format(value)
}

export type MarketSummary = {
  market: string
  count: number
  min: number
  avg: number
  currency: string
  best: Offer
}

// Groups offers by market and computes min / average price per market.
export function summarize(offers: Offer[]): MarketSummary[] {
  const groups = new Map<string, Offer[]>()
  for (const o of offers) groups.set(o.market, [...(groups.get(o.market) ?? []), o])
  return [...groups.entries()]
    .map(([market, list]) => {
      const best = list.reduce((a, b) => (b.price < a.price ? b : a))
      return {
        market,
        count: list.length,
        min: best.price,
        avg: list.reduce((s, o) => s + o.price, 0) / list.length,
        currency: best.currency,
        best,
      }
    })
    .sort((a, b) => a.min - b.min)
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

// True when every word of the query appears in the title
// (also tolerating spacing differences, e.g. "air pods" vs "airpods").
export function isRelevant(query: string, title: string) {
  const t = normalize(title)
  const compact = t.replace(/ /g, '')
  return normalize(query)
    .split(' ')
    .filter(Boolean)
    .every((w) => t.includes(w) || compact.includes(w))
}

// --- Matching the same product across markets -------------------------------

const STOPWORDS = new Set(
  'di da del della con per e il la lo le gli i in su a al the and with for of cm pollici doppia sim ios 5g 4g usb tipo c nuovo new global sbloccato unlocked telefono smartphone cellulare'.split(
    ' ',
  ),
)
const COLORS = new Set(
  'nero bianco argento blu rosso verde rosa oro grigio viola giallo arancione azzurro profondo cosmico acqua oltremare naturale titanio desert sabbia black white silver blue red green pink gold gray grey purple orange deep cosmic midnight starlight natural indigo cobalt graphite teal pearl lavanda lavender beige marrone brown bronzo bronze rame copper crema cream celeste turchese turquoise corallo coral menta mint lilla lilac avorio ivory antracite charcoal yellow borgogna burgundy ghiacciaio glacier ultramarine sage salvia'.split(
    ' ',
  ),
)
const VARIANTS = new Set('pro max plus mini ultra air lite fe se slim'.split(' '))

// Same colour, or a title that names no colour (can't tell). Colours are
// different products with their own EAN, so they matter for the Excel sheet.
export function sameColour(a: string, b: string) {
  const ca = normalize(a).split(' ').filter((t) => COLORS.has(t))
  const cb = new Set(normalize(b).split(' ').filter((t) => COLORS.has(t)))
  return !ca.length || !cb.size || ca.some((c) => cb.has(c))
}

// Meaningful tokens of a title: lowercase, "256 GB" -> "256gb", without filler words and colours.
function tokens(title: string) {
  return normalize(title)
    .replace(/\b(\d+) (gb|tb|mb|l|w|kg|ml|mah)\b/g, '$1$2')
    .split(' ')
    .filter((t) => t && !STOPWORDS.has(t) && !COLORS.has(t))
}

const ACCESSORY = new Set(
  'cover custodia custodie pellicola pellicole vetro temperato case caricatore caricabatterie cavo cavi adattatore supporto protezione protettiva protettive skin bumper powerbank power bank cinturino'.split(
    ' ',
  ),
)
const isAccessory = (ts: string[]) => ts.some((t) => ACCESSORY.has(t))
// First plain number in the title is usually the model number ("iphone 17 pro").
const modelNumber = (ts: string[]) => ts.find((t) => /^\d{1,4}$/.test(t))
const capacities = (ts: string[]) => new Set(ts.filter((t) => /^\d+(gb|tb)$/.test(t)))
const variants = (ts: string[]) => new Set(ts.filter((t) => VARIANTS.has(t)))
const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((x) => b.has(x))

export type Match = { offer: Offer; score: number; sameModel: boolean }

// Finds offers that look like the same product (any colour) or a related version.
export function findMatches(target: Offer, offers: Offer[]): Match[] {
  const a = tokens(target.title)
  const aSet = new Set(a)
  const aCap = capacities(a)
  const aVar = variants(a)
  const aNum = modelNumber(a)
  const aAccessory = isAccessory(a)
  return offers
    .filter((o) => o.id !== target.id)
    .flatMap((offer) => {
      const b = tokens(offer.title)
      // A phone page should not list its covers and chargers, and vice versa.
      if (isAccessory(b) !== aAccessory) return []
      const bSet = new Set(b)
      const common = [...aSet].filter((t) => bSet.has(t)).length
      const score = common / Math.max(1, Math.min(aSet.size, bSet.size))
      const bCap = capacities(b)
      const bNum = modelNumber(b)
      const capOk = aCap.size === 0 || bCap.size === 0 || sameSet(aCap, bCap)
      const numOk = !aNum || !bNum || aNum === bNum
      if (!numOk) return []
      const sameModel = score >= 0.7 && capOk && sameSet(aVar, variants(b))
      return sameModel || score >= 0.5 ? [{ offer, score, sameModel }] : []
    })
    .sort((x, y) => Number(y.sameModel) - Number(x.sameModel) || x.offer.price - y.offer.price)
}

// The currency most offers use; prices are only compared within it.
export function mainCurrency(offers: Offer[]) {
  const counts = new Map<string, number>()
  for (const o of offers) counts.set(o.currency, (counts.get(o.currency) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}
