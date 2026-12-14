const loginPanel = document.querySelector("#login-panel");
const app = document.querySelector("#admin-app");
const loginForm = document.querySelector("#login-form");
const carForm = document.querySelector("#car-form");
const list = document.querySelector("#admin-car-list");
const statusOutput = document.querySelector("#editor-status");
let authorization = sessionStorage.getItem("garageAdminAuth") || "";
let cars = [];
let activeSlug = "";
let listFilter = "all";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const makeAuthorization = (username, password) => `Basic ${btoa(unescape(encodeURIComponent(`${username}:${password}`)))}`;
const request = async (url, options = {}) => {
  const response = await fetch(url, { ...options, headers: { Authorization: authorization, ...(options.headers || {}) } });
  const result = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error || "Anfrage fehlgeschlagen"), { status: response.status });
  return result;
};
const showStatus = (message, type = "success") => { statusOutput.textContent = message; statusOutput.className = `admin-status ${type}`; };
const imageFor = (car) => car.image || car.fallback || "/assets/workshop.jpg";

const renderStats = () => {
  document.querySelector("#stat-all").textContent = cars.length;
  document.querySelector("#stat-online").textContent = cars.filter((car) => car.published !== false).length;
  document.querySelector("#stat-draft").textContent = cars.filter((car) => car.published === false).length;
  document.querySelector("#stat-available").textContent = cars.filter((car) => car.statusKey === "available").length;
};

const renderList = () => {
  const query = document.querySelector("#admin-search").value.trim().toLowerCase();
  const visible = cars.filter((car) => {
    const matchesText = `${car.brand} ${car.model} ${car.year}`.toLowerCase().includes(query);
    const matchesState = listFilter === "all" || (listFilter === "online" ? car.published !== false : car.published === false);
    return matchesText && matchesState;
  });
  document.querySelector("#admin-count").textContent = `${visible.length} von ${cars.length} Einträgen`;
  list.innerHTML = visible.map((car) => `<button class="admin-car-item ${car.slug === activeSlug ? "active" : ""}" data-slug="${escapeHtml(car.slug)}" data-status="${escapeHtml(car.statusKey)}" data-published="${car.published !== false}"><img src="${escapeHtml(imageFor(car))}" onerror="this.src='/assets/workshop.jpg'" alt=""><span><strong>${escapeHtml(car.brand)} ${escapeHtml(car.model)}</strong><small><i></i>${escapeHtml(car.status)} · ${car.published === false ? "Entwurf" : "Online"}</small></span></button>`).join("") || '<p class="admin-empty">Keine passenden Fahrzeuge.</p>';
  list.querySelectorAll("button").forEach((button) => button.addEventListener("click", () => editCar(button.dataset.slug)));
  renderStats();
};

const previewImages = (urls = []) => {
  document.querySelector("#image-preview").innerHTML = urls.filter(Boolean).map((url) => `<img src="${escapeHtml(url)}" onerror="this.remove()" alt="Fahrzeugbild">`).join("");
};

const formatUpdatedAt = (value) => {
  if (!value) return "Noch nicht gespeichert";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Gespeichert" : `Aktualisiert ${date.toLocaleDateString("de-CH")} · ${date.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" })}`;
};

const updateEditorState = () => {
  const published = carForm.elements.published.checked;
  const state = document.querySelector("#editor-state");
  const dot = document.querySelector("#editor-state-dot");
  state.textContent = published ? "Online" : "Entwurf";
  dot.classList.toggle("online", published);
  document.querySelector("#publish-label").textContent = published ? "Im Katalog sichtbar" : "Als Entwurf gespeichert";
  const preview = document.querySelector("#preview-button");
  preview.hidden = !activeSlug || !published;
  if (activeSlug && published) preview.href = `/fahrzeuge/${encodeURIComponent(activeSlug)}`;
};

const updateReadiness = () => {
  const fields = ["brand", "model", "year", "mileage", "power", "description", "image"];
  const complete = fields.filter((name) => String(carForm.elements[name]?.value || "").trim()).length;
  const galleryCount = String(carForm.elements.gallery.value || "").split(/\r?\n/).filter(Boolean).length;
  const score = Math.round(((complete + Math.min(galleryCount, 3) / 3) / (fields.length + 1)) * 100);
  document.querySelector("#readiness-value").textContent = `${score}%`;
  document.querySelector("#readiness-bar").style.width = `${score}%`;
  document.querySelector("#readiness-note").textContent = score >= 90 ? "Bereit für Veröffentlichung" : score >= 60 ? "Bilder und Details prüfen" : "Pflichtangaben ergänzen";
  document.querySelector("#description-count").textContent = carForm.elements.description.value.length;
  updateEditorState();
};

const fillForm = (car = {}) => {
  carForm.reset();
  activeSlug = car.slug || "";
  const values = { ...car, originalSlug: car.slug || "", equipment: (car.equipment || []).join("\n"), service: (car.service || []).join("\n"), gallery: (car.gallery || []).join("\n") };
  [...carForm.elements].forEach((field) => {
    if (!field.name || field.type === "file") return;
    if (field.type === "checkbox") field.checked = car[field.name] === true;
    else if (values[field.name] != null) field.value = values[field.name];
  });
  document.querySelector("#editor-kicker").textContent = car.slug ? `Lot ${car.slug}` : "Neuer Eintrag · zunächst Entwurf";
  document.querySelector("#editor-title").textContent = car.slug ? `${car.brand} ${car.model}` : "Fahrzeug erfassen";
  document.querySelector("#delete-button").hidden = !car.slug;
  document.querySelector("#editor-updated").textContent = formatUpdatedAt(car.updatedAt);
  previewImages(car.gallery || [car.image]);
  renderList();
  updateReadiness();
  statusOutput.textContent = "";
  statusOutput.className = "admin-status";
};
const editCar = (slug) => fillForm(cars.find((car) => car.slug === slug) || {});

const loadAdmin = async () => {
  const [status, loadedCars] = await Promise.all([request("/api/admin/status"), request("/api/admin/cars")]);
  cars = loadedCars;
  document.querySelector("#storage-status").textContent = `${status.storage} · Mail ${status.notifications.email ? "aktiv" : "off"} · Telegram ${status.notifications.telegram ? "aktiv" : "off"}`;
  loginPanel.hidden = true;
  app.hidden = false;
  renderList();
  fillForm(cars[0] || {});
  window.loadLeads?.();
};

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(loginForm);
  authorization = makeAuthorization(data.get("username"), data.get("password"));
  try {
    await loadAdmin();
    sessionStorage.setItem("garageAdminAuth", authorization);
    loginForm.reset();
  } catch (error) {
    document.querySelector("#login-status").textContent = error.message;
    authorization = "";
  }
});

carForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = document.querySelector('[form="car-form"]');
  button.disabled = true;
  button.textContent = "Speichert…";
  try {
    const data = Object.fromEntries(new FormData(carForm));
    data.published = carForm.elements.published.checked;
    data.verified = carForm.elements.verified.checked;
    const originalSlug = data.originalSlug;
    delete data.originalSlug;
    const saved = await request(originalSlug ? `/api/admin/cars/${encodeURIComponent(originalSlug)}` : "/api/admin/cars", { method: originalSlug ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const files = document.querySelector("#image-files").files;
    let finalCar = saved;
    if (files.length) {
      const images = new FormData();
      [...files].forEach((file) => images.append("images", file));
      const upload = await request(`/api/admin/cars/${encodeURIComponent(saved.slug)}/images`, { method: "POST", body: images });
      const gallery = [...upload.urls, ...(saved.gallery || [])];
      finalCar = await request(`/api/admin/cars/${encodeURIComponent(saved.slug)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...saved, image: upload.urls[0], gallery, published: saved.published, verified: saved.verified }) });
    }
    cars = await request("/api/admin/cars");
    fillForm(finalCar);
    showStatus(finalCar.published ? "Gespeichert und im Website-Katalog veröffentlicht." : "Entwurf gespeichert. Noch nicht im Website-Katalog sichtbar.");
  } catch (error) { showStatus(error.message, "error"); }
  finally { button.disabled = false; button.textContent = "Änderungen speichern"; }
});

document.querySelector("#new-button").addEventListener("click", () => fillForm({ published: false, verified: false, statusKey: "available", category: "modern", fallback: "/assets/workshop.jpg" }));
document.querySelector("#delete-button").addEventListener("click", async () => {
  if (!activeSlug || !confirm("Fahrzeug endgültig aus Verwaltung löschen?")) return;
  try { await request(`/api/admin/cars/${encodeURIComponent(activeSlug)}`, { method: "DELETE" }); cars = await request("/api/admin/cars"); fillForm(cars[0] || {}); showStatus("Fahrzeug gelöscht."); }
  catch (error) { showStatus(error.message, "error"); }
});
document.querySelector("#logout-button").addEventListener("click", () => { sessionStorage.removeItem("garageAdminAuth"); location.reload(); });
document.querySelector("#image-files").addEventListener("change", (event) => previewImages([...event.target.files].map((file) => URL.createObjectURL(file))));
document.querySelector("#admin-search").addEventListener("input", renderList);
document.querySelectorAll("[data-admin-filter]").forEach((button) => button.addEventListener("click", () => {
  document.querySelectorAll("[data-admin-filter]").forEach((item) => item.classList.remove("active"));
  button.classList.add("active");
  listFilter = button.dataset.adminFilter;
  renderList();
}));
carForm.addEventListener("input", updateReadiness);
carForm.addEventListener("change", updateReadiness);
document.querySelector("#copy-listing").addEventListener("click", async () => {
  const data = Object.fromEntries(new FormData(carForm));
  const equipment = String(data.equipment || "").split(/\r?\n/).filter(Boolean).map((item) => `• ${item}`).join("\n");
  const text = `${data.brand || "Fahrzeug"} ${data.model || ""} · ${data.year || ""}\n${data.price || (data.priceValue ? `CHF ${Number(data.priceValue).toLocaleString("de-CH")}` : "Preis auf Anfrage")}\n\n${data.description || ""}\n\n${data.mileage || ""} · ${data.power || ""} · ${data.transmission || ""}\n${equipment}\n\nBesichtigung bei Classic Car die Garage GmbH, Roggwil TG.\n+41 71 278 60 60`;
  try {
    await navigator.clipboard.writeText(text);
    showStatus("Inseratstext kopiert. Bereit für AutoScout24, Instagram oder Google Business.");
  } catch {
    showStatus("Text konnte nicht kopiert werden. Browser-Zugriff auf Zwischenablage fehlt.", "error");
  }
});

if (authorization) loadAdmin().catch(() => sessionStorage.removeItem("garageAdminAuth"));
