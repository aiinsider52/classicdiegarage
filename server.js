const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { getCars, saveCars, saveVehicleImage, hasBlob, saveLead, getLeads, updateLead, readLeadPhoto } = require("./storage");
const i18n = require("./i18n/config.json");

const app = express();
const root = __dirname;
const publicDir = path.join(root, "public");
const baseUrl = String(process.env.PUBLIC_URL || "https://www.classiccardiegarage.autos").replace(/\/$/, "");
const absoluteUrl = (value) => (/^https?:\/\//.test(value) ? value : `${baseUrl}${value.startsWith("/") ? "" : "/"}${value}`);
// Translated pages live under /<path>/ (e.g. /en/leistungen); German is the default at /.
const LANGUAGES = i18n.languages;
const languageByPath = Object.fromEntries(LANGUAGES.filter((lang) => lang.path).map((lang) => [lang.path, lang]));
const langUrlPath = (lang, urlPath) => (lang.path ? `/${lang.path}${urlPath === "/" ? "/" : urlPath}` : urlPath);
const languageOf = (requestPath) => languageByPath[String(requestPath).split("/")[1]] || LANGUAGES[0];
const notFoundPage = (lang) => {
  const localized = lang.path ? path.join(publicDir, lang.path, "404.html") : "";
  return localized && fs.existsSync(localized) ? localized : path.join(publicDir, "404.html");
};
const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
// Vercel/Lambda package dir is read-only; only /tmp is writable.
const writableRoot = isServerless ? path.join(os.tmpdir(), "die-garage") : root;

app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(["/data", "/uploads", "/scripts", "/server.js", "/package.json", "/package-lock.json", "/.env", "/.env.example"], (_, res) => res.sendStatus(404));

app.use(["/admin", "/admin.html", "/admin.js", "/admin.css"], (_, res, next) => {
  res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  res.set("Cache-Control", "private, no-store");
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 6 },
  fileFilter: (_, file, done) => done(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype))
});
const adminUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 12 },
  fileFilter: (_, file, done) => done(null, /^image\/(jpeg|png|webp)$/.test(file.mimetype))
});
const leadLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
const adminLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false });

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const safeEqual = (left, right) => {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const adminAuth = (req, res, next) => {
  if (!process.env.ADMIN_USER || !process.env.ADMIN_PASSWORD) return res.status(503).json({ error: "Admin-Zugang ist noch nicht konfiguriert" });
  const [scheme, encoded] = String(req.headers.authorization || "").split(" ");
  let credentials = [];
  try { credentials = Buffer.from(encoded || "", "base64").toString("utf8").split(":"); } catch { credentials = []; }
  if (scheme !== "Basic" || !safeEqual(credentials.shift(), process.env.ADMIN_USER) || !safeEqual(credentials.join(":"), process.env.ADMIN_PASSWORD)) {
    res.set("WWW-Authenticate", 'Basic realm="Die Garage Verwaltung", charset="UTF-8"');
    return res.status(401).json({ error: "Anmeldung fehlgeschlagen" });
  }
  next();
};
const slugify = (value) => String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90);
const cleanText = (value, max = 300) => String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
const cleanUrl = (value) => {
  const url = cleanText(value, 1000);
  return /^(?:\/|https:\/\/)/.test(url) ? url : "";
};
const listValue = (value) => (Array.isArray(value) ? value : String(value || "").split(/\r?\n|,/)).map((item) => cleanText(item, 250)).filter(Boolean).slice(0, 40);
const maskVin = (value) => {
  const vin = cleanText(value, 32).toUpperCase().replace(/[^A-HJ-NPR-Z0-9*]/g, "");
  if (!vin) return "Auf Anfrage";
  if (vin.includes("*")) return vin;
  return vin.length > 8 ? `${vin.slice(0, 8)}${"*".repeat(Math.min(9, vin.length - 8))}` : `${vin.slice(0, 4)}****`;
};
const normalizeCar = (input, existing = {}) => {
  const brand = cleanText(input.brand ?? existing.brand, 80);
  const model = cleanText(input.model ?? existing.model, 120);
  const year = Number(input.year ?? existing.year);
  if (!brand || !model || !Number.isInteger(year) || year < 1886 || year > new Date().getFullYear() + 1) throw Object.assign(new Error("Marke, Modell oder Baujahr ungültig"), { status: 400 });
  const statusKey = ["available", "reserved", "sold"].includes(input.statusKey) ? input.statusKey : existing.statusKey || "available";
  const category = ["oldtimer", "modern", "daily"].includes(input.category) ? input.category : existing.category || "modern";
  const status = { available: "Verfügbar", reserved: "Reserviert", sold: "Verkauft" }[statusKey];
  const priceValueRaw = input.priceValue ?? existing.priceValue;
  const priceValue = priceValueRaw === "" || priceValueRaw == null ? null : Math.max(0, Number(priceValueRaw));
  const vinPrivate = cleanText(input.vinPrivate ?? existing.vinPrivate ?? input.vin ?? existing.vin, 32).toUpperCase();
  const image = cleanUrl(input.image ?? existing.image) || "/assets/workshop.jpg";
  const fallback = cleanUrl(input.fallback ?? existing.fallback) || "/assets/workshop.jpg";
  const gallery = listValue(input.gallery ?? existing.gallery).map(cleanUrl).filter(Boolean);
  return {
    ...existing,
    slug: slugify(input.slug || existing.slug || `${brand}-${model}-${year}`), brand, model, year,
    price: cleanText(input.price, 60) || (priceValue == null ? "Preis auf Anfrage" : `CHF ${Math.round(priceValue).toLocaleString("de-CH")}`),
    priceValue: Number.isFinite(priceValue) ? priceValue : null, currency: "CHF",
    mileage: cleanText(input.mileage ?? existing.mileage, 40), fuel: cleanText(input.fuel ?? existing.fuel, 40),
    power: cleanText(input.power ?? existing.power, 40), transmission: cleanText(input.transmission ?? existing.transmission, 80),
    drive: cleanText(input.drive ?? existing.drive, 60), color: cleanText(input.color ?? existing.color, 80),
    vinPrivate, vin: maskVin(vinPrivate), category, status, statusKey, image, fallback,
    gallery: gallery.length ? gallery : [image], description: cleanText(input.description ?? existing.description, 1200),
    equipment: listValue(input.equipment ?? existing.equipment), service: listValue(input.service ?? existing.service),
    published: input.published === true || input.published === "true" || input.published === "on",
    verified: input.verified === true || input.verified === "true" || input.verified === "on",
    updatedAt: new Date().toISOString()
  };
};
// Only documented, verified vehicles are shown publicly (no unverified listings with prices).
const isPublic = (car) => car.published !== false && car.verified === true;
const publicCar = ({ vinPrivate, ...car }) => ({ ...car, vin: maskVin(vinPrivate || car.vin) });
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const escapeXml = (value) => escapeHtml(value);

/* ---------- Lead notifications ---------- */
const LEAD_TYPES = {
  "sell-car": ["🚗", "Auto verkaufen"], appointment: ["🔧", "Werkstatttermin"], workshop: ["🔧", "Werkstatttermin"],
  "search-request": ["🔎", "Suchauftrag"], "vehicle-inquiry": ["💬", "Frage zu Fahrzeug"], "test-drive": ["🏁", "Probefahrt"],
  contact: ["✉️", "Kontaktanfrage"], general: ["✉️", "Anfrage"]
};
const LANGUAGE_NAMES = { de: "Deutsch", en: "Englisch", fr: "Französisch", it: "Italienisch", uk: "Ukrainisch", ru: "Russisch" };
const leadMessage = (lead, photoCount) => {
  const [icon, title] = LEAD_TYPES[lead.type] || LEAD_TYPES.general;
  const vehicle = lead.vehicle || [lead.year, lead.brand, lead.model].filter(Boolean).join(" ");
  const when = [lead.appointmentDate && new Date(`${lead.appointmentDate}T12:00:00`).toLocaleDateString("de-CH", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }), lead.appointmentTime].filter(Boolean).join(", ");
  const rows = [
    ["Kontakt", lead.contact], ["Fahrzeug", vehicle], ["Kilometer", lead.mileage && (/^\d[\d\s'.]*$/.test(lead.mileage) ? `${lead.mileage} km` : lead.mileage)],
    ["Zustand", lead.condition], [lead.type === "sell-car" ? "Verkaufsart" : "Leistung", lead.service], ["Wunschtermin", when], [lead.type === "sell-car" ? "Zeitrahmen" : "Anliegen", lead.urgency],
    ["Nachricht", lead.note], ["Fotos", photoCount ? `${photoCount}` : ""],
    ["Sprache", lead.language && lead.language !== "de" ? LANGUAGE_NAMES[lead.language] || lead.language : ""]
  ].filter(([, value]) => value);
  const stamp = new Date(lead.createdAt).toLocaleString("de-CH", { timeZone: "Europe/Zurich", dateStyle: "short", timeStyle: "short" });
  const html = [`${icon} <b>${escapeHtml(title)}</b>${vehicle ? ` · ${escapeHtml(vehicle)}` : ""}`, "",
    ...rows.map(([label, value]) => `<b>${escapeHtml(label)}:</b> ${escapeHtml(value)}`), "",
    `<i>${escapeHtml(lead.id)} · ${escapeHtml(stamp)}</i>`].join("\n");
  const text = [`${title}${vehicle ? ` – ${vehicle}` : ""}`, "", ...rows.map(([label, value]) => `${label}: ${value}`), "", `${lead.id} · ${stamp}`, lead.page ? `Seite: ${lead.page}` : ""].join("\n").trim();
  return { html, text, subject: `Neue Anfrage: ${title}${vehicle ? ` – ${vehicle}` : ""} (${lead.id})` };
};
const telegram = async (method, body) => {
  const response = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, { method: "POST", ...(body instanceof FormData ? { body } : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) throw new Error(`${method}: ${result.description || `HTTP ${response.status}`}`);
  return result;
};
// Text first (so the lead arrives even if photos fail), then the photos as one album.
const sendTelegramLead = async (html, files) => {
  const chatId = process.env.TELEGRAM_CHAT_ID;
  await telegram("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML", disable_web_page_preview: true });
  if (!files.length) return;
  try {
    const form = new FormData();
    form.append("chat_id", chatId);
    form.append("media", JSON.stringify(files.map((_, index) => ({ type: "photo", media: `attach://photo${index}` }))));
    files.forEach((file, index) => form.append(`photo${index}`, new Blob([file.buffer], { type: file.mimetype }), file.originalname || `photo${index}.jpg`));
    await telegram(files.length > 1 ? "sendMediaGroup" : "sendPhoto", files.length > 1 ? form : (() => { const single = new FormData(); single.append("chat_id", chatId); single.append("photo", new Blob([files[0].buffer], { type: files[0].mimetype }), files[0].originalname || "photo.jpg"); return single; })());
  } catch (error) {
    console.error("Telegram photos failed:", error.message);
  }
};

app.get("/api/cars", asyncRoute(async (_, res) => res.json((await getCars()).filter(isPublic).map(publicCar))));
app.get("/api/cars/:slug", asyncRoute(async (req, res) => {
  const cars = await getCars();
  const car = cars.find((item) => item.slug === req.params.slug);
  if (!car || !isPublic(car)) return res.status(404).json({ error: "Fahrzeug nicht gefunden" });
  res.json(publicCar(car));
}));

const renderCar = async (req, res, lang) => {
  const cars = await getCars();
  const car = cars.find((item) => item.slug === req.params.slug);
  if (!car || !isPublic(car)) return res.status(404).sendFile(notFoundPage(lang));
  const visibleCar = publicCar(car);
  const vehicleSchema = {
    "@context": "https://schema.org",
    "@type": "Vehicle",
    name: `${car.year} ${car.brand} ${car.model}`,
    description: car.description,
    image: car.gallery.map(absoluteUrl),
    ...(visibleCar.vin.includes("*") ? {} : { vehicleIdentificationNumber: visibleCar.vin }),
    mileageFromOdometer: { "@type": "QuantitativeValue", value: Number(car.mileage.replace(/\D/g, "")), unitCode: "KMT" },
    fuelType: car.fuel,
    vehicleTransmission: car.transmission,
    color: car.color,
    offers: {
      "@type": "Offer",
      priceCurrency: car.currency,
      price: car.priceValue || undefined,
      availability: car.statusKey === "sold" ? "https://schema.org/SoldOut" : car.statusKey === "reserved" ? "https://schema.org/LimitedAvailability" : "https://schema.org/InStock",
      seller: { "@type": "AutoDealer", name: "Classic Car die Garage GmbH", telephone: "+41712786060", address: "St. Gallerstrasse 29, 9325 Roggwil" }
    }
  };
  const templateFile = lang.path ? path.join(root, "i18n", "car", `${lang.code}.html`) : path.join(root, "car.html");
  const template = fs.readFileSync(templateFile, "utf8")
    .replaceAll("{{TITLE}}", escapeHtml(`${lang.carTitle.replace("{car}", `${car.brand} ${car.model}`)} | Classic Car die Garage GmbH`))
    .replaceAll("{{DESCRIPTION}}", escapeHtml(car.description))
    .replaceAll("{{SLUG}}", encodeURIComponent(car.slug))
    .replaceAll("{{OG_IMAGE}}", escapeHtml(absoluteUrl(car.image || "/assets/og-default.jpg")))
    .replaceAll("{{VEHICLE_SCHEMA}}", JSON.stringify(vehicleSchema).replace(/</g, "\\u003c"));
  res.type("html").send(template);
};
app.get("/fahrzeuge/:slug", asyncRoute((req, res) => renderCar(req, res, LANGUAGES[0])));
app.get("/:lang/fahrzeuge/:slug", asyncRoute((req, res, next) => {
  const lang = languageByPath[req.params.lang];
  return lang ? renderCar(req, res, lang) : next();
}));

app.use("/api/admin", adminLimit, adminAuth);
app.get("/api/admin/status", (_, res) => res.json({ ok: true, storage: hasBlob() ? "Vercel Blob" : process.env.VERCEL ? "Nicht konfiguriert" : "Lokale JSON-Datei", notifications: { email: Boolean(process.env.SMTP_HOST && process.env.LEAD_EMAIL), telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID), crm: Boolean(process.env.CRM_WEBHOOK_URL) } }));
app.get("/api/admin/cars", asyncRoute(async (_, res) => res.json(await getCars())));
app.post("/api/admin/cars", asyncRoute(async (req, res) => {
  const cars = await getCars();
  const car = normalizeCar(req.body);
  if (cars.some((item) => item.slug === car.slug)) return res.status(409).json({ error: "Slug bereits vorhanden" });
  cars.unshift(car);
  await saveCars(cars);
  res.status(201).json(car);
}));
app.put("/api/admin/cars/:slug", asyncRoute(async (req, res) => {
  const cars = await getCars();
  const index = cars.findIndex((item) => item.slug === req.params.slug);
  if (index < 0) return res.status(404).json({ error: "Fahrzeug nicht gefunden" });
  const car = normalizeCar(req.body, cars[index]);
  if (cars.some((item, itemIndex) => itemIndex !== index && item.slug === car.slug)) return res.status(409).json({ error: "Slug bereits vorhanden" });
  cars[index] = car;
  await saveCars(cars);
  res.json(car);
}));
app.delete("/api/admin/cars/:slug", asyncRoute(async (req, res) => {
  const cars = await getCars();
  const filtered = cars.filter((item) => item.slug !== req.params.slug);
  if (filtered.length === cars.length) return res.status(404).json({ error: "Fahrzeug nicht gefunden" });
  await saveCars(filtered);
  res.status(204).end();
}));
app.post("/api/admin/cars/:slug/images", adminUpload.array("images", 12), asyncRoute(async (req, res) => {
  if (!req.files?.length) return res.status(400).json({ error: "Keine Bilder ausgewählt" });
  const cars = await getCars();
  if (!cars.some((item) => item.slug === req.params.slug)) return res.status(404).json({ error: "Fahrzeug nicht gefunden" });
  const urls = await Promise.all(req.files.map((file) => saveVehicleImage(file, req.params.slug)));
  res.status(201).json({ urls });
}));

app.get("/api/config", (_, res) => res.json({ turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || "" }));
app.post("/api/leads", leadLimit, upload.array("photos", 6), asyncRoute(async (req, res) => {
  if (req.body.website) return res.status(400).json({ error: "Spam erkannt" });
  const contact = cleanText(req.body.contact, 180);
  if (contact.length < 5) return res.status(400).json({ error: "Kontakt fehlt oder ist zu kurz" });
  if (req.body.formStarted && Date.now() - Number(req.body.formStarted) < 1800) return res.status(400).json({ error: "Formular wurde zu schnell gesendet" });
  if (process.env.TURNSTILE_SECRET_KEY) {
    const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY, response: req.body["cf-turnstile-response"] || "", remoteip: req.ip })
    }).then((response) => response.json());
    if (!verification.success) return res.status(400).json({ error: "Spam-Schutz konnte nicht bestätigt werden" });
  }

  const files = req.files || [];
  const lead = {
    id: `DG-${Date.now()}`,
    createdAt: new Date().toISOString(),
    status: "neu",
    ip: req.ip,
    type: cleanText(req.body.type || "general", 40),
    service: cleanText(req.body.service, 120),
    appointmentDate: cleanText(req.body.appointmentDate, 20),
    appointmentTime: cleanText(req.body.appointmentTime, 40),
    contact,
    vehicle: cleanText(req.body.vehicle, 180),
    brand: cleanText(req.body.brand, 80),
    model: cleanText(req.body.model, 100),
    year: cleanText(req.body.year, 10),
    mileage: cleanText(req.body.mileage, 40),
    urgency: cleanText(req.body.urgency, 80),
    condition: cleanText(req.body.condition, 80),
    note: cleanText(req.body.note, 2000),
    language: cleanText(req.body.language, 8),
    page: cleanText(req.get("referer"), 300),
    photos: []
  };

  // Keep the lead first, then notify: a failed notification must never lose a customer.
  let stored = null;
  try { stored = await saveLead(lead, files); } catch (error) { console.error(`${lead.id} storage failed:`, error.message); }

  const message = leadMessage(lead, files.length);
  const deliveries = [];
  const deliveryErrors = [];
  if (process.env.SMTP_HOST && process.env.LEAD_EMAIL) deliveries.push((async () => {
    try {
      const transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: Number(process.env.SMTP_PORT) === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
      const replyTo = /@/.test(lead.contact) ? lead.contact : undefined;
      await transport.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: process.env.LEAD_EMAIL, replyTo, subject: message.subject, text: message.text, attachments: files.map((file) => ({ filename: file.originalname, content: file.buffer, contentType: file.mimetype })) });
      return "email";
    } catch (error) { deliveryErrors.push(`email: ${error.message}`); return null; }
  })());
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) deliveries.push((async () => {
    try {
      await sendTelegramLead(message.html, files);
      return "telegram";
    } catch (error) { deliveryErrors.push(`telegram: ${error.message}`); return null; }
  })());
  if (process.env.CRM_WEBHOOK_URL) deliveries.push((async () => {
    try {
      const response = await fetch(process.env.CRM_WEBHOOK_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(lead) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return "crm";
    } catch (error) { deliveryErrors.push(`crm: ${error.message}`); return null; }
  })());
  const delivered = (await Promise.all(deliveries)).filter(Boolean);
  if (deliveryErrors.length) console.error(`${lead.id} delivery errors:`, deliveryErrors.join("; "));
  if (!delivered.length && !stored) return res.status(503).json({ error: "Online-Anfragen sind noch nicht mit E-Mail, Telegram oder CRM verbunden", id: lead.id });
  res.json({ ok: true, id: lead.id, delivered: [...delivered, ...(stored ? [stored] : [])] });
}));

app.get("/api/admin/leads", asyncRoute(async (_, res) => {
  const leads = await getLeads();
  res.set("Cache-Control", "private, no-store").json(leads.map(({ photos = [], ...lead }) => ({ ...lead, photoCount: photos.length })));
}));
app.patch("/api/admin/leads/:id", asyncRoute(async (req, res) => {
  const status = ["neu", "in Arbeit", "erledigt"].includes(req.body.status) ? req.body.status : null;
  if (!status) return res.status(400).json({ error: "Status ungültig" });
  const lead = await updateLead(req.params.id, { status });
  if (!lead) return res.status(404).json({ error: "Anfrage nicht gefunden" });
  res.json({ ok: true, status: lead.status });
}));
app.get("/api/admin/leads/:id/photos/:index", asyncRoute(async (req, res) => {
  const lead = (await getLeads(1000)).find((item) => item.id === req.params.id);
  const photo = lead && await readLeadPhoto(lead, Number(req.params.index));
  if (!photo) return res.sendStatus(404);
  res.set("Cache-Control", "private, max-age=3600").type(photo.contentType || "image/jpeg").send(photo.body);
}));

app.get("/sitemap.xml", asyncRoute(async (_, res) => {
  const staticPaths = ["/", "/fahrzeuge", "/werkstatt", "/ankauf", "/ueber-uns", "/kontakt", "/termin", "/leistungen", "/services/reparatur", "/services/mechanik-wartung", "/services/restaurierung", "/services/pflege-lagerung", "/services/reifenwechsel", "/services/reifenhotel", "/services/detailing", "/services/saison-mfk-check", "/services/ankauf", "/services/autoreparatur-roggwil", "/services/autoankauf-roggwil", "/services/oldtimer-service-roggwil", "/brands/porsche", "/brands/mercedes", "/brands/bmw", "/impressum", "/datenschutz"];
  const cars = (await getCars()).filter(isPublic);
  const urls = LANGUAGES.flatMap((lang) => [
    ...staticPaths.map((url) => ({ url: langUrlPath(lang, url) })),
    ...cars.map((car) => ({ url: langUrlPath(lang, `/fahrzeuge/${car.slug}`), lastmod: car.updatedAt }))
  ]);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((entry) => `  <url><loc>${escapeXml(`${baseUrl}${entry.url}`)}</loc>${entry.lastmod ? `<lastmod>${escapeXml(entry.lastmod.slice(0, 10))}</lastmod>` : ""}</url>`).join("\n")}\n</urlset>\n`;
  res.type("application/xml").set("Cache-Control", "public, max-age=0, s-maxage=300").send(xml);
}));

// On Vercel, public assets are served by CDN; local development uses Express static files.
if (isServerless) {
  app.get("/", (_, res) => res.sendFile(path.join(publicDir, "index.html")));
} else {
  app.use(express.static(publicDir, {
    extensions: ["html"],
    setHeaders: (res, filePath) => {
      if (/\.(?:mp4|woff2)$/i.test(filePath)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      else if (/\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(filePath)) res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    }
  }));
}

app.use((req, res, next) => {
  if (req.method === "GET" && req.accepts("html")) {
    return res.status(404).sendFile(notFoundPage(languageOf(req.path)));
  }
  next();
});

app.use((error, _, res, next) => {
  if (res.headersSent) return next(error);
  console.error(error);
  if (error instanceof multer.MulterError) return res.status(400).json({ error: error.code === "LIMIT_FILE_SIZE" ? "Datei ist größer als 8 MB" : "Datei konnte nicht verarbeitet werden" });
  res.status(error.status || 500).json({ error: error.status ? error.message : "Interner Serverfehler" });
});

module.exports = app;

if (!isServerless) {
  const port = process.env.PORT || 4173;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Classic Car die Garage GmbH: http://localhost:${port}`);
  });
}
