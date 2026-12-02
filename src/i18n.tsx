import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { formatPrice } from './api.ts'
import { parseRoute } from './route.ts'

export type Lang = 'it' | 'en'

const it = {
  docTitle: 'Xaphanllu Compare — confronta i prezzi',
  heroKicker: 'Confronto prezzi',
  heroLine1: 'Un prodotto.',
  heroLine2: 'Tutti i market.',
  heroLine3: 'Il prezzo giusto.',
  searchPlaceholder: 'Cerca un prodotto, es. iphone, laptop, cuffie…',
  searchPlaceholderShort: 'Cerca un prodotto…',
  searchLabel: 'Cerca un prodotto',
  offersCount: (n: number) => (n === 1 ? '1 offerta' : `${n} offerte`),
  search: 'Cerca',
  searching: 'Cerco…',
  noExactMatch: (q: string) => `Nessuna offerta corrisponde esattamente a “${q}”.`,
  similarShownHint: 'Ti mostriamo i prodotti simili trovati dai market: controlla che siano quello che cerchi prima di confrontarli.',
  showSimilar: (n: number) => `Mostra anche ${n} prodotti simili`,
  allOffers: 'Tutte le offerte',
  sortLabel: 'Ordina',
  sortPriceAsc: 'Prezzo: dal più basso',
  sortPriceDesc: 'Prezzo: dal più alto',
  sortRelevance: 'Rilevanza',
  showingRange: (from: number, to: number, total: number) => `${from}–${to} di ${total}`,
  pagination: 'Pagine dei risultati',
  prevPage: 'Precedente',
  nextPage: 'Successiva',
  pageN: (n: number) => `Pagina ${n}`,
  privacyLink: 'Privacy policy',
  backHome: '← Torna alla home',
  footer: 'I prezzi arrivano dai marketplace e possono variare. Verifica sempre sul sito del venditore.',
  needsKey: (hint: string) => `Serve ${hint} in .env`,
  openProduct: 'Apri il prodotto',
  bestPrice: 'Miglior prezzo',
  on: 'su',
  compared: (total: number, markets: number) => `confrontate ${total} offerte da ${markets} market`,
  goToOffer: "Vai all'offerta →",
  comparisonByMarket: 'Confronto per market',
  thMarket: 'Market',
  thOffers: 'Offerte',
  thMin: 'Prezzo minimo',
  thAvg: 'Prezzo medio',
  cheapest: 'Più economico',
  bestOfferLink: 'Offerta migliore →',
  clickMarketHint: 'Clicca su un market per vedere solo le sue offerte.',
  all: 'Tutti',
  noMarketsTitle: 'Nessun market attivo:',
  noMarketsText: 'installa Brave (o imposta BRAVE_PATH), oppure aggiungi una chiave gratuita SerpApi o eBay in .env.',
  marketFailed: (name: string, err: string) => `${name} non ha risposto: ${err}`,
  noResults: (q: string) => `Nessun risultato per “${q}”`,
  noResultsHint: 'Prova con un termine più generico.',
  used: 'Usato',
  blocked: 'bloccato dal sito (anti-bot)',
  detailsUnavailable: 'Dettagli non disponibili per questo market',
  // Product page
  backTo: (q: string) => `← Torna ai risultati per “${q}”`,
  noImage: 'Nessuna immagine',
  imageN: (i: number) => `Immagine ${i}`,
  reviews: (n: number) => `${n} recensioni`,
  goTo: (market: string) => `Vai su ${market} →`,
  sameModelTitle: 'Stesso modello su altri market',
  sameModelHint: 'Stesso modello e capacità, anche in colori diversi. Abbinati automaticamente dal titolo.',
  sameModelNone: 'Non abbiamo trovato lo stesso modello sugli altri market per questa ricerca.',
  otherVersions: 'Altre versioni',
  lowestForModel: (n: number) => `Prezzo più basso per questo modello tra ${n} market`,
  cheaperPrefix: 'Lo trovi a',
  cheaperSave: (amount: string) => `(risparmi ${amount})`,
  samePrice: 'stesso prezzo',
  productDetails: 'Dettagli prodotto',
  readingDetails: (market: string) => `Leggo i dettagli dalla pagina di ${market}…`,
  description: 'Descrizione',
  specs: 'Caratteristiche',
  showLess: 'Mostra meno',
  showAllSpecs: (n: number) => `Mostra tutte le ${n} caratteristiche`,
  noMoreDetails: (market: string) => `${market} non espone altri dettagli per questo prodotto.`,
  language: 'Lingua',
  // ePRICE Excel
  excelNav: 'Excel ePRICE',
  excelTitle: 'Excel ePRICE',
  excelIntro:
    'Tutti i prodotti del file Template_Products di ePRICE. Ogni prodotto che aggiungi dal sito e ogni modifica fatta qui viene salvata subito nel file.',
  excelFile: (path: string) => `File: ${path}`,
  excelEmpty: 'Il file non ha ancora prodotti. Apri un prodotto dai risultati e scegli da quale market prendere i dati, oppure importa un Excel ePRICE già compilato.',
  excelDownload: 'Scarica Excel',
  excelImport: 'Importa Excel',
  excelImported: (added: number, skipped: number) =>
    `${added === 1 ? '1 prodotto importato' : `${added} prodotti importati`}${skipped ? `, ${skipped} già presenti` : ''}.`,
  excelFilter: 'Filtra per nome, EAN, marca…',
  excelCount: (shown: number, total: number): string =>
    shown === total ? (total === 1 ? '1 prodotto' : `${total} prodotti`) : `${shown} di ${total} prodotti`,
  excelColProduct: 'Prodotto',
  excelColCategory: 'Categoria',
  excelColWeight: 'Peso',
  excelColSource: 'Fonte',
  excelColStatus: 'Stato',
  excelEdit: 'Modifica',
  excelClose: 'Chiudi',
  excelOk: 'Completo',
  excelToFill: (n: number) => `${n} da completare`,
  excelSaving: 'Salvataggio…',
  excelSelectAll: 'Seleziona tutti i prodotti mostrati',
  excelSelectRow: (name: string) => `Seleziona ${name}`,
  excelSelected: (n: number): string => (n === 1 ? '1 prodotto selezionato' : `${n} prodotti selezionati`),
  excelDeleteSelected: 'Elimina selezionati',
  excelDeleteConfirm: (n: number): string =>
    n === 1 ? 'Eliminare il prodotto selezionato dal file Excel?' : `Eliminare i ${n} prodotti selezionati dal file Excel?`,
  excelDeselect: 'Annulla selezione',
  excelDeleted: (n: number): string => (n === 1 ? '1 prodotto eliminato.' : `${n} prodotti eliminati.`),
  excelDownloading: 'Preparo il file…',
  excelClear: 'Svuota elenco',
  excelClearConfirm: 'Togliere tutti i prodotti dall’elenco Excel?',
  excelRemove: 'Rimuovi',
  excelSection: 'Aggiungi all’Excel ePRICE',
  excelSourceHint: 'Scegli da quale market prendere tutti i dati (EAN, immagini, descrizione, caratteristiche) per la riga dell’Excel.',
  excelAdd: 'Aggiungi all’Excel',
  excelAdding: (m: string) => `Leggo i dati da ${m}…`,
  excelAdded: 'Aggiunto all’Excel',
  excelReplace: 'Sostituisci con questo market',
  excelOpen: (n: number) => `Apri Excel (${n}) →`,
  excelInList: 'già nell’Excel',
  excelMissing: (n: number) => (n === 1 ? '1 campo obbligatorio da completare' : `${n} campi obbligatori da completare`),
  excelComplete: 'Tutti i campi obbligatori compilati',
  excelFrom: (m: string) => `Dati da ${m}`,
  excelCategory: 'Categoria ePRICE',
  excelCategorySearch: 'Cerca categoria (es. controller, frigorifero, 21607)…',
  excelCategoryBy: (by: string): string => (by === 'claude' ? 'suggerita da Claude' : by === 'manual' ? 'scelta da te' : 'suggerita automaticamente'),
  excelShopCategory: (path: string) => `Categoria sul market: ${path}`,
  excelImages: 'Immagini (URL)',
  excelGpsr: 'Produttore (GPSR)',
  excelGpsrHint: 'Dati del produttore richiesti da ePRICE. Li ricordo per marca: per il prossimo prodotto dello stesso produttore si compilano da soli.',
  excelBack: '← Torna ai risultati',
  excelRequired: 'obbligatorio',
  manualAdd: '+ Aggiungi offerta a mano',
  manualTitle: 'Aggiungi un’offerta a mano',
  manualIntro:
    'Per i market che non si possono leggere in automatico (eBay, ManoMano, Temu…): apri il prodotto nel tuo browser e copia qui i dati. L’offerta comparirà in questa ricerca e in quelle che corrispondono al nome.',
  manualMarket: 'Market',
  manualPrice: 'Prezzo (€)',
  manualProduct: 'Nome del prodotto',
  manualUrl: 'Link al prodotto',
  manualImage: 'Link all’immagine',
  manualImageHint: 'Immagine: sul sito del market, clic destro sulla foto → “Copia indirizzo immagine”.',
  manualCondition: 'Condizione',
  manualNew: 'Nuovo',
  manualUsed: 'Usato',
  manualRefurbished: 'Ricondizionato',
  manualCancel: 'Annulla',
  manualSave: 'Salva offerta',
  manualTag: 'a mano',
  manualNote: (date: string) => `Offerta inserita a mano il ${date}: il prezzo non si aggiorna da solo, controllalo sul sito del market.`,
  manualDelete: 'Elimina offerta',
  manualDeleteConfirm: 'Eliminare questa offerta inserita a mano?',
}

type Dict = typeof it

const en: Dict = {
  docTitle: 'Xaphanllu Compare — compare prices',
  heroKicker: 'Price comparison',
  heroLine1: 'One product.',
  heroLine2: 'Every marketplace.',
  heroLine3: 'The right price.',
  searchPlaceholder: 'Search a product, e.g. iphone, laptop, headphones…',
  searchPlaceholderShort: 'Search a product…',
  searchLabel: 'Search a product',
  offersCount: (n) => (n === 1 ? '1 offer' : `${n} offers`),
  search: 'Search',
  searching: 'Searching…',
  noExactMatch: (q) => `No offer exactly matches “${q}”.`,
  similarShownHint: 'Here are similar products the marketplaces found: check they are what you want before comparing.',
  showSimilar: (n) => `Also show ${n} similar products`,
  allOffers: 'All offers',
  sortLabel: 'Sort',
  sortPriceAsc: 'Price: low to high',
  sortPriceDesc: 'Price: high to low',
  sortRelevance: 'Relevance',
  showingRange: (from, to, total) => `${from}–${to} of ${total}`,
  pagination: 'Result pages',
  prevPage: 'Previous',
  nextPage: 'Next',
  pageN: (n) => `Page ${n}`,
  privacyLink: 'Privacy policy',
  backHome: '← Back to home',
  footer: 'Prices come from the marketplaces and may change. Always check on the seller’s site.',
  needsKey: (hint) => `Needs ${hint} in .env`,
  openProduct: 'Open product',
  bestPrice: 'Best price',
  on: 'on',
  compared: (total, markets) => `${total} offers compared across ${markets} marketplaces`,
  goToOffer: 'Go to offer →',
  comparisonByMarket: 'Comparison by marketplace',
  thMarket: 'Marketplace',
  thOffers: 'Offers',
  thMin: 'Lowest price',
  thAvg: 'Average price',
  cheapest: 'Cheapest',
  bestOfferLink: 'Best offer →',
  clickMarketHint: 'Click a marketplace to see only its offers.',
  all: 'All',
  noMarketsTitle: 'No marketplace active:',
  noMarketsText: 'install Brave (or set BRAVE_PATH), or add a free SerpApi or eBay key in .env.',
  marketFailed: (name, err) => `${name} didn’t respond: ${err}`,
  noResults: (q) => `No results for “${q}”`,
  noResultsHint: 'Try a broader term.',
  used: 'Used',
  blocked: 'blocked by the site (anti-bot)',
  detailsUnavailable: 'Details aren’t available for this marketplace',
  backTo: (q) => `← Back to results for “${q}”`,
  noImage: 'No image',
  imageN: (i) => `Image ${i}`,
  reviews: (n) => `${n} reviews`,
  goTo: (market) => `Go to ${market} →`,
  sameModelTitle: 'Same model on other marketplaces',
  sameModelHint: 'Same model and capacity, including other colours. Matched automatically from the title.',
  sameModelNone: 'We didn’t find the same model on other marketplaces for this search.',
  otherVersions: 'Other versions',
  lowestForModel: (n) => `Lowest price for this model across ${n} marketplaces`,
  cheaperPrefix: 'You can get it for',
  cheaperSave: (amount) => `(save ${amount})`,
  samePrice: 'same price',
  productDetails: 'Product details',
  readingDetails: (market) => `Reading details from ${market}…`,
  description: 'Description',
  specs: 'Specifications',
  showLess: 'Show less',
  showAllSpecs: (n) => `Show all ${n} specifications`,
  noMoreDetails: (market) => `${market} doesn’t provide more details for this product.`,
  language: 'Language',
  excelNav: 'ePRICE Excel',
  excelTitle: 'ePRICE Excel',
  excelIntro:
    'All the products in the ePRICE Template_Products file. Every product you add from the site and every change made here is saved to the file straight away.',
  excelFile: (path) => `File: ${path}`,
  excelEmpty: 'The file has no products yet. Open a product from the results and choose which marketplace to take the data from, or import an ePRICE Excel you already filled in.',
  excelDownload: 'Download Excel',
  excelImport: 'Import Excel',
  excelImported: (added, skipped) =>
    `${added === 1 ? '1 product imported' : `${added} products imported`}${skipped ? `, ${skipped} already there` : ''}.`,
  excelFilter: 'Filter by name, EAN, brand…',
  excelCount: (shown, total) =>
    shown === total ? (total === 1 ? '1 product' : `${total} products`) : `${shown} of ${total} products`,
  excelColProduct: 'Product',
  excelColCategory: 'Category',
  excelColWeight: 'Weight',
  excelColSource: 'Source',
  excelColStatus: 'Status',
  excelEdit: 'Edit',
  excelClose: 'Close',
  excelOk: 'Complete',
  excelToFill: (n) => `${n} to fill in`,
  excelSaving: 'Saving…',
  excelSelectAll: 'Select all products shown',
  excelSelectRow: (name) => `Select ${name}`,
  excelSelected: (n) => (n === 1 ? '1 product selected' : `${n} products selected`),
  excelDeleteSelected: 'Delete selected',
  excelDeleteConfirm: (n) =>
    n === 1 ? 'Delete the selected product from the Excel file?' : `Delete the ${n} selected products from the Excel file?`,
  excelDeselect: 'Clear selection',
  excelDeleted: (n) => (n === 1 ? '1 product deleted.' : `${n} products deleted.`),
  excelDownloading: 'Preparing the file…',
  excelClear: 'Empty list',
  excelClearConfirm: 'Remove all products from the Excel list?',
  excelRemove: 'Remove',
  excelSection: 'Add to the ePRICE Excel',
  excelSourceHint: 'Choose which marketplace to take all the data from (EAN, images, description, specifications) for the Excel row.',
  excelAdd: 'Add to Excel',
  excelAdding: (m) => `Reading data from ${m}…`,
  excelAdded: 'Added to Excel',
  excelReplace: 'Replace with this marketplace',
  excelOpen: (n) => `Open Excel (${n}) →`,
  excelInList: 'already in Excel',
  excelMissing: (n) => (n === 1 ? '1 required field to fill in' : `${n} required fields to fill in`),
  excelComplete: 'All required fields filled in',
  excelFrom: (m) => `Data from ${m}`,
  excelCategory: 'ePRICE category',
  excelCategorySearch: 'Search a category (e.g. controller, fridge, 21607)…',
  excelCategoryBy: (by) => (by === 'claude' ? 'suggested by Claude' : by === 'manual' ? 'chosen by you' : 'suggested automatically'),
  excelShopCategory: (path) => `Category on the marketplace: ${path}`,
  excelImages: 'Images (URL)',
  excelGpsr: 'Producer (GPSR)',
  excelGpsrHint: 'Producer details required by ePRICE. They are remembered per brand: the next product from the same producer is filled in automatically.',
  excelBack: '← Back to results',
  excelRequired: 'required',
  manualAdd: '+ Add an offer by hand',
  manualTitle: 'Add an offer by hand',
  manualIntro:
    'For marketplaces that cannot be read automatically (eBay, ManoMano, Temu…): open the product in your browser and copy its details here. The offer will show up in this search and in searches matching its name.',
  manualMarket: 'Marketplace',
  manualPrice: 'Price (€)',
  manualProduct: 'Product name',
  manualUrl: 'Product link',
  manualImage: 'Image link',
  manualImageHint: 'Image: on the marketplace, right-click the photo → “Copy image address”.',
  manualCondition: 'Condition',
  manualNew: 'New',
  manualUsed: 'Used',
  manualRefurbished: 'Refurbished',
  manualCancel: 'Cancel',
  manualSave: 'Save offer',
  manualTag: 'by hand',
  manualNote: (date) => `Offer added by hand on ${date}: the price does not update by itself, check it on the marketplace.`,
  manualDelete: 'Delete offer',
  manualDeleteConfirm: 'Delete this offer added by hand?',
}

const DICTS: Record<Lang, Dict> = { it, en }
const LOCALES: Record<Lang, string> = { it: 'it-IT', en: 'en-GB' }
const STORAGE_KEY = 'lang'

function initialLang(): Lang {
  // The language in the URL (/it/..., /en/...) wins, so shared links open as sent.
  const fromUrl = parseRoute().lang
  if (fromUrl) return fromUrl
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'it' || saved === 'en') return saved
  } catch {
    /* storage unavailable: fall back to the browser language */
  }
  return navigator.language?.toLowerCase().startsWith('it') ? 'it' : 'en'
}

type I18n = {
  lang: Lang
  setLang: (l: Lang) => void
  t: Dict
  price: (value: number, currency: string) => string
  /** Translates the few messages that come from the server or marketplaces. */
  msg: (text: string) => string
}

const I18nContext = createContext<I18n | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang)

  useEffect(() => {
    document.documentElement.lang = lang
    document.title = DICTS[lang].docTitle
  }, [lang])

  const value = useMemo<I18n>(() => {
    const t = DICTS[lang]
    return {
      lang,
      t,
      setLang: (l) => {
        setLangState(l)
        try {
          localStorage.setItem(STORAGE_KEY, l)
        } catch {
          /* not persisted, still switches for this visit */
        }
      },
      price: (v, c) => formatPrice(v, c, LOCALES[lang]),
      msg: (text) => {
        if (/^bloccato dal sito/i.test(text)) return t.blocked
        if (/^Dettagli non disponibili|^Market non supportato/i.test(text)) return t.detailsUnavailable
        if (text === 'Usato') return t.used
        if (text === 'Nuovo') return t.manualNew
        if (text === 'Ricondizionato') return t.manualRefurbished
        return text
      },
    }
  }, [lang])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider')
  return ctx
}

export function LanguageSwitcher() {
  const { lang, setLang, t } = useI18n()
  const options: { code: Lang; label: string; flag: ReactNode }[] = [
    { code: 'it', label: 'IT', flag: <FlagIT /> },
    { code: 'en', label: 'EN', flag: <FlagUK /> },
  ]
  return (
    <div role="group" aria-label={t.language} className="flex items-center gap-1 rounded-full border border-line p-1">
      {options.map((o) => (
        <button
          key={o.code}
          onClick={() => setLang(o.code)}
          aria-pressed={lang === o.code}
          title={o.code === 'it' ? 'Italiano' : 'English'}
          aria-label={o.code === 'it' ? 'Italiano' : 'English'}
          className={`flex min-h-8 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold transition ${
            lang === o.code ? 'bg-ink text-white' : 'text-muted hover:text-ink'
          }`}
        >
          <span className="block h-3.5 w-5 overflow-hidden rounded-[3px] ring-1 ring-black/10">{o.flag}</span>
          <span className="hidden min-[400px]:inline">{o.label}</span>
        </button>
      ))}
    </div>
  )
}

function FlagIT() {
  return (
    <svg viewBox="0 0 3 2" className="h-full w-full" aria-hidden="true">
      <rect width="1" height="2" fill="#009246" />
      <rect x="1" width="1" height="2" fill="#fff" />
      <rect x="2" width="1" height="2" fill="#ce2b37" />
    </svg>
  )
}

function FlagUK() {
  return (
    <svg viewBox="0 0 60 30" preserveAspectRatio="none" className="h-full w-full" aria-hidden="true">
      <clipPath id="uk-flag-t">
        <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
      </clipPath>
      <rect width="60" height="30" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
      <path d="M0,0 L60,30 M60,0 L0,30" clipPath="url(#uk-flag-t)" stroke="#C8102E" strokeWidth="4" />
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
    </svg>
  )
}
