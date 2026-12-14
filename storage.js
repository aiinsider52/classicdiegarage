const fs = require("fs");
const path = require("path");
const { del, get, list, put } = require("@vercel/blob");

const root = __dirname;
const carsFile = path.join(root, "data", "cars.json");
const publicUploads = path.join(root, "public", "uploads", "vehicles");
// The full catalog (incl. unmasked VINs and unpublished cars) is stored under an
// unguessable random-suffixed path. Vehicle image URLs reveal the store host, so a
// fixed path like catalog/cars.json would be publicly downloadable.
const blobCatalogPrefix = "catalog/private/cars-";
const legacyCatalogPath = "catalog/cars.json";

const hasBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || (process.env.VERCEL_OIDC_TOKEN && process.env.BLOB_STORE_ID));

const readLocalCars = () => JSON.parse(fs.readFileSync(carsFile, "utf8"));

async function listCatalogBlobs() {
  const { blobs } = await list({ prefix: blobCatalogPrefix, limit: 100 });
  return blobs.sort((left, right) => new Date(right.uploadedAt) - new Date(left.uploadedAt));
}

async function readBlobCars() {
  const [latest] = await listCatalogBlobs();
  const catalog = latest || (await list({ prefix: legacyCatalogPath, limit: 1 })).blobs.find((blob) => blob.pathname === legacyCatalogPath);
  if (!catalog) return null;
  const response = await fetch(`${catalog.url}?v=${Date.now()}`, { cache: "no-store" });
  if (!response.ok) throw new Error("Fahrzeugkatalog konnte nicht aus Blob geladen werden");
  return response.json();
}

async function getCars() {
  if (!hasBlob()) return readLocalCars();
  try {
    return (await readBlobCars()) || readLocalCars();
  } catch (error) {
    console.error("Blob catalog read failed:", error.message);
    return readLocalCars();
  }
}

async function saveCars(cars) {
  const body = `${JSON.stringify(cars, null, 2)}\n`;
  if (hasBlob()) {
    const saved = await put(`${blobCatalogPrefix}${Date.now()}.json`, body, {
      access: "public",
      addRandomSuffix: true,
      cacheControlMaxAge: 60,
      contentType: "application/json"
    });
    const stale = (await listCatalogBlobs()).filter((blob) => blob.url !== saved.url).map((blob) => blob.url);
    const legacy = (await list({ prefix: legacyCatalogPath, limit: 1 })).blobs.filter((blob) => blob.pathname === legacyCatalogPath).map((blob) => blob.url);
    if (stale.length || legacy.length) await del([...stale, ...legacy]).catch((error) => console.error("Old catalog cleanup failed:", error.message));
    return "blob";
  }
  if (process.env.VERCEL) throw new Error("BLOB_READ_WRITE_TOKEN fehlt; Änderungen können nicht dauerhaft gespeichert werden");
  const temporaryFile = `${carsFile}.tmp`;
  fs.writeFileSync(temporaryFile, body, { mode: 0o600 });
  fs.renameSync(temporaryFile, carsFile);
  return "local";
}

const safeName = (name) => path.basename(name || "image.jpg").toLowerCase().replace(/[^a-z0-9._-]+/g, "-");

async function saveVehicleImage(file, slug) {
  const filename = `${Date.now()}-${safeName(file.originalname)}`;
  if (hasBlob()) {
    const blob = await put(`vehicles/${slug}/${filename}`, file.buffer, {
      access: "public",
      addRandomSuffix: false,
      contentType: file.mimetype,
      cacheControlMaxAge: 31536000
    });
    return blob.url;
  }
  if (process.env.VERCEL) throw new Error("BLOB_READ_WRITE_TOKEN fehlt; Bilder können nicht dauerhaft gespeichert werden");
  const destination = path.join(publicUploads, slug);
  fs.mkdirSync(destination, { recursive: true });
  fs.writeFileSync(path.join(destination, filename), file.buffer, { mode: 0o644 });
  return `/uploads/vehicles/${slug}/${filename}`;
}

/* ---------- Leads ----------
   Every request is kept in Blob so nothing is lost when Telegram or e-mail fail.
   Leads hold personal data: they are stored private when the store allows it,
   otherwise public under an unguessable random suffix, and only listed with the token. */
const leadPrefix = "leads/";
const leadsDir = path.join(process.env.VERCEL ? "/tmp/die-garage" : root, "data", "leads");

async function putPrivate(pathname, body, contentType) {
  try {
    const blob = await put(pathname, body, { access: "private", addRandomSuffix: true, contentType });
    return { pathname: blob.pathname, url: blob.url, access: "private" };
  } catch (error) {
    // Stores created as public refuse private blobs; fall back to an unguessable public URL.
    console.warn("Private blob upload failed, using public:", error.message);
    const blob = await put(pathname, body, { access: "public", addRandomSuffix: true, contentType, cacheControlMaxAge: 60 });
    return { pathname: blob.pathname, url: blob.url, access: "public" };
  }
}

// Reads a blob whether the store keeps it private or public.
async function readBlobBuffer(url) {
  try {
    const result = await get(url, { access: "private", useCache: false });
    if (result) return Buffer.from(await new Response(result.stream).arrayBuffer());
  } catch { /* public store: fall through */ }
  const response = await fetch(`${url}${url.includes("?") ? "&" : "?"}v=${Date.now()}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

// Saves the lead and its photos. Returns "blob", "local" or null (nowhere durable).
async function saveLead(lead, files = []) {
  if (hasBlob()) {
    lead.photos = await Promise.all(files.map(async (file, index) => {
      const extension = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" }[file.mimetype] || "";
      const stored = await putPrivate(`${leadPrefix}${lead.id}/photo-${index + 1}${extension}`, file.buffer, file.mimetype);
      return { ...stored, contentType: file.mimetype, name: safeName(file.originalname) };
    }));
    await putPrivate(`${leadPrefix}${lead.id}.json`, `${JSON.stringify(lead, null, 2)}\n`, "application/json");
    return "blob";
  }
  if (process.env.VERCEL) return null;
  fs.mkdirSync(leadsDir, { recursive: true });
  lead.photos = files.map((file, index) => ({ name: safeName(file.originalname), contentType: file.mimetype, local: `${lead.id}-photo-${index + 1}` }));
  files.forEach((file, index) => fs.writeFileSync(path.join(leadsDir, `${lead.id}-photo-${index + 1}`), file.buffer, { mode: 0o600 }));
  fs.writeFileSync(path.join(leadsDir, `${lead.id}.json`), JSON.stringify(lead, null, 2), { mode: 0o600 });
  return "local";
}

async function listLeadEntries() {
  const entries = [];
  let cursor;
  do {
    const page = await list({ prefix: leadPrefix, limit: 1000, cursor });
    entries.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return entries;
}

// Newest first; one JSON per lead, the latest upload wins when a lead was updated.
async function getLeads(limit = 200) {
  if (!hasBlob()) {
    if (!fs.existsSync(leadsDir)) return [];
    return fs.readdirSync(leadsDir).filter((name) => name.endsWith(".json"))
      .map((name) => JSON.parse(fs.readFileSync(path.join(leadsDir, name), "utf8")))
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, limit);
  }
  const latest = new Map();
  (await listLeadEntries()).filter((blob) => /^leads\/DG-\d+[^/]*\.json$/.test(blob.pathname)).forEach((blob) => {
    const id = blob.pathname.match(/^leads\/(DG-\d+)/)[1];
    const known = latest.get(id);
    if (!known || new Date(blob.uploadedAt) > new Date(known.uploadedAt)) latest.set(id, blob);
  });
  const newest = [...latest.values()].sort((a, b) => b.pathname.localeCompare(a.pathname)).slice(0, limit);
  const leads = await Promise.all(newest.map(async (blob) => {
    try {
      return JSON.parse((await readBlobBuffer(blob.url)).toString("utf8"));
    } catch (error) {
      console.error("Lead read failed:", blob.pathname, error.message);
      return null;
    }
  }));
  return leads.filter(Boolean);
}

async function updateLead(id, changes) {
  const lead = (await getLeads(1000)).find((item) => item.id === id);
  if (!lead) return null;
  const next = { ...lead, ...changes, updatedAt: new Date().toISOString() };
  if (hasBlob()) {
    const old = (await listLeadEntries()).filter((blob) => blob.pathname.startsWith(`${leadPrefix}${id}`) && blob.pathname.endsWith(".json")).map((blob) => blob.url);
    await putPrivate(`${leadPrefix}${id}.json`, `${JSON.stringify(next, null, 2)}\n`, "application/json");
    if (old.length) await del(old).catch((error) => console.error("Old lead cleanup failed:", error.message));
  } else {
    fs.writeFileSync(path.join(leadsDir, `${id}.json`), JSON.stringify(next, null, 2), { mode: 0o600 });
  }
  return next;
}

// Streams one stored photo of a lead (for the admin inbox).
async function readLeadPhoto(lead, index) {
  const photo = (lead.photos || [])[index];
  if (!photo || typeof photo !== "object") return null;
  if (photo.local) {
    const file = path.join(leadsDir, photo.local);
    return fs.existsSync(file) ? { contentType: photo.contentType, body: fs.readFileSync(file) } : null;
  }
  return photo.url ? { contentType: photo.contentType, body: await readBlobBuffer(photo.url) } : null;
}

module.exports = { getCars, saveCars, saveVehicleImage, hasBlob, saveLead, getLeads, updateLead, readLeadPhoto };
