const grid = document.querySelector("#catalog-grid");
const count = document.querySelector("#catalog-count");
const categoryButtons = document.querySelectorAll("[data-filter]");
const statusFilter = document.querySelector("#status-filter");
const sortFilter = document.querySelector("#sort-filter");
const searchInput = document.querySelector("#catalog-search");
const resetButton = document.querySelector("#catalog-reset");
let cars = [];
let category = "all";
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);

const card = (car, index) => `
  <a class="car-card catalog-card status-${escapeHtml(car.statusKey)}" data-category="${escapeHtml(car.category)}" data-status="${escapeHtml(car.statusKey)}" href="${DG_L(`/fahrzeuge/${encodeURIComponent(car.slug)}`)}">
    <div class="car-image">
      <img src="${escapeHtml(car.image)}" onerror="this.src='/assets/workshop.jpg'" alt="${escapeHtml(`${car.year} ${car.brand} ${car.model}`)}" loading="lazy">
      <span class="catalog-status">${escapeHtml(DG_T(car.status))}</span>
      ${car.verified ? `<span class="catalog-verified">${DG_T("DG geprüft")}</span>` : ""}
      <small class="catalog-lot">DG — ${String(index + 1).padStart(2, "0")}</small>
    </div>
    <div class="car-info">
      <p>${escapeHtml(car.year)} · ${escapeHtml(car.mileage)} · ${escapeHtml(car.power)}</p>
      <h3>${escapeHtml(car.brand)} ${escapeHtml(car.model)}</h3>
      <div class="catalog-meta"><span>${escapeHtml(car.transmission || DG_T("Getriebe auf Anfrage"))}</span><span>${escapeHtml(car.fuel || DG_T("Antrieb auf Anfrage"))}</span></div>
      <div class="catalog-price"><strong>${escapeHtml(DG_T(car.price))}</strong><span>${DG_T("Details ansehen ↗")}</span></div>
    </div>
  </a>`;

const render = () => {
  const status = statusFilter.value;
  const query = searchInput.value.trim().toLowerCase();
  const visible = cars.filter((car) => {
    const haystack = `${car.brand} ${car.model} ${car.year} ${car.mileage} ${car.fuel}`.toLowerCase();
    return (category === "all" || car.category === category) && (status === "all" || car.statusKey === status) && (!query || haystack.includes(query));
  }).sort((left, right) => {
    if (sortFilter.value === "newest") return Number(right.year) - Number(left.year);
    if (sortFilter.value === "oldest") return Number(left.year) - Number(right.year);
    if (sortFilter.value === "price-low") return (left.priceValue ?? Number.MAX_SAFE_INTEGER) - (right.priceValue ?? Number.MAX_SAFE_INTEGER);
    if (sortFilter.value === "price-high") return (right.priceValue ?? -1) - (left.priceValue ?? -1);
    return 0;
  });
  grid.innerHTML = visible.length ? visible.map(card).join("") : !cars.length ? `<div class="catalog-empty"><span>${DG_T("Bestand")}</span><h3>${DG_T("Neue Fahrzeuge in Vorbereitung.")}</h3><p>${DG_T("Jedes Fahrzeug wird vor der Veröffentlichung geprüft und dokumentiert. Suchen Sie ein bestimmtes Modell? Wir finden es für Sie.")}</p><a href="${DG_L("/kontakt")}">${DG_T("Suchauftrag senden")}</a> <a href="tel:+41712786060">071 278 60 60</a></div>` : `<div class="catalog-empty"><span>${DG_T("0 Fahrzeuge")}</span><h3>${DG_T("Keine passenden Fahrzeuge.")}</h3><p>${DG_T("Filter ändern oder Suchauftrag senden. Wir helfen persönlich weiter.")}</p><button type="button" id="empty-reset">${DG_T("Alle Fahrzeuge zeigen")}</button></div>`;
  document.querySelector("#empty-reset")?.addEventListener("click", resetFilters);
  count.textContent = visible.length;
  document.querySelector("#catalog-count-label").textContent = visible.length === 1 ? DG_T("Fahrzeug gefunden") : DG_T("Fahrzeuge gefunden");
  resetButton.hidden = category === "all" && status === "all" && !query && sortFilter.value === "featured";
};

const resetFilters = () => {
  category = "all";
  statusFilter.value = "all";
  sortFilter.value = "featured";
  searchInput.value = "";
  categoryButtons.forEach((item) => item.classList.toggle("active", item.dataset.filter === "all"));
  render();
};

categoryButtons.forEach((button) => button.addEventListener("click", () => {
  categoryButtons.forEach((item) => item.classList.remove("active"));
  button.classList.add("active");
  category = button.dataset.filter;
  render();
}));
statusFilter.addEventListener("change", render);
sortFilter.addEventListener("change", render);
searchInput.addEventListener("input", render);
resetButton.addEventListener("click", resetFilters);
fetch("/api/cars").then((response) => {
  if (!response.ok) throw new Error("Katalog nicht verfügbar");
  return response.json();
}).then((data) => { cars = data; render(); }).catch(() => {
  grid.innerHTML = `<p class="catalog-error">${DG_T("Fahrzeuge konnten nicht geladen werden. Bitte versuchen Sie es später erneut.")}</p>`;
  count.textContent = "0";
});
