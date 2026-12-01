// The ePRICE Excel kept on the server: one Template_Products file that every
// product added from the site goes into. The .xlsx is the source of truth for
// the rows (edits made in Excel show up on the site); a small JSON next to it
// remembers where each row came from (market, page, category path).
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import ExcelJS from 'exceljs'
import type { Env } from './providers.ts'
import { buildWorkbook, getCategory, parseRow, type ExcelRow } from './eprice.ts'

export type ItemMeta = {
  /** Product the row belongs to on this site (adding it again replaces the row). */
  key?: string
  market?: string
  url?: string
  title?: string
  breadcrumb?: string[]
  categoryPath?: string
  categoryBy?: 'claude' | 'local' | 'manual'
}

export type StoredItem = ItemMeta & { id: string; row: ExcelRow }

const FIRST_DATA_ROW = 4

// Rows and metadata are matched by EAN + part number + name.
const fingerprint = (r: ExcelRow) => `${r.ean}|${r.mpn}|${r.itemName}`.toLowerCase()

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return ''
  if (typeof v === 'object') {
    if ('text' in v && v.text != null) return typeof v.text === 'string' ? v.text : (v.text as { richText: { text: string }[] }).richText.map((t) => t.text).join('')
    if ('richText' in v) return v.richText.map((t) => t.text).join('')
    if ('result' in v) return v.result == null ? '' : String(v.result)
    if (v instanceof Date) return v.toISOString().slice(0, 10)
  }
  return String(v).trim()
}

/** Reads the product rows (from row 4 on) of a Template_Products workbook. */
export async function readRows(source: string | Buffer): Promise<ExcelRow[]> {
  const wb = new ExcelJS.Workbook()
  if (typeof source === 'string') await wb.xlsx.readFile(source)
  else await wb.xlsx.load(source as unknown as ArrayBuffer)
  const ws = wb.worksheets[0]
  if (!ws) return []
  const rows: ExcelRow[] = []
  for (let r = FIRST_DATA_ROW; r <= ws.rowCount; r++) {
    const c = (n: number) => cellText(ws.getRow(r).getCell(n).value)
    const values = Array.from({ length: 25 }, (_, i) => c(i + 1))
    if (values.slice(1).every((v) => !v)) continue // empty row
    rows.push(
      parseRow({
        ean: values[1],
        mpn: values[2],
        manufacturer: values[3],
        itemName: values[4],
        sku: values[5],
        images: values.slice(6, 10).filter(Boolean),
        description: values[10],
        category: values[11],
        vat: values[12],
        weight: values[13],
        weightUnit: values[14],
        bullets: values[15],
        gpsrName: values[16],
        gpsrAddress: values[17],
        gpsrEmail: values[18],
        gpsrContact: values[19],
        gpsrWebsite: values[20],
        gpsrEu: values[21],
        gpsrLabels: values.slice(22, 25).filter(Boolean),
      }),
    )
  }
  return rows
}

export function createStore(env: Env, root = process.cwd()) {
  const file = resolve(root, env.EPRICE_FILE || 'data/Template_Products.xlsx')
  const metaFile = file.replace(/\.xlsx$/i, '') + '.meta.json'
  let items: StoredItem[] = []
  let loadedMtime = -1
  let queue: Promise<unknown> = Promise.resolve()

  const mtime = () => (existsSync(file) ? statSync(file).mtimeMs : 0)

  // (Re)load when the file changed outside the site, e.g. edited in Excel.
  async function load() {
    const m = mtime()
    if (m === loadedMtime) return
    const rows = m ? await readRows(file) : []
    let meta: (ItemMeta & { fp: string })[] = []
    try {
      meta = JSON.parse(await readFile(metaFile, 'utf8'))
    } catch {
      /* no metadata yet */
    }
    const byFp = new Map(meta.map((x) => [x.fp, x]))
    items = rows.map((row) => {
      const { fp: _fp, ...info } = byFp.get(fingerprint(row)) ?? { fp: '' }
      const cat = row.category ? getCategory(row.category) : null
      return { id: randomUUID(), ...info, categoryPath: info.categoryPath ?? cat?.path, row }
    })
    loadedMtime = m
  }

  async function save() {
    mkdirSync(dirname(file), { recursive: true })
    const tmp = `${file}.tmp`
    await writeFile(tmp, await buildWorkbook(items.map((i) => i.row)))
    try {
      await rename(tmp, file)
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (code === 'EBUSY' || code === 'EPERM') {
        throw new Error('Il file Excel è aperto in un altro programma: chiudilo e riprova.')
      }
      throw err
    }
    const meta = items.map(({ id: _id, row, ...info }) => ({ fp: fingerprint(row), ...info }))
    await writeFile(metaFile, JSON.stringify(meta, null, 1))
    loadedMtime = mtime()
  }

  // One operation at a time, so writes never overlap.
  function run<T>(op: () => Promise<T>): Promise<T> {
    const next = queue.then(async () => {
      await load()
      return op()
    })
    queue = next.catch(() => {})
    return next
  }

  return {
    file,
    list: () => run(async () => items),

    add: (meta: ItemMeta, row: ExcelRow) =>
      run(async () => {
        const existing = meta.key ? items.findIndex((i) => i.key === meta.key) : -1
        const item: StoredItem = { id: existing >= 0 ? items[existing].id : randomUUID(), ...meta, row }
        if (existing >= 0) items[existing] = item
        else items.push(item)
        await save()
        return item
      }),

    update: (id: string, patch: Partial<ExcelRow>, meta: Partial<ItemMeta> = {}) =>
      run(async () => {
        const item = items.find((i) => i.id === id)
        if (!item) return null
        Object.assign(item, meta)
        item.row = parseRow({ ...item.row, ...patch })
        await save()
        return item
      }),

    remove: (id: string) =>
      run(async () => {
        items = items.filter((i) => i.id !== id)
        await save()
      }),

    /** Deletes several rows with a single write of the file. */
    removeMany: (ids: string[]) =>
      run(async () => {
        const drop = new Set(ids)
        const before = items.length
        items = items.filter((i) => !drop.has(i.id))
        await save()
        return before - items.length
      }),

    clear: () =>
      run(async () => {
        items = []
        await save()
      }),

    /** Adds the rows of an uploaded Template_Products file. */
    importFile: (data: Buffer) =>
      run(async () => {
        const rows = await readRows(data)
        const known = new Set(items.map((i) => fingerprint(i.row)))
        const fresh = rows.filter((r) => !known.has(fingerprint(r)))
        for (const row of fresh) {
          const cat = row.category ? getCategory(row.category) : null
          items.push({ id: randomUUID(), market: 'Excel importato', categoryPath: cat?.path, row })
        }
        await save()
        return { added: fresh.length, skipped: rows.length - fresh.length }
      }),

    /** The current file, created empty from the template if there is none yet. */
    download: () =>
      run(async () => {
        if (!existsSync(file)) await save()
        return readFile(file)
      }),
  }
}

export type EpriceStore = ReturnType<typeof createStore>
