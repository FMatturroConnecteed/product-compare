// ePRICE Excel: every product added from the site lives in one
// Template_Products file on the server (data/Template_Products.xlsx).
import { useSyncExternalStore } from 'react'
import type { Offer } from './api.ts'

export type ExcelRow = {
  ean: string
  mpn: string
  manufacturer: string
  itemName: string
  sku: string
  images: string[]
  description: string
  category: string
  vat: string
  weight: string
  weightUnit: string
  bullets: string
  gpsrName: string
  gpsrAddress: string
  gpsrEmail: string
  gpsrContact: string
  gpsrWebsite: string
  gpsrEu: string
  gpsrLabels: string[]
}

export type Category = { id: string; path: string }

export type Draft = {
  row: ExcelRow
  market: string
  url?: string
  breadcrumb: string[]
  category: (Category & { by: 'claude' | 'local' }) | null
  missing: string[]
}

export type ExcelItem = {
  id: string
  /** Product on this site the row belongs to (adding it again replaces the row). */
  key?: string
  market?: string
  url?: string
  title?: string
  breadcrumb?: string[]
  categoryPath?: string
  categoryBy?: 'claude' | 'local' | 'manual'
  row: ExcelRow
}

type ItemMeta = Omit<ExcelItem, 'id' | 'row'>

// Columns ePRICE requires (the GPSR contact person and extra images are optional).
export const REQUIRED: (keyof ExcelRow)[] = [
  'ean', 'mpn', 'manufacturer', 'itemName', 'sku', 'description', 'category', 'vat', 'weight', 'weightUnit',
  'gpsrName', 'gpsrAddress', 'gpsrEmail', 'gpsrWebsite', 'gpsrEu',
]
export const GPSR_FIELDS = ['gpsrName', 'gpsrAddress', 'gpsrEmail', 'gpsrContact', 'gpsrWebsite', 'gpsrEu'] as const

export function missingFields(row: ExcelRow) {
  const out: string[] = REQUIRED.filter((k) => !String(row[k] ?? '').trim())
  if (!row.images[0]?.trim()) out.push('images')
  if (!row.gpsrLabels[0]?.trim()) out.push('gpsrLabels')
  return out
}

export const itemKey = (offer: Offer) => offer.url ?? `${offer.market}:${offer.title}`

// ---------------------------------------------------------------------------
// Store: a copy of the server's list, shared by every component.

export type ExcelState = { items: ExcelItem[]; loaded: boolean; error: string | null; file: string }

let state: ExcelState = { items: [], loaded: false, error: null, file: '' }
const listeners = new Set<() => void>()
let started = false

function setState(patch: Partial<ExcelState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, init)
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Errore ${res.status}`)
  return res.json()
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export async function refreshExcel() {
  try {
    const data = await api('/api/excel/items')
    setState({ items: data.items, file: data.file, loaded: true, error: null })
  } catch (e) {
    setState({ loaded: true, error: e instanceof Error ? e.message : String(e) })
  }
}

function subscribe(l: () => void) {
  listeners.add(l)
  if (!started) {
    started = true
    void migrateLocal().then(refreshExcel)
  }
  return () => listeners.delete(l)
}

export const useExcel = () => useSyncExternalStore(subscribe, () => state)
export const useExcelItems = () => useExcel().items

// Lists saved in this browser by the previous version go into the shared file once.
async function migrateLocal() {
  try {
    const old = JSON.parse(localStorage.getItem('eprice-excel') ?? '[]') as (ItemMeta & { row: ExcelRow })[]
    for (const { row, ...meta } of old) await api('/api/excel/items', json('POST', { meta, row }))
    localStorage.removeItem('eprice-excel')
  } catch {
    /* nothing to move */
  }
}

// GPSR producer data, remembered per manufacturer: typed once for "Sony",
// reused for every Sony product added later.
const GPSR_KEY = 'eprice-gpsr'
type Gpsr = Pick<ExcelRow, (typeof GPSR_FIELDS)[number]>

function gpsrMemory(): Record<string, Gpsr> {
  try {
    return JSON.parse(localStorage.getItem(GPSR_KEY) ?? '{}')
  } catch {
    return {}
  }
}

function rememberGpsr(row: ExcelRow) {
  const brand = row.manufacturer.trim().toLowerCase()
  if (!brand || !GPSR_FIELDS.some((f) => row[f].trim())) return
  try {
    const mem = gpsrMemory()
    mem[brand] = Object.fromEntries(GPSR_FIELDS.map((f) => [f, row[f]])) as Gpsr
    localStorage.setItem(GPSR_KEY, JSON.stringify(mem))
  } catch {
    /* ignore */
  }
}

export async function addToExcel(offer: Offer, draft: Draft) {
  const row = { ...draft.row }
  const known = gpsrMemory()[row.manufacturer.trim().toLowerCase()]
  if (known) for (const f of GPSR_FIELDS) if (!row[f]) row[f] = known[f] ?? ''
  const meta: ItemMeta = {
    key: itemKey(offer),
    market: draft.market,
    url: draft.url,
    title: offer.title,
    breadcrumb: draft.breadcrumb,
    categoryPath: draft.category?.path,
    categoryBy: draft.category?.by,
  }
  const item: ExcelItem = await api('/api/excel/items', json('POST', { meta, row }))
  const exists = state.items.some((i) => i.id === item.id)
  setState({ items: exists ? state.items.map((i) => (i.id === item.id ? item : i)) : [...state.items, item] })
}

// Edits show at once; the file is written shortly after the user stops typing.
const pending = new Map<string, { patch: Partial<ExcelRow>; meta: Partial<ItemMeta>; timer: ReturnType<typeof setTimeout> }>()

export function updateItem(id: string, patch: Partial<ExcelRow>, meta: Partial<ItemMeta> = {}) {
  setState({ items: state.items.map((i) => (i.id === id ? { ...i, ...meta, row: { ...i.row, ...patch } } : i)) })
  const p = pending.get(id)
  if (p) clearTimeout(p.timer)
  const next = { patch: { ...p?.patch, ...patch }, meta: { ...p?.meta, ...meta } }
  pending.set(id, { ...next, timer: setTimeout(() => void flush(id), 600) })
}

async function flush(id: string) {
  const p = pending.get(id)
  if (!p) return
  pending.delete(id)
  try {
    const item: ExcelItem = await api(`/api/excel/items/${id}`, json('PATCH', { patch: p.patch, meta: p.meta }))
    if (GPSR_FIELDS.some((f) => f in p.patch)) rememberGpsr(item.row)
    setState({ error: null })
  } catch (e) {
    setState({ error: e instanceof Error ? e.message : String(e) })
  }
}

/** Writes edits still waiting for the pause in typing (before a download). */
export const flushAll = () => Promise.all([...pending.keys()].map(flush))

export async function removeItem(id: string) {
  await api(`/api/excel/items/${id}`, { method: 'DELETE' })
  setState({ items: state.items.filter((i) => i.id !== id) })
}

export async function removeItems(ids: string[]) {
  ids.forEach((id) => {
    clearTimeout(pending.get(id)?.timer)
    pending.delete(id)
  })
  await api('/api/excel/items/delete', json('POST', { ids }))
  const drop = new Set(ids)
  setState({ items: state.items.filter((i) => !drop.has(i.id)) })
}

export async function clearExcel() {
  await api('/api/excel/items', { method: 'DELETE' })
  setState({ items: [] })
}

export async function importExcel(file: File): Promise<{ added: number; skipped: number }> {
  const result = await api('/api/excel/import', { method: 'POST', body: file })
  await refreshExcel()
  return result
}

export const EXCEL_FILE_URL = '/api/excel/file'

// ---------------------------------------------------------------------------
// Drafts and categories

export async function draftFromOffer(offer: Offer): Promise<Draft> {
  return api('/api/excel/draft', json('POST', { offer }))
}

export async function searchCategories(q: string, signal?: AbortSignal): Promise<Category[]> {
  return (await api(`/api/excel/categories?q=${encodeURIComponent(q)}`, { signal })).categories
}
