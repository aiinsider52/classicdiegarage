if (document.body.classList.contains("monolith-page")) {
  let publicHeader = document.querySelector(".page-header, .header, .detail-header");
  if (!publicHeader) {
    publicHeader = document.createElement("header");
    document.body.prepend(publicHeader);
  }
  publicHeader.classList.add("page-header", "monolith-site-header");
  publicHeader.innerHTML = `
    <a class="logo" href="/" aria-label="Classic Car die Garage Startseite">
      <span class="logo-mark">DG</span>
      <span><strong>Die Garage</strong><small>Classic & Modern</small></span>
    </a>
    <nav aria-label="Hauptnavigation">
      <a href="/leistungen">Leistungen</a>
      <a href="/fahrzeuge">Fahrzeuge</a>
      <a href="/ankauf">Auto verkaufen</a>
      <a href="/ueber-uns">Über uns</a>
      <a class="nav-cta" href="/termin">Termin buchen</a>
    </nav>`;
}

const footer = document.querySelector(".site-footer") || (() => {
  const element = document.createElement("footer");
  element.className = "site-footer";
  document.body.appendChild(element);
  return element;
})();

const pageHeader = document.querySelector(".page-header");
if (pageHeader) {
  const pageNav = pageHeader.querySelector("nav");
  if (pageNav && !pageHeader.querySelector(".menu-toggle")) {
    if (!pageNav.id) pageNav.id = "page-navigation";
    const menu = document.createElement("button");
    menu.className = "menu-toggle";
    menu.type = "button";
    menu.textContent = "Menü";
    menu.setAttribute("aria-controls", pageNav.id);
    menu.setAttribute("aria-expanded", "false");
    menu.addEventListener("click", () => {
      const open = pageNav.classList.toggle("open");
      menu.setAttribute("aria-expanded", String(open));
      menu.textContent = open ? "Schliessen" : "Menü";
    });
    pageNav.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => {
      pageNav.classList.remove("open");
      menu.setAttribute("aria-expanded", "false");
      menu.textContent = "Menü";
    }));
    pageHeader.appendChild(menu);
  }
}

const stickyHeader = document.querySelector(".header, .page-header, .detail-header");
if (stickyHeader) {
  const updateHeader = () => stickyHeader.classList.toggle("is-scrolled", window.scrollY > 24);
  updateHeader();
  window.addEventListener("scroll", updateHeader, { passive: true });

  const normalizePath = (path) => path.replace(/\.html$/, "").replace(/\/$/, "") || "/";
  const currentPath = normalizePath(location.pathname);
  stickyHeader.querySelectorAll("nav a[href]").forEach((link) => {
    const linkPath = normalizePath(new URL(link.href, location.origin).pathname);
    if (linkPath === currentPath) link.setAttribute("aria-current", "page");
  });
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

footer.innerHTML = `
  <div class="footer-cta">
    <div>
      <p class="eyebrow">Classic Car die Garage GmbH</p>
      <h2>Reden wir über<br><em>Ihr Automobil.</em></h2>
    </div>
    <div class="footer-rating">
      <strong>5.0</strong>
      <span>★★★★★</span>
      <small>7 Google Bewertungen</small>
    </div>
    <a class="footer-call" href="tel:+41712786060">071 278 60 60 <span>↗</span></a>
  </div>
  <div class="footer-grid">
    <div class="footer-brand">
      <a class="logo footer-logo" href="/"><span class="logo-mark">DG</span><span><strong>Die Garage</strong><small>Classic Car Atelier</small></span></a>
      <p>Autoreparatur, Fahrzeughandel und Ankauf in Roggwil.</p>
      <a href="https://maps.google.com/?q=St.+Gallerstrasse+29,+9325+Roggwil" target="_blank" rel="noopener">Route öffnen ↗</a>
    </div>
    <div><span class="footer-label">Besuchen</span><p>St. Gallerstrasse 29<br>9325 Roggwil<br>Schweiz</p><p>Termin nach Vereinbarung</p></div>
    <div><span class="footer-label">Leistungen</span><a href="/leistungen">Alle Leistungen</a><a href="/termin">Termin buchen</a><a href="/services/reparatur">Reparatur & Diagnose</a><a href="/services/reifenwechsel">Reifen & Einlagerung</a><a href="/services/restaurierung">Restaurierung</a><a href="/fahrzeuge">Fahrzeuge kaufen</a></div>
    <div><span class="footer-label">Marken</span><a href="/brands/porsche">Porsche</a><a href="/brands/mercedes">Mercedes-Benz</a><a href="/brands/bmw">BMW</a></div>
  </div>
  <div class="footer-bottom">
    <span>© 2026 Classic Car die Garage GmbH</span>
    <div><a href="/impressum">Impressum</a><a href="/datenschutz">Datenschutz</a><a href="https://www.classiccardiegarage.autos">classiccardiegarage.autos</a><a href="#top">Nach oben ↑</a></div>
  </div>`;

if (!document.querySelector("script[data-garage-concierge]") && !document.body.classList.contains("admin-page")) {
  const concierge = document.createElement("script");
  concierge.src = "/garage-concierge.js";
  concierge.defer = true;
  concierge.dataset.garageConcierge = "true";
  document.body.appendChild(concierge);
}
