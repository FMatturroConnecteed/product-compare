// Readable URLs:
//   /it                                   home
//   /it/cerca/iphone-17-pro               search   (/en/search/... in English)
//   /it/cerca/iphone-17-pro?page=2        search, results page 2
//   /it/privacy                           privacy policy
//   /it/excel                             ePRICE Excel list
//   /it/cerca/iphone-17-pro/p/<id>/<slug> product page (slug = product name, for humans)
// Old links with ?q=&item= are still understood.
import type { Lang } from './i18n.tsx'

export type Route = { lang: Lang | null; q: string; item: string | null; page: number; privacy: boolean; excel: boolean }

const SEARCH_WORD: Record<Lang, string> = { it: 'cerca', en: 'search' }

const isLang = (v: string | undefined): v is Lang => v === 'it' || v === 'en'

function decode(seg: string) {
  try {
    return decodeURIComponent(seg)
  } catch {
    return seg
  }
}

// Search terms: spaces become dashes ("iphone 17 pro" -> "iphone-17-pro").
const encodeQuery = (q: string) => encodeURIComponent(q.trim().toLowerCase().replace(/\s+/g, '-'))
const decodeQuery = (seg: string) => decode(seg).replace(/-/g, ' ').trim()

// Product names: lowercase ascii words joined by dashes, only for readability.
export function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

export function parseRoute(loc: Location = location): Route {
  const params = new URLSearchParams(loc.search)
  const segs = loc.pathname.split('/').filter(Boolean)
  const lang = isLang(segs[0]) ? segs[0] : isLang(params.get('lang') ?? undefined) ? (params.get('lang') as Lang) : null
  const rest = isLang(segs[0]) ? segs.slice(1) : segs
  let q = params.get('q') ?? ''
  let item = params.get('item')
  if (rest[0] === 'cerca' || rest[0] === 'search') {
    q = rest[1] ? decodeQuery(rest[1]) : q
    if (rest[2] === 'p' && rest[3]) item = decode(rest[3])
  }
  const page = Math.max(1, Math.floor(Number(params.get('page')) || 1))
  return { lang, q, item, page, privacy: rest[0] === 'privacy', excel: rest[0] === 'excel' }
}

export function buildPath(r: {
  lang: Lang
  q?: string
  item?: string | null
  title?: string
  page?: number
  privacy?: boolean
  excel?: boolean
}) {
  if (r.privacy) return `/${r.lang}/privacy`
  if (r.excel) return `/${r.lang}/excel`
  let path = `/${r.lang}`
  if (r.q?.trim()) {
    path += `/${SEARCH_WORD[r.lang]}/${encodeQuery(r.q)}`
    if (r.item) {
      path += `/p/${encodeURIComponent(r.item)}`
      const slug = r.title ? slugify(r.title) : ''
      if (slug) path += `/${slug}`
    } else if (r.page && r.page > 1) {
      // Results page number: /it/cerca/iphone-17-pro?page=2
      path += `?page=${r.page}`
    }
  }
  return path
}
