const slug = document.body.dataset.car;
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
fetch(`/api/cars/${slug}`).then((response) => response.json()).then((car) => {
  const image = document.querySelector("#detail-image");
  image.src = car.image;
  image.onerror = () => { image.src = car.fallback; };
  image.alt = `${car.brand} ${car.model}`;
  document.querySelector("#detail-status").textContent = DG_T(car.status);
  document.querySelector("#detail-title").innerHTML = `${escapeHtml(car.brand)}<br><em>${escapeHtml(car.model)}</em>`;
  document.querySelector("#detail-year").textContent = car.year;
  document.querySelector("#detail-mileage").textContent = car.mileage;
  document.querySelector("#detail-price").textContent = DG_T(car.price);
  document.querySelector("#detail-heading").textContent = `${car.year} ${car.brand} ${car.model}`;
  document.querySelector("#detail-description").textContent = car.description;
  document.querySelector("#form-model").value = `${car.brand} ${car.model}`;
  document.querySelector("#spec-grid").innerHTML = [
    [DG_T("Motorleistung"), car.power], [DG_T("Kraftstoff"), car.fuel], [DG_T("Getriebe"), car.transmission], [DG_T("Kilometer"), car.mileage],
    [DG_T("Antrieb"), car.drive], [DG_T("Farbe"), car.color], ["VIN", DG_T(car.vin)], [DG_T("Status"), DG_T(car.status)]
  ].map(([key, value]) => `<div><span>${escapeHtml(key)}</span><strong>${escapeHtml(value)}</strong></div>`).join("");
  document.querySelector("#equipment-list").innerHTML = car.equipment.map((item) => `<span>${escapeHtml(item)}</span>`).join("");
  document.querySelector("#service-history").innerHTML = car.service.map((item) => `<article><span>${escapeHtml(item.slice(0, 4))}</span><p>${escapeHtml(item.slice(6))}</p></article>`).join("");
  document.querySelector("#detail-gallery").innerHTML = car.gallery.map((src, index) => `<img src="${escapeHtml(src)}" onerror="this.src='/assets/workshop.jpg'" alt="${escapeHtml(DG_T("{car} Ansicht {n}", { car: `${car.brand} ${car.model}`, n: index + 1 }))}" loading="lazy">`).join("");
  if (car.statusKey === "sold") {
    const action = document.querySelector(".detail-action");
    action.querySelector("h3").textContent = DG_T("Dieses Fahrzeug ist verkauft.");
    action.querySelector("form").remove();
  }
}).catch(() => {
  document.querySelector("#car-detail").innerHTML = `<section class="page-content"><h1>${DG_T("Fahrzeug nicht verfügbar.")}</h1><a class="button button-dark" href="${DG_L("/fahrzeuge")}">${DG_T("Zum Katalog")}</a></section>`;
});
