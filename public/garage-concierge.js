(() => {
  if (document.querySelector(".gc")) return;

  const PHONE = "071 278 60 60";
  const PHONE_HREF = "tel:+41712786060";
  const SERVICES = [
    ["mechanik", "Mechanik & Wartung"],
    ["reparatur", "Reparatur & Diagnose"],
    ["reifen", "Reifenwechsel"],
    ["reifenhotel", "Reifenhotel"],
    ["detailing", "Detailing"],
    ["restaurierung", "Restaurierung"],
    ["pflege", "Pflege & Lagerung"],
    ["saisoncheck", "Saison- & MFK-Check"]
  ];
  // Service pages preselect their service when the visitor starts a booking.
  const PAGE_SERVICE = {
    "mechanik-wartung": "mechanik", reparatur: "reparatur", "autoreparatur-roggwil": "reparatur", reifenwechsel: "reifen",
    reifenhotel: "reifenhotel", detailing: "detailing", restaurierung: "restaurierung", "oldtimer-service-roggwil": "restaurierung",
    "pflege-lagerung": "pflege", "saison-mfk-check": "saisoncheck"
  };
  const pageService = PAGE_SERVICE[(location.pathname.match(/^\/services\/([^/.]+)/) || [])[1]] || "";
  const carSlug = document.body.dataset.car && !document.body.dataset.car.includes("{{") ? document.body.dataset.car : "";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isSheet = () => window.matchMedia("(max-width: 600px)").matches;

  const state = { flow: "", service: "", history: [] };
  let turnstileSiteKey = "";
  const configReady = fetch("/api/config").then((response) => (response.ok ? response.json() : {})).then((config) => {
    turnstileSiteKey = config.turnstileSiteKey || "";
  }).catch(() => {});

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
  const chevron = '<svg class="gc-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

  const root = document.createElement("section");
  root.className = "gc";
  root.setAttribute("aria-label", "Garage Concierge");
  root.innerHTML = `
    <button class="gc-launcher" type="button" aria-expanded="false" aria-controls="gc-panel">
      <span class="gc-launcher-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></span>
      <span class="gc-launcher-text"><strong>Fragen? Wir helfen.</strong><small>Persönliche Antwort aus Roggwil</small></span>
    </button>
    <div class="gc-panel" id="gc-panel" role="dialog" aria-labelledby="gc-title" hidden>
      <header class="gc-head">
        <div class="gc-head-top">
          <span class="gc-brand" aria-hidden="true"><span>Classic Car</span><span>Die Garage</span></span>
          <button class="gc-close" type="button" aria-label="Concierge schliessen"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2"/></svg></button>
        </div>
        <h2 class="gc-title" id="gc-title">Guten Tag.</h2>
        <p class="gc-sub">Wobei dürfen wir helfen?</p>
      </header>
      <div class="gc-status"><span class="gc-dot" aria-hidden="true"></span><span>Werkstatt Roggwil TG</span><a href="${PHONE_HREF}">${PHONE}</a></div>
      <div class="gc-body">
        <div class="gc-log" role="log" aria-live="polite"></div>
        <div class="gc-controls"></div>
      </div>
      <footer class="gc-foot"><span>Persönliche Antwort, keine automatische Diagnose.</span><a href="/datenschutz">Datenschutz</a></footer>
    </div>`;
  document.body.appendChild(root);

  const launcher = root.querySelector(".gc-launcher");
  const panel = root.querySelector(".gc-panel");
  const body = root.querySelector(".gc-body");
  const log = root.querySelector(".gc-log");
  const controls = root.querySelector(".gc-controls");
  const closeButton = root.querySelector(".gc-close");

  const scrollDown = () => { body.scrollTop = body.scrollHeight; };
  const bubble = (text, own = false) => {
    const item = document.createElement("div");
    item.className = `gc-msg${own ? " is-own" : ""}`;
    item.innerHTML = `<p>${escapeHtml(text)}</p>`;
    log.appendChild(item);
    scrollDown();
  };
  // Short "typing" pause so replies read as a conversation; skipped for reduced motion.
  const say = (text) => new Promise((resolve) => {
    if (reduceMotion) { bubble(text); resolve(); return; }
    const typing = document.createElement("div");
    typing.className = "gc-msg gc-typing";
    typing.innerHTML = "<p><i></i><i></i><i></i></p>";
    log.appendChild(typing);
    scrollDown();
    setTimeout(() => { typing.remove(); bubble(text); resolve(); }, 420);
  });

  const backRow = () => (state.history.length ? `<button class="gc-back" type="button" data-action="back">${chevron}Zurück</button>` : "");
  const render = (html) => {
    controls.innerHTML = `${html}${backRow()}`;
    scrollDown();
  };
  const menu = (items) => render(`<div class="gc-menu">${items.map((item) => item.href
    ? `<a class="gc-option" href="${escapeHtml(item.href)}"><span><strong>${escapeHtml(item.label)}</strong>${item.hint ? `<small>${escapeHtml(item.hint)}</small>` : ""}</span>${chevron}</a>`
    : `<button class="gc-option" type="button" data-action="${escapeHtml(item.action)}" data-value="${escapeHtml(item.value || "")}"><span><strong>${escapeHtml(item.label)}</strong>${item.hint ? `<small>${escapeHtml(item.hint)}</small>` : ""}</span>${chevron}</button>`).join("")}</div>`);
  const chips = (items) => render(`<div class="gc-chips">${items.map(({ label, value, action }) => `<button type="button" data-action="${escapeHtml(action)}" data-value="${escapeHtml(value)}">${escapeHtml(label)}</button>`).join("")}</div>`);

  const field = (spec) => {
    const required = spec.required === false ? "" : " required";
    const label = `${escapeHtml(spec.label)}${spec.required === false ? ' <em>optional</em>' : ""}`;
    if (spec.tag === "textarea") return `<label class="is-wide">${label}<textarea name="${spec.name}" rows="2" placeholder="${escapeHtml(spec.placeholder || "")}"${required}></textarea></label>`;
    if (spec.tag === "select") return `<label${spec.wide ? ' class="is-wide"' : ""}>${label}<select name="${spec.name}">${spec.options.map((option) => `<option>${escapeHtml(option)}</option>`).join("")}</select></label>`;
    const extra = [spec.min && `min="${spec.min}"`, spec.autocomplete && `autocomplete="${spec.autocomplete}"`, spec.inputmode && `inputmode="${spec.inputmode}"`].filter(Boolean).join(" ");
    return `<label${spec.wide ? ' class="is-wide"' : ""}>${label}<input name="${spec.name}" type="${spec.type || "text"}" placeholder="${escapeHtml(spec.placeholder || "")}" ${extra}${required}></label>`;
  };
  const form = ({ fields, submit }) => {
    render(`<form class="gc-form" novalidate>${fields.map(field).join("")}<div class="gc-turnstile"></div><p class="gc-error" role="alert" hidden></p><button class="gc-submit" type="submit">${escapeHtml(submit)}</button></form>`);
    mountTurnstile();
    controls.querySelector("input, textarea")?.focus({ preventScroll: true });
  };
  const contactField = { label: "Telefon oder E-Mail", name: "contact", placeholder: "So erreichen wir Sie", wide: true, autocomplete: "email" };
  const tomorrow = () => { const date = new Date(); date.setDate(date.getDate() + 1); return date.toISOString().slice(0, 10); };

  const mountTurnstile = async () => {
    await configReady;
    const slot = controls.querySelector(".gc-turnstile");
    if (!turnstileSiteKey || !slot) return;
    const draw = () => window.turnstile?.render(slot, { sitekey: turnstileSiteKey, theme: "light" });
    if (window.turnstile) { draw(); return; }
    let script = document.querySelector("script[src*='turnstile/v0/api.js']");
    if (!script) {
      script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", draw, { once: true });
  };

  /* ---------- Conversation steps ---------- */
  const steps = {
    start() {
      state.flow = "";
      state.service = pageService;
      const items = [];
      if (carSlug) {
        const title = document.querySelector("#detail-heading")?.textContent?.trim();
        items.push({ label: "Frage zu diesem Fahrzeug", hint: title || "Probefahrt, Zustand, Preis", action: "car" });
      }
      items.push(
        { label: "Werkstatttermin", hint: "Service, Reparatur, Reifen, Restaurierung", action: "workshop" },
        { label: "Fahrzeug verkaufen", hint: "Unverbindliche Bewertung", action: "sell" },
        { label: "Fahrzeug finden", hint: "Bestand ansehen oder Suchauftrag", action: "find" },
        { label: "Direkt anrufen", hint: PHONE, action: "call" }
      );
      menu(items);
    },
    workshop() {
      state.flow = "workshop";
      if (state.service) { steps.workshopForm(); return; }
      say("Gerne. Welche Leistung brauchen Sie?").then(() => chips(SERVICES.map(([value, label]) => ({ label, value, action: "service" }))));
    },
    workshopForm() {
      const label = SERVICES.find(([value]) => value === state.service)?.[1] || "Werkstatt";
      say(`${label}: Nennen Sie uns Fahrzeug und Wunschtermin. Wir bestätigen den Termin persönlich.`).then(() => form({
        fields: [
          { label: "Fahrzeug", name: "vehicle", placeholder: "Marke, Modell, Baujahr", wide: true },
          { label: "Wunschtag", name: "appointmentDate", type: "date", min: tomorrow(), required: false },
          { label: "Zeitfenster", name: "appointmentTime", tag: "select", options: ["Egal", "Vormittag", "Nachmittag"] },
          contactField,
          { label: "Was soll gemacht werden?", name: "note", tag: "textarea", required: false, placeholder: "Geräusche, Warnleuchten, Servicefälligkeit" }
        ],
        submit: "Termin anfragen"
      }));
    },
    sell() {
      state.flow = "sell";
      say("Erzählen Sie uns kurz vom Fahrzeug. Für Fotos und Details gibt es die ausführliche Bewertung.").then(() => form({
        fields: [
          { label: "Fahrzeug", name: "vehicle", placeholder: "Marke, Modell, Baujahr", wide: true },
          { label: "Kilometerstand", name: "mileage", placeholder: "z. B. 84 200", inputmode: "numeric", required: false },
          { label: "Zustand", name: "condition", tag: "select", options: ["Fahrbereit", "Defekt", "Unfallwagen", "Nicht bekannt"] },
          contactField
        ],
        submit: "Bewertung anfragen"
      })).then(() => controls.querySelector(".gc-form").insertAdjacentHTML("afterend", '<a class="gc-link" href="/#ankauf">Ausführliche Bewertung mit Fotos</a>'));
    },
    find() {
      state.flow = "find";
      say("Schauen Sie in den Bestand oder sagen Sie uns, was Sie suchen. Wir melden uns, sobald wir ein geprüftes Fahrzeug finden.").then(() => form({
        fields: [
          { label: "Gesuchtes Fahrzeug", name: "vehicle", placeholder: "z. B. Mercedes 280 SL, 60er", wide: true },
          { label: "Budget", name: "budget", tag: "select", options: ["Budget offen", "bis CHF 30 000", "CHF 30 000 bis 60 000", "CHF 60 000 bis 120 000", "über CHF 120 000"], wide: true },
          contactField
        ],
        submit: "Suchauftrag senden"
      })).then(() => controls.querySelector(".gc-form").insertAdjacentHTML("afterend", '<a class="gc-link" href="/fahrzeuge">Aktuellen Bestand ansehen</a>'));
    },
    car() {
      state.flow = "car";
      const title = document.querySelector("#detail-heading")?.textContent?.trim() || carSlug;
      say(`Gerne zum ${title}. Was möchten Sie wissen?`).then(() => form({
        fields: [
          { label: "Ihr Anliegen", name: "urgency", tag: "select", options: ["Probefahrt vereinbaren", "Frage zum Zustand", "Frage zum Preis", "Inzahlungnahme"], wide: true },
          contactField,
          { label: "Nachricht", name: "note", tag: "textarea", required: false, placeholder: "Ihre Frage" }
        ],
        submit: "Anfrage senden"
      }));
    }
  };

  const go = (action, value, label) => {
    if (action === "call") { location.href = PHONE_HREF; return; }
    if (action === "back") {
      const previous = state.history.pop();
      log.innerHTML = "";
      if (!previous || previous === "start") { state.history = []; steps.start(); return; }
      if (previous === "workshop") state.service = "";
      steps[previous]();
      return;
    }
    if (label) bubble(label, true);
    if (action === "service") {
      state.service = value;
      state.history.push("workshop");
      steps.workshopForm();
      return;
    }
    state.history.push(state.flow || "start");
    steps[action]();
  };

  const contactLooksValid = (value) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(value) || value.replace(/\D/g, "").length >= 9;

  const send = async (formElement) => {
    const error = formElement.querySelector(".gc-error");
    const button = formElement.querySelector(".gc-submit");
    const data = Object.fromEntries(new FormData(formElement));
    const missing = [...formElement.querySelectorAll("[required]")].find((input) => !input.value.trim());
    if (missing) {
      error.textContent = `Bitte ${missing.closest("label").childNodes[0].textContent.trim()} angeben.`;
      error.hidden = false;
      missing.focus();
      return;
    }
    if (!contactLooksValid(data.contact.trim())) {
      error.textContent = "Bitte eine gültige E-Mail-Adresse oder Telefonnummer angeben.";
      error.hidden = false;
      formElement.elements.contact.focus();
      return;
    }
    error.hidden = true;

    const service = SERVICES.find(([value]) => value === state.service)?.[1] || "";
    const lead = {
      workshop: { type: "workshop", service, vehicle: data.vehicle, appointmentDate: data.appointmentDate, appointmentTime: data.appointmentTime, note: data.note },
      sell: { type: "sell-car", service: "Concierge-Bewertung", vehicle: data.vehicle, mileage: data.mileage, condition: data.condition },
      find: { type: "search-request", service: "Suchauftrag", vehicle: data.vehicle, note: data.budget },
      car: { type: "vehicle-inquiry", service: data.urgency, vehicle: document.querySelector("#detail-heading")?.textContent?.trim() || carSlug, note: data.note }
    }[state.flow];

    button.disabled = true;
    button.textContent = "Wird gesendet …";
    const payload = new FormData();
    Object.entries({ ...lead, contact: data.contact, formStarted: String(Date.now() - 3000), "cf-turnstile-response": data["cf-turnstile-response"] || "" })
      .forEach(([key, value]) => { if (value) payload.append(key, value); });
    try {
      const response = await fetch("/api/leads", { method: "POST", body: payload });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Übertragung fehlgeschlagen");
      bubble(lead.vehicle || data.contact, true);
      controls.innerHTML = "";
      state.history = [];
      await say(`Danke. Ihre Anfrage ${result.id} ist bei uns. Wir melden uns persönlich, in der Regel am nächsten Werktag.`);
      menu([{ label: "Neue Anfrage", action: "restart" }, { label: "Direkt anrufen", hint: PHONE, action: "call" }]);
    } catch (problem) {
      error.innerHTML = `${escapeHtml(problem.message)}. Rufen Sie uns gern an: <a href="${PHONE_HREF}">${PHONE}</a>`;
      error.hidden = false;
      button.disabled = false;
      button.textContent = button.dataset.label || "Erneut senden";
    }
  };

  /* ---------- Open, close, focus ---------- */
  const focusables = () => [...panel.querySelectorAll("a[href], button:not([disabled]), input, select, textarea")].filter((element) => element.offsetParent !== null);
  const trapFocus = (event) => {
    if (event.key !== "Tab" || !isSheet()) return;
    const items = focusables();
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  const open = (action) => {
    if (panel.hidden) {
      panel.hidden = false;
      panel.setAttribute("aria-modal", String(isSheet()));
      requestAnimationFrame(() => root.classList.add("is-open"));
      launcher.setAttribute("aria-expanded", "true");
      document.documentElement.classList.toggle("gc-locked", isSheet());
      closeButton.focus({ preventScroll: true });
    }
    if (action && steps[action]) {
      log.innerHTML = "";
      state.history = ["start"];
      steps[action]();
    }
  };
  const shut = () => {
    root.classList.remove("is-open");
    launcher.setAttribute("aria-expanded", "false");
    document.documentElement.classList.remove("gc-locked");
    setTimeout(() => { panel.hidden = true; }, reduceMotion ? 0 : 240);
    launcher.focus({ preventScroll: true });
  };

  launcher.addEventListener("click", () => (panel.hidden ? open() : shut()));
  closeButton.addEventListener("click", shut);
  panel.addEventListener("keydown", trapFocus);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !panel.hidden) shut(); });
  controls.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (button) {
      const action = button.dataset.action;
      if (action === "restart") { log.innerHTML = ""; state.history = []; steps.start(); return; }
      const label = button.querySelector("strong")?.textContent || (action === "service" ? button.textContent : "");
      go(action, button.dataset.value, action === "back" ? "" : label);
      return;
    }
    if (event.target.closest("a.gc-link, a.gc-option") && isSheet()) shut();
  });
  controls.addEventListener("submit", (event) => {
    event.preventDefault();
    const button = event.target.querySelector(".gc-submit");
    if (button && !button.dataset.label) button.dataset.label = button.textContent;
    send(event.target);
  });

  // Any link to #concierge (optionally data-concierge="workshop|sell|find") opens the panel.
  document.addEventListener("click", (event) => {
    const trigger = event.target.closest('a[href$="#concierge"], [data-concierge]');
    if (!trigger || root.contains(trigger)) return;
    event.preventDefault();
    open(trigger.dataset.concierge || "");
  });

  state.service = pageService;
  steps.start();
  if (location.hash === "#concierge") open();
})();
