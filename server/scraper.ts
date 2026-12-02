// Searches marketplaces by opening their real search page in a headless Brave
// and reading the product cards, as a person would see them.
// If a site answers with an error, CAPTCHA or anti-bot page, the market is
// reported as blocked: we never try to get around those checks.
import { existsSync } from 'node:fs'
import puppeteer, { type Browser } from 'puppeteer-core'
import type { Env, Offer, Provider } from './providers.ts'

const DEFAULT_BRAVE_PATHS = [
  'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
  'C:/Program Files (x86)/BraveSoftware/Brave-Browser/Application/brave.exe',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/usr/bin/brave-browser',
]

export function bravePath(env: Env) {
  if (env.BRAVE_PATH) return existsSync(env.BRAVE_PATH) ? env.BRAVE_PATH : undefined
  return DEFAULT_BRAVE_PATHS.find((p) => existsSync(p))
}

const IDLE_CLOSE_MS = 2 * 60_000
const CACHE_MS = 10 * 60_000
const MAX_ITEMS = 24

let browserPromise: Promise<Browser> | undefined
let idleTimer: NodeJS.Timeout | undefined

function getBrowser(env: Env) {
  clearTimeout(idleTimer)
  browserPromise ??= puppeteer
    .launch({
      executablePath: bravePath(env),
      headless: env.BRAVE_HEADLESS !== 'false',
      // No userDataDir: puppeteer uses a fresh temporary profile per launch
      // (deleted on close), so the user's own Brave profile is never touched
      // and two server processes never fight over the same profile lock.
      args: ['--lang=it-IT'],
      defaultViewport: { width: 1366, height: 900 },
    })
    .catch((err) => {
      browserPromise = undefined
      throw err
    })
  return browserPromise
}

function scheduleClose() {
  clearTimeout(idleTimer)
  idleTimer = setTimeout(async () => {
    const b = await browserPromise
    browserPromise = undefined
    await b?.close().catch(() => {})
  }, IDLE_CLOSE_MS)
  idleTimer.unref()
}

type SiteConfig = {
  id: string
  name: string
  url: (q: string) => string
  card: string
  title: string
  price: string
  /** Elements inside the price to ignore, e.g. a struck-through list price. */
  priceExclude?: string
  /** Product link; defaults to the first link in the card. */
  link?: string
  /** Product photo; defaults to the first image in the card. */
  image?: string
  currency?: string
  condition?: string
  /** Read the title / price from this attribute of the element instead of its text. */
  titleAttr?: string
  priceAttr?: string
  /** The price is a plain number to divide by this (100 for prices in cents). */
  priceDivisor?: number
  /** Results come from the page's JSON-LD ItemList instead of product cards. */
  jsonLd?: boolean
  /** Titles written all in capitals get normal casing. */
  fixCaps?: boolean
}

type RawItem = { title: string; price: string; image?: string; url?: string }

// Runs inside the page: reads every product card. Must be self-contained.
function readCards(cfg: {
  card: string
  title: string
  price: string
  priceExclude?: string
  link?: string
  image?: string
  titleAttr?: string
  priceAttr?: string
  max: number
}): RawItem[] {
  const items: RawItem[] = []
  for (const card of document.querySelectorAll(cfg.card)) {
    const img = card.querySelector<HTMLImageElement>(cfg.image ?? 'img')
    const titleEl = card.querySelector(cfg.title)
    const title =
      (cfg.titleAttr ? titleEl?.getAttribute(cfg.titleAttr) : titleEl?.textContent)?.trim() ||
      img?.getAttribute('alt')?.trim() ||
      ''
    const priceEl = card.querySelector(cfg.price)?.cloneNode(true) as Element | undefined
    if (priceEl && cfg.priceExclude) priceEl.querySelectorAll(cfg.priceExclude).forEach((e) => e.remove())
    const price = (cfg.priceAttr ? priceEl?.getAttribute(cfg.priceAttr) : priceEl?.textContent)?.trim() ?? ''
    const link = card.querySelector(cfg.link ?? 'a[href]') ?? card.closest('a[href]')
    const src = img?.currentSrc || img?.getAttribute('src') || img?.getAttribute('data-src') || undefined
    if (!title || !price) continue
    items.push({
      title,
      price,
      image: src && !src.startsWith('data:') ? new URL(src, location.href).href : undefined,
      url: link ? new URL(link.getAttribute('href')!, location.href).href : undefined,
    })
    if (items.length >= cfg.max) break
  }
  return items
}

// Runs inside the page: reads the products of a schema.org ItemList in JSON-LD.
function readJsonLdList(max: number): RawItem[] {
  const items: RawItem[] = []
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object' || items.length >= max) return
    if (Array.isArray(node)) return node.forEach(walk)
    const o = node as Record<string, unknown>
    if (o['@type'] === 'ItemList' && Array.isArray(o.itemListElement)) {
      for (const el of o.itemListElement as Record<string, unknown>[]) {
        const p = (el?.item ?? el) as Record<string, unknown>
        const offers = (Array.isArray(p?.offers) ? p.offers[0] : p?.offers) as Record<string, unknown> | undefined
        const image = Array.isArray(p?.image) ? p.image[0] : p?.image
        const title = typeof p?.name === 'string' ? p.name.trim() : ''
        const price = offers?.price ?? offers?.lowPrice
        if (!title || price == null) continue
        items.push({
          title,
          price: String(price),
          image: typeof image === 'string' ? new URL(image, location.href).href : undefined,
          url: typeof p.url === 'string' ? new URL(p.url, location.href).href : undefined,
        })
        if (items.length >= max) return
      }
      return
    }
    Object.values(o).forEach(walk)
  }
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      walk(JSON.parse(s.textContent ?? ''))
    } catch {
      /* malformed block */
    }
  }
  return items
}

// Capitalised words (5+ letters) to lower case, keeping model codes like "RTX".
function fixCaps(text: string) {
  let first = true
  return text.replace(/(?<![\w])[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'-]*(?![\w])/g, (w) => {
    const out = w.length >= 5 && w === w.toUpperCase() ? (first ? w[0] + w.slice(1).toLowerCase() : w.toLowerCase()) : w
    first = false
    return out
  })
}

// "€ 1.049,00", "1249,00€", "1249,– €", "580 €" -> 1049, 1249, 1249, 580.
// Takes the first amount next to a € sign, so a discount badge in front of the
// price ("-13,67% 59,99 €") is skipped; a bare number is the fallback, never a %.
const AMOUNT = String.raw`\d+(?:\.\d{3})*(?:,\d{1,2})?`
const EURO_PATTERNS = [
  new RegExp(`(${AMOUNT})(?:,[-–]+)?€`),
  new RegExp(`€(${AMOUNT})`),
  new RegExp(`(${AMOUNT})(?![\\d,.]*%)`),
]
export function parseEuro(text: string) {
  const s = text.replace(/\s/g, '')
  for (const re of EURO_PATTERNS) {
    const m = s.match(re)
    if (m) return Number(m[1].replace(/\./g, '').replace(',', '.'))
  }
  return NaN
}

// Short, stable id for an offer (used in the product page URL).
function shortHash(text: string) {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0
  return h.toString(36)
}

const cache = new Map<string, { at: number; offers: Offer[] }>()

async function scrape(site: SiteConfig, q: string, env: Env): Promise<Offer[]> {
  const key = `${site.id}:${q.toLowerCase()}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.offers

  const browser = await getBrowser(env)
  const page = await browser.newPage()
  try {
    const res = await page.goto(site.url(q), { waitUntil: 'domcontentloaded', timeout: 25_000 })
    const title = await page.title()
    if ((res && res.status() >= 400) || /captcha|robot|access denied|accesso negato|verify/i.test(title)) {
      throw new Error(`bloccato dal sito (HTTP ${res?.status()}, anti-bot)`)
    }
    try {
      await page.waitForSelector(site.card, { timeout: 15_000 })
    } catch {
      return [] // no product cards: no results for this query
    }
    // Scroll a bit so lazy-loaded cards and images appear.
    await page.evaluate(() => window.scrollBy(0, 2000))
    await new Promise((r) => setTimeout(r, 1200))
    const { card, title: titleSel, price, priceExclude, link, image, titleAttr, priceAttr } = site
    const raw = site.jsonLd
      ? await page.evaluate(readJsonLdList, MAX_ITEMS)
      : await page.evaluate(readCards, { card, title: titleSel, price, priceExclude, link, image, titleAttr, priceAttr, max: MAX_ITEMS })
    const offers = raw
      .map((r): Offer => ({
        id: `${site.id}-${shortHash(r.url ?? r.title)}`,
        market: site.name,
        title: (site.fixCaps ? fixCaps(r.title) : r.title).replace(/\s+/g, ' '),
        price: site.priceDivisor ? Number(r.price) / site.priceDivisor : parseEuro(r.price),
        currency: site.currency ?? 'EUR',
        image: r.image,
        url: r.url,
        condition: site.condition,
      }))
      .filter((o) => Number.isFinite(o.price) && o.price > 0)
    cache.set(key, { at: Date.now(), offers })
    return offers
  } finally {
    await page.close().catch(() => {})
    scheduleClose()
  }
}

const enc = encodeURIComponent

const SITES: SiteConfig[] = [
  {
    id: 'amazon-it',
    name: 'Amazon.it',
    url: (q) => `https://www.amazon.it/s?k=${enc(q)}`,
    card: 'div[data-component-type="s-search-result"]',
    title: 'h2',
    price: '.a-price:not(.a-text-price) .a-offscreen',
  },
  {
    id: 'mediaworld',
    name: 'MediaWorld',
    url: (q) => `https://www.mediaworld.it/it/search.html?query=${enc(q)}`,
    card: 'article[data-test="mms-cofr-product-card"]',
    title: '[data-test="product-list-item-link"]',
    price: '[data-test="cofr-price mms-price"]',
    priceExclude: '[data-test^="mms-strike-price"]',
    link: 'a[href*="/product/"]',
  },
  {
    id: 'unieuro',
    name: 'Unieuro',
    url: (q) => `https://www.unieuro.it/online/products?q=${enc(q)}`,
    card: 'app-product article',
    title: 'p.product-description',
    price: 'span.current-price',
  },
  {
    id: 'subito',
    name: 'Subito.it',
    url: (q) => `https://www.subito.it/annunci-italia/vendita/usato/?q=${enc(q)}`,
    card: 'article[class*="index-module_card"]',
    title: 'h2',
    price: 'p[class*="index-module_price"]',
    condition: 'Usato',
  },
  {
    id: 'comet',
    name: 'Comet',
    url: (q) => `https://www.comet.it/search?iq=${enc(q)}`,
    card: 'div.c-cd-prodotto',
    title: '.c-cd-prodotto__titolo',
    price: '.c-cd-prodotto__prezzo-finale',
    link: 'a.c-cd-prodotto__top',
  },
  {
    id: 'yeppon',
    name: 'Yeppon',
    url: (q) => `https://www.yeppon.it/search?q=${enc(q)}&type=product`,
    card: 'div.product-card__wrapper',
    // Title and price (in cents) sit on the wishlist button's data attributes.
    title: '[data-title]',
    titleAttr: 'data-title',
    price: '[data-price]',
    priceAttr: 'data-price',
    priceDivisor: 100,
    link: 'a[href*="/products/"]',
  },
  {
    id: 'expert',
    name: 'Expert',
    url: (q) => `https://www.expert.it/it/it/exp/shop/search?terms=${enc(q)}`,
    card: 'script[type="application/ld+json"]',
    title: '',
    price: '',
    jsonLd: true,
    priceDivisor: 1,
    fixCaps: true,
  },
  {
    id: 'ibs',
    name: 'IBS',
    url: (q) => `https://www.ibs.it/search/?ts=as&query=${enc(q)}`,
    card: 'div.cc-product-list-item',
    title: 'a.cc-title',
    price: '.cc-price',
    link: 'a.cc-title',
    image: 'img.cc-img', // the first image in the card is the wishlist icon
  },
  {
    id: 'bricobravo',
    name: 'BricoBravo',
    url: (q) => `https://www.bricobravo.com/search?q=${enc(q)}&type=product`,
    // Only the results grid: the header menu also holds product cards (promos).
    card: '[id*="__main"] div.product-card__wrapper',
    title: 'a.reversed-link',
    price: '.f-price__sale .f-price-item--sale',
    link: 'a[href*="/products/"]',
  },
]

// ---------------------------------------------------------------------------
// Product page: reads details (description, specs, images, rating) from the
// market's own product page. Only hosts of the markets above are allowed.

export type ProductDetails = {
  url: string
  title?: string
  description?: string
  brand?: string
  gtin?: string
  /** Manufacturer part number, when the page states it in JSON-LD. */
  mpn?: string
  /** Category path from the page's breadcrumb, e.g. ["Gaming", "PS5", "Controller"]. */
  breadcrumb: string[]
  images: string[]
  rating?: number
  reviews?: number
  highlights: string[]
  specs: { name: string; value: string }[]
}

const ALLOWED_HOSTS = new Set(SITES.map((s) => new URL(s.url('x')).hostname))

// Image CDNs of the markets, for the same-origin image proxy (/api/img).
const IMAGE_HOSTS = [
  'media-amazon.com',
  'ssl-images-amazon.com',
  'mmsrg.com',
  'unieuro.it',
  'sbito.it',
  'comet.it',
  'yeppon.it',
  'expert.it',
  'd3s2y7lmzr67yx.cloudfront.net', // Expert
  'ibs.it',
  'bricobravo.com',
  // Photos of offers typed in by hand.
  'ebayimg.com',
  'manomano.com',
  'kwcdn.com', // Temu
]

export function isImageUrlAllowed(url: string) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && IMAGE_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`))
  } catch {
    return false
  }
}

export function isProductUrlAllowed(url: string) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && ALLOWED_HOSTS.has(u.hostname)
  } catch {
    return false
  }
}

// Runs inside the page. Uses schema.org JSON-LD when present, then common
// page patterns (spec tables, label/value lists, Amazon bullets). Self-contained.
function readProduct(): Omit<ProductDetails, 'url'> {
  const clean = (s?: string | null) => (s ?? '').replace(/\s+/g, ' ').trim()
  const meta = (n: string) => document.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.getAttribute('content') ?? undefined

  // schema.org Product / ProductGroup, possibly nested in @graph or a BuyAction.
  type Node = Record<string, unknown>
  const nodes: Node[] = []
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk)
    if (!v || typeof v !== 'object') return
    const n = v as Node
    nodes.push(n)
    walk(n['@graph'])
    walk(n.object)
  }
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      walk(JSON.parse(s.textContent ?? ''))
    } catch {
      /* ignore invalid JSON-LD */
    }
  }
  const product = nodes.find((n) => /^(Product|ProductGroup)$/.test(String(n['@type']))) ?? {}
  const str = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : undefined)
  const brandV = product.brand as Node | string | undefined
  const rating = product.aggregateRating as Node | undefined

  const images: string[] = []
  const addImg = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(addImg)
    const src = typeof v === 'string' ? v : str((v as Node | undefined)?.contentUrl ?? (v as Node | undefined)?.url)
    if (src && !src.startsWith('data:')) images.push(new URL(src, location.href).href)
  }
  addImg(product.image)
  const amazonImg = document.querySelector('#landingImage')
  addImg(amazonImg?.getAttribute('data-old-hires') || amazonImg?.getAttribute('src'))
  addImg(meta('og:image'))

  // Spec tables: rows with exactly two cells (label, value).
  const specs: { name: string; value: string }[] = []
  const seen = new Set<string>()
  const addSpec = (name: string, value: string) => {
    // Strip colons and invisible left-to-right / right-to-left marks (Amazon).
    name = clean(name).replace(/[:‎‏]/g, '').trim()
    value = clean(value).replace(/[‎‏]/g, '').trim()
    const key = name.toLowerCase()
    if (!name || !value || name.length > 60 || value.length > 160 || seen.has(key)) return
    seen.add(key)
    specs.push({ name, value })
  }
  const cellText = (c: Element) => (c.querySelector('span')?.textContent ?? c.textContent ?? '')
  for (const tr of document.querySelectorAll('table tr')) {
    const cells = [...tr.children].filter((c) => c.tagName === 'TD' || c.tagName === 'TH')
    if (cells.length === 2) addSpec(cellText(cells[0]), cells[1].textContent ?? '')
  }
  for (const li of document.querySelectorAll('li')) {
    const spans = [...li.children].filter((c) => c.tagName === 'SPAN')
    if (spans.length === 2 && li.children.length === 2) addSpec(spans[0].textContent ?? '', spans[1].textContent ?? '')
  }
  for (const dt of document.querySelectorAll('dt')) {
    if (dt.nextElementSibling?.tagName === 'DD') addSpec(dt.textContent ?? '', dt.nextElementSibling.textContent ?? '')
  }
  // "label" / "value" blocks (IBS, Yeppon…): pair a label with the single value next to it.
  for (const label of document.querySelectorAll('[class*="label" i]')) {
    if (label.closest('form, button, nav, header, footer')) continue
    let box = label.parentElement
    for (let depth = 0; depth < 3 && box; depth++, box = box.parentElement) {
      // Nested value wrappers (div.value > span.value) count once: keep the innermost.
      const values = [...box.querySelectorAll('[class*="value" i]')].filter(
        (v) => !label.contains(v) && !v.contains(label) && !v.querySelector('[class*="value" i]'),
      )
      if (values.length === 1) {
        addSpec(label.textContent ?? '', values[0].textContent ?? '')
        break
      }
      if (values.length > 1) break
    }
  }

  const highlights = [...document.querySelectorAll('#feature-bullets li')]
    .map((li) => clean(li.textContent))
    .filter(Boolean)
    .slice(0, 6)

  // Breadcrumb: schema.org BreadcrumbList first, then common breadcrumb markup.
  let breadcrumb: string[] = []
  const crumbs = nodes.find((n) => n['@type'] === 'BreadcrumbList')?.itemListElement
  if (Array.isArray(crumbs)) {
    breadcrumb = crumbs
      .map((c: Node) => clean(str(c.name) ?? str((c.item as Node | undefined)?.name)))
      .filter(Boolean)
  }
  if (!breadcrumb.length) {
    const links = document.querySelectorAll(
      '#wayfinding-breadcrumbs_feature_div a, nav[aria-label*="readcrumb" i] a, [class*="breadcrumb" i] a',
    )
    breadcrumb = [...links].map((a) => clean(a.textContent)).filter(Boolean)
  }
  breadcrumb = [...new Set(breadcrumb)].filter(
    (c) => !/^(home|homepage|mediaworld|unieuro|amazon(\.it)?|comet|yeppon|expert|ibs(\.it)?|bricobravo)$/i.test(c),
  )
  // Many shops end the breadcrumb with the product's own name: that is not a category.
  const productName = clean(str(product.name) ?? document.querySelector('h1')?.textContent).toLowerCase()
  const last = breadcrumb.at(-1)?.toLowerCase()
  if (last && productName && last.length >= 12 && (last.length > 40 || productName.startsWith(last.slice(0, 25)) || last.startsWith(productName.slice(0, 25)))) {
    breadcrumb.pop()
  }
  breadcrumb = breadcrumb.slice(0, 6)

  const amazonRating = document.querySelector('#acrPopover')?.getAttribute('title')
  const amazonReviews = document.querySelector('#acrCustomerReviewText')?.textContent

  const num = (v?: string) => (v ? Number(v.replace(/[^\d,.]/g, '').replace(',', '.')) : undefined)

  return {
    title:
      clean(
        str(product.name) ??
          document.querySelector('#productTitle')?.textContent ??
          // The page heading is cleaner than og:title, which often carries shop suffixes.
          document.querySelector('h1')?.textContent ??
          meta('og:title') ??
          document.title,
      ) || undefined,
    description: (str(product.description) ?? meta('og:description') ?? meta('description'))?.trim(),
    brand: typeof brandV === 'string' ? brandV : str(brandV?.name),
    gtin: str(product.gtin13 ?? product.gtin ?? product.gtin14 ?? product.gtin8 ?? product.gtin12),
    mpn: str(product.mpn),
    breadcrumb,
    images: [...new Set(images)].slice(0, 6),
    rating: num(str(rating?.ratingValue) ?? amazonRating?.split(' ')[0]),
    reviews: num(str(rating?.reviewCount ?? rating?.ratingCount) ?? amazonReviews ?? undefined),
    highlights,
    specs: specs.slice(0, 40),
  }
}

const productCache = new Map<string, { at: number; details: ProductDetails }>()

export async function scrapeProduct(url: string, env: Env): Promise<ProductDetails> {
  if (!isProductUrlAllowed(url)) throw new Error('Market non supportato per i dettagli')
  const hit = productCache.get(url)
  if (hit && Date.now() - hit.at < CACHE_MS * 3) return hit.details

  const browser = await getBrowser(env)
  const page = await browser.newPage()
  try {
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25_000 })
    const title = await page.title()
    if ((res && res.status() >= 400) || /captcha|robot|access denied|accesso negato|verify/i.test(title)) {
      throw new Error(`bloccato dal sito (HTTP ${res?.status()}, anti-bot)`)
    }
    await page.waitForNetworkIdle({ idleTime: 700, timeout: 8_000 }).catch(() => {})
    // Spec sections are often lazy-rendered further down the page.
    await page.evaluate(() => window.scrollBy(0, 3000))
    await new Promise((r) => setTimeout(r, 1500))
    let details: ProductDetails = { url, ...(await page.evaluate(readProduct)) }
    // Spec tables sometimes render late: scroll further and read once more.
    if (details.specs.length < 3) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      await new Promise((r) => setTimeout(r, 2500))
      details = { url, ...(await page.evaluate(readProduct)) }
    }
    productCache.set(url, { at: Date.now(), details })
    return details
  } finally {
    await page.close().catch(() => {})
    scheduleClose()
  }
}

export const scraperProviders: Provider[] = SITES.map((site) => ({
  id: site.id,
  name: site.name,
  keyHint: 'Brave installato (o BRAVE_PATH)',
  enabled: (env) => env.SCRAPER !== 'off' && Boolean(bravePath(env)),
  search: (q, env) => scrape(site, q, env),
}))
