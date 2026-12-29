import { db, log } from "./db.js";
import { analyzeReport } from "./ai.js";

export async function seedIfEmpty() {
  const count = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
  if (count > 0) return;

  const addUser = (name, email, pass, role, phone, district, lat, lng, skills) =>
    db.prepare(
      "INSERT INTO users (name, email, password_hash, role, phone, district, lat, lng, skills) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).run(name, email, Bun.password.hashSync(pass), role, phone, district, lat, lng, skills).lastInsertRowid;

  const admin = addUser("Admin", "admin@petrescue.in", "admin123", "admin", "9847000000", "Ernakulam", 9.9819, 76.2999, "");
  const anu = addUser("Anu Thomas", "anu@petrescue.in", "vol123", "volunteer", "9847011111", "Ernakulam", 9.9989, 76.275, "Dog handling, First aid, Transport");
  const ravi = addUser("Ravi Kumar", "ravi@petrescue.in", "vol123", "volunteer", "9847022222", "Thiruvananthapuram", 8.5241, 76.9366, "Cat rescue, Wildlife, Snake handling");
  const lakshmi = addUser("Lakshmi Menon", "lakshmi@petrescue.in", "vol123", "volunteer", "9847033333", "Thrissur", 10.5276, 76.2144, "Shelter care, Adoption follow-up");
  const meera = addUser("Dr. Meera Nair", "meera@petrescue.in", "vet123", "vet", "9847044444", "Kottayam", 9.5916, 76.5222, "Veterinary surgeon");
  const jovino = addUser("Jovino Jose", "jovino@petrescue.in", "user123", "public", "9847055555", "Kottayam", 9.58, 76.53, "");

  const addVet = (name, type, district, address, phone, services, hours, lat, lng) =>
    db.prepare("INSERT INTO vets (name, type, district, address, phone, services, hours, lat, lng) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(name, type, district, address, phone, services, hours, lat, lng).lastInsertRowid;

  const v1 = addVet("Government Veterinary Hospital, Kottayam", "hospital", "Kottayam", "Collectorate PO, Kottayam", "0481-2562222", "Emergency care, Surgery, Vaccination", "Mon–Sat 8am–6pm", 9.5916, 76.5222);
  const v2 = addVet("Paws & Claws Veterinary Clinic", "clinic", "Ernakulam", "MG Road, Kochi", "0484-2355555", "General check-up, Sterilisation, Deworming", "Daily 9am–8pm", 9.9706, 76.2864);
  const v3 = addVet("Kerala Animal Welfare Shelter", "shelter", "Thiruvananthapuram", "Vizhinjam Road, Thiruvananthapuram", "0471-2456789", "Rescue kennels, Adoption, Ambulance", "Daily 8am–7pm", 8.5241, 76.9366);
  addVet("Wildlife Trust of Kerala", "ngo", "Thrissur", "Peringavu, Thrissur", "0487-2334455", "Wildlife rescue, Rehabilitation", "Mon–Sat 9am–5pm", 10.5276, 76.2144);

  const addReport = (userId, title, description, location, district, lat, lng, status, assigned = null, daysAgo = 0, updates = []) => {
    const ai = analyzeReport(title + " " + description);
    const rid = db.prepare(
      `INSERT INTO reports (user_id, title, description, location_name, district, lat, lng, ai_species, ai_species_confidence, ai_category, ai_category_confidence, status, assigned_to, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now', ?))`
    ).run(userId, title, description, location, district, lat, lng, ai.species, ai.speciesConfidence, ai.category, ai.categoryConfidence, status, assigned, `-${daysAgo} days`).lastInsertRowid;
    for (const u of updates) {
      db.prepare("INSERT INTO report_updates (report_id, user_id, status, note, created_at) VALUES (?,?,?,?, datetime('now', ?))")
        .run(rid, u.user, u.status, u.note, `-${Math.max(0, daysAgo - (u.day || 0))} days`);
    }
    return rid;
  };

  const r1 = addReport(jovino, "Injured street dog near Kottayam bus stand", "A brown street dog with a bleeding wound on its front leg. It is lying near the bus stand and cannot walk properly. Needs first aid and a vet.", "Kottayam Bus Stand", "Kottayam", 9.5916, 76.5222, "assigned", anu, 1, [
    { user: anu, status: "assigned", note: "Accepted the request. Starting for the location now.", day: 0 },
  ]);
  addReport(anu, "Abandoned puppies found in a sack", "Four newborn puppies were left in a sack near the market road. No mother is around. They are weak and need milk and shelter.", "Market Road, Ernakulam", "Ernakulam", 9.97, 76.28, "pending", null, 0, []);
  addReport(lakshmi, "Cow calf stuck in an open drain", "A small calf fell into an open drain and is trapped. It is distressed and cannot climb out. Need help with lifting equipment.", "Ollur, Thrissur", "Thrissur", 10.48, 76.23, "in_progress", lakshmi, 2, [
    { user: lakshmi, status: "assigned", note: "Accepted. Taking rope and volunteer help.", day: 1 },
    { user: lakshmi, status: "in_progress", note: "Reached spot. Calming the calf before lifting.", day: 0 },
  ]);
  addReport(ravi, "Injured crow on the roadside", "A crow with a hurt wing is sitting on the roadside. It cannot fly. It is being watched by a local shop owner.", "Kowdiar, Thiruvananthapuram", "Thiruvananthapuram", 8.53, 76.96, "rescued", ravi, 4, [
    { user: ravi, status: "assigned", note: "Accepted.", day: 3 },
    { user: ravi, status: "rescued", note: "Bird safely handed to Wildlife Trust of Kerala.", day: 2 },
  ]);
  addReport(jovino, "Another report: injured dog near Kottayam", "Street dog with wound on leg near the bus stand. Looks like the same injured dog reported earlier.", "Kottayam Bus Stand", "Kottayam", 9.592, 76.523, "pending", null, 0, []);

  const addAdoption = (userId, name, species, breed, age, gender, description, district, status) =>
    db.prepare("INSERT INTO adoptions (user_id, name, species, breed, age, gender, description, district, status) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(userId, name, species, breed, age, gender, description, district, status).lastInsertRowid;

  const a1 = addAdoption(anu, "Pinku", "Dog", "Indie (Naadan)", "1 year", "Female", "Friendly and vaccinated street puppy. Loves children and is used to being around people. Needs a caring home.", "Ernakulam", "available");
  const a2 = addAdoption(lakshmi, "Mittu", "Cat", "Indie short-haired", "8 months", "Male", "Calm indoor kitten. Litter trained and dewormed. Gentle with visitors.", "Thrissur", "available");
  addAdoption(ravi, "Kuttan", "Dog", "Labrador mix", "3 years", "Male", "Rescued from the roadside. Trained for basic commands and walks well on a leash.", "Thiruvananthapuram", "available");
  addAdoption(lakshmi, "Chinnu", "Goat", "Malabari", "1.5 years", "Female", "Was abandoned after an injury. Healthy now and needs a farm home.", "Thrissur", "adopted");

  db.prepare("INSERT INTO adoption_applications (adoption_id, user_id, phone, message, status, created_at) VALUES (?,?,?,?,?, datetime('now','-1 day'))")
    .run(a1, jovino, "9847055555", "I live in Kottayam with my family. We have a small yard and can give Pinku a good home.", "pending");

  const addLF = (userId, type, petName, species, description, district, location, contact, status) =>
    db.prepare("INSERT INTO lostfound (user_id, type, pet_name, species, description, district, location_name, contact, status) VALUES (?,?,?,?,?,?,?,?,?)")
      .run(userId, type, petName, species, description, district, location, contact, status).lastInsertRowid;

  addLF(jovino, "lost", "Tiger", "Dog", "Brown white mixed-breed dog, wearing a blue collar. Last seen near Kottayam railway station. Responds to the name Tiger.", "Kottayam", "Kottayam Railway Station", "9847055555", "open");
  addLF(anu, "found", "Unknown", "Cat", "A grey cat with white paws found near Marine Drive. Very friendly and clean. Probably a pet.", "Ernakulam", "Marine Drive, Kochi", "9847011111", "open");
  addLF(ravi, "lost", "Chitra", "Parrot", "Green ring-necked parrot, lost from the terrace around Kowdiar. Can say a few words.", "Thiruvananthapuram", "Kowdiar", "9847022222", "resolved");

  db.prepare("INSERT INTO medical_records (animal_name, species, owner_name, report_id, adoption_id, vet_id, diagnosis, treatment, notes, visit_date, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run("Injured street dog, Kottayam", "Dog", "Street dog (rescue)", r1, null, v1, "Deep wound on right front leg, mild infection", "Wound cleaned, antibiotics and anti-rabies vaccine given", "Review after 7 days", "2026-12-20", meera);
  db.prepare("INSERT INTO medical_records (animal_name, species, owner_name, report_id, adoption_id, vet_id, diagnosis, treatment, notes, visit_date, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run("Pinku", "Dog", "Kerala Animal Welfare Shelter", null, a1, v2, "Routine health check", "Vaccination, deworming", "Healthy, ready for adoption", "2026-12-10", meera);
  db.prepare("INSERT INTO medical_records (animal_name, species, owner_name, report_id, adoption_id, vet_id, diagnosis, treatment, notes, visit_date, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .run("Injured crow", "Bird", "Wildlife Trust of Kerala", 4, null, v3, "Fractured wing", "Wing splinted, pain relief given", "Shifted to rehabilitation", "2026-12-15", meera);

  log(admin, "Platform seeded with demo data");
}

if (import.meta.main) {
  await seedIfEmpty();
  console.log("Seed complete. Login with admin@petrescue.in / admin123");
}
