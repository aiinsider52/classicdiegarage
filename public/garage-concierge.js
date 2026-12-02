(() => {
  if (document.querySelector(".gc")) return;

  const PHONE = "071 278 60 60";
  const PHONE_HREF = "tel:+41712786060";
  const SERVICES = [
    ["mechanik", DG_N("Mechanik & Wartung")],
    ["reparatur", DG_N("Reparatur & Diagnose")],
    ["reifen", DG_N("Reifenwechsel")],
    ["reifenhotel", DG_N("Reifenhotel")],
    ["detailing", DG_N("Detailing")],
    ["restaurierung", DG_N("Restaurierung")],
    ["pflege", DG_N("Pflege & Lagerung")],
    ["saisoncheck", DG_N("Saison- & MFK-Check")]
  ];
  // Service pages preselect their service when the visitor starts a booking.
  const PAGE_SERVICE = {
    "mechanik-wartung": "mechanik", reparatur: "reparatur", "autoreparatur-roggwil": "reparatur", reifenwechsel: "reifen",
    reifenhotel: "reifenhotel", detailing: "detailing", restaurierung: "restaurierung", "oldtimer-service-roggwil": "restaurierung",
    "pflege-lagerung": "pflege", "saison-mfk-check": "saisoncheck"
  };
  const pageService = PAGE_SERVICE[(window.DG_I18N.basePath.match(/^\/services\/([^/.]+)/) || [])[1]] || "";
  const carSlug = document.body.dataset.car && !document.body.dataset.car.includes("{{") ? document.body.dataset.car : "";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isSheet = () => window.matchMedia("(max-width: 600px)").matches;

  const state = { flow: "", service: "", history: [] };
  let turnstileSiteKey = "";
  const configReady = fetch("/api/config").then((response) => (response.ok ? response.json() : {})).then((config) => {
    turnstileSiteKey = config.turnstileSiteKey || "";
  }).catch(() => {});

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
  const tx = (text, vars) => escapeHtml(DG_T(text, vars));
  const chevron = '<svg class="gc-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

  const root = document.createElement("section");
  root.className = "gc";
  root.setAttribute("aria-label", "Garage Concierge");
  root.innerHTML = `
    <button class="gc-launcher" type="button" aria-expanded="false" aria-controls="gc-panel">
      <span class="gc-launcher-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></span>
      <span class="gc-launcher-text"><strong>${tx("Fragen? Wir helfen.")}</strong><small>${tx("Persönliche Antwort aus Roggwil")}</small></span>
    </button>
    <div class="gc-panel" id="gc-panel" role="dialog" aria-labelledby="gc-title" hidden>
      <header class="gc-head">
        <div class="gc-head-top">
          <span class="gc-brand" aria-hidden="true"><span>Classic Car</span><span>Die Garage</span></span>
          <button class="gc-close" type="button" aria-label="${tx("Concierge schliessen")}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2"/></svg></button>
        </div>
        <h2 class="gc-title" id="gc-title">${tx("Guten Tag.")}</h2>
        <p class="gc-sub">${tx("Wobei dürfen wir helfen?")}</p>
      </header>
      <div class="gc-status"><span class="gc-dot" aria-hidden="true"></span><span>${tx("Werkstatt Roggwil TG")}</span><a href="${PHONE_HREF}">${PHONE}</a></div>
      <div class="gc-body">
        <div class="gc-log" role="log" aria-live="polite"></div>
        <div class="gc-controls"></div>
      </div>
      <footer class="gc-foot"><span>${tx("Persönliche Antwort, keine automatische Diagnose.")}</span><a href="${DG_L("/datenschutz")}">${tx("Datenschutz")}</a></footer>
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

  const backRow = () => (state.history.length ? `<button class="gc-back" type="button" data-action="back">${chevron}${tx("Zurück")}</button>` : "");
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
    const label = `${escapeHtml(spec.label)}${spec.required === false ? ` <em>${tx("optional")}</em>` : ""}`;
    if (spec.tag === "textarea") return `<label class="is-wide">${label}<textarea name="${spec.name}" rows="2" placeholder="${escapeHtml(spec.placeholder || "")}"${required}></textarea></label>`;
    if (spec.tag === "select") return `<label${spec.wide ? ' class="is-wide"' : ""}>${label}<select name="${spec.name}">${spec.options.map((option) => `<option value="${escapeHtml(option)}">${tx(option)}</option>`).join("")}</select></label>`;
    const extra = [spec.min && `min="${spec.min}"`, spec.autocomplete && `autocomplete="${spec.autocomplete}"`, spec.inputmode && `inputmode="${spec.inputmode}"`].filter(Boolean).join(" ");
    return `<label${spec.wide ? ' class="is-wide"' : ""}>${label}<input name="${spec.name}" type="${spec.type || "text"}" placeholder="${escapeHtml(spec.placeholder || "")}" ${extra}${required}></label>`;
  };
  const form = ({ fields, submit }) => {
    render(`<form class="gc-form" novalidate>${fields.map(field).join("")}<div class="gc-turnstile"></div><p class="gc-error" role="alert" hidden></p><button class="gc-submit" type="submit">${escapeHtml(submit)}</button></form>`);
    mountTurnstile();
    controls.querySelector("input, textarea")?.focus({ preventScroll: true });
  };
  const contactField = { label: DG_T("Telefon oder E-Mail"), name: "contact", placeholder: DG_T("So erreichen wir Sie"), wide: true, autocomplete: "email" };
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
        items.push({ label: DG_T("Frage zu diesem Fahrzeug"), hint: title || DG_T("Probefahrt, Zustand, Preis"), action: "car" });
      }
      items.push(
        { label: DG_T("Werkstatttermin"), hint: DG_T("Service, Reparatur, Reifen, Restaurierung"), action: "workshop" },
        { label: DG_T("Fahrzeug verkaufen"), hint: DG_T("Unverbindliche Bewertung"), action: "sell" },
        { label: DG_T("Fahrzeug finden"), hint: DG_T("Bestand ansehen oder Suchauftrag"), action: "find" },
        { label: DG_T("Direkt anrufen"), hint: PHONE, action: "call" }
      );
      menu(items);
    },
    workshop() {
      state.flow = "workshop";
      if (state.service) { steps.workshopForm(); return; }
      say(DG_T("Gerne. Welche Leistung brauchen Sie?")).then(() => chips(SERVICES.map(([value, label]) => ({ label: DG_T(label), value, action: "service" }))));
    },
    workshopForm() {
      const label = DG_T(SERVICES.find(([value]) => value === state.service)?.[1] || DG_N("Werkstatt"));
      say(DG_T("{service}: Nennen Sie uns Fahrzeug und Wunschtermin. Wir bestätigen den Termin persönlich.", { service: label })).then(() => form({
        fields: [
          { label: DG_T("Fahrzeug"), name: "vehicle", placeholder: DG_T("Marke, Modell, Baujahr"), wide: true },
          { label: DG_T("Wunschtag"), name: "appointmentDate", type: "date", min: tomorrow(), required: false },
          { label: DG_T("Zeitfenster"), name: "appointmentTime", tag: "select", options: [DG_N("Egal"), DG_N("Vormittag"), DG_N("Nachmittag")] },
          contactField,
          { label: DG_T("Was soll gemacht werden?"), name: "note", tag: "textarea", required: false, placeholder: DG_T("Geräusche, Warnleuchten, Servicefälligkeit") }
        ],
        submit: DG_T("Termin anfragen")
      }));
    },
    sell() {
      state.flow = "sell";
      say(DG_T("Erzählen Sie uns kurz vom Fahrzeug. Für Fotos und Details gibt es die ausführliche Bewertung.")).then(() => form({
        fields: [
          { label: DG_T("Fahrzeug"), name: "vehicle", placeholder: DG_T("Marke, Modell, Baujahr"), wide: true },
          { label: DG_T("Kilometerstand"), name: "mileage", placeholder: DG_T("z. B. 84 200"), inputmode: "numeric", required: false },
          { label: DG_T("Zustand"), name: "condition", tag: "select", options: [DG_N("Fahrbereit"), DG_N("Defekt"), DG_N("Unfallwagen"), DG_N("Nicht bekannt")] },
          contactField
        ],
        submit: DG_T("Bewertung anfragen")
      })).then(() => controls.querySelector(".gc-form").insertAdjacentHTML("afterend", `<a class="gc-link" href="${DG_L("/#ankauf")}">${tx("Ausführliche Bewertung mit Fotos")}</a>`));
    },
    find() {
      state.flow = "find";
      say(DG_T("Schauen Sie in den Bestand oder sagen Sie uns, was Sie suchen. Wir melden uns, sobald wir ein geprüftes Fahrzeug finden.")).then(() => form({
        fields: [
          { label: DG_T("Gesuchtes Fahrzeug"), name: "vehicle", placeholder: DG_T("z. B. Mercedes 280 SL, 60er"), wide: true },
          { label: DG_T("Budget"), name: "budget", tag: "select", options: [DG_N("Budget offen"), DG_N("bis CHF 30 000"), DG_N("CHF 30 000 bis 60 000"), DG_N("CHF 60 000 bis 120 000"), DG_N("über CHF 120 000")], wide: true },
          contactField
        ],
        submit: DG_T("Suchauftrag senden")
      })).then(() => controls.querySelector(".gc-form").insertAdjacentHTML("afterend", `<a class="gc-link" href="${DG_L("/fahrzeuge")}">${tx("Aktuellen Bestand ansehen")}</a>`));
    },
    car() {
      state.flow = "car";
      const title = document.querySelector("#detail-heading")?.textContent?.trim() || carSlug;
      say(DG_T("Gerne zum {car}. Was möchten Sie wissen?", { car: title })).then(() => form({
        fields: [
          { label: DG_T("Ihr Anliegen"), name: "urgency", tag: "select", options: [DG_N("Probefahrt vereinbaren"), DG_N("Frage zum Zustand"), DG_N("Frage zum Preis"), DG_N("Inzahlungnahme")], wide: true },
          contactField,
          { label: DG_T("Nachricht"), name: "note", tag: "textarea", required: false, placeholder: DG_T("Ihre Frage") }
        ],
        submit: DG_T("Anfrage senden")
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
      error.textContent = DG_T("Bitte {field} angeben.", { field: missing.closest("label").childNodes[0].textContent.trim() });
      error.hidden = false;
      missing.focus();
      return;
    }
    if (!contactLooksValid(data.contact.trim())) {
      error.textContent = DG_T("Bitte eine gültige E-Mail-Adresse oder Telefonnummer angeben.");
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
    button.textContent = DG_T("Wird gesendet …");
    const payload = new FormData();
    Object.entries({ ...lead, contact: data.contact, language: window.DG_I18N.lang, formStarted: String(Date.now() - 3000), "cf-turnstile-response": data["cf-turnstile-response"] || "" })
      .forEach(([key, value]) => { if (value) payload.append(key, value); });
    try {
      const response = await fetch("/api/leads", { method: "POST", body: payload });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || DG_N("Übertragung fehlgeschlagen"));
      bubble(lead.vehicle || data.contact, true);
      controls.innerHTML = "";
      state.history = [];
      await say(DG_T("Danke. Ihre Anfrage {id} ist bei uns. Wir melden uns persönlich, in der Regel am nächsten Werktag.", { id: result.id }));
      menu([{ label: DG_T("Neue Anfrage"), action: "restart" }, { label: DG_T("Direkt anrufen"), hint: PHONE, action: "call" }]);
    } catch (problem) {
      error.innerHTML = `${tx(problem.message)}. ${tx("Rufen Sie uns gern an:")} <a href="${PHONE_HREF}">${PHONE}</a>`;
      error.hidden = false;
      button.disabled = false;
      button.textContent = button.dataset.label || DG_T("Erneut senden");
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
