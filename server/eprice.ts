// ePRICE product sheet: turns a market's product page into a row of the ePRICE
// "Template_Products" Excel, suggests the ePRICE category (ID_CAT3) and writes
// the .xlsx from the template in server/data.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import Anthropic from '@anthropic-ai/sdk'
import ExcelJS from 'exceljs'
import type { Env, Offer } from './providers.ts'
import { isProductUrlAllowed, scrapeProduct, type ProductDetails } from './scraper.ts'

const dataFile = (name: string) => new URL(`./data/${name}`, import.meta.url)

// One row of the template, in column order A..Y.
export type ExcelRow = {
  ean: string
  mpn: string
  manufacturer: string
  itemName: string
  sku: string
  images: string[] // main + up to 3 others
  description: string
  category: string // ID_CAT3
  vat: string
  weight: string
  weightUnit: string
  bullets: string // simple HTML <ul><li>…</li></ul>
  gpsrName: string
  gpsrAddress: string
  gpsrEmail: string
  gpsrContact: string
  gpsrWebsite: string
  gpsrEu: string
  gpsrLabels: string[] // up to 3
}

export type Category = { id: string; path: string }
export type CategorySuggestion = Category & { by: 'claude' | 'local' }

export type Draft = {
  row: ExcelRow
  market: string
  url?: string
  breadcrumb: string[]
  category: CategorySuggestion | null
  /** Fields the source page did not provide. */
  missing: string[]
}

// ---------------------------------------------------------------------------
// Categories

const CATEGORIES: Category[] = (JSON.parse(readFileSync(dataFile('eprice-categories.json'), 'utf8')) as [string, string][]).map(
  ([id, path]) => ({ id, path }),
)
const BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]))

export const getCategory = (id: string) => BY_ID.get(id) ?? null

// Italian shop words -> English words used in the ePRICE category names.
const IT_EN: Record<string, string> = {
  smartphone: 'smartphone mobile phones', cellulare: 'mobile phones', telefono: 'phones', cuffie: 'headphones',
  auricolari: 'earphones headphones', televisore: 'tv', televisori: 'tv', tv: 'tv', notebook: 'notebook laptop',
  portatile: 'notebook laptop', computer: 'pc', pc: 'pc', stampante: 'printers', stampanti: 'printers',
  tastiera: 'keyboards', mouse: 'mouse', monitor: 'monitor', tablet: 'tablet', smartwatch: 'smartwatch',
  fotocamera: 'cameras', videocamera: 'camcorders', obiettivo: 'lenses', lavatrice: 'washing machines',
  asciugatrice: 'dryers', lavastoviglie: 'dishwashers', frigorifero: 'refrigerators', congelatore: 'freezers',
  forno: 'ovens', microonde: 'microwave', friggitrice: 'fryers', aspirapolvere: 'vacuum cleaners',
  scopa: 'vacuum cleaners', robot: 'robot', caffè: 'coffee', macchina: 'machines', condizionatore: 'air conditioners',
  stufa: 'stoves heaters', ventilatore: 'fans', console: 'console', videogioco: 'video games', videogiochi: 'video games',
  gioco: 'games', giochi: 'games', controller: 'controllers', joystick: 'controllers', gamepad: 'controllers',
  cavo: 'cables', caricabatterie: 'chargers', caricatore: 'chargers', batteria: 'batteries', custodia: 'cases covers',
  cover: 'covers cases', pellicola: 'screen protectors', altoparlante: 'speakers', cassa: 'speakers', speaker: 'speakers',
  soundbar: 'soundbar', router: 'router', modem: 'modem', ssd: 'ssd', 'hard disk': 'hard disk', memoria: 'memory',
  scheda: 'cards', ferro: 'iron', stiro: 'ironing', asciugacapelli: 'hair dryers', rasoio: 'shavers',
  spazzolino: 'toothbrushes', bilancia: 'scales', frullatore: 'blenders', tostapane: 'toasters', bollitore: 'kettles',
  trapano: 'drills', giardino: 'garden', bicicletta: 'bicycles', monopattino: 'scooters', giocattolo: 'toys',
  libro: 'books', profumo: 'perfumes', orologio: 'watches', occhiali: 'glasses', zaino: 'backpacks', borsa: 'bags',
  ps5: 'ps5 playstation', ps4: 'ps4 playstation', playstation: 'playstation', xbox: 'xbox', switch: 'nintendo switch',
}

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/playstation\s*(\d)/g, 'ps$1')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2)
const stem = (w: string) => (w.length > 3 ? w.replace(/ies$/, 'y').replace(/(?<!s)s$/, '') : w)

function expand(text: string) {
  const out: string[] = []
  for (const w of words(text)) {
    out.push(w)
    if (IT_EN[w]) out.push(...words(IT_EN[w]))
  }
  return [...new Set(out.map(stem))].filter((w) => w.length >= 2)
}

// Platform words: a category for another platform (PS2 vs PS5) is penalised.
const PLATFORM = /^(ps\d|xbox|switch|3ds|ds|wii|psp|iphone|ipad|android|mac|windows)$/

/**
 * Local keyword search over the ePRICE categories (picker and fallback when
 * Claude is not configured). Words of `main` (the product name) weigh more
 * than words of `context` (the shop's breadcrumb).
 */
export function searchCategories(main: string, limit = 20, context = ''): Category[] {
  const q = main.trim()
  if (/^\d+$/.test(q)) return BY_ID.has(q) ? [BY_ID.get(q)!] : []
  const weights = new Map<string, number>()
  for (const t of expand(context)) weights.set(t, 1)
  // Earlier words in the name count a little more ("…per PS5, PC, Mac": PS5 wins).
  const named = expand(q)
  named.forEach((t, i) => weights.set(t, 1.5 + (1 - i / named.length)))
  if (!weights.size) return []
  const scored = CATEGORIES.map((c) => {
    const parts = c.path.split('|').map((p) => new Set(words(p).map(stem)))
    const leaf = parts[parts.length - 1]
    let score = 0
    for (const [t, w] of weights) {
      if (leaf.has(t)) score += 3 * w
      else if (parts.some((p) => p.has(t))) score += w
    }
    if (score > 0) for (const t of leaf) if (PLATFORM.test(t) && !weights.has(t)) score -= 3
    return { c, score: score - (c.path.includes('N/A') ? 0.01 : 0) }
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.c.path.length - b.c.path.length)
  return scored.slice(0, limit).map((x) => x.c)
}

// Claude picks the category from the full list (the list is cached as a prompt prefix).
const CATEGORY_SYSTEM = `You map products sold on Italian online shops to the ePRICE marketplace category tree.
Each line below is "ID_CAT3<TAB>Level 1 | Level 2 | Level 3". Choose the single most specific category the product itself belongs to (an accessory goes in the accessory category, not the device's). Answer with the ID only.

${CATEGORIES.map((c) => `${c.id}\t${c.path}`).join('\n')}`

let anthropic: Anthropic | null = null
const categoryCache = new Map<string, CategorySuggestion>()

async function claudeCategory(text: string, env: Env): Promise<CategorySuggestion | null> {
  anthropic ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY })
  const res = await anthropic.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 1024,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: [{ type: 'text', text: CATEGORY_SYSTEM, cache_control: { type: 'ephemeral', ttl: '1h' } }],
    messages: [{ role: 'user', content: text }],
    output_config: {
      effort: 'low',
      format: {
        type: 'json_schema',
        schema: {
          type: 'object',
          properties: { id: { type: 'string' } },
          required: ['id'],
          additionalProperties: false,
        },
      },
    },
  })
  if (res.stop_reason === 'refusal') return null
  const block = res.content.find((b) => b.type === 'text')
  if (!block || block.type !== 'text') return null
  const cat = getCategory(String((JSON.parse(block.text) as { id: unknown }).id).trim())
  return cat ? { ...cat, by: 'claude' } : null
}

export async function suggestCategory(
  p: { title: string; brand?: string; breadcrumb?: string[]; market?: string },
  env: Env,
): Promise<CategorySuggestion | null> {
  const text = [
    `Product: ${p.title}`,
    p.brand && `Brand: ${p.brand}`,
    p.breadcrumb?.length && `Shop category (${p.market ?? 'shop'}): ${p.breadcrumb.join(' > ')}`,
  ]
    .filter(Boolean)
    .join('\n')
  const hit = categoryCache.get(text)
  if (hit) return hit
  let result: CategorySuggestion | null = null
  if (env.ANTHROPIC_API_KEY && env.CATEGORY_AI !== 'off') {
    try {
      result = await claudeCategory(text, env)
    } catch (err) {
      console.warn('[eprice] Claude category mapping failed, using local match:', err instanceof Error ? err.message : err)
    }
  }
  if (!result) {
    // The last breadcrumb entry is often the product name itself.
    const crumbs = (p.breadcrumb ?? []).filter((c) => c !== p.title).join(' ')
    const local = searchCategories(p.title, 1, crumbs)[0]
    result = local ? { ...local, by: 'local' } : null
  }
  if (result) categoryCache.set(text, result)
  return result
}

// ---------------------------------------------------------------------------
// Row from a product page

const spec = (d: ProductDetails, re: RegExp) => d.specs.find((s) => re.test(s.name.trim()))?.value.trim()

function normalizeEan(raw?: string) {
  const code = raw?.match(/\d{8,14}/)?.[0]
  if (!code) return ''
  // UPC (11-12 digits) -> 13 digits with leading zeros, as ePRICE asks.
  return code.length >= 11 && code.length < 13 ? code.padStart(13, '0') : code
}

// "CONTROLLER WIRELESS SONY DualSense" -> "Controller wireless DualSense": ePRICE
// rejects text in block capitals. Short words (PS5, PC, USB, TV) stay as they are.
function fixCaps(text: string) {
  let first = true
  return text.replace(/(?<![\w])[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'-]*(?![\w])/g, (w) => {
    const out = w.length >= 5 && w === w.toUpperCase() ? (first ? w[0] + w.slice(1).toLowerCase() : w.toLowerCase()) : w
    first = false
    return out
  })
}

function removeBrand(title: string, brand: string) {
  if (!brand) return title
  const esc = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const out = title.replace(new RegExp(`(^|\\s)${esc}(?=\\s|,|$)`, 'gi'), ' ').replace(/\s+/g, ' ').replace(/^[\s,–-]+/, '').trim()
  return out || title
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Specs that are page noise or identifiers, not product features.
const NOISE_SPEC = /asin|classifica|bestseller|recensioni|subtitles|english|codice|ean|upc|gtin|numero (di )?modello|disponibil|data di|quantità pacchi/i

function weightGrams(d: ProductDetails): number | undefined {
  const entry = d.specs.find((s) => /^peso\b/i.test(s.name) && !/batteria|massimo|supportat|carico/i.test(s.name))
  if (!entry) return undefined
  const m = entry.value.replace(/\s/g, '').match(/(\d+(?:[.,]\d+)?)(kg|chilogramm\w*|g|gr\w*)?/i)
  if (!m) return undefined
  const n = Number(m[1].replace(',', '.'))
  const unit = (m[2] ?? (/kg/i.test(entry.name) ? 'kg' : '')).toLowerCase()
  const isKg = unit.startsWith('k') || unit.startsWith('chilo') || (!unit && n < 30)
  const g = Math.round(isKg ? n * 1000 : n)
  return g > 0 ? g : undefined
}

function buildDescription(itemName: string, d: ProductDetails) {
  let text = (d.description ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    // Shop marketing ("Acquista online su MediaWorld.it…") is not product information.
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !/acquista|ordina|spedizion|negoz|mediaworld|unieuro|amazon|subito\.it|comet|yeppon|expert\.it|ibs\.it|bricobravo|offerta|prezz/i.test(s))
    .join(' ')
  // Many shops only repeat the title: add the main specs.
  if (text.length < itemName.length + 40) {
    const specs = d.specs.filter((s) => !NOISE_SPEC.test(s.name)).slice(0, 12)
    const parts = specs.map((s) => `${s.name}: ${s.value}`)
    text = [itemName.replace(/\.$/, '') + '.', parts.length ? parts.join('; ') + '.' : ''].join(' ').trim()
  }
  text = fixCaps(text)
  if (text.length > 2000) text = text.slice(0, 2000).replace(/[^.]*$/, '').trim() || text.slice(0, 2000)
  return text
}

function buildBullets(d: ProductDetails) {
  const highlights = d.highlights.filter((h) => h.length >= 15 && /[a-z]/i.test(h))
  const items = highlights.length
    ? highlights
    : d.specs.filter((s) => !NOISE_SPEC.test(s.name)).slice(0, 6).map((s) => `${s.name}: ${s.value}`)
  if (!items.length) return ''
  return `<ul>${items.slice(0, 6).map((i) => `<li>${escapeHtml(fixCaps(i))}</li>`).join('')}</ul>`
}

export function rowFromDetails(d: ProductDetails, offer: Offer): { row: ExcelRow; missing: string[] } {
  const ean = normalizeEan(d.gtin ?? spec(d, /^(ean|ean13|ean-13|codice ean|gtin|upc)$/i))
  const mpn =
    d.mpn?.trim() ||
    spec(d, /^(numero articolo del produttore|codice articolo produttore|codice produttore|part ?number|mpn|codice modello|numero (di )?modello( articolo)?)$/i) ||
    ''
  const title = (d.title || offer.title).replace(/\s+/g, ' ').trim()
  let manufacturer = (d.brand || spec(d, /^(marca|marchio|brand|produttore)$/i) || '').trim()
  // No brand on the page: shops usually start the name with it ("Sony Controller…").
  const guessed = !manufacturer && /^[A-Z][A-Za-z0-9&-]+$/.test(title.split(' ')[0] ?? '') ? title.split(' ')[0] : ''
  manufacturer ||= guessed
  if (manufacturer.length >= 4 && manufacturer === manufacturer.toUpperCase()) {
    manufacturer = manufacturer[0] + manufacturer.slice(1).toLowerCase() // SONY -> Sony
  }
  const itemName = fixCaps(removeBrand(title, manufacturer))
  const images = [...new Set(d.images.length ? d.images : offer.image ? [offer.image] : [])].slice(0, 4)
  const grams = weightGrams(d)
  const row: ExcelRow = {
    ean,
    mpn: mpn || ean,
    manufacturer,
    itemName,
    sku: ean,
    images,
    description: buildDescription(itemName, d),
    category: '',
    vat: '22',
    weight: grams ? String(grams) : '',
    weightUnit: grams ? 'g' : '',
    bullets: buildBullets(d),
    gpsrName: '',
    gpsrAddress: '',
    gpsrEmail: '',
    gpsrContact: '',
    gpsrWebsite: '',
    gpsrEu: '',
    gpsrLabels: [],
  }
  const missing = [
    !ean && 'ean',
    !mpn && 'mpn',
    (!manufacturer || guessed) && 'manufacturer',
    !images.length && 'images',
    !grams && 'weight',
  ].filter(Boolean) as string[]
  return { row, missing }
}

export async function draftFromOffer(offer: Offer, env: Env): Promise<Draft> {
  let details: ProductDetails = { url: offer.url ?? '', images: [], highlights: [], specs: [], breadcrumb: [] }
  if (offer.url && isProductUrlAllowed(offer.url)) details = await scrapeProduct(offer.url, env)
  // Offers typed in by hand may carry the EAN the user copied.
  if (!details.gtin && offer.ean) details.gtin = offer.ean
  const { row, missing } = rowFromDetails(details, offer)
  const category = await suggestCategory(
    { title: details.title || offer.title, brand: row.manufacturer, breadcrumb: details.breadcrumb, market: offer.market },
    env,
  )
  if (category) row.category = category.id
  return { row, market: offer.market, url: offer.url, breadcrumb: details.breadcrumb ?? [], category, missing }
}

// ---------------------------------------------------------------------------
// Workbook

const FIRST_DATA_ROW = 4 // 1 = column names, 2 = ePRICE example, 3 = instructions

const clip = (v: unknown, max = 5000) => (typeof v === 'string' ? v.slice(0, max) : '')

/** Checks a row sent by the browser or read from a file: strings only, length-limited. */
export function parseRow(input: unknown): ExcelRow {
  const r = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  return {
    ean: clip(r.ean, 20),
    mpn: clip(r.mpn, 60),
    manufacturer: clip(r.manufacturer, 200),
    itemName: clip(r.itemName, 500),
    sku: clip(r.sku, 60),
    images: (Array.isArray(r.images) ? r.images : []).slice(0, 4).map((u) => clip(u, 2000)),
    description: clip(r.description, 2000),
    category: clip(r.category, 20),
    vat: clip(r.vat, 4),
    weight: clip(r.weight, 12),
    weightUnit: clip(r.weightUnit, 4),
    bullets: clip(r.bullets, 5000),
    gpsrName: clip(r.gpsrName, 300),
    gpsrAddress: clip(r.gpsrAddress, 500),
    gpsrEmail: clip(r.gpsrEmail, 200),
    gpsrContact: clip(r.gpsrContact, 200),
    gpsrWebsite: clip(r.gpsrWebsite, 500),
    gpsrEu: clip(r.gpsrEu, 3),
    gpsrLabels: (Array.isArray(r.gpsrLabels) ? r.gpsrLabels : []).slice(0, 3).map((u) => clip(u, 2000)),
  }
}

const asNumber = (v: string) => (/^\d+$/.test(v) ? Number(v) : v)

export async function buildWorkbook(rows: ExcelRow[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(fileURLToPath(dataFile('eprice-template.xlsx')))
  const ws = wb.worksheets[0]
  rows.forEach((r, i) => {
    const img = (n: number) => r.images[n] ?? ''
    const values: (string | number)[] = [
      'EAN',
      r.ean, // text: keeps leading zeros
      r.mpn,
      r.manufacturer,
      r.itemName,
      r.sku,
      img(0),
      img(1),
      img(2),
      img(3),
      r.description,
      asNumber(r.category),
      asNumber(r.vat),
      asNumber(r.weight),
      r.weightUnit,
      r.bullets,
      r.gpsrName,
      r.gpsrAddress,
      r.gpsrEmail,
      r.gpsrContact,
      r.gpsrWebsite,
      r.gpsrEu,
      r.gpsrLabels[0] ?? '',
      r.gpsrLabels[1] ?? '',
      r.gpsrLabels[2] ?? '',
    ]
    const row = ws.getRow(FIRST_DATA_ROW + i)
    values.forEach((v, c) => {
      const cell = row.getCell(c + 1)
      cell.value = v === '' ? null : v
      if (c === 1 || c === 2 || c === 5) cell.numFmt = '@'
    })
    row.commit()
  })
  return Buffer.from(await wb.xlsx.writeBuffer())
}
