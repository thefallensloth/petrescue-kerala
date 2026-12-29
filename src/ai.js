// AI assistance helpers: animal image classification, report categorization
// and potential duplicate-report detection.
//
// This build uses lightweight rule-based scoring so it runs with no external
// model or API key. In the full deployment the same functions can call a
// pretrained image-classification model (for example a Keras application)
// and return the same result shape.

const SPECIES = {
  Dog: ["dog", "puppy", "pup", "canine", "street dog", "naadan", "patti", "bitch"],
  Cat: ["cat", "kitten", "feline", "kitty"],
  Cow: ["cow", "calf", "cattle", "buffalo", "ox", "bull"],
  Bird: ["bird", "crow", "pigeon", "parrot", "eagle", "owl", "hen", "chicken", "peacock"],
  Monkey: ["monkey", "macaque", "langur", "simian"],
  Goat: ["goat", "sheep", "lamb"],
  Snake: ["snake", "cobra", "viper", "python", "krait"],
};

const CATEGORIES = {
  "Injured animal": ["injured", "bleeding", "wound", "fracture", "broken", "hit by", "accident", "hurt", "pain", "limp", "wound", "burn", "sick", "ill", "emaciated"],
  "Abandoned animal": ["abandoned", "left", "alone", "dumped", "deserted", "stray", "no mother", "litter", "newborn"],
  "Animal in distress": ["trapped", "stuck", "stranded", "drowning", "fell", "fallen", "rescued from", "chain", "cage", "pit", "well"],
  "Abuse or neglect": ["abuse", "abused", "beat", "beaten", "tied", "starving", "neglect", "neglected", "poison"],
  "Lost or found pet": ["lost", "missing", "found", "ran away", "escaped", "collar"],
};

function hits(text, words) {
  let n = 0;
  for (const w of words) if (text.includes(w)) n++;
  return n;
}

export function analyzeReport(text, fileName = "") {
  const t = `${text} ${fileName}`.toLowerCase();

  let species = "Other animal";
  let sHits = 0;
  for (const [name, words] of Object.entries(SPECIES)) {
    const h = hits(t, words);
    if (h > sHits) { sHits = h; species = name; }
  }
  const speciesConfidence = sHits > 0 ? Math.min(0.96, 0.62 + 0.11 * sHits) : 0.35;

  let category = "General rescue";
  let cHits = 0;
  for (const [name, words] of Object.entries(CATEGORIES)) {
    const h = hits(t, words);
    if (h > cHits) { cHits = h; category = name; }
  }
  const categoryConfidence = cHits > 0 ? Math.min(0.95, 0.6 + 0.12 * cHits) : 0.4;

  return {
    species,
    speciesConfidence: Number(speciesConfidence.toFixed(2)),
    category,
    categoryConfidence: Number(categoryConfidence.toFixed(2)),
  };
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some((v) => v === null || v === undefined || Number.isNaN(v))) return null;
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Returns reports that look like possible duplicates of the given one.
export function findDuplicates({ lat, lng, species, category, excludeId = null }) {
  const rows = db_allReports();
  const out = [];
  for (const r of rows) {
    if (excludeId && r.id === excludeId) continue;
    if (r.status === "closed") continue;
    let score = 0;
    if (species && r.ai_species === species) score += 1;
    if (category && r.ai_category === category) score += 1;
    let km = null;
    if (lat != null && lng != null && r.lat != null && r.lng != null) {
      km = haversineKm(lat, lng, r.lat, r.lng);
      if (km <= 5) score += 2;
      else if (km <= 25) score += 1;
    }
    if (score >= 3) out.push({ ...r, km });
  }
  out.sort((a, b) => (a.km ?? 999) - (b.km ?? 999));
  return out.slice(0, 5);
}

// Simple in-memory lookup filled by the server on boot.
let _reports = [];
export function setReportCache(rows) { _reports = rows; }
export function refreshReportCache(db) { _reports = db.prepare("SELECT * FROM reports").all(); }
function db_allReports() { return _reports; }

// Location-based recommendation: rank volunteers near a report.
export function recommendVolunteers(report, volunteers, limit = 5) {
  const scored = volunteers.map((v) => {
    const km = haversineKm(report.lat, report.lng, v.lat, v.lng);
    let score = 100;
    if (km != null) score -= Math.min(km, 100);
    if (v.district && report.district && v.district === report.district) score += 25;
    return { ...v, km, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}
