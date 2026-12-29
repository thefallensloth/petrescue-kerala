// Database layer for the hosted (Cloudflare Workers) build: D1 (env.DB) + R2 (env.FILES).
// Schema and demo data match the Bun build (src/db.js, src/seed.js).

export const DISTRICTS = [
  "Thiruvananthapuram", "Kollam", "Pathanamthitta", "Alappuzha", "Kottayam",
  "Idukki", "Ernakulam", "Thrissur", "Palakkad", "Malappuram", "Kozhikode",
  "Wayanad", "Kannur", "Kasaragod",
];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'public',
    phone TEXT DEFAULT '',
    district TEXT DEFAULT '',
    lat REAL,
    lng REAL,
    skills TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    photo TEXT DEFAULT '',
    location_name TEXT DEFAULT '',
    district TEXT DEFAULT '',
    lat REAL,
    lng REAL,
    ai_species TEXT DEFAULT '',
    ai_species_confidence REAL DEFAULT 0,
    ai_category TEXT DEFAULT '',
    ai_category_confidence REAL DEFAULT 0,
    duplicate_of TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    assigned_to INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS report_updates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    status TEXT DEFAULT '',
    note TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS adoptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    species TEXT NOT NULL,
    breed TEXT DEFAULT '',
    age TEXT DEFAULT '',
    gender TEXT DEFAULT '',
    description TEXT NOT NULL,
    photo TEXT DEFAULT '',
    district TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'available',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS adoption_applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    adoption_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    phone TEXT DEFAULT '',
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS lostfound (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    pet_name TEXT DEFAULT '',
    species TEXT NOT NULL,
    description TEXT NOT NULL,
    photo TEXT DEFAULT '',
    district TEXT DEFAULT '',
    location_name TEXT DEFAULT '',
    contact TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS vets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'clinic',
    district TEXT DEFAULT '',
    address TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    services TEXT DEFAULT '',
    hours TEXT DEFAULT '',
    lat REAL,
    lng REAL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS medical_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    animal_name TEXT NOT NULL,
    species TEXT NOT NULL,
    owner_name TEXT DEFAULT '',
    report_id INTEGER,
    adoption_id INTEGER,
    vet_id INTEGER,
    diagnosis TEXT NOT NULL,
    treatment TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    visit_date TEXT DEFAULT '',
    created_by INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS activity_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    action TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`,
];

/* ---------------- query helpers ---------------- */

export async function qAll(env, sql, ...args) {
  const st = env.DB.prepare(sql);
  const r = await (args.length ? st.bind(...args) : st).all();
  return r.results || [];
}

export async function qGet(env, sql, ...args) {
  const st = env.DB.prepare(sql);
  return (await (args.length ? st.bind(...args) : st).first()) || null;
}

export async function qRun(env, sql, ...args) {
  const st = env.DB.prepare(sql);
  const r = await (args.length ? st.bind(...args) : st).run();
  return r.meta?.last_row_id ?? 0;
}

export async function logAction(env, userId, action) {
  await qRun(env, "INSERT INTO activity_log (user_id, action) VALUES (?, ?)", userId ?? null, action);
}

/* ---------------- password hashing (PBKDF2, Web Crypto) ---------------- */

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
  return `pbkdf2$100000$${b64(salt)}$${b64(bits)}`;
}

export async function verifyPassword(pw, stored) {
  const [scheme, iters, saltB, hashB] = String(stored || "").split("$");
  if (scheme !== "pbkdf2") return false;
  try {
    const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: unb64(saltB), iterations: Number(iters) },
      key, 256
    );
    const a = new Uint8Array(bits), b = unb64(hashB);
    if (a.length !== b.length) return false;
    let d = 0;
    for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
    return d === 0;
  } catch {
    return false;
  }
}

/* ---------------- init + seed ---------------- */

let readyPromise = null;

export function ensureReady(env) {
  if (!readyPromise) {
    readyPromise = init(env).catch((e) => {
      readyPromise = null;
      throw e;
    });
  }
  return readyPromise;
}

async function init(env) {
  for (const s of SCHEMA) await env.DB.prepare(s).run();
  await seed(env);
}

async function seed(env) {
  const n = await qGet(env, "SELECT COUNT(*) AS n FROM users");
  if (n && n.n > 0) return;

  const addUser = async (name, email, pass, role, phone, district, lat, lng, skills) =>
    qRun(
      env,
      "INSERT INTO users (name, email, password_hash, role, phone, district, lat, lng, skills) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      name, email, await hashPassword(pass), role, phone, district, lat, lng, skills
    );

  const admin = await addUser("Admin", "admin@petrescue.in", "admin123", "admin", "9847000000", "Ernakulam", 9.9819, 76.2999, "");
  const anu = await addUser("Anu Thomas", "anu@petrescue.in", "vol123", "volunteer", "9847011111", "Ernakulam", 9.9989, 76.275, "Dog handling, First aid, Transport");
  const ravi = await addUser("Ravi Kumar", "ravi@petrescue.in", "vol123", "volunteer", "9847022222", "Thiruvananthapuram", 8.5241, 76.9366, "Cat rescue, Wildlife, Snake handling");
  const lakshmi = await addUser("Lakshmi Menon", "lakshmi@petrescue.in", "vol123", "volunteer", "9847033333", "Thrissur", 10.5276, 76.2144, "Shelter care, Adoption follow-up");
  const meera = await addUser("Dr. Meera Nair", "meera@petrescue.in", "vet123", "vet", "9847044444", "Kottayam", 9.5916, 76.5222, "Veterinary surgeon");
  const jovino = await addUser("Jovino Jose", "jovino@petrescue.in", "user123", "public", "9847055555", "Kottayam", 9.58, 76.53, "");

  // If another request seeded at the same moment, stop here (emails are unique).
  const check = await qGet(env, "SELECT COUNT(*) AS n FROM users");
  if (check && check.n > 6) return;

  const addVet = async (name, type, district, address, phone, services, hours, lat, lng) =>
    qRun(
      env,
      "INSERT INTO vets (name, type, district, address, phone, services, hours, lat, lng) VALUES (?,?,?,?,?,?,?,?,?)",
      name, type, district, address, phone, services, hours, lat, lng
    );

  const v1 = await addVet("Government Veterinary Hospital, Kottayam", "hospital", "Kottayam", "Collectorate PO, Kottayam", "0481-2562222", "Emergency care, Surgery, Vaccination", "Mon–Sat 8am–6pm", 9.5916, 76.5222);
  const v2 = await addVet("Paws & Claws Veterinary Clinic", "clinic", "Ernakulam", "MG Road, Kochi", "0484-2355555", "General check-up, Sterilisation, Deworming", "Daily 9am–8pm", 9.9706, 76.2864);
  const v3 = await addVet("Kerala Animal Welfare Shelter", "shelter", "Thiruvananthapuram", "Vizhinjam Road, Thiruvananthapuram", "0471-2456789", "Rescue kennels, Adoption, Ambulance", "Daily 8am–7pm", 8.5241, 76.9366);
  await addVet("Wildlife Trust of Kerala", "ngo", "Thrissur", "Peringavu, Thrissur", "0487-2334455", "Wildlife rescue, Rehabilitation", "Mon–Sat 9am–5pm", 10.5276, 76.2144);

  const addReport = async (userId, title, description, location, district, lat, lng, status, assigned = null, daysAgo = 0, updates = []) => {
    const ai = analyzeReport(title + " " + description);
    const rid = await qRun(
      env,
      `INSERT INTO reports (user_id, title, description, location_name, district, lat, lng, ai_species, ai_species_confidence, ai_category, ai_category_confidence, status, assigned_to, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now', ?))`,
      userId, title, description, location, district, lat, lng, ai.species, ai.speciesConfidence, ai.category, ai.categoryConfidence, status, assigned, `-${daysAgo} days`
    );
    for (const u of updates) {
      await qRun(
        env,
        "INSERT INTO report_updates (report_id, user_id, status, note, created_at) VALUES (?,?,?,?, datetime('now', ?))",
        rid, u.user, u.status, u.note, `-${Math.max(0, daysAgo - (u.day || 0))} days`
      );
    }
    return rid;
  };

  const r1 = await addReport(jovino, "Injured street dog near Kottayam bus stand", "A brown street dog with a bleeding wound on its front leg. It is lying near the bus stand and cannot walk properly. Needs first aid and a vet.", "Kottayam Bus Stand", "Kottayam", 9.5916, 76.5222, "assigned", anu, 1, [
    { user: anu, status: "assigned", note: "Accepted the request. Starting for the location now.", day: 0 },
  ]);
  await addReport(anu, "Abandoned puppies found in a sack", "Four newborn puppies were left in a sack near the market road. No mother is around. They are weak and need milk and shelter.", "Market Road, Ernakulam", "Ernakulam", 9.97, 76.28, "pending", null, 0, []);
  await addReport(lakshmi, "Cow calf stuck in an open drain", "A small calf fell into an open drain and is trapped. It is distressed and cannot climb out. Need help with lifting equipment.", "Ollur, Thrissur", "Thrissur", 10.48, 76.23, "in_progress", lakshmi, 2, [
    { user: lakshmi, status: "assigned", note: "Accepted. Taking rope and volunteer help.", day: 1 },
    { user: lakshmi, status: "in_progress", note: "Reached spot. Calming the calf before lifting.", day: 0 },
  ]);
  await addReport(ravi, "Injured crow on the roadside", "A crow with a hurt wing is sitting on the roadside. It cannot fly. It is being watched by a local shop owner.", "Kowdiar, Thiruvananthapuram", "Thiruvananthapuram", 8.53, 76.96, "rescued", ravi, 4, [
    { user: ravi, status: "assigned", note: "Accepted.", day: 3 },
    { user: ravi, status: "rescued", note: "Bird safely handed to Wildlife Trust of Kerala.", day: 2 },
  ]);
  await addReport(jovino, "Another report: injured dog near Kottayam", "Street dog with wound on leg near the bus stand. Looks like the same injured dog reported earlier.", "Kottayam Bus Stand", "Kottayam", 9.592, 76.523, "pending", null, 0, []);

  const addAdoption = async (userId, name, species, breed, age, gender, description, district, status) =>
    qRun(
      env,
      "INSERT INTO adoptions (user_id, name, species, breed, age, gender, description, district, status) VALUES (?,?,?,?,?,?,?,?,?)",
      userId, name, species, breed, age, gender, description, district, status
    );

  const a1 = await addAdoption(anu, "Pinku", "Dog", "Indie (Naadan)", "1 year", "Female", "Friendly and vaccinated street puppy. Loves children and is used to being around people. Needs a caring home.", "Ernakulam", "available");
  await addAdoption(lakshmi, "Mittu", "Cat", "Indie short-haired", "8 months", "Male", "Calm indoor kitten. Litter trained and dewormed. Gentle with visitors.", "Thrissur", "available");
  await addAdoption(ravi, "Kuttan", "Dog", "Labrador mix", "3 years", "Male", "Rescued from the roadside. Trained for basic commands and walks well on a leash.", "Thiruvananthapuram", "available");
  await addAdoption(lakshmi, "Chinnu", "Goat", "Malabari", "1.5 years", "Female", "Was abandoned after an injury. Healthy now and needs a farm home.", "Thrissur", "adopted");

  await qRun(
    env,
    "INSERT INTO adoption_applications (adoption_id, user_id, phone, message, status, created_at) VALUES (?,?,?,?,?, datetime('now','-1 day'))",
    a1, jovino, "9847055555", "I live in Kottayam with my family. We have a small yard and can give Pinku a good home.", "pending"
  );

  const addLF = async (userId, type, petName, species, description, district, location, contact, status) =>
    qRun(
      env,
      "INSERT INTO lostfound (user_id, type, pet_name, species, description, district, location_name, contact, status) VALUES (?,?,?,?,?,?,?,?,?)",
      userId, type, petName, species, description, district, location, contact, status
    );

  await addLF(jovino, "lost", "Tiger", "Dog", "Brown white mixed-breed dog, wearing a blue collar. Last seen near Kottayam railway station. Responds to the name Tiger.", "Kottayam", "Kottayam Railway Station", "9847055555", "open");
  await addLF(anu, "found", "Unknown", "Cat", "A grey cat with white paws found near Marine Drive. Very friendly and clean. Probably a pet.", "Ernakulam", "Marine Drive, Kochi", "9847011111", "open");
  await addLF(ravi, "lost", "Chitra", "Parrot", "Green ring-necked parrot, lost from the terrace around Kowdiar. Can say a few words.", "Thiruvananthapuram", "Kowdiar", "9847022222", "resolved");

  const addRecord = async (animal_name, species, owner_name, report_id, adoption_id, vet_id, diagnosis, treatment, notes, visit_date, created_by) =>
    qRun(
      env,
      "INSERT INTO medical_records (animal_name, species, owner_name, report_id, adoption_id, vet_id, diagnosis, treatment, notes, visit_date, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      animal_name, species, owner_name, report_id, adoption_id, vet_id, diagnosis, treatment, notes, visit_date, created_by
    );

  await addRecord("Injured street dog, Kottayam", "Dog", "Street dog (rescue)", r1, null, v1, "Deep wound on right front leg, mild infection", "Wound cleaned, antibiotics and anti-rabies vaccine given", "Review after 7 days", "2026-12-20", meera);
  await addRecord("Pinku", "Dog", "Kerala Animal Welfare Shelter", null, a1, v2, "Routine health check", "Vaccination, deworming", "Healthy, ready for adoption", "2026-12-10", meera);
  await addRecord("Injured crow", "Bird", "Wildlife Trust of Kerala", 4, null, v3, "Fractured wing", "Wing splinted, pain relief given", "Shifted to rehabilitation", "2026-12-15", meera);

  await logAction(env, admin, "Platform seeded with demo data");
}

// Local copy of the AI text analysis (kept here to avoid a circular import).
function analyzeReport(text) {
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
    "Injured animal": ["injured", "bleeding", "wound", "fracture", "broken", "hit by", "accident", "hurt", "pain", "limp", "burn", "sick", "ill", "emaciated"],
    "Abandoned animal": ["abandoned", "left", "alone", "dumped", "deserted", "stray", "no mother", "litter", "newborn"],
    "Animal in distress": ["trapped", "stuck", "stranded", "drowning", "fell", "fallen", "rescued from", "chain", "cage", "pit", "well"],
    "Abuse or neglect": ["abuse", "abused", "beat", "beaten", "tied", "starving", "neglect", "neglected", "poison"],
    "Lost or found pet": ["lost", "missing", "found", "ran away", "escaped", "collar"],
  };
  const t = `${text}`.toLowerCase();
  const score = (map) => {
    let best = "", bh = 0;
    for (const [k, ws] of Object.entries(map)) {
      const h = ws.filter((w) => t.includes(w)).length;
      if (h > bh) { bh = h; best = k; }
    }
    return [best, bh];
  };
  const [sp, sh] = score(SPECIES);
  const [cat, ch] = score(CATEGORIES);
  return {
    species: sh ? sp : "Other animal",
    speciesConfidence: sh ? Number(Math.min(0.96, 0.62 + 0.11 * sh).toFixed(2)) : 0.35,
    category: ch ? cat : "General rescue",
    categoryConfidence: ch ? Number(Math.min(0.95, 0.6 + 0.12 * ch).toFixed(2)) : 0.4,
  };
}
