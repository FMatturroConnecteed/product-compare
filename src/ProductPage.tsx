import { useEffect, useMemo, useState } from 'react'
import { findMatches, getProductDetails, type Match, type Offer, type ProductDetails } from './api.ts'
import { useI18n } from './i18n.tsx'

type Props = {
  offer: Offer
  offers: Offer[]
  query: string
  onBack: () => void
  onOpen: (offer: Offer) => void
}

export default function ProductPage({ offer, offers, query, onBack, onOpen }: Props) {
  const { t, price, msg } = useI18n()
  const [details, setDetails] = useState<ProductDetails | null>(null)
  const [detailsError, setDetailsError] = useState<string | null>(null)
  const [loadingDetails, setLoadingDetails] = useState(Boolean(offer.url))
  const [imageIndex, setImageIndex] = useState(0)

  useEffect(() => {
    if (!offer.url) return
    const ctrl = new AbortController()
    getProductDetails(offer.url, ctrl.signal)
      .then(setDetails)
      .catch((e) => !ctrl.signal.aborted && setDetailsError(e instanceof Error ? e.message : String(e)))
      .finally(() => !ctrl.signal.aborted && setLoadingDetails(false))
    return () => ctrl.abort()
  }, [offer.url])

  const matches = useMemo(() => findMatches(offer, offers), [offer, offers])
  const sameModel = matches.filter((m) => m.sameModel && m.offer.currency === offer.currency)
  const otherVersions = matches.filter((m) => !m.sameModel).slice(0, 8)
  const cheapest = [offer, ...sameModel.map((m) => m.offer)].reduce((a, b) => (b.price < a.price ? b : a))
  const marketsCount = new Set([offer, ...sameModel.map((m) => m.offer)].map((o) => o.market)).size

  const images = [...new Set([...(details?.images ?? []), ...(offer.image ? [offer.image] : [])])]
  const mainImage = images[Math.min(imageIndex, images.length - 1)]
  const title = details?.title && details.title.length > offer.title.length ? details.title : offer.title
  const rating = details?.rating ?? offer.rating
  const reviews = details?.reviews ?? offer.reviews

  return (
    // Extra bottom padding on phones leaves room for the sticky price bar.
    <div className="mx-auto max-w-6xl px-4 pt-4 pb-32 sm:px-6 sm:pt-6 sm:pb-20">
      <button onClick={onBack} className="mb-4 py-1 text-sm font-bold text-muted transition hover:text-ink sm:mb-6">
        {t.backTo(query)}
      </button>

      <section className="grid gap-6 md:grid-cols-2 md:gap-12">
        <div>
          <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-3xl bg-[#f7f7f8] p-6 sm:aspect-square sm:p-8">
            {mainImage ? (
              <img src={mainImage} alt={title} className="max-h-full max-w-full object-contain mix-blend-multiply" />
            ) : (
              <span className="text-muted">{t.noImage}</span>
            )}
          </div>
          {images.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {images.map((src, i) => (
                <button
                  key={src}
                  onClick={() => setImageIndex(i)}
                  aria-label={t.imageN(i + 1)}
                  className={`h-16 w-16 shrink-0 rounded-xl border-2 bg-[#f7f7f8] p-1.5 ${i === imageIndex ? 'border-violet' : 'border-transparent'}`}
                >
                  <img src={src} alt="" className="h-full w-full object-contain mix-blend-multiply" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col">
          <p className="mb-2 text-sm font-bold tracking-wide text-violet uppercase">{offer.market}</p>
          <h1 className="text-2xl leading-tight font-black tracking-tight sm:text-3xl">{title}</h1>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            {offer.condition && <Badge>{msg(offer.condition)}</Badge>}
            {details?.brand && <Badge>{details.brand}</Badge>}
            {rating !== undefined && (
              <span className="font-medium text-muted">
                ★ {rating.toFixed(1)}
                {reviews ? ` · ${t.reviews(reviews)}` : ''}
              </span>
            )}
          </div>

          <p className="mt-5 text-4xl font-black tracking-tight sm:mt-6 sm:text-5xl">{price(offer.price, offer.currency)}</p>

          <PriceVerdict offer={offer} cheapest={cheapest} marketsCount={marketsCount} onOpen={onOpen} />

          {offer.url && (
            <a
              href={offer.url}
              target="_blank"
              rel="noreferrer"
              className="mt-6 hidden w-fit rounded-full bg-ink px-6 py-3 font-bold text-white transition hover:bg-violet sm:inline-block"
            >
              {t.goTo(offer.market)}
            </a>
          )}

          {/* Phones: price and button stay reachable at the bottom of the screen. */}
          {offer.url && (
            <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-line bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:hidden">
              <span className="min-w-0">
                <span className="block truncate text-[11px] font-bold tracking-wide text-violet uppercase">{offer.market}</span>
                <span className="block text-xl font-black tracking-tight">{price(offer.price, offer.currency)}</span>
              </span>
              <a href={offer.url} target="_blank" rel="noreferrer" className="shrink-0 rounded-full bg-ink px-5 py-3 text-sm font-bold text-white">
                {t.goTo(offer.market)}
              </a>
            </div>
          )}

          {details?.highlights.length ? (
            <ul className="mt-8 space-y-2 text-sm">
              {details.highlights.map((h) => (
                <li key={h} className="flex gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-violet" />
                  <span className="line-clamp-3">{h}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {details?.gtin && <p className="mt-6 text-xs text-muted">EAN {details.gtin}</p>}
        </div>
      </section>

      <section className="mt-12 sm:mt-16">
        <h2 className="text-2xl font-black tracking-tight">{t.sameModelTitle}</h2>
        <p className="mt-1 mb-5 text-sm text-muted">{t.sameModelHint}</p>
        {sameModel.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-5 py-8 text-center text-muted">
            {t.sameModelNone}
          </p>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-line">
            {sameModel.map((m) => (
              <OfferRow key={m.offer.id} match={m} reference={offer} isCheapest={m.offer.id === cheapest.id} onOpen={onOpen} />
            ))}
          </div>
        )}
      </section>

      <Details details={details} loading={loadingDetails} error={detailsError} market={offer.market} />

      {otherVersions.length > 0 && (
        <section className="mt-12 sm:mt-16">
          <h2 className="mb-5 text-2xl font-black tracking-tight">{t.otherVersions}</h2>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {otherVersions.map(({ offer: o }) => (
              <button
                key={o.id}
                onClick={() => onOpen(o)}
                className="flex flex-col rounded-2xl border border-line p-3 text-left transition hover:-translate-y-0.5 hover:border-ink hover:shadow-lg"
              >
                <div className="mb-3 flex aspect-square items-center justify-center rounded-xl bg-[#f7f7f8] p-3">
                  {o.image && <img src={o.image} alt="" loading="lazy" className="max-h-full max-w-full object-contain mix-blend-multiply" />}
                </div>
                <p className="text-[11px] font-bold tracking-wide text-violet uppercase">{o.market}</p>
                <p className="line-clamp-2 flex-1 text-sm font-medium">{o.title}</p>
                <p className="mt-2 text-lg font-black">{price(o.price, o.currency)}</p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function PriceVerdict({
  offer,
  cheapest,
  marketsCount,
  onOpen,
}: {
  offer: Offer
  cheapest: Offer
  marketsCount: number
  onOpen: (o: Offer) => void
}) {
  const { t, price } = useI18n()
  if (marketsCount < 2 && cheapest.id === offer.id) return null
  if (cheapest.id === offer.id) {
    return (
      <p className="mt-3 w-fit rounded-full bg-violet-soft px-3 py-1 text-sm font-bold text-violet">
        {t.lowestForModel(marketsCount)}
      </p>
    )
  }
  return (
    <p className="mt-3 text-sm">
      {t.cheaperPrefix} <span className="font-bold text-violet">{price(cheapest.price, cheapest.currency)}</span> {t.on}{' '}
      <button onClick={() => onOpen(cheapest)} className="font-bold underline decoration-violet underline-offset-2">
        {cheapest.market}
      </button>{' '}
      {t.cheaperSave(price(offer.price - cheapest.price, offer.currency))}
    </p>
  )
}

function OfferRow({
  match,
  reference,
  isCheapest,
  onOpen,
}: {
  match: Match
  reference: Offer
  isCheapest: boolean
  onOpen: (o: Offer) => void
}) {
  const { t, price, msg } = useI18n()
  const o = match.offer
  const diff = o.price - reference.price
  return (
    <button
      onClick={() => onOpen(o)}
      className="grid w-full grid-cols-[48px_1fr_auto] items-center gap-4 border-b border-line px-4 py-3 text-left transition last:border-0 hover:bg-violet-soft/60 sm:grid-cols-[56px_140px_1fr_auto_auto]"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#f7f7f8] p-1 sm:h-14 sm:w-14">
        {o.image && <img src={o.image} alt="" loading="lazy" className="max-h-full max-w-full object-contain mix-blend-multiply" />}
      </span>
      <span className="hidden font-bold sm:block">{o.market}</span>
      <span className="min-w-0">
        <span className="block text-[11px] font-bold text-violet uppercase sm:hidden">{o.market}</span>
        <span className="line-clamp-2 text-sm">{o.title}</span>
        {o.condition && <span className="text-xs text-muted">{msg(o.condition)}</span>}
      </span>
      <span className="text-right">
        <span className={`block text-lg font-black ${isCheapest ? 'text-violet' : ''}`}>{price(o.price, o.currency)}</span>
        <span className={`block text-xs font-bold ${diff < 0 ? 'text-violet' : 'text-muted'}`}>
          {diff === 0 ? t.samePrice : `${diff < 0 ? '−' : '+'}${price(Math.abs(diff), o.currency)}`}
        </span>
      </span>
      <span className="hidden text-violet sm:block">→</span>
    </button>
  )
}

function Details({
  details,
  loading,
  error,
  market,
}: {
  details: ProductDetails | null
  loading: boolean
  error: string | null
  market: string
}) {
  const { t, msg } = useI18n()
  const [expanded, setExpanded] = useState(false)
  if (!loading && !details && !error) return null
  const specs = details?.specs ?? []
  const shownSpecs = expanded ? specs : specs.slice(0, 12)
  const description = details?.description

  return (
    <section className="mt-12 sm:mt-16">
      <h2 className="mb-5 text-2xl font-black tracking-tight">{t.productDetails}</h2>
      {loading && (
        <div className="space-y-3">
          <p className="text-sm text-muted">{t.readingDetails(market)}</p>
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="h-10 animate-pulse rounded-xl bg-violet-soft" />
          ))}
        </div>
      )}
      {error && <p className="rounded-2xl border border-dashed border-line px-5 py-8 text-center text-muted">{msg(error)}</p>}
      {details && (
        <div className="grid gap-8 lg:grid-cols-[1fr_1.4fr]">
          {description && (
            <div>
              <h3 className="mb-2 font-bold">{t.description}</h3>
              <p className="text-sm leading-relaxed whitespace-pre-line text-muted">
                {description.length > 1200 ? description.slice(0, 1200) + '…' : description}
              </p>
            </div>
          )}
          {specs.length > 0 ? (
            <div className={description ? '' : 'lg:col-span-2'}>
              <h3 className="mb-2 font-bold">{t.specs}</h3>
              <dl className="overflow-hidden rounded-2xl border border-line text-sm">
                {shownSpecs.map((s) => (
                  <div key={s.name} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 border-b border-line px-4 py-2.5 last:border-0 odd:bg-[#fafafa]">
                    <dt className="text-muted">{s.name}</dt>
                    <dd className="font-medium">{s.value}</dd>
                  </div>
                ))}
              </dl>
              {specs.length > 12 && (
                <button onClick={() => setExpanded(!expanded)} className="mt-3 text-sm font-bold text-violet hover:underline">
                  {expanded ? t.showLess : t.showAllSpecs(specs.length)}
                </button>
              )}
            </div>
          ) : (
            !description && <p className="text-muted">{t.noMoreDetails(market)}</p>
          )}
        </div>
      )}
    </section>
  )
}

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full border border-line px-3 py-1 font-bold">{children}</span>
}
