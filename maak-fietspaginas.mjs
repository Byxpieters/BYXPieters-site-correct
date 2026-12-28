// Maakt voor elke fiets in STOCK (index.html) een eigen pagina.
//
//   node maak-fietspaginas.mjs
//
// Uitvoeren na elke wijziging in STOCK of in fietsen/specs.json, en het
// resultaat mee committen. Het script schrijft:
//   fietsen/<pagina>/index.html   één pagina per fiets met een veld 'pagina'
//   fietsen/site.css              de stijl van index.html, zodat alles gelijk oogt
//   sitemap.xml                   homepage, reglement en alle fietspagina's
//
// Prijs, maat, kleur, status en foto komen altijd uit STOCK. De specs en de
// tekst staan in fietsen/specs.json. Menu, footer en privacytekst worden uit
// index.html overgenomen. Pagina's van fietsen die niet meer in STOCK staan,
// worden verwijderd; zet een verkochte fiets dus eerst op status 'verkocht'.

import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const MAP = dirname(fileURLToPath(import.meta.url));
const SITE = 'https://www.byxpieters.be/';
const VOORSCHOT = 200;
const TELEFOON = '32499032680';
const TOP = '../../'; // werkt met en zonder schuine streep achter het adres

const lees = (f) => readFileSync(join(MAP, f), 'utf8');
const home = lees('index.html');
const specs = JSON.parse(lees('fietsen/specs.json'));

function stop(tekst) { console.error('FOUT: ' + tekst); process.exit(1); }
function knip(patroon, wat) {
  const m = home.match(patroon);
  if (!m) stop(`${wat} niet gevonden in index.html`);
  return m[1] ?? m[0];
}

const STOCK = vm.runInNewContext('(' + knip(/var STOCK = (\[[\s\S]*?\n\]);/, 'STOCK') + ')', {}, { timeout: 1000 });
const fietsen = STOCK.filter((f) => f.pagina);

const gezien = new Set();
for (const f of fietsen) {
  if (!/^[a-z0-9-]+$/.test(f.pagina)) stop(`pagina '${f.pagina}' mag enkel kleine letters, cijfers en streepjes hebben`);
  if (gezien.has(f.pagina)) stop(`pagina '${f.pagina}' staat twee keer in STOCK`);
  if (!specs[f.pagina]) stop(`geen gegevens voor '${f.pagina}' in fietsen/specs.json`);
  if (!f.foto || !existsSync(join(MAP, f.foto))) stop(`foto van '${f.pagina}' ontbreekt`);
  gezien.add(f.pagina);
}

// ---------- hulpjes ----------
const esc = (t) => String(t ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const zin = (t) => esc(t).replace(/(\d) (mm|kg|g|Nm|Wh|gram|tanden|watt)\b/g, '$1\u00a0$2');
const kop = (t) => esc(t).replace(/(ONE) (\d)/g, '$1\u00a0$2').replace(/(Easy) (Entry)/g, '$1\u00a0$2');
const euro = (n) => '€\u00a0' + Number(n).toLocaleString('nl-BE');
const naam = (f) => [f.merk, f.model].filter(Boolean).join(' ');
const url = (f) => `${SITE}fietsen/${f.pagina}/`;
const vrij = (f) => f.status === 'beschikbaar';

function fotomaat(bestand) {
  const b = readFileSync(join(MAP, bestand));
  for (let i = 2; i < b.length;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) {
      return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return { w: 1000, h: 750 };
}

// stukken uit de homepage, met links die ook van een fietspagina kloppen
const vanHier = (html) => html
  .replace(/href="#/g, `href="${TOP}#`)
  .replace(/src="(?!https?:|data:)/g, `src="${TOP}`)
  .replace(/href="(wedstrijdreglement\.html)"/g, `href="${TOP}$1"`);
const menu = vanHier(knip(/<nav>[\s\S]*?<\/nav>/, 'menu'));
const footer = vanHier(knip(/<footer>[\s\S]*?<\/footer>/, 'footer'));
const privacy = knip(/<!-- Privacy Modal -->\s*([\s\S]*?)\s*<script>/, 'privacytekst');
const stijl = knip(/<style>\n?([\s\S]*?)<\/style>/, 'stijl');
const sleutel = knip(/name="access_key" value="([^"]+)"/, 'sleutel van het formulier');

// ---------- teksten ----------
function titel(f) {
  const basis = `${naam(f)}${f.maat ? ' maat ' + f.maat : ''}`;
  return [' kopen in Zomergem | BYX Pieters', ' kopen | BYX Pieters', ' | BYX Pieters']
    .map((s) => basis + s).find((t) => t.length <= 62) ?? basis;
}

function omschrijving(f, s) {
  const begin = `${naam(f)}${f.maat ? ' in maat ' + f.maat : ''}: ${s.kort}.`;
  const slot = vrij(f)
    ? [' Kom passen of reserveer online.', ' Kom passen of reserveer.', ''].map((t) => ` ${euro(f.prijs)}, nu in de winkel in Zomergem.${t}`)
    : [' Bekijk de specs of laat er een bestellen bij BYX Pieters in Zomergem.', ''];
  const alles = slot.map((t) => (begin + t).replace(/\u00a0/g, ' '));
  return alles.find((t) => t.length <= 160) ?? alles.at(-1);
}

function schema(f, s) {
  const VOORRAAD = { beschikbaar: 'InStock', gereserveerd: 'OutOfStock', verkocht: 'SoldOut' };
  const product = {
    '@type': 'Product',
    '@id': url(f) + '#fiets',
    name: naam(f),
    description: [f.info, ...s.tekst].filter(Boolean).join(' '),
    image: SITE + f.foto,
    brand: { '@type': 'Brand', name: f.merk },
    mpn: s.artikel,
    category: f.type,
    size: f.maat || undefined,
    color: f.kleur || undefined,
    offers: {
      '@type': 'Offer',
      url: url(f),
      priceCurrency: 'EUR',
      price: f.prijs ? String(f.prijs) : undefined,
      availability: 'https://schema.org/' + (VOORRAAD[f.status] ?? 'InStock'),
      itemCondition: 'https://schema.org/' + (f.staat === 'tweedehands' ? 'UsedCondition' : 'NewCondition'),
      seller: { '@type': 'BicycleStore', name: 'BYX Pieters', url: SITE },
    },
  };
  const kruimels = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'BYX Pieters', item: SITE },
      { '@type': 'ListItem', position: 2, name: 'Fietsen in stock', item: SITE + '#stock' },
      { '@type': 'ListItem', position: 3, name: naam(f) },
    ],
  };
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': [product, kruimels] }, null, 1)
    .replace(/</g, '\\u003c');
}

// ---------- onderdelen ----------
function chips(f, s) {
  return [f.type, f.maat && 'Maat ' + f.maat, f.kleur, s && 'Model ' + s.jaar, f.staat === 'tweedehands' && 'Tweedehands']
    .filter(Boolean).map((t) => `<span class="stock-spec">${esc(t)}</span>`).join('');
}

function kaartje(f) {
  return `
      <a class="stock-card" href="${TOP}fietsen/${f.pagina}/">
        <span class="stock-foto"><img src="${TOP}${esc(f.foto)}" alt="" width="1000" height="750" loading="lazy" decoding="async"></span>
        <span class="stock-body">
          <span class="stock-merk">${esc(f.merk)}</span>
          <span class="stock-model">${esc(f.model)}</span>
          <span class="stock-specs">${chips(f)}</span>
          <span class="stock-voet"><span class="stock-prijs">${f.prijs ? euro(f.prijs) : 'Op aanvraag'}</span><span class="fiets-kaartlink">Bekijk</span></span>
        </span>
      </a>`;
}

function tabel(groep, rijen) {
  return `
        <table>
          <caption>${esc(groep)}</caption>
          <tbody>${rijen.map(([k, v]) => `
            <tr><th scope="row">${esc(k)}</th><td>${zin(v)}</td></tr>`).join('')}
          </tbody>
        </table>`;
}

function pagina(f) {
  const s = specs[f.pagina];
  const maat = fotomaat(f.foto);
  const volledig = naam(f) + (f.maat ? ` (maat ${f.maat})` : '');
  const app = `https://wa.me/${TELEFOON}?text=` + encodeURIComponent(
    `Dag Bjarne, ik heb een vraag over de ${volledig}${f.prijs ? ' van ' + euro(f.prijs).replace('\u00a0', ' ') : ''}.`);
  const praktisch = [
    f.maat && ['Maat', f.maat], f.kleur && ['Kleur', f.kleur], ['Modeljaar', s.jaar],
    ...s.praktisch, ['Artikelnummer Cube', s.artikel],
  ].filter(Boolean);
  const anderen = fietsen.filter((x) => x !== f && x.status !== 'verkocht')
    .sort((a, b) => (b.type === f.type) - (a.type === f.type)).slice(0, 3);

  const stand = {
    beschikbaar: 'In de winkel, klaar om mee te nemen',
    gereserveerd: 'Gereserveerd door een klant',
    verkocht: 'Verkocht',
  }[f.status];
  const knop = vrij(f) ? 'Reserveer deze fiets' : 'Laat er een bestellen';
  const keuzes = [
    vrij(f) ? ['Reservatie', 'Ik wil deze fiets reserveren'] : ['Bestelling', 'Ik wil er zo een bestellen'],
    ['Passen', 'Ik wil eerst komen passen'],
    ['Vraag', 'Ik heb een vraag'],
  ];

  return `<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<!-- Gemaakt door maak-fietspaginas.mjs uit STOCK (index.html) en fietsen/specs.json. Niet met de hand aanpassen. -->
<meta name="theme-color" content="#143E1E">
<title>${esc(titel(f))}</title>
<meta name="description" content="${esc(omschrijving(f, s))}">
<link rel="canonical" href="${url(f)}">
<link rel="icon" type="image/png" sizes="512x512" href="${TOP}favicon.png">
<link rel="icon" type="image/png" sizes="192x192" href="${TOP}favicon-192.png">
<link rel="apple-touch-icon" sizes="180x180" href="${TOP}apple-touch-icon.png">

<meta property="og:type" content="product">
<meta property="og:site_name" content="BYX Pieters">
<meta property="og:url" content="${url(f)}">
<meta property="og:title" content="${esc(volledig + (f.prijs ? ' · ' + euro(f.prijs) : ''))}">
<meta property="og:description" content="${esc(f.info)}">
<meta property="og:image" content="${SITE}${esc(f.foto)}">
<meta property="og:image:width" content="${maat.w}">
<meta property="og:image:height" content="${maat.h}">
<meta property="og:image:alt" content="${esc(naam(f))}">
<meta property="og:locale" content="nl_BE">
<meta name="twitter:card" content="summary_large_image">

<script type="application/ld+json">
${schema(f, s)}
</script>

<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=Space+Grotesk:wght@400;500;700&family=JetBrains+Mono:wght@700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${TOP}fietsen/site.css">
<link rel="stylesheet" href="${TOP}fietsen/fiets.css">
</head>
<body>

${menu}

<main class="fiets">
  <p class="fiets-terug"><a href="${TOP}#stock">Alle fietsen in stock</a></p>

  <div class="fiets-top">
    <div class="fiets-beeld${vrij(f) ? '' : ' weg'}">
      <img src="${TOP}${esc(f.foto)}" alt="${esc(naam(f) + (f.kleur ? ' in ' + f.kleur : ''))}" width="${maat.w}" height="${maat.h}" fetchpriority="high">
    </div>

    <div class="fiets-koop">
      <h1><span class="stock-merk">${esc(f.merk)}</span> ${kop(f.model)}</h1>
      <div class="stock-specs">${chips(f, s)}</div>
      <p class="fiets-intro">${zin(f.info)}</p>
      <p class="fiets-prijs">${f.vanprijs ? `<span class="stock-vanprijs">${euro(f.vanprijs)}</span>` : ''}${f.prijs ? euro(f.prijs) : 'Prijs op aanvraag'}</p>
      <p class="fiets-stand ${esc(f.status)}">${stand}</p>
      <div class="fiets-knoppen">
        <a class="btn-primary" href="#reserveer">${knop}</a>
        <a class="btn-secondary" href="${esc(app)}" target="_blank" rel="noopener">Vraag via WhatsApp</a>
      </div>
      <ul class="fiets-zeker">
        <li>Opgebouwd, afgesteld en op maat gezet voor je vertrekt</li>
        <li>Passen kan zonder afspraak, Kleitstraat 25 in Zomergem</li>
      </ul>
    </div>
  </div>

  <dl class="fiets-kern">${s.kern.map(([w, l]) => `
    <div><dt>${zin(l)}</dt><dd>${zin(w)}</dd></div>`).join('')}
  </dl>

  <div class="fiets-info">
    <div class="fiets-tekst">
      <h2>${esc(s.kop)}</h2>${s.tekst.map((t) => `
      <p>${zin(t)}</p>`).join('')}
    </div>
    <div class="fiets-specs">
      <h2>Specificaties</h2>
      <div class="fiets-tabellen">${s.specs.map(([g, r]) => tabel(g, r)).join('')}${tabel('Praktisch', praktisch)}
      </div>
      <p class="fiets-noot">Specificaties volgens Cube, wijzigingen voorbehouden.</p>
    </div>
  </div>
</main>

<section class="contact" id="reserveer">
  <div class="contact-inner">
    <div class="contact-info">
      <h2>${vrij(f) ? 'Zo reserveer je' : 'Zelf zo een?'}</h2>
      ${vrij(f) ? `<ol class="fiets-stappen">
        <li>Je vult het formulier in.</li>
        <li>Ik bevestig en stuur je de betaalgegevens.</li>
        <li>Na het voorschot van <strong>${euro(VOORSCHOT)}</strong> hou ik de fiets voor je opzij. Dat bedrag gaat van de aankoopprijs af.</li>
      </ol>` : `<p class="contact-intro">Deze is ${f.status}, maar bestellen kan altijd. Laat je maat weten, dan kijk ik wat er bij Cube beschikbaar is.</p>`}
    </div>

    <div class="fiets-waar">
      <a href="https://www.google.com/maps/search/?api=1&amp;query=BYX+Pieters+Kleitstraat+25+9930+Lievegem" target="_blank" rel="noopener" class="contact-detail">
        <div class="contact-label">Adres</div>
        <div class="contact-value">Kleitstraat 25, 9930 Lievegem (Zomergem)</div>
      </a>
      <a href="tel:+${TELEFOON}" class="contact-detail">
        <div class="contact-label">Telefoon</div>
        <div class="contact-value">+32 499 03 26 80</div>
      </a>
      <a href="${TOP}#uren" class="contact-detail">
        <div class="contact-label">Openingsuren</div>
        <div class="contact-value">Di tot vr 9u–12u en 13u30–18u, za 9u–16u</div>
      </a>
    </div>

    <div class="contact-form">
      <h3>${kop(naam(f))}${f.maat ? ', maat\u00a0' + esc(f.maat) : ''}</h3>
      <form id="fietsForm" action="https://api.web3forms.com/submit" method="POST">
        <input type="hidden" name="access_key" value="${esc(sleutel)}">
        <input type="hidden" name="subject" value="${esc(keuzes[0][0] + ': ' + volledig)}" data-fiets="${esc(volledig)}">
        <input type="hidden" name="from_name" value="BYX Pieters website">
        <input type="hidden" name="fiets" value="${esc(volledig + (f.prijs ? ', ' + euro(f.prijs) : ''))}">
        <input type="checkbox" name="botcheck" class="fiets-val" tabindex="-1" autocomplete="off" aria-hidden="true">

        <fieldset class="fiets-keuze">
          <legend>Wat wil je doen?</legend>${keuzes.map(([kort, lang], i) => `
          <label><input type="radio" name="keuze" value="${esc(lang)}" data-onderwerp="${esc(kort)}"${i ? '' : ' checked'}><span>${esc(lang)}</span></label>`).join('')}
        </fieldset>
        <div class="form-group">
          <label for="f-naam">Naam</label>
          <input type="text" id="f-naam" name="naam" required autocomplete="name">
        </div>
        <div class="form-group">
          <label for="f-email">E-mail</label>
          <input type="email" id="f-email" name="email" required autocomplete="email">
        </div>
        <div class="form-group">
          <label for="f-telefoon">Telefoon (optioneel)</label>
          <input type="tel" id="f-telefoon" name="telefoon" autocomplete="tel">
        </div>
        <div class="form-group">
          <label for="f-bericht">Bericht (optioneel)</label>
          <textarea id="f-bericht" name="bericht" rows="3"></textarea>
        </div>
        <button type="submit" class="btn-primary">Verstuur aanvraag</button>
        <p class="fiets-formstatus" id="fietsStatus" role="status"></p>
        <p class="fiets-privacy">Ik gebruik je gegevens enkel om je te antwoorden. <a href="#privacy" id="privacyLink">Privacybeleid</a></p>
      </form>
    </div>
  </div>
</section>
${anderen.length ? `
<section class="fiets-meer">
  <h2>Ook in stock</h2>
  <div class="stock-grid">${anderen.map(kaartje).join('')}
  </div>
</section>
` : ''}
${footer}

<div class="fiets-balk" id="fietsBalk">
  <span class="fiets-balk-prijs">${f.prijs ? euro(f.prijs) : 'Op aanvraag'}<small>${f.maat ? 'Maat ' + esc(f.maat) : esc(f.type)}</small></span>
  <a class="btn-primary" href="#reserveer">${vrij(f) ? 'Reserveer' : 'Bestel er een'}</a>
</div>

${privacy}

<script src="${TOP}fietsen/fiets.js" defer></script>
</body>
</html>
`;
}

// ---------- wegschrijven ----------
const vandaag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels' }).format(new Date());
const oudeDatum = new Map([...(existsSync(join(MAP, 'sitemap.xml')) ? lees('sitemap.xml') : '')
  .matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)</g)].map((m) => [m[1], m[2]]));

writeFileSync(join(MAP, 'fietsen/site.css'),
  '/* Overgenomen uit index.html door maak-fietspaginas.mjs. Niet hier aanpassen. */\n' + stijl);

const kaart = [
  { loc: SITE, lastmod: vandaag, freq: 'weekly', prio: '1.0' },
];
for (const f of fietsen) {
  const pad = join(MAP, 'fietsen', f.pagina, 'index.html');
  const html = pagina(f);
  const zelfde = existsSync(pad) && readFileSync(pad, 'utf8') === html;
  if (!zelfde) { mkdirSync(dirname(pad), { recursive: true }); writeFileSync(pad, html); }
  kaart.push({ loc: url(f), lastmod: zelfde ? oudeDatum.get(url(f)) ?? vandaag : vandaag, freq: 'weekly', prio: '0.8' });
  console.log(`${zelfde ? 'ongewijzigd' : 'geschreven '}  fietsen/${f.pagina}/  ${f.maat}  ${f.prijs}  ${f.status}`);
}
const reglement = SITE + 'wedstrijdreglement.html';
kaart.push({ loc: reglement, lastmod: oudeDatum.get(reglement) ?? oudeDatum.get('https://byxpieters.be/wedstrijdreglement.html') ?? vandaag, freq: 'yearly', prio: '0.3' });

for (const d of readdirSync(join(MAP, 'fietsen'), { withFileTypes: true })) {
  if (d.isDirectory() && !gezien.has(d.name)) {
    rmSync(join(MAP, 'fietsen', d.name), { recursive: true });
    console.log(`verwijderd   fietsen/${d.name}/  (staat niet meer in STOCK)`);
  }
}

writeFileSync(join(MAP, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${kaart.map((k) => `  <url>
    <loc>${k.loc}</loc>
    <lastmod>${k.lastmod}</lastmod>
    <changefreq>${k.freq}</changefreq>
    <priority>${k.prio}</priority>
  </url>`).join('\n')}
</urlset>
`);
console.log(`sitemap.xml  ${kaart.length} adressen`);
