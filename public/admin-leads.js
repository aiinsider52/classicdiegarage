// Lead inbox for the admin. Uses request(), escapeHtml() and authorization from admin.js.
(() => {
  const view = document.querySelector("#leads-view");
  const shell = document.querySelector(".admin-shell");
  const listElement = document.querySelector("#lead-list");
  const badge = document.querySelector("#lead-badge");
  const TYPES = {
    "sell-car": "Auto verkaufen", appointment: "Werkstatttermin", workshop: "Werkstatttermin", "search-request": "Suchauftrag",
    "vehicle-inquiry": "Frage zu Fahrzeug", "test-drive": "Probefahrt", contact: "Kontaktanfrage", general: "Anfrage"
  };
  const LANGUAGES = { en: "Englisch", fr: "Französisch", it: "Italienisch", uk: "Ukrainisch", ru: "Russisch" };
  let leads = [];
  let filter = "offen";

  const contactLinks = (contact) => {
    if (/@/.test(contact)) return `<a href="mailto:${escapeHtml(contact)}">${escapeHtml(contact)}</a>`;
    const digits = contact.replace(/[^\d+]/g, "");
    const international = digits.startsWith("+") ? digits.slice(1) : digits.startsWith("00") ? digits.slice(2) : digits.startsWith("0") ? `41${digits.slice(1)}` : digits;
    return `<a href="tel:+${escapeHtml(international)}">${escapeHtml(contact)}</a><a class="admin-lead-wa" href="https://wa.me/${escapeHtml(international)}" target="_blank" rel="noopener">WhatsApp</a>`;
  };
  const formatDate = (value) => new Date(value).toLocaleString("de-CH", { dateStyle: "medium", timeStyle: "short" });

  const card = (lead) => {
    const vehicle = lead.vehicle || [lead.year, lead.brand, lead.model].filter(Boolean).join(" ");
    const when = [lead.appointmentDate && new Date(`${lead.appointmentDate}T12:00:00`).toLocaleDateString("de-CH", { weekday: "short", day: "2-digit", month: "2-digit" }), lead.appointmentTime].filter(Boolean).join(", ");
    const facts = [
      ["Kilometer", lead.mileage], ["Zustand", lead.condition], [lead.type === "sell-car" ? "Verkaufsart" : "Leistung", lead.service], ["Wunschtermin", when],
      [lead.type === "sell-car" ? "Zeitrahmen" : "Anliegen", lead.urgency], ["Sprache", LANGUAGES[lead.language] || ""]
    ].filter(([, value]) => value);
    const photos = Array.from({ length: lead.photoCount || 0 }, (_, index) => `<button type="button" class="admin-lead-photo" data-src="/api/admin/leads/${encodeURIComponent(lead.id)}/photos/${index}" aria-label="Foto ${index + 1} öffnen"></button>`).join("");
    return `<article class="admin-lead" data-status="${escapeHtml(lead.status || "neu")}" data-id="${escapeHtml(lead.id)}">
      <header><span class="admin-lead-type">${escapeHtml(TYPES[lead.type] || lead.type)}</span><time datetime="${escapeHtml(lead.createdAt)}">${escapeHtml(formatDate(lead.createdAt))}</time></header>
      <h2>${escapeHtml(vehicle || "Ohne Fahrzeugangabe")}</h2>
      <p class="admin-lead-contact">${contactLinks(lead.contact || "")}</p>
      ${facts.length ? `<dl>${facts.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>` : ""}
      ${lead.note ? `<p class="admin-lead-note">${escapeHtml(lead.note)}</p>` : ""}
      ${photos ? `<div class="admin-lead-photos">${photos}</div>` : ""}
      <footer><small>${escapeHtml(lead.id)}</small><label>Status <select data-lead-status>${["neu", "in Arbeit", "erledigt"].map((status) => `<option${status === (lead.status || "neu") ? " selected" : ""}>${status}</option>`).join("")}</select></label></footer>
    </article>`;
  };

  // Photos need the auth header, so they are fetched and shown as object URLs.
  const loadPhotos = () => listElement.querySelectorAll(".admin-lead-photo:not([data-loaded])").forEach(async (button) => {
    button.dataset.loaded = "true";
    try {
      const response = await fetch(button.dataset.src, { headers: { Authorization: authorization } });
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      button.style.backgroundImage = `url("${url}")`;
      button.dataset.url = url;
    } catch { button.classList.add("is-broken"); }
  });

  const render = () => {
    const open = leads.filter((lead) => lead.status !== "erledigt");
    badge.hidden = !open.length;
    badge.textContent = open.length;
    const visible = filter === "all" ? leads : filter === "erledigt" ? leads.filter((lead) => lead.status === "erledigt") : open;
    listElement.innerHTML = visible.length ? visible.map(card).join("") : `<p class="admin-empty">${filter === "offen" ? "Keine offenen Anfragen." : "Keine Anfragen."}</p>`;
    loadPhotos();
  };

  window.loadLeads = async () => {
    try {
      leads = await request("/api/admin/leads");
      render();
    } catch (error) {
      listElement.innerHTML = `<p class="admin-empty">Anfragen konnten nicht geladen werden: ${escapeHtml(error.message)}</p>`;
    }
  };

  document.querySelectorAll(".admin-tabs button").forEach((button) => button.addEventListener("click", () => {
    document.querySelectorAll(".admin-tabs button").forEach((item) => item.classList.toggle("active", item === button));
    const leadsActive = button.dataset.view === "leads";
    view.hidden = !leadsActive;
    shell.hidden = leadsActive;
    if (leadsActive) window.loadLeads();
  }));
  document.querySelectorAll("[data-lead-filter]").forEach((button) => button.addEventListener("click", () => {
    filter = button.dataset.leadFilter;
    document.querySelectorAll("[data-lead-filter]").forEach((item) => item.classList.toggle("active", item === button));
    render();
  }));
  document.querySelector("#leads-refresh").addEventListener("click", () => window.loadLeads());
  listElement.addEventListener("change", async (event) => {
    const select = event.target.closest("[data-lead-status]");
    if (!select) return;
    const article = select.closest(".admin-lead");
    select.disabled = true;
    try {
      await request(`/api/admin/leads/${encodeURIComponent(article.dataset.id)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: select.value }) });
      leads.find((lead) => lead.id === article.dataset.id).status = select.value;
      render();
    } catch (error) {
      alert(`Status konnte nicht gespeichert werden: ${error.message}`);
      select.disabled = false;
    }
  });
  listElement.addEventListener("click", (event) => {
    const photo = event.target.closest(".admin-lead-photo");
    if (photo?.dataset.url) window.open(photo.dataset.url, "_blank", "noopener");
  });
})();
