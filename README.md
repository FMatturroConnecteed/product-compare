# Comparo

Cerca un prodotto e confronta prezzi e offerte tra più marketplace.

## Avvio

```bash
npm install
npm run dev          # sviluppo, http://localhost:5173
npm run build && npm start   # produzione, http://localhost:3000
```

## Marketplace

| Market | Chiave | Note |
| --- | --- | --- |
| Google Shopping (SerpApi) | `SERPAPI_KEY` | Piano gratuito. Restituisce offerte di molti negozi (Amazon, MediaWorld, Unieuro…): ognuno diventa un market a sé nel confronto. |
| eBay (Browse API) | `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET` | Account sviluppatore gratuito su developer.ebay.com. Market predefinito `EBAY_IT`. |
| Amazon.it, MediaWorld, Unieuro, Comet, Yeppon, Expert, IBS, BricoBravo, Subito.it | nessuna, serve Brave installato | Il server apre le pagine di ricerca reali in un Brave invisibile (profilo temporaneo, non il tuo) e legge le schede prodotto. Risultati in cache 10 minuti. Se un sito risponde con CAPTCHA o blocco anti-bot, il market risulta "bloccato" (succede con eBay.it, ePRICE, Euronics, BPM Power, Leroy Merlin e ManoMano, esclusi; Temu chiede il login, escluso). Può smettere di funzionare quando i siti cambiano la loro pagina: i selettori sono in `server/scraper.ts`. |

### Offerte inserite a mano

eBay.it, ManoMano e Temu non si possono leggere in automatico: eBay e ManoMano bloccano il browser automatico (anti-bot), Temu chiede il login. Il sito non prova ad aggirare questi blocchi. Per confrontarli, apri il prodotto nel tuo browser e usa **+ Aggiungi offerta a mano** nei risultati: market, nome, prezzo e, se vuoi, link, immagine, EAN e condizione. L'offerta compare nella ricerca in cui l'hai aggiunta e in quelle i cui termini sono tutti nel nome, con l'etichetta "a mano" e la data di inserimento (il prezzo non si aggiorna da solo). Si elimina dalla sua pagina prodotto. Può anche andare nell'Excel ePRICE: l'EAN inserito viene usato, il resto si completa a mano. Le offerte stanno in `data/manual-offers.json` (percorso cambiabile con `MANUAL_OFFERS_FILE`). Per eBay c'è anche la via automatica e autorizzata: le chiavi gratuite della Browse API (`EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET`).

Copia `.env.example` in `.env` e compila le chiavi che vuoi usare (`.env` è escluso da git). Tieni tutte le chiavi in un solo file: se esiste anche `.env.local`, i suoi valori, anche vuoti, sostituiscono quelli di `.env`. Senza chiavi il sito usa solo i market letti con Brave.
Le chiamate ai marketplace passano dal server (`server/`), quindi le chiavi non arrivano mai al browser.

## Excel ePRICE

Dalla pagina di un prodotto, nel riquadro **Aggiungi all’Excel ePRICE**, scegli da quale market prendere i dati: il server apre quella pagina e compila una riga del tracciato `Template_Products` di ePRICE (EAN, codice produttore, marca, nome, SKU, fino a 4 immagini, descrizione, categoria, IVA 22, peso, bullet point in HTML). Tutti i prodotti stanno in un unico file sul server, `data/Template_Products.xlsx` (percorso cambiabile con `EPRICE_FILE`): la pagina **Excel ePRICE** (`/it/excel`) mostra il contenuto del file come tabella, con filtro, campi obbligatori mancanti evidenziati e modifica riga per riga. Ogni aggiunta o modifica viene scritta subito nel file; **Scarica Excel** scarica quel file e **Importa Excel** aggiunge le righe di un Template_Products già compilato (le righe già presenti vengono saltate). Se modifichi il file a mano in Excel, il sito lo rilegge; se è aperto in Excel il salvataggio dal sito non riesce finché non lo chiudi.

- **Categoria** (`recommended_browse_nodes`): codice ID_CAT3 dal file *Commercial Category_ENG* (in `server/data/eprice-categories.json`). Con `ANTHROPIC_API_KEY` nel `.env` la sceglie Claude (`claude-opus-5-5`) leggendo nome e categoria del market; senza chiave viene suggerita per parole chiave. In entrambi i casi si cambia con la ricerca nel campo Categoria.
- **Produttore (GPSR)**: le pagine dei market non lo riportano, va inserito a mano. Viene ricordato per marca, quindi si scrive una volta sola per produttore.
- Accanto al file, `Template_Products.meta.json` ricorda da quale market e pagina viene ogni riga. La cartella `data/` è esclusa da git. Il modello vuoto è `server/data/eprice-template.xlsx` (le prime 3 righe del tracciato ePRICE, i dati partono dalla riga 4).

## Struttura

- `server/providers.ts` — un provider per marketplace, tutti normalizzati in `Offer`. Per aggiungerne uno, aggiungilo all'array `providers`.
- `server/handler.ts` — rotte `/api/search?q=` e `/api/markets`, montate su Vite in sviluppo e su `server/index.ts` in produzione.
- `src/App.tsx` — ricerca, miglior prezzo, tabella di confronto per market, griglia offerte con filtri e ordinamento.
