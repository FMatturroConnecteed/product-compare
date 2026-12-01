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
| Amazon.it, MediaWorld, Unieuro, Subito.it | nessuna, serve Brave installato | Il server apre le pagine di ricerca reali in un Brave invisibile (profilo temporaneo, non il tuo) e legge le schede prodotto. Risultati in cache 10 minuti. Se un sito risponde con CAPTCHA o blocco anti-bot, il market risulta "bloccato" (succede con eBay.it ed ePRICE, esclusi). Può smettere di funzionare quando i siti cambiano la loro pagina: i selettori sono in `server/scraper.ts`. |
| DummyJSON | nessuna | Dati demo. |
| Fake Store | nessuna | Dati demo. |

Copia `.env.example` in `.env` e compila le chiavi che vuoi usare (`.env` è escluso da git). Tieni tutte le chiavi in un solo file: se esiste anche `.env.local`, i suoi valori, anche vuoti, sostituiscono quelli di `.env`. Senza chiavi il sito usa Brave e i market demo.
Le chiamate ai marketplace passano dal server (`server/`), quindi le chiavi non arrivano mai al browser.

## Struttura

- `server/providers.ts` — un provider per marketplace, tutti normalizzati in `Offer`. Per aggiungerne uno, aggiungilo all'array `providers`.
- `server/handler.ts` — rotte `/api/search?q=` e `/api/markets`, montate su Vite in sviluppo e su `server/index.ts` in produzione.
- `src/App.tsx` — ricerca, miglior prezzo, tabella di confronto per market, griglia offerte con filtri e ordinamento.
