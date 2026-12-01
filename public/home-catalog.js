(() => {
  const grid = document.querySelector("#home-car-grid");
  if (!grid) return;
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
  let cars = [];
  const emptyState = '<div class="catalog-empty"><span>Bestand</span><h3>Neue Fahrzeuge in Vorbereitung.</h3><p>Jedes Fahrzeug wird vor der Veröffentlichung geprüft und dokumentiert. Suchen Sie ein bestimmtes Modell? Wir finden es für Sie.</p><a href="/kontakt">Suchauftrag senden</a> <a href="tel:+41712786060">071 278 60 60</a></div>';
  const render = (category = "all") => {
    const visible = cars.filter((car) => category === "all" || car.category === category).slice(0, 4);
    if (!visible.length) {
      grid.innerHTML = cars.length
        ? '<div class="catalog-empty"><span>Keine Treffer</span><h3>Aktuell nichts in dieser Kategorie.</h3><p>Wir suchen gezielt für Sie. Senden Sie uns Ihren Suchauftrag.</p><a href="/kontakt">Suchauftrag senden</a></div>'
        : emptyState;
      return;
    }
    grid.innerHTML = visible.map((car) => `<a class="car-card status-${escapeHtml(car.statusKey)}" data-category="${escapeHtml(car.category)}" href="/fahrzeuge/${encodeURIComponent(car.slug)}"><div class="car-image"><img src="${escapeHtml(car.image)}" onerror="this.src='/assets/workshop.jpg'" alt="${escapeHtml(`${car.year} ${car.brand} ${car.model}`)}" loading="lazy"><span>${escapeHtml(car.status)}</span></div><div class="car-info"><p>${escapeHtml(car.year)} · ${escapeHtml(car.mileage)}</p><h3>${escapeHtml(car.brand)} ${escapeHtml(car.model)}</h3><strong>${escapeHtml(car.price)}</strong></div></a>`).join("");
  };
  fetch("/api/cars").then((response) => {
    if (!response.ok) throw new Error("Katalog nicht verfügbar");
    return response.json();
  }).then((data) => {
    cars = data;
    if (!cars.length) document.querySelectorAll(".inventory .filters, .inventory-button").forEach((element) => { element.style.display = "none"; });
    render();
    document.querySelectorAll(".inventory [data-filter]").forEach((button) => button.addEventListener("click", () => render(button.dataset.filter)));
    const label = document.querySelector(".inventory .section-heading .eyebrow");
    if (label && cars.length) label.textContent = `Kuratierte Auswahl · ${cars.length} ${cars.length === 1 ? "Fahrzeug" : "Fahrzeuge"}`;
  }).catch(() => { grid.innerHTML = emptyState; });
})();
