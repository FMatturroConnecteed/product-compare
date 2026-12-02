import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  getMarkets,
  isRelevant,
  mainCurrency,
  searchProducts,
  summarize,
  type MarketInfo,
  type MarketSummary,
  type Offer,
  type SearchResponse,
} from './api.ts'
import ProductPage from './ProductPage.tsx'
import PrivacyPage from './PrivacyPage.tsx'
import ExcelPage from './ExcelPage.tsx'
import ImageBox from './ProductImage.tsx'
import { ManualOfferDialog, ManualTag } from './ManualOffer.tsx'
import { useExcelItems } from './excel.ts'
import { LanguageSwitcher, useI18n } from './i18n.tsx'
import { buildPath, parseRoute } from './route.ts'
import { useIsMobile } from './useIsMobile.ts'

type Sort = 'price-asc' | 'price-desc' | 'relevance'

const SUGGESTIONS = ['iphone', 'laptop', 'headphones', 'backpack', 'perfume', 'watch']
const PAGE_SIZE = 20

const initialRoute = parseRoute()

export default function App() {
  const { t, lang, setLang } = useI18n()
  const isMobile = useIsMobile()
  const [query, setQuery] = useState(initialRoute.q)
  // The search shown in the URL: set as soon as a search starts, before results arrive.
  const [activeQuery, setActiveQuery] = useState(initialRoute.q)
  const [data, setData] = useState<SearchResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [markets, setMarkets] = useState<MarketInfo[]>([])
  const [activeMarket, setActiveMarket] = useState<string | null>(null)
  const [sort, setSort] = useState<Sort>('price-asc')
  const [showSimilar, setShowSimilar] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [itemId, setItemId] = useState(initialRoute.item)
  const [page, setPage] = useState(initialRoute.page)
  const [privacy, setPrivacy] = useState(initialRoute.privacy)
  const [excel, setExcel] = useState(initialRoute.excel)
  const excelItems = useExcelItems()
  const abort = useRef<AbortController | null>(null)
  const offersTop = useRef<HTMLElement | null>(null)

  // keepItem / keepPage: product and results page to restore (shared link, back/forward).
  const run = async (q: string, keepItem: string | null = null, keepPage = 1) => {
    const term = q.trim()
    if (!term) return
    abort.current?.abort()
    const ctrl = new AbortController()
    abort.current = ctrl
    setLoading(true)
    setError(null)
    setActiveMarket(null)
    setShowSimilar(false)
    setItemId(keepItem)
    setPage(keepPage)
    setActiveQuery(term)
    // A new search from the search bar gets its own history entry.
    if (!keepItem && term !== activeQuery) history.pushState(null, '', buildPath({ lang, q: term }))
    try {
      setData(await searchProducts(term, ctrl.signal))
    } catch (e) {
      if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (!ctrl.signal.aborted) setLoading(false)
    }
  }

  useEffect(() => {
    getMarkets().then(setMarkets)
    // Restore a search (and product) from a shared URL.
    if (initialRoute.q) void run(initialRoute.q, initialRoute.item, initialRoute.page)
  }, [])

  // Browser back/forward: follow the URL (language, search, product).
  useEffect(() => {
    const onPop = () => {
      const r = parseRoute()
      if (r.lang && r.lang !== lang) setLang(r.lang)
      setPrivacy(r.privacy)
      setExcel(r.excel)
      // The privacy and Excel pages sit on top of the current search: keep it as it is.
      if (r.privacy || r.excel) return
      if (r.q && r.q.toLowerCase() !== activeQuery.toLowerCase()) {
        setQuery(r.q)
        void run(r.q, r.item, r.page)
      } else {
        setItemId(r.item)
        setPage(r.page)
      }
      if (!r.q) {
        setQuery('')
        setActiveQuery('')
        setData(null)
        setItemId(null)
      }
    }
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  })

  const openProduct = (o: Offer) => {
    history.pushState({ product: true }, '', buildPath({ lang, q: activeQuery, item: o.id, title: o.title }))
    setItemId(o.id)
    scrollTo({ top: 0 })
  }

  const closeProduct = () => {
    if (history.state?.product) history.back()
    else {
      history.replaceState(null, '', buildPath({ lang, q: activeQuery, page }))
      setItemId(null)
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    run(query)
  }

  const allOffers = useMemo(() => data?.offers ?? [], [data])
  // Marketplaces often pad results with loosely related products: compare only
  // offers whose title matches the query, unless the user asks for the rest.
  const relevantOffers = useMemo(
    () => allOffers.filter((o) => isRelevant(data?.query ?? '', o.title)),
    [allOffers, data],
  )
  const similarCount = allOffers.length - relevantOffers.length
  const offers = showSimilar || relevantOffers.length === 0 ? allOffers : relevantOffers
  const summaries = useMemo(() => summarize(offers), [offers, data])
  const currency = mainCurrency(offers)
  const bestDeal = useMemo(
    () =>
      offers.filter((o) => o.currency === currency).reduce<Offer | null>((a, b) => (!a || b.price < a.price ? b : a), null),
    [offers, currency],
  )
  const visible = useMemo(() => {
    const list = offers.filter((o) => !activeMarket || o.market === activeMarket)
    if (sort === 'price-asc') return [...list].sort((a, b) => a.price - b.price)
    if (sort === 'price-desc') return [...list].sort((a, b) => b.price - a.price)
    return list
  }, [offers, activeMarket, sort])

  // Pagination: at most PAGE_SIZE offers per page. While results load, keep the
  // page from the URL; once they arrive, clamp it to the pages that exist.
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE))
  const currentPage = data ? Math.min(page, pageCount) : page
  const pageItems = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  const goToPage = (n: number) => {
    history.pushState(null, '', buildPath({ lang, q: activeQuery, page: n }))
    setPage(n)
    offersTop.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  // Changing what is listed starts again from page 1.
  const selectMarket = (m: string | null) => {
    setActiveMarket(m)
    setPage(1)
  }

  const openPrivacy = () => {
    history.pushState({ privacy: true }, '', buildPath({ lang, privacy: true }))
    setPrivacy(true)
    scrollTo({ top: 0 })
  }

  const closePrivacy = () => {
    if (history.state?.privacy) history.back()
    else {
      history.replaceState(null, '', buildPath({ lang, q: activeQuery, page }))
      setPrivacy(false)
    }
  }

  const openExcel = () => {
    history.pushState({ excel: true }, '', buildPath({ lang, excel: true }))
    setPrivacy(false)
    setExcel(true)
    scrollTo({ top: 0 })
  }

  const closeExcel = () => {
    if (history.state?.excel) history.back()
    else {
      history.replaceState(null, '', buildPath({ lang, q: activeQuery, page }))
      setExcel(false)
    }
  }

  const hasResults = data !== null
  const selected = itemId ? data?.offers.find((o) => o.id === itemId) : undefined

  // Keep the URL in sync with language, search and open product:
  // /it/cerca/iphone-17-pro/p/<id>/<product-name>. Replaces (no new history entry).
  useEffect(() => {
    const item = itemId && (selected || loading) ? itemId : null
    const want = buildPath({ lang, q: activeQuery, item, title: selected?.title, page: currentPage, privacy, excel })
    if (location.pathname + location.search !== want) history.replaceState(history.state, '', want)
  }, [lang, activeQuery, itemId, selected, loading, currentPage, privacy, excel])
  const realEnabled = markets.filter((m) => m.enabled)

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <a href={`/${lang}`} className="min-w-0 truncate text-lg font-black tracking-tight sm:text-xl">
            Xaphanllu Compare<span className="text-violet">.</span>
          </a>
          <div className="flex shrink-0 items-center gap-3">
            <a
              href={buildPath({ lang, excel: true })}
              onClick={(e) => {
                e.preventDefault()
                openExcel()
              }}
              className="flex min-h-8 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-bold transition hover:border-ink"
            >
              <span className="hidden sm:inline">{t.excelNav}</span>
              <span className="sm:hidden">Excel</span>
              {excelItems.length > 0 && (
                <span className="rounded-full bg-violet px-1.5 text-xs leading-5 text-white">{excelItems.length}</span>
              )}
            </a>
            <MarketsBadge markets={markets} />
            <LanguageSwitcher />
          </div>
        </div>
      </header>

      <main className="flex-1">
        {excel ? (
          <ExcelPage onBack={closeExcel} />
        ) : privacy ? (
          <PrivacyPage onBack={closePrivacy} />
        ) : (
          <>
        <section className={`mx-auto max-w-6xl px-4 sm:px-6 ${hasResults ? 'pt-5 pb-5 sm:pt-8 sm:pb-6' : 'pt-10 pb-12 sm:pt-32 sm:pb-16'}`}>
          {!hasResults && (
            <div className="mb-10 max-w-3xl">
              <p className="mb-4 text-sm font-medium tracking-wide text-violet uppercase">{t.heroKicker}</p>
              <h1 className="text-4xl leading-[1.05] font-black tracking-tight sm:text-6xl">
                {t.heroLine1}
                <br />
                {t.heroLine2} <span className="text-violet">{t.heroLine3}</span>
              </h1>
            </div>
          )}

          <form onSubmit={onSubmit} role="search" className="flex max-w-3xl items-center gap-2 rounded-full border-2 border-ink bg-white p-1.5 pl-5 focus-within:border-violet">
            <SearchIcon />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isMobile ? t.searchPlaceholderShort : t.searchPlaceholder}
              aria-label={t.searchLabel}
              autoFocus
              className="min-w-0 flex-1 bg-transparent py-2 text-lg font-medium outline-none placeholder:text-muted"
            />
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="rounded-full bg-violet px-5 py-2.5 font-bold text-white transition hover:bg-violet-dark disabled:opacity-50 sm:px-7"
            >
              {loading ? t.searching : t.search}
            </button>
          </form>

          {!hasResults && (
            <div className="mt-5 flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setQuery(s)
                    run(s)
                  }}
                  className="rounded-full border border-line px-4 py-1.5 text-sm font-medium text-muted transition hover:border-ink hover:text-ink"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </section>

        {error && (
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
          </div>
        )}

        {loading && !data && !itemId && <LoadingGrid />}

        {itemId && loading && !data && <LoadingGrid />}

        {selected && data && (
          <ProductPage
            key={selected.id}
            offer={selected}
            offers={allOffers}
            query={data.query}
            onBack={closeProduct}
            onOpen={openProduct}
            onOpenExcel={openExcel}
            onRemoved={(id) => {
              setData((d) => d && { ...d, offers: d.offers.filter((o) => o.id !== id) })
              closeProduct()
            }}
          />
        )}

        {hasResults && !selected && (
          <div className={`mx-auto max-w-6xl space-y-10 px-4 pb-16 sm:space-y-12 sm:px-6 sm:pb-20 ${loading ? 'opacity-50' : ''}`}>
            <SourceNotices data={data} realEnabled={realEnabled.length > 0} />

            {allOffers.length > 0 && relevantOffers.length === 0 && (
              <p className="rounded-xl border border-line bg-violet-soft px-4 py-3 text-sm">
                <span className="font-bold">{t.noExactMatch(data.query)}</span> {t.similarShownHint}
              </p>
            )}

            {similarCount > 0 && relevantOffers.length > 0 && (
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {similarCount > 0 && relevantOffers.length > 0 && (
                  <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium text-muted">
                    <input type="checkbox" checked={showSimilar} onChange={(e) => {
                        setShowSimilar(e.target.checked)
                        setPage(1)
                      }} className="accent-violet" />
                    {t.showSimilar(similarCount)}
                  </label>
                )}
              </div>
            )}

            {offers.length === 0 ? (
              <EmptyState query={data.query} onAddManual={() => setManualOpen(true)} />
            ) : (
              <>
                {bestDeal && <BestDeal offer={bestDeal} total={offers.length} markets={summaries.length} onOpen={openProduct} />}
                <ComparisonTable summaries={summaries} currency={currency} active={activeMarket} onSelect={selectMarket} />
                <section ref={offersTop} className="scroll-mt-6">
                  <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
                    <h2 className="text-2xl font-black tracking-tight">
                      {t.allOffers} <span className="text-muted">({visible.length})</span>
                      {pageCount > 1 && (
                        <span className="mt-1 block text-sm font-medium tracking-normal text-muted">
                          {t.showingRange((currentPage - 1) * PAGE_SIZE + 1, (currentPage - 1) * PAGE_SIZE + pageItems.length, visible.length)}
                        </span>
                      )}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setManualOpen(true)}
                      className="rounded-full border border-line px-4 py-2 text-sm font-bold transition hover:border-ink"
                    >
                      {t.manualAdd}
                    </button>
                    <select
                      value={sort}
                      onChange={(e) => {
                        setSort(e.target.value as Sort)
                        setPage(1)
                      }}
                      aria-label={t.sortLabel}
                      className="rounded-full border border-line bg-white px-4 py-2 text-base font-medium outline-none focus:border-violet sm:text-sm"
                    >
                      <option value="price-asc">{t.sortPriceAsc}</option>
                      <option value="price-desc">{t.sortPriceDesc}</option>
                      <option value="relevance">{t.sortRelevance}</option>
                    </select>
                    </div>
                  </div>
                  <MarketChips summaries={summaries} active={activeMarket} onSelect={selectMarket} />
                  <div className="mt-5 grid grid-cols-2 gap-3 sm:mt-6 sm:gap-4 lg:grid-cols-3">
                    {pageItems.map((o) => (
                      <OfferCard key={o.id} offer={o} isBest={o.id === bestDeal?.id} onOpen={openProduct} />
                    ))}
                  </div>
                  <Pagination page={currentPage} pageCount={pageCount} onChange={goToPage} />
                </section>
              </>
            )}
          </div>
        )}
          </>
        )}
      </main>

      {manualOpen && data && (
        <ManualOfferDialog
          query={data.query}
          markets={summaries.map((s) => s.market)}
          onClose={() => setManualOpen(false)}
          onAdded={(offer) => {
            setData((d) => d && { ...d, offers: [...d.offers, offer] })
            setManualOpen(false)
          }}
        />
      )}

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>{t.footer}</span>
          <a
            href={buildPath({ lang, privacy: true })}
            onClick={(e) => {
              e.preventDefault()
              openPrivacy()
            }}
            className="font-bold whitespace-nowrap text-ink hover:text-violet"
          >
            {t.privacyLink}
          </a>
        </div>
      </footer>
    </div>
  )
}

function MarketsBadge({ markets }: { markets: MarketInfo[] }) {
  const { t } = useI18n()
  if (!markets.length) return null
  return (
    <div className="group relative">
      {/* <button className="flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-sm font-medium">
        <span className="h-2 w-2 rounded-full bg-violet" />
        {markets.filter((m) => m.enabled).length} market attivi
      </button> */}
      <div className="invisible absolute right-0 z-10 mt-2 w-80 rounded-2xl border border-line bg-white p-4 opacity-0 shadow-xl transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
        <ul className="space-y-3 text-sm">
          {markets.map((m) => (
            <li key={m.id} className="flex gap-3">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${m.enabled ? 'bg-violet' : 'bg-line'}`} />
              <div>
                <p className="font-bold">
                  {m.name}
                </p>
                {!m.enabled && m.keyHint && <p className="text-muted">{t.needsKey(m.keyHint)}</p>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function BestDeal({ offer, total, markets, onOpen }: { offer: Offer; total: number; markets: number; onOpen: (o: Offer) => void }) {
  const { t, price } = useI18n()
  return (
    <section className="grid grid-cols-[auto_1fr] items-center gap-4 overflow-hidden rounded-3xl bg-ink p-5 text-white sm:grid-cols-[auto_1fr_auto] sm:gap-6 sm:p-8">
      <ImageBox
        as="button"
        src={offer.image}
        lazy={false}
        onClick={() => onOpen(offer)}
        aria-label={t.openProduct}
        className="flex h-20 w-20 items-center justify-center rounded-2xl bg-white p-2 sm:h-28 sm:w-28 sm:p-3"
      >
        {!offer.image && <SearchIcon />}
      </ImageBox>
      <div className="min-w-0">
        <p className="mb-1 text-xs font-bold tracking-wide text-violet uppercase sm:mb-2 sm:text-sm">{t.bestPrice}</p>
        <button onClick={() => onOpen(offer)} className="text-left hover:underline">
          <h2 className="line-clamp-2 text-base leading-snug font-bold sm:text-2xl">{offer.title}</h2>
        </button>
        <p className="mt-1 text-xs text-white/60 sm:mt-2 sm:text-sm">
          {t.on} <span className="font-bold text-white">{offer.market}</span> · {t.compared(total, markets)}
        </p>
      </div>
      <div className="col-span-2 flex items-center justify-between gap-3 sm:col-span-1 sm:flex-col sm:items-end">
        <p className="text-3xl font-black tracking-tight sm:text-4xl">{price(offer.price, offer.currency)}</p>
        {offer.url && (
          <a href={offer.url} target="_blank" rel="noreferrer" className="shrink-0 rounded-full bg-violet px-4 py-2.5 text-sm font-bold whitespace-nowrap transition hover:bg-violet-dark sm:px-5 sm:text-base">
            {t.goToOffer}
          </a>
        )}
      </div>
    </section>
  )
}

function ComparisonTable({
  summaries,
  currency,
  active,
  onSelect,
}: {
  summaries: MarketSummary[]
  currency?: string
  active: string | null
  onSelect: (m: string | null) => void
}) {
  const { t, price } = useI18n()
  const comparable = summaries.filter((s) => s.currency === currency)
  const maxMin = Math.max(...comparable.map((s) => s.min))
  const cheapest = comparable[0]?.market

  return (
    <section>
      <h2 className="mb-5 text-2xl font-black tracking-tight">{t.comparisonByMarket}</h2>
      <div className="space-y-2 sm:hidden">
        {summaries.map((s) => {
          const isCheapest = s.market === cheapest
          const isActive = s.market === active
          return (
            <div key={s.market} className={`rounded-2xl border p-4 transition ${isActive ? 'border-violet bg-violet-soft' : 'border-line'}`}>
              <button onClick={() => onSelect(isActive ? null : s.market)} className="flex w-full items-start justify-between gap-3 text-left">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-1.5 font-bold">
                    {s.market}
                    {isCheapest && <span className="rounded-full bg-violet px-2 py-0.5 text-[10px] font-bold text-white uppercase">{t.cheapest}</span>}
                  </span>
                  <span className="mt-1 block text-xs text-muted">
                    {t.offersCount(s.count)} · {t.thAvg.toLowerCase()} {price(s.avg, s.currency)}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-[10px] font-bold tracking-wide text-muted uppercase">{t.thMin}</span>
                  <span className={`block text-lg font-black ${isCheapest ? 'text-violet' : ''}`}>{price(s.min, s.currency)}</span>
                </span>
              </button>
              {s.best.url && (
                <a href={s.best.url} target="_blank" rel="noreferrer" className="mt-2 inline-block py-1 text-sm font-bold text-violet">
                  {t.bestOfferLink}
                </a>
              )}
            </div>
          )
        })}
      </div>
      <div className="hidden overflow-x-auto rounded-2xl border border-line sm:block">
        <table className="w-full min-w-[640px] text-left">
          <thead>
            <tr className="border-b border-line text-xs font-bold tracking-wide text-muted uppercase">
              <th className="px-5 py-3">{t.thMarket}</th>
              <th className="px-5 py-3">{t.thOffers}</th>
              <th className="px-5 py-3">{t.thMin}</th>
              <th className="px-5 py-3">{t.thAvg}</th>
              <th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody>
            {summaries.map((s) => {
              const isCheapest = s.market === cheapest
              const isActive = s.market === active
              return (
                <tr
                  key={s.market}
                  onClick={() => onSelect(isActive ? null : s.market)}
                  className={`cursor-pointer border-b border-line last:border-0 transition hover:bg-violet-soft/60 ${isActive ? 'bg-violet-soft' : ''}`}
                >
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-2 font-bold whitespace-nowrap">
                      {s.market}
                      {isCheapest && (
                        <span className="rounded-full bg-violet px-2 py-0.5 text-[11px] font-bold text-white uppercase">{t.cheapest}</span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-4 font-medium text-muted">{s.count}</td>
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <span className={`w-24 font-bold ${isCheapest ? 'text-violet' : ''}`}>{price(s.min, s.currency)}</span>
                      {s.currency === currency && maxMin > 0 && (
                        <span className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-line sm:block">
                          <span
                            className={`block h-full rounded-full ${isCheapest ? 'bg-violet' : 'bg-ink'}`}
                            style={{ width: `${Math.max(6, (s.min / maxMin) * 100)}%` }}
                          />
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-4 font-medium text-muted">{price(s.avg, s.currency)}</td>
                  <td className="px-5 py-4 text-right">
                    {s.best.url && (
                      <a
                        href={s.best.url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-sm font-bold whitespace-nowrap text-violet hover:underline"
                      >
                        {t.bestOfferLink}
                      </a>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-muted">{t.clickMarketHint}</p>
    </section>
  )
}

function MarketChips({
  summaries,
  active,
  onSelect,
}: {
  summaries: MarketSummary[]
  active: string | null
  onSelect: (m: string | null) => void
}) {
  const { t } = useI18n()
  const chip = (label: string, value: string | null, count?: number) => (
    <button
      key={label}
      onClick={() => onSelect(value)}
      className={`shrink-0 rounded-full border px-4 py-2 text-sm font-bold whitespace-nowrap transition sm:py-1.5 ${
        active === value ? 'border-ink bg-ink text-white' : 'border-line text-ink hover:border-ink'
      }`}
    >
      {label}
      {count !== undefined && <span className={active === value ? 'text-white/60' : 'text-muted'}> {count}</span>}
    </button>
  )
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
      {chip(t.all, null)}
      {summaries.map((s) => chip(s.market, s.market, s.count))}
    </div>
  )
}

function OfferCard({ offer, isBest, onOpen }: { offer: Offer; isBest: boolean; onOpen: (o: Offer) => void }) {
  const { t, price, msg } = useI18n()
  return (
    <button
      onClick={() => onOpen(offer)}
      className={`group flex min-w-0 flex-col rounded-2xl border bg-white p-3 text-left transition hover:-translate-y-0.5 hover:shadow-lg sm:p-4 ${
        isBest ? 'border-violet ring-1 ring-violet' : 'border-line hover:border-ink'
      }`}
    >
      <ImageBox
        src={offer.image}
        className="relative mb-3 flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-[#f7f7f8] sm:mb-4 sm:aspect-[4/3]"
        imgClassName="max-h-[85%] max-w-[85%] object-contain"
      >
        {!offer.image && <SearchIcon />}
        {isBest && (
          <span className="absolute top-2 left-2 rounded-full bg-violet px-2 py-0.5 text-[10px] font-bold text-white uppercase sm:top-3 sm:left-3 sm:px-2.5 sm:py-1 sm:text-[11px]">
            {t.bestPrice}
          </span>
        )}
      </ImageBox>
      <p className="mb-1 flex min-w-0 items-center gap-1.5 text-[10px] font-bold tracking-wide text-violet uppercase sm:text-xs">
        <span className="truncate">{offer.market}</span>
        {offer.manual && <ManualTag />}
      </p>
      <h3 className="line-clamp-2 flex-1 text-sm leading-snug font-medium sm:text-base">{offer.title}</h3>
      <div className="mt-3 flex flex-col gap-1 sm:mt-4 sm:flex-row sm:items-end sm:justify-between sm:gap-2">
        <p className="text-lg font-black tracking-tight sm:text-2xl">{price(offer.price, offer.currency)}</p>
        <div className="flex gap-2 text-xs text-muted sm:block sm:text-right">
          {offer.rating !== undefined && (
            <p>
              ★ {offer.rating.toFixed(1)}
              {offer.reviews ? ` (${offer.reviews})` : ''}
            </p>
          )}
          {offer.condition && <p>{msg(offer.condition)}</p>}
        </div>
      </div>
    </button>
  )
}

// Page numbers to show: always first, last, current and its neighbours; gaps become "…".
function pageList(page: number, count: number): (number | '…')[] {
  const keep = new Set([1, count, page - 1, page, page + 1].filter((n) => n >= 1 && n <= count))
  const out: (number | '…')[] = []
  let prev = 0
  for (const n of [...keep].sort((a, b) => a - b)) {
    if (n - prev > 1) out.push('…')
    out.push(n)
    prev = n
  }
  return out
}

function Pagination({ page, pageCount, onChange }: { page: number; pageCount: number; onChange: (n: number) => void }) {
  const { t } = useI18n()
  if (pageCount <= 1) return null
  const arrow = 'rounded-full border border-line px-4 py-2 text-sm font-bold transition hover:border-ink disabled:pointer-events-none disabled:opacity-40'
  return (
    <nav aria-label={t.pagination} className="mt-10 flex flex-wrap items-center justify-center gap-2">
      <button onClick={() => onChange(page - 1)} disabled={page === 1} className={arrow}>
        ← <span className="hidden sm:inline">{t.prevPage}</span>
      </button>
      {pageList(page, pageCount).map((n, i) =>
        n === '…' ? (
          <span key={`gap-${i}`} className="px-1 text-muted">
            …
          </span>
        ) : (
          <button
            key={n}
            onClick={() => onChange(n)}
            aria-current={n === page ? 'page' : undefined}
            aria-label={t.pageN(n)}
            className={`h-10 min-w-10 rounded-full px-3 text-sm font-bold transition ${
              n === page ? 'bg-violet text-white' : 'border border-line hover:border-ink'
            }`}
          >
            {n}
          </button>
        ),
      )}
      <button onClick={() => onChange(page + 1)} disabled={page === pageCount} className={arrow}>
        <span className="hidden sm:inline">{t.nextPage}</span> →
      </button>
    </nav>
  )
}

function SourceNotices({ data, realEnabled }: { data: SearchResponse; realEnabled: boolean }) {
  const { t, msg } = useI18n()
  const failed = data.sources.filter((s) => !s.ok)
  return (
    <div className="space-y-2 empty:hidden">
      {!realEnabled && (
        <p className="rounded-xl border border-line bg-violet-soft px-4 py-3 text-sm">
          <span className="font-bold">{t.noMarketsTitle}</span> {t.noMarketsText}
        </p>
      )}
      {failed.map((s) => (
        <p key={s.id} className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {t.marketFailed(s.name, msg(s.error ?? ''))}
        </p>
      ))}
    </div>
  )
}

function EmptyState({ query, onAddManual }: { query: string; onAddManual: () => void }) {
  const { t } = useI18n()
  return (
    <div className="rounded-3xl border border-dashed border-line px-6 py-16 text-center">
      <p className="text-2xl font-black">{t.noResults(query)}</p>
      <p className="mt-2 text-muted">{t.noResultsHint}</p>
      <button onClick={onAddManual} className="mt-6 rounded-full border border-line px-5 py-2.5 text-sm font-bold transition hover:border-ink">
        {t.manualAdd}
      </button>
    </div>
  )
}

function LoadingGrid() {
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 pb-20 sm:grid-cols-2 sm:px-6 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-80 animate-pulse rounded-2xl bg-violet-soft" />
      ))}
    </div>
  )
}

function SearchIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2.5" />
      <path d="M16.5 16.5L21 21" stroke="#7c3aed" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}
