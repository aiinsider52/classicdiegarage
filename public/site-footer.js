const PHONE = "071 278 60 60";
const PHONE_HREF = "tel:+41712786060";
const MAPS_HREF = "https://maps.google.com/?q=St.+Gallerstrasse+29,+9325+Roggwil";
const NAV_ITEMS = [
  ["/leistungen", DG_T("Leistungen")],
  ["/fahrzeuge", DG_T("Fahrzeuge")],
  ["/ankauf", DG_T("Auto verkaufen")],
  ["/ueber-uns", DG_T("Über uns")],
  ["/kontakt", DG_T("Kontakt")]
];
const brandMark = (extraClass = "") => `
  <a class="brand-mark ${extraClass}" href="${DG_L("/")}" aria-label="${DG_T("Classic Car die Garage, Startseite")}">
    <span class="brand-mark-word">Classic Car</span>
    <span class="brand-mark-plate">Die Garage</span>
  </a>`;

const normalizePath = (path) => path.replace(/\.html$/, "").replace(/\/$/, "") || "/";
const currentPath = normalizePath(window.DG_I18N.basePath);
const isCurrent = (href) => currentPath === href || currentPath.startsWith(`${href}/`) || (href === "/leistungen" && currentPath.startsWith("/services"));

if (!document.body.classList.contains("admin-page")) {
  // Pages ship this header as static HTML (written by the same template); build it only if missing.
  document.querySelectorAll("body > .header, body > .page-header, body > .detail-header").forEach((element) => element.remove());
  let header = document.querySelector("body > header.gh");
  if (!header) {
  header = document.createElement("header");
  header.className = "gh";
  header.id = "top";
  header.innerHTML = `
    <div class="gh-bar">
      <a href="${MAPS_HREF}" target="_blank" rel="noopener">St. Gallerstrasse 29, 9325 Roggwil TG</a>
      <span>${DG_T("Termin nach Vereinbarung")}</span>
      <a class="gh-bar-phone" href="${PHONE_HREF}">${PHONE}</a>
    </div>
    <div class="gh-main">
      ${brandMark()}
      <nav class="gh-nav" id="site-navigation" aria-label="${DG_T("Hauptnavigation")}">
        ${NAV_ITEMS.map(([href, label]) => `<a href="${DG_L(href)}"${isCurrent(href) ? ' aria-current="page"' : ""}>${label}</a>`).join("")}
        <div class="gh-sheet-extra">
          <a href="${PHONE_HREF}">${PHONE}</a>
          <a href="${MAPS_HREF}" target="_blank" rel="noopener">St. Gallerstrasse 29, 9325 Roggwil TG</a>
        </div>
      </nav>
      <a class="gh-cta" href="${DG_L("/termin")}">${DG_T("Termin buchen")}</a>
      <a class="gh-call" href="${PHONE_HREF}" aria-label="${DG_T("Anrufen: {phone}", { phone: PHONE })}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.6a1 1 0 0 1-.25 1z"/></svg></a>
      <button class="gh-toggle" type="button" aria-controls="site-navigation" aria-expanded="false">${DG_T("Menü")}</button>
    </div>`;
  document.body.prepend(header);
  }

  // Language switch: codes in the top bar, full names in the mobile sheet.
  const languageLinks = (full) => window.DG_I18N.langs.map((item) => `<a href="${item.href}" lang="${item.hreflang}" hreflang="${item.hreflang}"${item.code === window.DG_I18N.lang ? ' aria-current="true"' : ""}${full ? "" : ` title="${item.name}"`}>${full ? item.name : item.label}</a>`).join("");
  if (!header.querySelector(".gh-bar .gh-lang")) header.querySelector(".gh-bar")?.insertAdjacentHTML("beforeend", `<nav class="gh-lang" aria-label="${DG_T("Sprache")}">${languageLinks(false)}</nav>`);
  if (!header.querySelector(".gh-sheet-extra .gh-lang")) header.querySelector(".gh-sheet-extra")?.insertAdjacentHTML("beforeend", `<nav class="gh-lang gh-lang-full" aria-label="${DG_T("Sprache")}">${languageLinks(true)}</nav>`);
  header.querySelectorAll(".gh-lang a").forEach((link) => link.addEventListener("click", () => {
    try { document.cookie = `dg_lang=${link.hreflang}; path=/; max-age=31536000; samesite=lax`; } catch {}
  }));

  const toggle = header.querySelector(".gh-toggle");
  const setOpen = (open) => {
    header.classList.toggle("is-open", open);
    document.documentElement.classList.toggle("gh-locked", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? DG_T("Schliessen") : DG_T("Menü");
  };
  toggle.addEventListener("click", () => setOpen(!header.classList.contains("is-open")));
  header.querySelectorAll(".gh-nav a").forEach((link) => link.addEventListener("click", () => setOpen(false)));
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && header.classList.contains("is-open")) { setOpen(false); toggle.focus(); } });
  window.matchMedia("(min-width: 961px)").addEventListener("change", (event) => { if (event.matches) setOpen(false); });

  const updateHeader = () => header.classList.toggle("is-scrolled", window.scrollY > 40);
  updateHeader();
  window.addEventListener("scroll", updateHeader, { passive: true });
}

if (/^(www\.)?classiccardiegarage\.autos$/.test(location.hostname) && !document.querySelector("script[data-domain='classiccardiegarage.autos']")) {
  const analytics = document.createElement("script");
  analytics.defer = true;
  analytics.dataset.domain = "classiccardiegarage.autos";
  analytics.src = "https://plausible.io/js/script.js";
  document.head.appendChild(analytics);
}

if (!document.querySelector("script[data-company-schema]")) {
  const schema = document.createElement("script");
  schema.type = "application/ld+json";
  schema.dataset.companySchema = "true";
  schema.textContent = JSON.stringify({
    "@context": "https://schema.org",
    "@type": ["AutoRepair", "AutoDealer"],
    name: "Classic Car die Garage GmbH",
    url: "https://www.classiccardiegarage.autos",
    telephone: "+41712786060",
    address: {
      "@type": "PostalAddress",
      streetAddress: "St. Gallerstrasse 29",
      postalCode: "9325",
      addressLocality: "Roggwil",
      addressCountry: "CH"
    },
    areaServed: ["Roggwil", "Arbon", "St. Gallen", "Thurgau"],
    sameAs: [
      "https://www.google.com/maps/search/?api=1&query=Classic+Car+die+Garage+GmbH+Roggwil"
    ]
  });
  document.head.appendChild(schema);
}


if (!document.body.classList.contains("admin-page")) {
  document.querySelectorAll(".site-footer").forEach((element) => element.remove());
  const footer = document.createElement("footer");
  footer.className = "gf";
  footer.innerHTML = `
    <div class="gf-top">
      ${brandMark("brand-mark-large")}
      <div class="gf-intro">
        <p class="gf-tagline">${DG_T("Faszination Oldtimer.")}</p>
        <p>${DG_T("Werkstatt, Fahrzeughandel und Ankauf in Roggwil. Für Klassiker und für das Auto, mit dem Sie jeden Tag fahren.")}</p>
        <div class="gf-actions"><a class="gf-button" href="${DG_L("/termin")}">${DG_T("Termin buchen")}</a><a class="gf-button gf-button-quiet" href="${PHONE_HREF}">${PHONE}</a></div>
      </div>
    </div>
    <div class="gf-grid">
      <section><h2>${DG_T("Besuch")}</h2><p>Classic Car die Garage GmbH<br>St. Gallerstrasse 29<br>9325 Roggwil TG</p><p>${DG_T("Termin nach Vereinbarung")}</p><a href="${MAPS_HREF}" target="_blank" rel="noopener">${DG_T("Route planen")}</a></section>
      <section><h2>${DG_T("Kontakt")}</h2><a href="${PHONE_HREF}">${PHONE}</a><a href="${DG_L("/kontakt")}">${DG_T("Anfrage senden")}</a><a href="${DG_L("/termin")}">${DG_T("Werkstatttermin buchen")}</a></section>
      <section><h2>${DG_T("Werkstatt")}</h2><a href="${DG_L("/leistungen")}">${DG_T("Alle Leistungen")}</a><a href="${DG_L("/services/reparatur")}">${DG_T("Reparatur und Diagnose")}</a><a href="${DG_L("/services/restaurierung")}">${DG_T("Restaurierung")}</a><a href="${DG_L("/services/reifenwechsel")}">${DG_T("Reifen und Einlagerung")}</a><a href="${DG_L("/services/pflege-lagerung")}">${DG_T("Pflege und Lagerung")}</a></section>
      <section><h2>${DG_T("Fahrzeuge")}</h2><a href="${DG_L("/fahrzeuge")}">${DG_T("Fahrzeuge kaufen")}</a><a href="${DG_L("/ankauf")}">${DG_T("Auto verkaufen")}</a><a href="${DG_L("/brands/porsche")}">Porsche</a><a href="${DG_L("/brands/mercedes")}">Mercedes-Benz</a><a href="${DG_L("/brands/bmw")}">BMW</a></section>
    </div>
    <div class="gf-bottom">
      <span>© ${new Date().getFullYear()} Classic Car die Garage GmbH</span>
      <nav aria-label="${DG_T("Rechtliches")}"><a href="${DG_L("/impressum")}">${DG_T("Impressum")}</a><a href="${DG_L("/datenschutz")}">${DG_T("Datenschutz")}</a><a href="#top">${DG_T("Nach oben")}</a></nav>
    </div>`;
  const anchor = document.querySelector("script[src$='site-footer.js']");
  document.body.insertBefore(footer, anchor && anchor.parentElement === document.body ? anchor : null);
}

if (!document.querySelector("script[data-garage-concierge]") && !document.body.classList.contains("admin-page")) {
  const concierge = document.createElement("script");
  concierge.src = "/garage-concierge.js";
  concierge.defer = true;
  concierge.dataset.garageConcierge = "true";
  document.body.appendChild(concierge);
}
