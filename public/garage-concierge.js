(() => {
  if (document.querySelector(".garage-concierge")) return;

  const services = [
    ["mechanik", "Mechanik & Wartung"],
    ["reparatur", "Reparatur & Diagnose"],
    ["reifen", "Reifenwechsel"],
    ["reifenhotel", "Reifenhotel"],
    ["detailing", "Detailing"],
    ["restaurierung", "Restaurierung"],
    ["saisoncheck", "Saison- & MFK-Check"]
  ];
  const state = { flow: "", service: "", vehicle: "", note: "" };
  let turnstileSiteKey = "";
  const configReady = fetch("/api/config").then((response) => response.ok ? response.json() : {}).then((config) => {
    turnstileSiteKey = config.turnstileSiteKey || "";
  }).catch(() => {});
  const root = document.createElement("section");
  root.className = "garage-concierge";
  root.innerHTML = `
    <button class="garage-chat-launcher" type="button" aria-label="Garage Concierge öffnen" aria-expanded="false" aria-controls="garage-chat-panel">
      <span class="garage-chat-launcher-mark" aria-hidden="true">DG</span>
      <span><strong>Garage Concierge</strong><small><i></i> Persönlich erreichbar</small></span>
      <b aria-hidden="true">↗</b>
    </button>
    <aside class="garage-chat-panel" id="garage-chat-panel" role="dialog" aria-modal="false" aria-labelledby="garage-chat-title" hidden>
      <header class="garage-chat-head">
        <div><span>DG / 01</span><strong id="garage-chat-title">Garage Concierge</strong></div>
        <button type="button" data-chat-close aria-label="Chat schliessen">×</button>
      </header>
      <div class="garage-chat-status"><i></i><span>Digitale Annahme</span><b>Roggwil TG</b></div>
      <div class="garage-chat-log" role="log" aria-live="polite"></div>
      <div class="garage-chat-controls"></div>
      <footer class="garage-chat-foot"><span>Keine automatische Diagnose.</span><a href="/datenschutz">Datenschutz</a></footer>
    </aside>`;
  document.body.appendChild(root);

  const launcher = root.querySelector(".garage-chat-launcher");
  const panel = root.querySelector(".garage-chat-panel");
  const log = root.querySelector(".garage-chat-log");
  const controls = root.querySelector(".garage-chat-controls");
  const close = root.querySelector("[data-chat-close]");

  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
  const message = (text, own = false) => {
    const item = document.createElement("div");
    item.className = `garage-chat-message${own ? " is-own" : ""}`;
    item.innerHTML = `<span>${own ? "Sie" : "DG"}</span><p>${escapeHtml(text)}</p>`;
    log.appendChild(item);
    log.scrollTop = log.scrollHeight;
  };
  const options = (items) => {
    controls.innerHTML = `<div class="garage-chat-options">${items.map(({ label, value, action }) => `<button type="button" data-value="${escapeHtml(value || "")}" data-action="${escapeHtml(action || "")}">${escapeHtml(label)}<span>↗</span></button>`).join("")}</div>`;
  };
  const form = ({ legend, fields, submit }) => {
    controls.innerHTML = `<form class="garage-chat-form"><span>${escapeHtml(legend)}</span>${fields.map((field) => `<label>${escapeHtml(field.label)}${field.tag === "textarea" ? `<textarea name="${escapeHtml(field.name)}" ${field.required === false ? "" : "required"} rows="2" placeholder="${escapeHtml(field.placeholder || "")}"></textarea>` : `<input name="${escapeHtml(field.name)}" ${field.required === false ? "" : "required"} type="${field.type || "text"}" placeholder="${escapeHtml(field.placeholder || "")}">`}</label>`).join("")}<div class="garage-chat-turnstile"></div><button type="submit">${escapeHtml(submit)} <span>↗</span></button><output></output></form>`;
    mountTurnstile();
  };
  const mountTurnstile = async () => {
    await configReady;
    if (!turnstileSiteKey) return;
    const slot = controls.querySelector(".garage-chat-turnstile");
    if (!slot) return;
    const render = () => window.turnstile?.render(slot, { sitekey: turnstileSiteKey, theme: "light" });
    if (window.turnstile) return render();
    let script = document.querySelector("script[src*='turnstile/v0/api.js']");
    if (!script) {
      script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", render, { once: true });
  };
  const reset = () => {
    Object.assign(state, { flow: "", service: "", vehicle: "", note: "" });
    log.innerHTML = "";
    message("Guten Tag. Wobei dürfen wir Sie unterstützen?");
    options([
      { label: "Werkstatttermin", action: "workshop" },
      { label: "Fahrzeug verkaufen", action: "sell" },
      { label: "Fahrzeug finden", action: "catalog" },
      { label: "Direkt anrufen", action: "call" }
    ]);
  };
  const open = () => {
    panel.hidden = false;
    requestAnimationFrame(() => root.classList.add("is-open"));
    launcher.setAttribute("aria-expanded", "true");
    document.body.classList.add("garage-chat-open");
    close.focus();
  };
  const shut = () => {
    root.classList.remove("is-open");
    launcher.setAttribute("aria-expanded", "false");
    document.body.classList.remove("garage-chat-open");
    setTimeout(() => { panel.hidden = true; }, 260);
    launcher.focus();
  };
  const sendLead = async (data, output, button) => {
    button.disabled = true;
    button.firstChild.textContent = "Wird gesendet ";
    const payload = new FormData();
    Object.entries({ type: "concierge", formStarted: String(Date.now() - 3000), ...data }).forEach(([key, value]) => payload.append(key, value));
    try {
      const response = await fetch("/api/leads", { method: "POST", body: payload });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Übertragung fehlgeschlagen");
      controls.innerHTML = "";
      message(`Anfrage ${result.id} ist eingegangen. Unser Team meldet sich persönlich.`);
      options([{ label: "Neue Anfrage", action: "restart" }, { label: "071 278 60 60", action: "call" }]);
    } catch (error) {
      output.textContent = `${error.message}. Alternativ direkt anrufen.`;
      button.disabled = false;
      button.firstChild.textContent = "Anfrage senden ";
    }
  };

  launcher.addEventListener("click", () => panel.hidden ? open() : shut());
  close.addEventListener("click", shut);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !panel.hidden) shut(); });
  controls.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    if (action === "restart") return reset();
    if (action === "call") return void (location.href = "tel:+41712786060");
    if (action === "catalog") {
      message("Fahrzeug finden", true);
      message("Unser aktueller Bestand ist im Fahrzeugmarkt. Für Suchaufträge sprechen Sie direkt mit uns.");
      controls.innerHTML = `<div class="garage-chat-options"><a href="/fahrzeuge">Fahrzeuge ansehen <span>↗</span></a><a href="tel:+41712786060">Suchauftrag besprechen <span>↗</span></a></div>`;
      return;
    }
    if (action === "workshop") {
      state.flow = "workshop";
      message("Werkstatttermin", true);
      message("Welche Leistung passt am besten?");
      options(services.map(([value, label]) => ({ value, label, action: "service" })));
      return;
    }
    if (action === "service") {
      state.service = button.dataset.value;
      message(button.textContent.replace("↗", "").trim(), true);
      form({ legend: "Fahrzeug & Rückruf", fields: [{ label: "Fahrzeug", name: "vehicle", placeholder: "Marke, Modell, Baujahr" }, { label: "Telefon oder E-Mail", name: "contact", placeholder: "Wie erreichen wir Sie?" }, { label: "Kurze Beschreibung", name: "note", tag: "textarea", required: false, placeholder: "Was soll gemacht werden?" }], submit: "Termin anfragen" });
      return;
    }
    if (action === "sell") {
      state.flow = "sell";
      message("Fahrzeug verkaufen", true);
      message("Senden Sie Eckdaten. Wir melden uns für eine persönliche Bewertung.");
      form({ legend: "Fahrzeugbewertung", fields: [{ label: "Fahrzeug", name: "vehicle", placeholder: "Marke, Modell, Baujahr" }, { label: "Zustand", name: "note", tag: "textarea", placeholder: "Kilometer, Schäden, Besonderheiten" }, { label: "Telefon oder E-Mail", name: "contact", placeholder: "Wie erreichen wir Sie?" }], submit: "Bewertung anfragen" });
    }
  });
  controls.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.target));
    message(data.vehicle, true);
    sendLead({ service: state.service, condition: state.flow === "sell" ? "Fahrzeugverkauf" : "Werkstatttermin", ...data }, event.target.querySelector("output"), event.submitter);
  });

  reset();
})();
