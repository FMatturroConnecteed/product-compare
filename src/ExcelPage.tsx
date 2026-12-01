import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useI18n } from './i18n.tsx'
import {
  clearExcel,
  EXCEL_FILE_URL,
  flushAll,
  importExcel,
  missingFields,
  REQUIRED,
  removeItem,
  removeItems,
  searchCategories,
  updateItem,
  useExcel,
  type Category,
  type ExcelItem,
  type ExcelRow,
} from './excel.ts'

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

const COLS = 'md:grid-cols-[56px_minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1.4fr)_70px_minmax(0,0.9fr)_120px]'

export default function ExcelPage({ onBack }: { onBack: () => void }) {
  const { t } = useI18n()
  const { items, loaded, error, file } = useExcel()
  const [filter, setFilter] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const fileInput = useRef<HTMLInputElement>(null)

  const shown = useMemo(() => {
    const words = normalize(filter).split(/\s+/).filter(Boolean)
    if (!words.length) return items
    return items.filter((i) => {
      const text = normalize(
        [i.row.itemName, i.row.ean, i.row.mpn, i.row.manufacturer, i.market ?? '', i.categoryPath ?? ''].join(' '),
      )
      return words.every((w) => text.includes(w))
    })
  }, [items, filter])

  // Only rows that still exist count as selected (e.g. after a delete or reload).
  const selected = useMemo(() => items.filter((i) => picked.has(i.id)), [items, picked])
  const allShownPicked = shown.length > 0 && shown.every((i) => picked.has(i.id))
  const someShownPicked = shown.some((i) => picked.has(i.id))

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  // Select all applies to the rows the filter shows.
  const toggleAllShown = () =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (allShownPicked) shown.forEach((i) => next.delete(i.id))
      else shown.forEach((i) => next.add(i.id))
      return next
    })

  const deleteSelected = () => {
    if (!selected.length || !confirm(t.excelDeleteConfirm(selected.length))) return
    void run(async () => {
      const ids = selected.map((i) => i.id)
      await removeItems(ids)
      setPicked(new Set())
      if (openId && ids.includes(openId)) setOpenId(null)
      return t.excelDeleted(ids.length)
    })
  }

  const run = async (op: () => Promise<string | void>) => {
    setBusy(true)
    setNotice(null)
    try {
      const msg = await op()
      if (msg) setNotice(msg)
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const download = () =>
    run(async () => {
      await flushAll() // edits still being typed go into the file first
      location.href = EXCEL_FILE_URL
    })

  const onImport = (f: File | undefined) => {
    if (!f) return
    void run(async () => {
      const r = await importExcel(f)
      return t.excelImported(r.added, r.skipped)
    })
    if (fileInput.current) fileInput.current.value = ''
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pt-4 pb-20 sm:px-6 sm:pt-6">
      <button onClick={onBack} className="mb-4 py-1 text-sm font-bold text-muted transition hover:text-ink sm:mb-6">
        {t.excelBack}
      </button>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 max-w-2xl">
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{t.excelTitle}</h1>
          <p className="mt-2 text-sm text-muted">{t.excelIntro}</p>
          {file && <p className="mt-1 truncate font-mono text-xs text-muted">{t.excelFile(file)}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {items.length > 0 && (
            <button
              onClick={() => confirm(t.excelClearConfirm) && void run(clearExcel)}
              disabled={busy}
              className="px-2 py-2 text-sm font-bold text-muted transition hover:text-red-600"
            >
              {t.excelClear}
            </button>
          )}
          <input ref={fileInput} type="file" accept=".xlsx" hidden onChange={(e) => onImport(e.target.files?.[0])} />
          <button
            onClick={() => fileInput.current?.click()}
            disabled={busy}
            className="rounded-full border border-line px-5 py-2.5 text-sm font-bold transition hover:border-ink disabled:opacity-50"
          >
            {t.excelImport}
          </button>
          <button
            onClick={download}
            disabled={busy || items.length === 0}
            className="rounded-full bg-violet px-5 py-2.5 text-sm font-bold text-white transition hover:bg-violet-dark disabled:opacity-50"
          >
            {t.excelDownload}
          </button>
        </div>
      </div>
      {(error || notice) && (
        <p
          className={`mt-4 rounded-xl border px-4 py-3 text-sm ${error ? 'border-red-200 bg-red-50 text-red-700' : 'border-line bg-violet-soft'}`}
        >
          {error ?? notice}
        </p>
      )}

      {loaded && items.length === 0 ? (
        <p className="mt-10 rounded-2xl border border-dashed border-line px-5 py-12 text-center text-muted">{t.excelEmpty}</p>
      ) : (
        <>
          <div className="mt-8 mb-3 flex flex-wrap items-center justify-between gap-3">
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder={t.excelFilter}
              className="w-full max-w-sm rounded-full border border-line px-4 py-2 text-base outline-none focus:border-violet sm:text-sm"
            />
            <span className="text-sm font-medium text-muted">{t.excelCount(shown.length, items.length)}</span>
          </div>
          {selected.length > 0 && (
            <div className="sticky top-2 z-20 mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-3 text-white shadow-lg">
              <span className="text-sm font-bold">{t.excelSelected(selected.length)}</span>
              <span className="flex items-center gap-2">
                <button onClick={() => setPicked(new Set())} className="px-2 py-1.5 text-sm font-bold text-white/70 hover:text-white">
                  {t.excelDeselect}
                </button>
                <button
                  onClick={deleteSelected}
                  disabled={busy}
                  className="rounded-full bg-red-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-50"
                >
                  {t.excelDeleteSelected}
                </button>
              </span>
            </div>
          )}
          <div className="overflow-hidden rounded-2xl border border-line">
            <div className="flex items-center border-b border-line bg-[#f7f7f8]">
              <label className="flex shrink-0 cursor-pointer items-center self-stretch py-2.5 pl-4">
                <input
                  type="checkbox"
                  checked={allShownPicked}
                  ref={(el) => {
                    if (el) el.indeterminate = someShownPicked && !allShownPicked
                  }}
                  onChange={toggleAllShown}
                  aria-label={t.excelSelectAll}
                  className="h-4 w-4 accent-violet"
                />
                <span className="ml-3 text-xs font-bold tracking-wide text-muted uppercase md:hidden">{t.excelSelectAll}</span>
              </label>
            <div
              className={`hidden min-w-0 flex-1 gap-3 px-4 py-2.5 text-xs font-bold tracking-wide text-muted uppercase md:grid ${COLS}`}
            >
              <span />
              <span>{t.excelColProduct}</span>
              <span>EAN</span>
              <span>{t.excelColCategory}</span>
              <span>{t.excelColWeight}</span>
              <span>{t.excelColSource}</span>
              <span>{t.excelColStatus}</span>
            </div>
            </div>
            {shown.map((item) => (
              <Row
                key={item.id}
                item={item}
                checked={picked.has(item.id)}
                onCheck={() => toggle(item.id)}
                open={openId === item.id}
                onToggle={() => setOpenId(openId === item.id ? null : item.id)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// One product: a table row on desktop, a compact line on phones; it opens the
// editor for every column of the sheet.
function Row({
  item,
  open,
  onToggle,
  checked,
  onCheck,
}: {
  item: ExcelItem
  open: boolean
  onToggle: () => void
  checked: boolean
  onCheck: () => void
}) {
  const { t } = useI18n()
  const { row } = item
  const missing = missingFields(row).length
  const leaf = item.categoryPath?.split('|').pop()?.trim()
  const status = (
    <span
      className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap ${missing ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}
    >
      {missing ? t.excelToFill(missing) : t.excelOk}
    </span>
  )
  return (
    <div className={`border-b border-line last:border-b-0 ${open || checked ? 'bg-violet-soft/40' : ''}`}>
      <div className="flex items-stretch">
      <label className="flex shrink-0 cursor-pointer items-center pl-4">
        <input
          type="checkbox"
          checked={checked}
          onChange={onCheck}
          aria-label={t.excelSelectRow(row.itemName || item.title || row.ean)}
          className="h-4 w-4 accent-violet"
        />
      </label>
      <button
        onClick={onToggle}
        aria-expanded={open}
        className={`grid min-w-0 flex-1 grid-cols-[48px_minmax(0,1fr)] items-center gap-3 px-4 py-3 text-left transition hover:bg-violet-soft/60 ${COLS}`}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#f7f7f8] p-1 md:h-14 md:w-14">
          {row.images[0] && (
            <img src={row.images[0]} alt="" loading="lazy" className="max-h-full max-w-full object-contain mix-blend-multiply" />
          )}
        </span>
        <span className="min-w-0">
          <span className="line-clamp-2 text-sm font-bold">{row.itemName || item.title || '—'}</span>
          <span className="mt-0.5 block truncate text-xs text-muted">
            {row.manufacturer}
            {row.mpn && ` · ${row.mpn}`}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted md:hidden">
            {row.ean && <span className="font-mono">{row.ean}</span>}
            {status}
          </span>
        </span>
        <span className="hidden truncate font-mono text-xs md:block">{row.ean || '—'}</span>
        <span className="hidden min-w-0 text-xs md:block">
          {row.category ? (
            <>
              <span className="font-bold">{row.category}</span>
              {leaf && <span className="block truncate text-muted">{leaf}</span>}
            </>
          ) : (
            '—'
          )}
        </span>
        <span className="hidden text-xs md:block">{row.weight ? `${row.weight} ${row.weightUnit}` : '—'}</span>
        <span className="hidden truncate text-xs md:block">{item.market ?? '—'}</span>
        <span className="hidden md:block">{status}</span>
      </button>
      </div>
      {open && <ItemEditor item={item} />}
    </div>
  )
}

function ItemEditor({ item }: { item: ExcelItem }) {
  const { t } = useI18n()
  const { row } = item
  const missing = missingFields(row)
  const set = (patch: Partial<ExcelRow>) => updateItem(item.id, patch)
  const field = (key: keyof ExcelRow, label: string, props: { wide?: boolean; numeric?: boolean } = {}) => (
    <Field
      label={label}
      required={REQUIRED.includes(key)}
      empty={!String(row[key] ?? '').trim()}
      wide={props.wide}
    >
      <input
        value={String(row[key] ?? '')}
        inputMode={props.numeric ? 'numeric' : undefined}
        onChange={(e) => set({ [key]: e.target.value })}
        className={inputClass}
      />
    </Field>
  )
  const setListItem = (key: 'images' | 'gpsrLabels', i: number, value: string) => {
    const list = [...row[key]]
    list[i] = value
    set({ [key]: list.map((v) => v ?? '') })
  }

  return (
    <div className="border-t border-line bg-white p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-bold text-violet uppercase">
          {item.url ? (
            <a href={item.url} target="_blank" rel="noreferrer" className="hover:underline">
              {t.excelFrom(item.market ?? '')} ↗
            </a>
          ) : (
            item.market && t.excelFrom(item.market)
          )}
        </span>
        <button onClick={() => void removeItem(item.id)} className="py-1 font-bold text-muted transition hover:text-red-600">
          {t.excelRemove}
        </button>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {field('ean', 'EAN')}
        {field('mpn', 'Part number (MPN)')}
        {field('sku', 'SKU')}
        {field('manufacturer', 'Manufacturer')}
        {field('itemName', 'Item name', { wide: true })}
        <CategoryField item={item} />
        {field('vat', 'VAT %', { numeric: true })}
        {field('weight', 'Shipping weight', { numeric: true })}
        <Field label="Unit" required empty={!row.weightUnit}>
          <select value={row.weightUnit} onChange={(e) => set({ weightUnit: e.target.value })} className={inputClass}>
            <option value="">—</option>
            <option value="g">g</option>
            <option value="Kg">Kg</option>
          </select>
        </Field>
      </div>

      <h3 className="mt-6 mb-2 text-sm font-bold">{t.excelImages}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-2">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#f7f7f8] p-1">
              {row.images[i] && <img src={row.images[i]} alt="" className="max-h-full max-w-full object-contain mix-blend-multiply" />}
            </div>
            <input
              value={row.images[i] ?? ''}
              placeholder={i === 0 ? `main_image_url (${t.excelRequired})` : `other_image_url${i}`}
              onChange={(e) => setListItem('images', i, e.target.value)}
              className={`${inputClass} ${i === 0 && !row.images[0] ? emptyClass : ''}`}
            />
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-3 lg:grid-cols-2">
        <Field label="Description (max 2000)" required empty={!row.description.trim()}>
          <textarea
            value={row.description}
            maxLength={2000}
            rows={5}
            onChange={(e) => set({ description: e.target.value })}
            className={`${inputClass} resize-y`}
          />
        </Field>
        <Field label="Bullet points (HTML)" empty={false}>
          <textarea value={row.bullets} rows={5} onChange={(e) => set({ bullets: e.target.value })} className={`${inputClass} resize-y font-mono text-xs`} />
        </Field>
      </div>

      <details className="group mt-6 rounded-2xl bg-[#f7f7f8] p-4" open={missing.some((m) => m.startsWith('gpsr'))}>
        <summary className="cursor-pointer text-sm font-bold">{t.excelGpsr}</summary>
        <p className="mt-1 text-xs text-muted">{t.excelGpsrHint}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {field('gpsrName', 'Producer legal name')}
          {field('gpsrEmail', 'Producer email')}
          {field('gpsrAddress', 'Producer address', { wide: true })}
          {field('gpsrWebsite', 'Producer website URL')}
          {field('gpsrContact', 'Contact person')}
          <Field label="EU producer" required empty={!row.gpsrEu}>
            <select value={row.gpsrEu} onChange={(e) => set({ gpsrEu: e.target.value })} className={inputClass}>
              <option value="">—</option>
              <option value="YES">YES</option>
              <option value="NO">NO</option>
            </select>
          </Field>
          {[0, 1, 2].map((i) => (
            <Field key={i} label={`Product label image URL ${i + 1}`} required={i === 0} empty={!row.gpsrLabels[i]?.trim()}>
              <input value={row.gpsrLabels[i] ?? ''} onChange={(e) => setListItem('gpsrLabels', i, e.target.value)} className={inputClass} />
            </Field>
          ))}
        </div>
      </details>
    </div>
  )
}

function CategoryField({ item }: { item: ExcelItem }) {
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Category[]>([])
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (q.trim().length < 2) return
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      searchCategories(q, ctrl.signal).then(setResults).catch(() => {})
    }, 200)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [q])

  const choose = (c: Category) => {
    updateItem(item.id, { category: c.id }, { categoryPath: c.path, categoryBy: 'manual' })
    setQ('')
    setOpen(false)
  }

  return (
    <Field label={t.excelCategory} required empty={!item.row.category} wide>
      <div className="relative">
        <input
          value={open ? q : item.row.category ? `${item.row.category} · ${item.categoryPath ?? ''}` : ''}
          placeholder={t.excelCategorySearch}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => setQ(e.target.value)}
          className={inputClass}
        />
        {open && q.trim().length >= 2 && results.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-line bg-white py-1 shadow-lg">
            {results.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(c)}
                  className="block w-full px-3 py-2 text-left text-sm hover:bg-violet-soft"
                >
                  <span className="font-bold">{c.id}</span> <span className="text-muted">{c.path}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <span className="mt-1 block text-xs text-muted">
        {item.categoryBy && item.row.category ? t.excelCategoryBy(item.categoryBy) : ''}
        {item.breadcrumb && item.breadcrumb.length > 0 && (
          <>
            {item.categoryBy && item.row.category ? ' · ' : ''}
            {t.excelShopCategory(item.breadcrumb.filter((c) => c !== item.title).join(' › '))}
          </>
        )}
      </span>
    </Field>
  )
}

const inputClass =
  'w-full rounded-xl border border-line bg-white px-3 py-2 text-base outline-none focus:border-violet sm:text-sm'
const emptyClass = 'border-amber-400 bg-amber-50'

function Field({
  label,
  required,
  empty,
  wide,
  children,
}: {
  label: string
  required?: boolean
  empty: boolean
  wide?: boolean
  children: ReactNode
}) {
  return (
    <label
      className={`block min-w-0 ${wide ? 'sm:col-span-2' : ''} ${required && empty ? '[&_input]:border-amber-400 [&_input]:bg-amber-50 [&_select]:border-amber-400 [&_select]:bg-amber-50 [&_textarea]:border-amber-400 [&_textarea]:bg-amber-50' : ''}`}
    >
      <span className="mb-1 block text-xs font-bold text-muted">
        {label}
        {required && <span className="text-violet"> *</span>}
      </span>
      {children}
    </label>
  )
}
