import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { addManualOffer, type Offer } from './api.ts'
import { useI18n } from './i18n.tsx'

// Markets that cannot be read automatically: their offers are typed in by hand.
export const MANUAL_MARKETS = ['eBay', 'ManoMano', 'Temu']

/** Dialog to add an offer copied by hand from a market's page. */
export function ManualOfferDialog({
  query,
  markets,
  onClose,
  onAdded,
}: {
  query: string
  markets: string[]
  onClose: () => void
  onAdded: (offer: Offer) => void
}) {
  const { t } = useI18n()
  const [form, setForm] = useState({ market: '', title: query, price: '', url: '', image: '', ean: '', condition: 'Nuovo' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const first = useRef<HTMLInputElement>(null)

  useEffect(() => {
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      onAdded(await addManualOffer({ ...form, query }))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const suggestions = [...new Set([...MANUAL_MARKETS, ...markets])]
  const input = 'w-full rounded-xl border border-line px-3 py-2.5 text-base outline-none focus:border-violet sm:text-sm'

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="manual-title"
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="manual-title" className="text-xl font-black tracking-tight">
            {t.manualTitle}
          </h2>
          <button type="button" onClick={onClose} aria-label={t.manualCancel} className="-mt-1 px-2 text-2xl leading-none text-muted hover:text-ink">
            ×
          </button>
        </div>
        <p className="mt-1 text-sm text-muted">{t.manualIntro}</p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Label text={t.manualMarket} required>
            <input ref={first} list="manual-markets" value={form.market} onChange={set('market')} required maxLength={40} className={input} />
            <datalist id="manual-markets">
              {suggestions.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </Label>
          <Label text={t.manualPrice} required>
            <input
              value={form.price}
              onChange={set('price')}
              required
              inputMode="decimal"
              placeholder="49,99"
              pattern="\d+([.,]\d{1,2})?"
              className={input}
            />
          </Label>
          <Label text={t.manualProduct} required wide>
            <input value={form.title} onChange={set('title')} required maxLength={200} className={input} />
          </Label>
          <Label text={t.manualUrl} wide>
            <input type="url" value={form.url} onChange={set('url')} placeholder="https://" className={input} />
          </Label>
          <Label text={t.manualImage} wide>
            <input type="url" value={form.image} onChange={set('image')} placeholder="https://" className={input} />
          </Label>
          <Label text="EAN">
            <input value={form.ean} onChange={set('ean')} inputMode="numeric" maxLength={14} className={input} />
          </Label>
          <Label text={t.manualCondition}>
            <select value={form.condition} onChange={set('condition')} className={input}>
              <option value="Nuovo">{t.manualNew}</option>
              <option value="Usato">{t.manualUsed}</option>
              <option value="Ricondizionato">{t.manualRefurbished}</option>
            </select>
          </Label>
        </div>
        <p className="mt-3 text-xs text-muted">{t.manualImageHint}</p>

        {error && <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2.5 text-sm font-bold text-muted hover:text-ink">
            {t.manualCancel}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-violet px-6 py-2.5 text-sm font-bold text-white transition hover:bg-violet-dark disabled:opacity-50"
          >
            {t.manualSave}
          </button>
        </div>
      </form>
    </div>
  )
}

function Label({ text, required, wide, children }: { text: string; required?: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`block text-sm font-bold ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="mb-1.5 block">
        {text}
        {required && <span className="text-violet"> *</span>}
      </span>
      {children}
    </label>
  )
}

/** Small tag on offers typed in by hand. */
export function ManualTag() {
  const { t } = useI18n()
  return (
    <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-bold tracking-wide text-muted uppercase">{t.manualTag}</span>
  )
}
