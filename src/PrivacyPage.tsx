import type { ReactNode } from 'react'
import { useI18n } from './i18n.tsx'

// ---------------------------------------------------------------------------
// FILL IN BEFORE PUBLISHING. Values still in [square brackets] are shown
// highlighted on the page so they cannot go live unnoticed.
// Have the final text reviewed by a privacy professional.
const PRIVACY_INFO = {
  controllerName: '[Nome e cognome o ragione sociale del titolare]',
  controllerAddress: '[Indirizzo completo]',
  controllerVat: '[Partita IVA / codice fiscale, se presente]',
  contactEmail: '[email per richieste privacy]',
  hostingProvider: '[Fornitore di hosting e paese dei server]',
  lastUpdated: { it: '1 dicembre 2026', en: '1 December 2026' },
}
// ---------------------------------------------------------------------------

/** Shows a value; if it is still a [placeholder], highlights it. */
function Fill({ children }: { children: string }) {
  const placeholder = /^\[.*\]$/.test(children)
  return placeholder ? <mark className="rounded bg-violet-soft px-1 font-bold text-violet">{children}</mark> : <>{children}</>
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-3 text-xl font-black tracking-tight">{title}</h2>
      <div className="space-y-3 leading-relaxed text-ink/80">{children}</div>
    </section>
  )
}

const List = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-2 pl-5">{children}</ul>

export default function PrivacyPage({ onBack }: { onBack: () => void }) {
  const { lang, t } = useI18n()
  const p = PRIVACY_INFO
  const email = <Fill>{p.contactEmail}</Fill>

  return (
    <article className="mx-auto max-w-3xl px-4 pt-6 pb-20 sm:px-6">
      <button onClick={onBack} className="mb-6 text-sm font-bold text-muted transition hover:text-ink">
        {t.backHome}
      </button>
      <h1 className="text-4xl font-black tracking-tight sm:text-5xl">Privacy policy</h1>
      <p className="mt-3 text-sm text-muted">
        {lang === 'it' ? 'Ultimo aggiornamento: ' : 'Last updated: '}
        {p.lastUpdated[lang]}
      </p>

      {lang === 'it' ? (
        <>
          <p className="mt-8 leading-relaxed text-ink/80">
            Questa informativa spiega quali dati tratta Xaphanllu Compare quando cerchi un prodotto e confronti i prezzi, perché li
            trattiamo e quali sono i tuoi diritti, ai sensi del Regolamento (UE) 2016/679 (GDPR) e del D.lgs. 196/2003.
          </p>

          <Section title="1. Titolare del trattamento">
            <p>
              <Fill>{p.controllerName}</Fill>, <Fill>{p.controllerAddress}</Fill>, <Fill>{p.controllerVat}</Fill>.
            </p>
            <p>Per qualsiasi richiesta sulla privacy scrivi a {email}.</p>
          </Section>

          <Section title="2. In breve">
            <List>
              <li>Non serve registrarsi: non chiediamo nome, email o altri dati personali.</li>
              <li>Non usiamo cookie di profilazione né strumenti di statistica o pubblicità.</li>
              <li>I termini che cerchi servono solo a eseguire la ricerca e non vengono collegati alla tua identità.</li>
            </List>
          </Section>

          <Section title="3. Quali dati trattiamo">
            <p>
              <strong>Termini di ricerca e prodotti consultati.</strong> Quando cerchi un prodotto o ne apri la scheda, il termine cercato e
              l'indirizzo della pagina prodotto vengono inviati al nostro server, che li usa per interrogare i marketplace. I risultati sono
              tenuti in memoria per velocizzare le ricerche ripetute: fino a 10 minuti per le ricerche e fino a 30 minuti per le schede
              prodotto, poi vengono cancellati. Non li salviamo in un archivio e non li associamo a te.
            </p>
            <p>
              <strong>Dati tecnici di navigazione.</strong> Come per qualsiasi sito, il tuo indirizzo IP e le informazioni sul browser
              raggiungono il server che ospita il sito (<Fill>{p.hostingProvider}</Fill>), che può registrarli nei propri log tecnici per
              motivi di sicurezza e funzionamento.
            </p>
            <p>
              <strong>Preferenza della lingua.</strong> La lingua scelta (italiano o inglese) viene salvata solo nel tuo browser
              (localStorage) e non ci viene inviata. Puoi cancellarla svuotando i dati del sito dal browser.
            </p>
          </Section>

          <Section title="4. Perché li trattiamo e su quale base">
            <p>
              Trattiamo questi dati solo per mostrarti i risultati e i prezzi che hai chiesto e per mantenere il sito sicuro e funzionante.
              La base giuridica è il nostro legittimo interesse a fornire il servizio che utilizzi e a proteggerlo (art. 6, par. 1, lett. f
              GDPR).
            </p>
          </Section>

          <Section title="5. Con chi vengono condivisi">
            <List>
              <li>
                <strong>Marketplace consultati</strong> (Amazon.it, MediaWorld, Unieuro, Comet, Yeppon, Expert, IBS, BricoBravo, Subito.it): il nostro server visita le loro pagine
                di ricerca e di prodotto con il termine che hai cercato. Ricevono il termine cercato, ma la richiesta parte dal nostro server,
                non dal tuo dispositivo.
              </li>
              <li>
                <strong>Fornitori di dati sui prezzi</strong> (SerpApi per Google Shopping, eBay), solo se attivati: ricevono dal nostro
                server il termine cercato.
              </li>
              <li>
                <strong>Immagini dei prodotti</strong>: sono caricate dal tuo browser direttamente dai server dei marketplace, che quindi
                ricevono il tuo indirizzo IP e i dati del browser.
              </li>
              <li>
                <strong>Font</strong>: il carattere Satoshi è caricato da Fontshare (api.fontshare.com), che riceve il tuo indirizzo IP.
              </li>
              <li>
                <strong>Hosting</strong>: <Fill>{p.hostingProvider}</Fill>.
              </li>
            </List>
            <p>
              Quando clicchi un link verso un marketplace lasci il nostro sito: da quel momento si applica l'informativa privacy di quel
              marketplace.
            </p>
            <p>Non vendiamo né cediamo i dati a terzi per finalità di marketing.</p>
          </Section>

          <Section title="6. Trasferimenti fuori dall'Unione europea">
            <p>
              Alcuni dei fornitori indicati possono trattare dati fuori dallo Spazio economico europeo (ad esempio negli Stati Uniti). In
              questi casi il trasferimento avviene sulla base delle garanzie previste dal GDPR, come le decisioni di adeguatezza della
              Commissione europea o le clausole contrattuali standard.
            </p>
          </Section>

          <Section title="7. Cookie e tecnologie simili">
            <p>
              Il sito non imposta cookie. Usa solo il localStorage del browser per ricordare la lingua scelta, che è strettamente necessario
              e non richiede consenso. I siti dei marketplace che visiti cliccando un link possono usare i propri cookie.
            </p>
          </Section>

          <Section title="8. I tuoi diritti">
            <p>
              Puoi chiedere in qualsiasi momento di accedere ai tuoi dati, rettificarli, cancellarli, limitarne il trattamento, opporti al
              trattamento o riceverli in un formato portabile (artt. 15–22 GDPR), scrivendo a {email}.
            </p>
            <p>
              Se ritieni che il trattamento non sia conforme, puoi presentare reclamo al Garante per la protezione dei dati personali
              (www.garanteprivacy.it).
            </p>
          </Section>

          <Section title="9. Modifiche a questa informativa">
            <p>
              Potremo aggiornare questa informativa se il sito cambia. La data dell'ultimo aggiornamento è indicata in cima alla pagina.
            </p>
          </Section>
        </>
      ) : (
        <>
          <p className="mt-8 leading-relaxed text-ink/80">
            This policy explains what data Xaphanllu Compare processes when you search for a product and compare prices, why we process
            it and what your rights are, under the EU General Data Protection Regulation 2016/679 (GDPR) and Italian Legislative Decree
            196/2003.
          </p>

          <Section title="1. Data controller">
            <p>
              <Fill>{p.controllerName}</Fill>, <Fill>{p.controllerAddress}</Fill>, <Fill>{p.controllerVat}</Fill>.
            </p>
            <p>For any privacy request, write to {email}.</p>
          </Section>

          <Section title="2. In short">
            <List>
              <li>No sign-up is needed: we don’t ask for your name, email or other personal data.</li>
              <li>We don’t use profiling cookies, analytics or advertising tools.</li>
              <li>The terms you search for are only used to run the search and are not linked to your identity.</li>
            </List>
          </Section>

          <Section title="3. What data we process">
            <p>
              <strong>Search terms and products viewed.</strong> When you search for a product or open its page, the search term and the
              product page address are sent to our server, which uses them to query the marketplaces. Results are kept in memory to speed
              up repeated searches: up to 10 minutes for searches and up to 30 minutes for product pages, then they are deleted. We don’t
              store them in a database or link them to you.
            </p>
            <p>
              <strong>Technical browsing data.</strong> As with any website, your IP address and browser information reach the server that
              hosts the site (<Fill>{p.hostingProvider}</Fill>), which may record them in its technical logs for security and operation.
            </p>
            <p>
              <strong>Language preference.</strong> The language you choose (Italian or English) is saved only in your browser
              (localStorage) and is not sent to us. You can delete it by clearing the site data in your browser.
            </p>
          </Section>

          <Section title="4. Why we process it and on what basis">
            <p>
              We process this data only to show you the results and prices you asked for and to keep the site secure and working. The legal
              basis is our legitimate interest in providing the service you use and protecting it (Article 6(1)(f) GDPR).
            </p>
          </Section>

          <Section title="5. Who it is shared with">
            <List>
              <li>
                <strong>Marketplaces queried</strong> (Amazon.it, MediaWorld, Unieuro, Comet, Yeppon, Expert, IBS, BricoBravo, Subito.it): our server visits their search and
                product pages with the term you searched for. They receive the search term, but the request comes from our server, not from
                your device.
              </li>
              <li>
                <strong>Price data providers</strong> (SerpApi for Google Shopping, eBay), only if enabled: they receive the search term
                from our server.
              </li>
              <li>
                <strong>Product images</strong> are loaded by your browser directly from the marketplaces’ servers, which therefore receive
                your IP address and browser data.
              </li>
              <li>
                <strong>Font</strong>: the Satoshi typeface is loaded from Fontshare (api.fontshare.com), which receives your IP address.
              </li>
              <li>
                <strong>Hosting</strong>: <Fill>{p.hostingProvider}</Fill>.
              </li>
            </List>
            <p>
              When you click a link to a marketplace you leave our site: from then on that marketplace’s privacy policy applies.
            </p>
            <p>We don’t sell or pass on data to third parties for marketing.</p>
          </Section>

          <Section title="6. Transfers outside the European Union">
            <p>
              Some of the providers listed may process data outside the European Economic Area (for example in the United States). In
              those cases the transfer relies on the safeguards provided by the GDPR, such as European Commission adequacy decisions or
              standard contractual clauses.
            </p>
          </Section>

          <Section title="7. Cookies and similar technologies">
            <p>
              The site doesn’t set cookies. It only uses the browser’s localStorage to remember your language, which is strictly necessary
              and doesn’t require consent. Marketplace sites you visit through a link may use their own cookies.
            </p>
          </Section>

          <Section title="8. Your rights">
            <p>
              You can ask at any time to access, correct or delete your data, restrict or object to its processing, or receive it in a
              portable format (Articles 15–22 GDPR), by writing to {email}.
            </p>
            <p>
              If you believe the processing is not compliant, you can lodge a complaint with the Italian Data Protection Authority (Garante
              per la protezione dei dati personali, www.garanteprivacy.it) or the authority in your country.
            </p>
          </Section>

          <Section title="9. Changes to this policy">
            <p>We may update this policy if the site changes. The date of the last update is shown at the top of the page.</p>
          </Section>
        </>
      )}
    </article>
  )
}
