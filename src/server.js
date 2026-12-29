import { join, extname } from "node:path";
import { db, log, DISTRICTS } from "./db.js";
import { seedIfEmpty } from "./seed.js";
import { analyzeReport, findDuplicates, refreshReportCache, recommendVolunteers, haversineKm } from "./ai.js";
import {
  layout, esc, fmtDate, statusBadge, photoBlock, speciesEmoji,
  districtOptions, redirect, errorPage, mapPickerScript,
} from "./ui.js";

await seedIfEmpty();
refreshReportCache(db);

/* ---------------- helpers ---------------- */

function getCookie(req, name) {
  const raw = req.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

function currentUser(req) {
  const token = getCookie(req, "session");
  if (!token) return null;
  return db.prepare(
    `SELECT u.id, u.name, u.email, u.role, u.phone, u.district, u.lat, u.lng, u.skills
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`
  ).get(token) || null;
}

function createSession(userId) {
  const token = crypto.randomUUID();
  db.prepare("INSERT INTO sessions (token, user_id) VALUES (?, ?)").run(token, userId);
  return `session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 7}`;
}

function html(body, status = 200, headers = {}) {
  return new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...headers } });
}

async function formData(req) {
  const fd = await req.formData();
  const out = {};
  for (const [k, v] of fd.entries()) out[k] = v;
  return out;
}

const num = (v) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

async function saveUpload(file) {
  if (!file || typeof file === "string" || !file.name || file.size === 0) return "";
  const allowed = [".jpg", ".jpeg", ".png", ".webp", ".gif"];
  let ext = extname(file.name).toLowerCase();
  if (!allowed.includes(ext)) ext = ".jpg";
  const name = `${crypto.randomUUID()}${ext}`;
  await Bun.write(join("uploads", name), file);
  return `/uploads/${name}`;
}

function multiMap(elId, points, zoom = 7) {
  const safe = points.map((p) => ({ lat: p.lat, lng: p.lng, html: esc(p.html) }));
  return `<script>
  (function(){
    const pts = ${JSON.stringify(safe)};
    const map = L.map('${elId}').setView([10.2, 76.3], ${zoom});
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    const layer = [];
    pts.forEach(p => { if (p.lat == null || p.lng == null) return; const m = L.marker([p.lat, p.lng]).addTo(map).bindPopup(p.html); layer.push(m); });
    if (layer.length > 1) map.fitBounds(L.featureGroup(layer).getBounds().pad(0.2));
    else if (layer.length === 1) map.setView(layer[0].getLatLng(), 12);
  })();
  </script>`;
}

function vetsList() {
  return db.prepare("SELECT * FROM vets ORDER BY name").all();
}

/* ---------------- pages ---------------- */

function homePage(user) {
  const stats = {
    reports: db.prepare("SELECT COUNT(*) n FROM reports").get().n,
    open: db.prepare("SELECT COUNT(*) n FROM reports WHERE status IN ('pending','assigned','in_progress')").get().n,
    rescues: db.prepare("SELECT COUNT(*) n FROM reports WHERE status IN ('rescued','closed')").get().n,
    volunteers: db.prepare("SELECT COUNT(*) n FROM users WHERE role IN ('volunteer','vet')").get().n,
    adoptions: db.prepare("SELECT COUNT(*) n FROM adoptions WHERE status='available'").get().n,
    adoptionsDone: db.prepare("SELECT COUNT(*) n FROM adoptions WHERE status='adopted'").get().n,
    lostfound: db.prepare("SELECT COUNT(*) n FROM lostfound WHERE status='open'").get().n,
    vets: db.prepare("SELECT COUNT(*) n FROM vets").get().n,
  };
  const open = db.prepare("SELECT * FROM reports WHERE status != 'closed' ORDER BY created_at DESC").all();

  const features = [
    ["🚨", "Animal rescue reporting", "Report an injured, abandoned or lost animal with a photo, description and exact map location.", "/report", "Report an animal"],
    ["🤝", "Rescue coordination", "Registered rescuers and volunteers view requests, accept assignments and update the rescue status.", "/rescues", "View requests"],
    ["🏠", "Adoption management", "Shelters publish adoption opportunities and the public submits adoption applications.", "/adoptions", "Browse adoptions"],
    ["🔎", "Lost & found pets", "Report a lost pet or a pet you found and help reunite them with their family.", "/lost-found", "Lost & found"],
    ["🩺", "Veterinary information", "Find veterinary clinics, hospitals, shelters and NGOs across Kerala.", "/vets", "Find a vet"],
    ["📋", "Animal medical records", "Track diagnoses, treatments and vaccination history for rescued and adopted animals.", "/records", "View records"],
    ["🤖", "AI assistance", "AI suggests the animal type, the report category and flags possibly duplicate reports.", "/report", "Try AI assist"],
    ["📍", "Location-based recommendations", "Nearby registered volunteers are recommended for each rescue request by distance.", "/rescues", "See recommendations"],
  ];

  const body = `
  <section class="hero">
    <div class="container">
      <div class="row align-items-center g-4">
        <div class="col-lg-7">
          <span class="badge rounded-pill text-bg-warning text-dark mb-3">AI-Assisted Animal Rescue &amp; Welfare Platform</span>
          <h1 class="display-4 mb-3">PetRescue <span class="text-warning">Kerala</span></h1>
          <p class="lead mb-4">One central place for citizens, rescuers, volunteers, shelters and veterinary service providers to report animals in need, coordinate rescues, adopt pets and share animal welfare information across Kerala.</p>
          <div class="d-flex flex-wrap gap-2">
            <a href="/report" class="btn btn-warning btn-lg fw-semibold">🚨 Report an Animal in Need</a>
            <a href="/rescues" class="btn btn-outline-light btn-lg">View Rescue Requests</a>
          </div>
        </div>
        <div class="col-lg-5">
          <div class="bg-white bg-opacity-10 border border-light border-opacity-25 rounded-4 p-4 text-white">
            <h5 class="fw-bold mb-3">Why PetRescue Kerala?</h5>
            <p class="mb-2 text-white-50">Rescue requests, adoption opportunities and animal welfare services are scattered across many channels.</p>
            <ul class="mb-0 ps-3 text-white-50">
              <li>Report an animal with photo and map location in one place</li>
              <li>Registered volunteers accept and track rescues</li>
              <li>AI helps classify, categorise and spot duplicate reports</li>
              <li>Admin dashboard monitors the whole platform</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="container my-5">
    <div class="row g-3">
      ${[
        ["Rescue reports", stats.reports, "📝"],
        ["Open rescues", stats.open, "🚨"],
        ["Animals rescued", stats.rescues, "✅"],
        ["Volunteers &amp; vets", stats.volunteers, "🤝"],
        ["Pets for adoption", stats.adoptions, "🏠"],
        ["Adoptions completed", stats.adoptionsDone, "❤️"],
        ["Open lost &amp; found", stats.lostfound, "🔎"],
        ["Vet services listed", stats.vets, "🩺"],
      ].map(([label, n, icon]) => `
        <div class="col-6 col-md-3">
          <div class="stat-card"><div class="d-flex justify-content-between align-items-start"><div><div class="num">${n}</div><div class="text-muted small mt-1">${label}</div></div><span style="font-size:1.5rem">${icon}</span></div></div>
        </div>`).join("")}
    </div>
  </section>

  <section class="container mb-5">
    <h2 class="section-title mb-1">Platform Modules</h2>
    <p class="text-muted mb-4">Every feature proposed in the PetRescue Kerala project.</p>
    <div class="row g-4">
      ${features.map(([icon, title, text, href, cta]) => `
        <div class="col-md-6 col-lg-3">
          <div class="feature-card d-flex flex-column">
            <span class="icon">${icon}</span>
            <h6 class="fw-bold">${title}</h6>
            <p class="small text-muted flex-grow-1">${text}</p>
            <a href="${href}" class="small fw-semibold text-success text-decoration-none">${cta} →</a>
          </div>
        </div>`).join("")}
    </div>
  </section>

  <section class="container mb-5">
    <div class="card p-4">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
        <div><h3 class="section-title mb-0">Live Rescue Map</h3><span class="text-muted small">Click a marker to open the request. Map data © OpenStreetMap.</span></div>
        <a href="/report" class="btn btn-brand btn-sm">+ New report</a>
      </div>
      <div id="homeMap"></div>
    </div>
  </section>

  <section class="container mb-5">
    <h2 class="section-title text-center mb-4">How It Works</h2>
    <div class="row g-4 text-center">
      <div class="col-md-4"><div class="feature-card"><span class="icon">📸</span><h6 class="fw-bold">1. Report</h6><p class="small text-muted mb-0">A citizen submits a photo, description and location of an animal in need. AI suggests the animal type and category.</p></div></div>
      <div class="col-md-4"><div class="feature-card"><span class="icon">📍</span><h6 class="fw-bold">2. Coordinate</h6><p class="small text-muted mb-0">The system recommends nearby volunteers. A rescuer accepts the request and updates progress step by step.</p></div></div>
      <div class="col-md-4"><div class="feature-card"><span class="icon">❤️</span><h6 class="fw-bold">3. Care &amp; Adopt</h6><p class="small text-muted mb-0">Medical records are added, pets find new homes through adoption, and lost pets are reunited.</p></div></div>
    </div>
  </section>

  <section class="container mb-5">
    <div class="d-flex justify-content-between align-items-center mb-3">
      <h2 class="section-title mb-0">Recent Rescue Requests</h2>
      <a href="/rescues" class="small fw-semibold text-success text-decoration-none">View all →</a>
    </div>
    <div class="row g-4">
      ${open.slice(0, 3).map(reportCard).join("") || '<div class="col-12"><p class="text-muted">No rescue requests yet.</p></div>'}
    </div>
  </section>`;

  const points = open.map((r) => ({ lat: r.lat, lng: r.lng, html: `#${r.id} ${r.title}` }));
  return layout({ title: "Home", user, body, active: "home", scripts: multiMap("homeMap", points) });
}

function reportCard(r) {
  return `<div class="col-md-6 col-lg-4">
    <div class="card h-100 overflow-hidden">
      ${photoBlock(r.photo, r.ai_species, 180)}
      <div class="card-body d-flex flex-column">
        <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
          <span class="badge text-bg-light border">${speciesEmoji(r.ai_species)} ${esc(r.ai_species)}</span>
          ${statusBadge(r.status)}
        </div>
        <h6 class="fw-bold">${esc(r.title)}</h6>
        <p class="small text-muted flex-grow-1 mb-2">${esc(r.description.slice(0, 110))}${r.description.length > 110 ? "…" : ""}</p>
        <div class="small text-muted mb-3">📍 ${esc(r.location_name || r.district || "Kerala")}, ${esc(r.district)}<br>🗓 ${fmtDate(r.created_at)} · ${esc(r.ai_category)}</div>
        <a href="/rescues/${r.id}" class="btn btn-outline-success btn-sm">View request</a>
      </div>
    </div>
  </div>`;
}

/* ---------------- auth pages ---------------- */

function registerPage(user, error = "") {
  const body = `
  <div class="container py-5" style="max-width:960px">
    <h1 class="section-title">Create your account</h1>
    <p class="text-muted">Join as a citizen, a volunteer rescuer or a veterinary service provider.</p>
    ${error ? `<div class="alert alert-danger">${esc(error)}</div>` : ""}
    <form method="post" action="/register" class="card p-4">
      <div class="row g-3">
        <div class="col-md-6"><label class="form-label">Full name</label><input name="name" class="form-control" required></div>
        <div class="col-md-6"><label class="form-label">Email</label><input type="email" name="email" class="form-control" required></div>
        <div class="col-md-4"><label class="form-label">Password</label><input type="password" name="password" class="form-control" minlength="5" required></div>
        <div class="col-md-4"><label class="form-label">Register as</label>
          <select name="role" id="roleSelect" class="form-select">
            <option value="public">Public user (citizen)</option>
            <option value="volunteer">Rescuer / Volunteer</option>
            <option value="vet">Veterinary service provider</option>
          </select>
        </div>
        <div class="col-md-4"><label class="form-label">Phone</label><input name="phone" class="form-control" placeholder="98xxxxxxxx"></div>
        <div class="col-md-6"><label class="form-label">District</label><select name="district" class="form-select">${districtOptions()}</select></div>
        <div class="col-md-6"><label class="form-label">Skills / services (optional)</label><input name="skills" class="form-control" placeholder="e.g. Dog handling, First aid"></div>
        <div class="col-12" id="volunteerBox" style="display:none">
          <label class="form-label">Your base location (for location-based recommendations)</label>
          <div class="row g-2 mb-2">
            <div class="col-md-3"><input id="lat" name="lat" class="form-control" placeholder="Latitude" readonly></div>
            <div class="col-md-3"><input id="lng" name="lng" class="form-control" placeholder="Longitude" readonly></div>
            <div class="col-md-6 d-flex align-items-center"><button type="button" id="useGps" class="btn btn-outline-secondary btn-sm">Use my current location</button><span id="coordLabel" class="ms-2 small text-muted"></span></div>
          </div>
          <div id="pickerMap"></div>
          <div class="form-text">Click on the map to drop a pin at the place you work from.</div>
        </div>
      </div>
      <button class="btn btn-brand mt-4">Register</button>
      <p class="small text-muted mt-3 mb-0">Already have an account? <a href="/login">Login</a></p>
    </form>
  </div>`;
  const scripts = mapPickerScript() + `<script>
    const roleSel = document.getElementById('roleSelect');
    const box = document.getElementById('volunteerBox');
    function toggleBox(){ box.style.display = (roleSel.value === 'volunteer' || roleSel.value === 'vet') ? 'block' : 'none'; }
    roleSel.addEventListener('change', toggleBox); toggleBox();
  </script>`;
  return layout({ title: "Register", user, body, scripts });
}

function loginPage(user, error = "") {
  const body = `
  <div class="container py-5" style="max-width:480px">
    <h1 class="section-title">Login</h1>
    ${error ? `<div class="alert alert-danger">${esc(error)}</div>` : ""}
    <form method="post" action="/login" class="card p-4">
      <label class="form-label">Email</label><input type="email" name="email" class="form-control mb-3" required>
      <label class="form-label">Password</label><input type="password" name="password" class="form-control mb-4" required>
      <button class="btn btn-brand">Login</button>
      <p class="small text-muted mt-3 mb-0">New here? <a href="/register">Create an account</a></p>
    </form>
    <div class="card p-3 mt-3 small text-muted">
      <strong>Demo accounts</strong><br>
      Admin: admin@petrescue.in / admin123<br>
      Volunteer: anu@petrescue.in / vol123<br>
      Vet: meera@petrescue.in / vet123<br>
      Public: jovino@petrescue.in / user123
    </div>
  </div>`;
  return layout({ title: "Login", user, body });
}

/* ---------------- rescue reporting ---------------- */

function reportFormPage(user) {
  const body = `
  <div class="container py-5">
    <h1 class="section-title">Report an Animal in Need</h1>
    <p class="text-muted">Submit a photograph, description and geographical location. AI assistance will suggest the animal type and report category.</p>
    <div class="row g-4">
      <div class="col-lg-7">
        <form method="post" action="/report" enctype="multipart/form-data" class="card p-4">
          <label class="form-label fw-semibold">Photograph of the animal</label>
          <input type="file" name="photo" id="photoInput" accept="image/*" class="form-control mb-3">
          <label class="form-label fw-semibold">Short title</label>
          <input name="title" id="titleInput" class="form-control mb-3" required placeholder="e.g. Injured street dog near bus stand">
          <label class="form-label fw-semibold">Description</label>
          <textarea name="description" id="descInput" class="form-control mb-3" rows="4" required placeholder="Describe the animal, its condition and the situation. Mention words like injured, bleeding, abandoned, trapped, lost…"></textarea>
          <div class="ai-box mb-3" id="aiPreview">
            <strong>🤖 AI assist preview</strong>
            <div class="small mt-1" id="aiText">Start typing a description. The AI helper will suggest the animal type, the report category and check for possible duplicate reports.</div>
          </div>
          <div class="row g-3">
            <div class="col-md-6"><label class="form-label fw-semibold">District</label><select name="district" class="form-select">${districtOptions()}</select></div>
            <div class="col-md-6"><label class="form-label fw-semibold">Landmark / place</label><input name="location_name" class="form-control" placeholder="e.g. Near Kottayam bus stand" required></div>
          </div>
          <div class="mt-3">
            <label class="form-label fw-semibold">Geographical location</label>
            <div class="row g-2 mb-2">
              <div class="col-md-3"><input id="lat" name="lat" class="form-control" placeholder="Latitude" readonly required></div>
              <div class="col-md-3"><input id="lng" name="lng" class="form-control" placeholder="Longitude" readonly required></div>
              <div class="col-md-6 d-flex align-items-center"><button type="button" id="useGps" class="btn btn-outline-secondary btn-sm">Use my current location</button><span id="coordLabel" class="ms-2 small text-muted"></span></div>
            </div>
            <div id="pickerMap"></div>
            <div class="form-text">Click on the map to mark the exact spot.</div>
          </div>
          <button class="btn btn-brand btn-lg mt-4">Submit rescue report</button>
        </form>
      </div>
      <div class="col-lg-5">
        <div class="card p-4">
          <h6 class="fw-bold">What happens next?</h6>
          <ol class="small text-muted ps-3 mb-0">
            <li class="mb-2">The AI assistant classifies the animal and categorises the report.</li>
            <li class="mb-2">It checks existing open reports for possible duplicates (same animal type, category and nearby location).</li>
            <li class="mb-2">The request appears on the rescue map for registered volunteers and rescuers.</li>
            <li class="mb-2">Nearby volunteers are recommended based on distance.</li>
            <li>A volunteer accepts the request and updates progress until the rescue is complete.</li>
          </ol>
        </div>
      </div>
    </div>
  </div>`;

  const otherOpen = db.prepare("SELECT id, title, ai_species, ai_category, district, lat, lng FROM reports WHERE status != 'closed'").all();
  const scripts = mapPickerScript() + `<script>
    const otherOpen = ${JSON.stringify(otherOpen)};
    function aiAnalyze(text, fileName){
      const SPECIES = { Dog:['dog','puppy','pup','canine','street dog','naadan','patti'], Cat:['cat','kitten','feline','kitty'], Cow:['cow','calf','cattle','buffalo','ox','bull'], Bird:['bird','crow','pigeon','parrot','eagle','owl','hen','chicken','peacock'], Monkey:['monkey','macaque','langur'], Goat:['goat','sheep','lamb'], Snake:['snake','cobra','viper','python','krait'] };
      const CATS = { 'Injured animal':['injured','bleeding','wound','fracture','broken','hit by','accident','hurt','pain','limp','burn','sick','ill'], 'Abandoned animal':['abandoned','left','alone','dumped','deserted','stray','no mother','litter','newborn'], 'Animal in distress':['trapped','stuck','stranded','drowning','fell','fallen','chain','cage','pit','well'], 'Abuse or neglect':['abuse','beat','beaten','tied','starving','neglect','poison'], 'Lost or found pet':['lost','missing','found','ran away','escaped','collar'] };
      function score(map, t){ let best='', bh=0; for (const [k, ws] of Object.entries(map)) { const h = ws.filter(w=>t.includes(w)).length; if (h>bh){bh=h;best=k;} } return [best,bh]; }
      const t = (text + ' ' + fileName).toLowerCase();
      const [sp, sh] = score(SPECIES, t); const [cat, ch] = score(CATS, t);
      return { species: sh ? sp : 'Other animal', spConf: sh ? Math.min(0.96, 0.62+0.11*sh) : 0.35, category: ch ? cat : 'General rescue', catConf: ch ? Math.min(0.95, 0.6+0.12*ch) : 0.4 };
    }
    function hav(a,b,c,d){ const R=6371,r=x=>x*Math.PI/180,dl=r(c-a),dg=r(d-b); const x=Math.sin(dl/2)**2+Math.cos(r(a))*Math.cos(r(c))*Math.sin(dg/2)**2; return R*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x)); }
    function update(){
      const text = document.getElementById('descInput').value + ' ' + document.getElementById('titleInput').value;
      const file = document.getElementById('photoInput').files[0];
      const res = aiAnalyze(text, file ? file.name : '');
      const lat = parseFloat(document.getElementById('lat').value), lng = parseFloat(document.getElementById('lng').value);
      const dups = [];
      otherOpen.forEach(r => {
        let s = 0; if (r.ai_species === res.species) s++; if (r.ai_category === res.category) s++;
        if (!isNaN(lat) && !isNaN(lng) && r.lat != null) { const km = hav(lat,lng,r.lat,r.lng); if (km<=5) s+=2; else if (km<=25) s+=1; }
        if (s>=3) dups.push('#'+r.id+' '+r.title);
      });
      let h = '<strong>🤖 AI assist preview</strong><div class="small mt-1">';
      h += 'Animal type: <b>'+res.species+'</b> ('+Math.round(res.spConf*100)+'% confidence)<br>';
      h += 'Report category: <b>'+res.category+'</b> ('+Math.round(res.catConf*100)+'% confidence)';
      if (dups.length) h += '<div class="alert alert-warning p-2 mt-2 mb-0">⚠ Possible duplicate of: '+dups.join(', ')+'</div>';
      else h += '<div class="text-muted mt-1">No possible duplicate reports found.</div>';
      document.getElementById('aiText').innerHTML = h + '</div>';
    }
    ['descInput','titleInput','photoInput','lat','lng'].forEach(id => document.getElementById(id).addEventListener('input', update));
    document.getElementById('descInput').addEventListener('input', update);
  </script>`;
  return layout({ title: "Report an animal", user, body, active: "rescues", scripts });
}

/* ---------------- rescue list + detail ---------------- */

function rescuesPage(user, url) {
  const status = url.searchParams.get("status") || "";
  const category = url.searchParams.get("category") || "";
  const district = url.searchParams.get("district") || "";
  const q = (url.searchParams.get("q") || "").trim();

  let sql = "SELECT * FROM reports WHERE 1=1";
  const args = [];
  if (status) { sql += " AND status = ?"; args.push(status); }
  if (category) { sql += " AND ai_category = ?"; args.push(category); }
  if (district) { sql += " AND district = ?"; args.push(district); }
  if (q) { sql += " AND (title LIKE ? OR description LIKE ? OR location_name LIKE ?)"; args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  sql += " ORDER BY created_at DESC";
  const rows = db.prepare(sql).all(...args);
  const cats = db.prepare("SELECT DISTINCT ai_category c FROM reports ORDER BY c").all().map((r) => r.c).filter(Boolean);

  const body = `
  <div class="container py-5">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
      <div><h1 class="section-title mb-0">Rescue Requests</h1><p class="text-muted mb-0">${user?.role === "volunteer" || user?.role === "admin" ? "View available requests, accept assignments and update progress." : "View rescue requests across Kerala. Volunteers can login to accept requests."}</p></div>
      <a href="/report" class="btn btn-brand">🚨 Report an animal</a>
    </div>
    <form class="card p-3 mb-4 row g-2 align-items-end" method="get" action="/rescues">
      <div class="col-md-3"><label class="form-label small">Search</label><input name="q" value="${esc(q)}" class="form-control" placeholder="Title, description, place"></div>
      <div class="col-md-2"><label class="form-label small">Status</label><select name="status" class="form-select">
        <option value="">All</option>${["pending","assigned","in_progress","rescued","closed"].map(s=>`<option value="${s}" ${s===status?"selected":""}>${s.replace("_"," ")}</option>`).join("")}</select></div>
      <div class="col-md-3"><label class="form-label small">AI category</label><select name="category" class="form-select"><option value="">All</option>${cats.map(c=>`<option ${c===category?"selected":""}>${esc(c)}</option>`).join("")}</select></div>
      <div class="col-md-2"><label class="form-label small">District</label><select name="district" class="form-select"><option value="">All</option>${DISTRICTS.map(d=>`<option ${d===district?"selected":""}>${d}</option>`).join("")}</select></div>
      <div class="col-md-2"><button class="btn btn-outline-success w-100">Filter</button></div>
    </form>
    <div class="card p-3 mb-4"><div id="rescuesMap"></div></div>
    <p class="text-muted small">${rows.length} request(s) found</p>
    <div class="row g-4">${rows.map(reportCard).join("") || '<div class="col-12"><div class="alert alert-light border">No rescue requests match the filter.</div></div>'}</div>
  </div>`;
  const points = rows.map((r) => ({ lat: r.lat, lng: r.lng, html: `#${r.id} ${r.title}` }));
  return layout({ title: "Rescue Requests", user, body, active: "rescues", scripts: multiMap("rescuesMap", points) });
}

function rescueDetailPage(user, id) {
  const r = db.prepare(`SELECT r.*, u.name reporter_name, u.phone reporter_phone, a.name assignee_name, a.phone assignee_phone
    FROM reports r JOIN users u ON u.id = r.user_id LEFT JOIN users a ON a.id = r.assigned_to WHERE r.id = ?`).get(id);
  if (!r) return null;
  const updates = db.prepare("SELECT ru.*, u.name author FROM report_updates ru JOIN users u ON u.id = ru.user_id WHERE ru.report_id = ? ORDER BY ru.id DESC").all(id);
  const dupIds = (r.duplicate_of || "").split(",").map((x) => Number(x)).filter(Boolean);
  const dups = dupIds.length ? db.prepare(`SELECT id, title, status, district FROM reports WHERE id IN (${dupIds.map(() => "?").join(",")})`).all(...dupIds) : [];
  const canManage = user && (user.role === "admin" || r.assigned_to === user.id);
  const canAccept = user && user.role === "volunteer" && r.status === "pending";

  let volunteers = [];
  if (user && (user.role === "volunteer" || user.role === "admin")) {
    const vols = db.prepare("SELECT * FROM users WHERE role = 'volunteer'").all();
    volunteers = recommendVolunteers(r, vols);
  }
  const records = db.prepare("SELECT * FROM medical_records WHERE report_id = ? ORDER BY visit_date DESC").all(id);
  const isPriv = !!user;

  const body = `
  <div class="container py-5">
    <a href="/rescues" class="small text-success text-decoration-none">← All rescue requests</a>
    <div class="row g-4 mt-1">
      <div class="col-lg-7">
        <div class="card overflow-hidden">
          ${photoBlock(r.photo, r.ai_species, 320)}
          <div class="card-body p-4">
            <div class="d-flex flex-wrap justify-content-between gap-2 mb-2">
              <span class="badge text-bg-light border">#${r.id} · ${speciesEmoji(r.ai_species)} ${esc(r.ai_species)}</span>
              ${statusBadge(r.status)}
            </div>
            <h1 class="h3 fw-bold">${esc(r.title)}</h1>
            <p class="text-muted small mb-3">Reported by ${esc(r.reporter_name)} on ${fmtDate(r.created_at)} · Updated ${fmtDate(r.updated_at)}</p>
            <p>${esc(r.description).replace(/\n/g, "<br>")}</p>
            <div class="row g-3 small">
              <div class="col-md-6"><strong>📍 Location:</strong> ${esc(r.location_name || "")}, ${esc(r.district)}</div>
              <div class="col-md-6"><strong>🌐 Coordinates:</strong> ${r.lat != null ? `${r.lat.toFixed(4)}, ${r.lng.toFixed(4)}` : "Not provided"}</div>
              <div class="col-md-6"><strong>🤝 Assigned to:</strong> ${r.assigned_to ? esc(r.assignee_name) + (isPriv && r.assignee_phone ? " · " + esc(r.assignee_phone) : "") : "Not yet assigned"}</div>
              <div class="col-md-6"><strong>☎ Reporter contact:</strong> ${isPriv ? esc(r.reporter_phone || "Not given") : "Login to view"}</div>
            </div>
          </div>
        </div>

        ${dups.length ? `<div class="alert alert-warning mt-4">
          <strong>⚠ AI duplicate check:</strong> this report may describe the same animal as:
          <ul class="mb-0 mt-1">${dups.map((d) => `<li><a href="/rescues/${d.id}">#${d.id} ${esc(d.title)}</a> (${esc(d.district)}, ${d.status})</li>`).join("")}</ul>
        </div>` : ""}

        ${canAccept ? `<form method="post" action="/rescues/${r.id}/accept" class="card p-3 mt-4 d-flex flex-row justify-content-between align-items-center">
          <div><strong>Available request</strong><div class="small text-muted">Accept this assignment to coordinate the rescue.</div></div>
          <button class="btn btn-brand">Accept assignment</button>
        </form>` : ""}

        ${canManage ? `<form method="post" action="/rescues/${r.id}/update" class="card p-4 mt-4">
          <h5 class="fw-bold">Update rescue progress</h5>
          <div class="row g-2">
            <div class="col-md-4"><select name="status" class="form-select">
              ${["assigned","in_progress","rescued","closed"].map(s=>`<option value="${s}" ${s===r.status?"selected":""}>${s.replace("_"," ")}</option>`).join("")}
            </select></div>
            <div class="col-md-8"><input name="note" class="form-control" placeholder="Progress note, e.g. Reached the spot, animal taken to vet" required></div>
          </div>
          <button class="btn btn-brand mt-3">Post update</button>
        </form>` : ""}

        <div class="card p-4 mt-4">
          <h5 class="fw-bold">Rescue progress timeline</h5>
          <ul class="timeline mt-3 mb-0">
            <li><strong>Reported</strong> by ${esc(r.reporter_name)}<div class="small text-muted">${fmtDate(r.created_at)}</div></li>
            ${updates.map((u) => `<li><strong>${esc(u.status.replace("_", " "))}</strong> ${u.status ? statusBadge(u.status) : ""}<div>${esc(u.note)}</div><div class="small text-muted">${esc(u.author)} · ${fmtDate(u.created_at)}</div></li>`).join("")}
          </ul>
        </div>

        ${records.length ? `<div class="card p-4 mt-4">
          <h5 class="fw-bold">🩺 Linked medical records</h5>
          <ul class="mb-0 mt-2">${records.map((m) => `<li class="mb-2"><strong>${esc(m.diagnosis)}</strong> <span class="text-muted small">(${esc(m.visit_date)})</span><div class="small">${esc(m.treatment)}</div></li>`).join("")}</ul>
        </div>` : ""}
      </div>

      <div class="col-lg-5">
        <div class="card p-3">
          <div id="detailMap" style="height:300px;border-radius:12px"></div>
        </div>

        <div class="card p-4 mt-4">
          <h5 class="fw-bold">🤖 AI assistance</h5>
          <div class="ai-box mt-2">
            <div class="d-flex justify-content-between"><span>Animal type</span><strong>${esc(r.ai_species)}</strong></div>
            <div class="progress my-2" style="height:8px"><div class="progress-bar bg-success" style="width:${Math.round(r.ai_species_confidence * 100)}%"></div></div>
            <div class="small text-muted mb-2">${Math.round(r.ai_species_confidence * 100)}% confidence</div>
            <div class="d-flex justify-content-between"><span>Report category</span><strong>${esc(r.ai_category)}</strong></div>
            <div class="progress my-2" style="height:8px"><div class="progress-bar bg-primary" style="width:${Math.round(r.ai_category_confidence * 100)}%"></div></div>
            <div class="small text-muted">${Math.round(r.ai_category_confidence * 100)}% confidence</div>
            <div class="small text-muted mt-2 mb-0">Duplicate check: ${dups.length ? dups.length + " possible duplicate(s) found" : "no duplicates found"}</div>
          </div>
        </div>

        ${user && (user.role === "volunteer" || user.role === "admin") ? `<div class="card p-4 mt-4">
          <h5 class="fw-bold">📍 Recommended volunteers</h5>
          <p class="small text-muted">Location-based recommendation: nearest registered volunteers by distance${r.district ? " and district match" : ""}.</p>
          ${volunteers.map((v) => `<div class="d-flex justify-content-between align-items-start border-bottom py-2">
            <div><strong>${esc(v.name)}</strong>${v.id === r.assigned_to ? ' <span class="badge text-bg-info">Assigned</span>' : ""}<div class="small text-muted">${esc(v.district)} · ${esc(v.skills || "General volunteer")}</div></div>
            <div class="text-end small"><span class="badge text-bg-light border">${v.km != null ? v.km.toFixed(1) + " km away" : "Distance N/A"}</span><div class="text-muted mt-1">${esc(v.phone || "")}</div></div>
          </div>`).join("") || '<p class="small text-muted mb-0">No registered volunteers yet.</p>'}
        </div>` : ""}
      </div>
    </div>
  </div>`;

  const scripts = (r.lat != null ? multiMap("detailMap", [{ lat: r.lat, lng: r.lng, html: r.title }], 12) : "");
  return layout({ title: r.title, user, body, active: "rescues", scripts });
}

/* ---------------- adoptions ---------------- */

function adoptionsPage(user) {
  const rows = db.prepare("SELECT a.*, u.name poster FROM adoptions a JOIN users u ON u.id = a.user_id ORDER BY a.created_at DESC").all();
  const card = (a) => `<div class="col-md-6 col-lg-4"><div class="card h-100 overflow-hidden">
    ${photoBlock(a.photo, a.species, 190)}
    <div class="card-body d-flex flex-column">
      <div class="d-flex justify-content-between mb-2"><span class="badge text-bg-light border">${speciesEmoji(a.species)} ${esc(a.species)}</span>${statusBadge(a.status)}</div>
      <h6 class="fw-bold">${esc(a.name)}</h6>
      <div class="small text-muted mb-2">${esc(a.breed || "")}${a.breed ? " · " : ""}${esc(a.age || "")}${a.age ? " · " : ""}${esc(a.gender || "")}</div>
      <p class="small text-muted flex-grow-1">${esc(a.description.slice(0, 100))}${a.description.length > 100 ? "…" : ""}</p>
      <div class="small text-muted mb-2">📍 ${esc(a.district)}</div>
      <a href="/adoptions/${a.id}" class="btn btn-outline-success btn-sm">View &amp; apply</a>
    </div></div></div>`;
  const body = `
  <div class="container py-5">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
      <div><h1 class="section-title mb-0">Adoption Management</h1><p class="text-muted mb-0">Give a rescued animal a loving home.</p></div>
      ${user && (user.role === "admin" || user.role === "volunteer") ? '<a href="/adoptions/new" class="btn btn-brand">+ Publish adoption</a>' : '<span class="small text-muted">Shelters and volunteers can publish adoption listings.</span>'}
    </div>
    <div class="row g-4">${rows.map(card).join("") || '<div class="col-12"><p class="text-muted">No adoption listings yet.</p></div>'}</div>
  </div>`;
  return layout({ title: "Adoptions", user, body, active: "adoptions" });
}

function adoptionNewPage(user) {
  const body = `
  <div class="container py-5" style="max-width:760px">
    <h1 class="section-title">Publish an Adoption Opportunity</h1>
    <form method="post" action="/adoptions" enctype="multipart/form-data" class="card p-4 row g-3">
      <div class="col-md-6"><label class="form-label">Pet name</label><input name="name" class="form-control" required></div>
      <div class="col-md-6"><label class="form-label">Species</label><select name="species" class="form-select">${["Dog","Cat","Cow","Goat","Bird","Other"].map(s=>`<option>${s}</option>`).join("")}</select></div>
      <div class="col-md-6"><label class="form-label">Breed</label><input name="breed" class="form-control" placeholder="e.g. Indie (Naadan)"></div>
      <div class="col-md-3"><label class="form-label">Age</label><input name="age" class="form-control" placeholder="e.g. 1 year"></div>
      <div class="col-md-3"><label class="form-label">Gender</label><select name="gender" class="form-select"><option>Female</option><option>Male</option></select></div>
      <div class="col-md-6"><label class="form-label">District</label><select name="district" class="form-select">${districtOptions()}</select></div>
      <div class="col-md-6"><label class="form-label">Photograph</label><input type="file" name="photo" accept="image/*" class="form-control"></div>
      <div class="col-12"><label class="form-label">Description</label><textarea name="description" class="form-control" rows="3" required placeholder="Health, temperament, vaccination details…"></textarea></div>
      <div class="col-12"><button class="btn btn-brand">Publish listing</button></div>
    </form>
  </div>`;
  return layout({ title: "Publish adoption", user, body, active: "adoptions" });
}

function adoptionDetailPage(user, id, message = "") {
  const a = db.prepare("SELECT a.*, u.name poster FROM adoptions a JOIN users u ON u.id = a.user_id WHERE a.id = ?").get(id);
  if (!a) return null;
  const apps = db.prepare("SELECT ap.*, u.name applicant, u.email FROM adoption_applications ap JOIN users u ON u.id = ap.user_id WHERE ap.adoption_id = ? ORDER BY ap.id DESC").all(id);
  const canSee = user && (user.role === "admin" || a.user_id === user.id);
  const mine = user ? apps.find((x) => x.user_id === user.id) : null;
  const body = `
  <div class="container py-5">
    <a href="/adoptions" class="small text-success text-decoration-none">← All adoptions</a>
    <div class="row g-4 mt-1">
      <div class="col-lg-7">
        <div class="card overflow-hidden">
          ${photoBlock(a.photo, a.species, 320)}
          <div class="card-body p-4">
            <div class="d-flex justify-content-between mb-2"><span class="badge text-bg-light border">${speciesEmoji(a.species)} ${esc(a.species)}</span>${statusBadge(a.status)}</div>
            <h1 class="h3 fw-bold">${esc(a.name)}</h1>
            <div class="text-muted small mb-3">${esc(a.breed || "")} · ${esc(a.age || "")} · ${esc(a.gender || "")} · 📍 ${esc(a.district)} · Listed by ${esc(a.poster)}</div>
            <p>${esc(a.description).replace(/\n/g, "<br>")}</p>
          </div>
        </div>
      </div>
      <div class="col-lg-5">
        ${message ? `<div class="alert alert-success">${esc(message)}</div>` : ""}
        ${a.status === "adopted" ? '<div class="alert alert-secondary">This pet has already been adopted. ❤️</div>' : ""}
        ${!user ? `<div class="card p-4"><p class="mb-2">Login to apply for adopting <strong>${esc(a.name)}</strong>.</p><a href="/login" class="btn btn-brand">Login</a></div>` :
          mine ? `<div class="card p-4"><h5 class="fw-bold">Your application</h5><p class="small text-muted mb-1">${esc(mine.message)}</p>Status: ${statusBadge(mine.status)}</div>` :
          a.status !== "adopted" ? `<form method="post" action="/adoptions/${a.id}/apply" class="card p-4">
            <h5 class="fw-bold">Apply to adopt ${esc(a.name)}</h5>
            <label class="form-label small">Phone</label><input name="phone" class="form-control mb-2" value="${esc(user.phone || "")}" required>
            <label class="form-label small">Why do you want to adopt?</label><textarea name="message" class="form-control mb-3" rows="3" required></textarea>
            <button class="btn btn-brand">Submit application</button>
          </form>` : ""}
        ${canSee ? `<div class="card p-4 mt-4">
          <h5 class="fw-bold">Adoption applications (${apps.length})</h5>
          ${apps.map((ap) => `<div class="border-bottom py-2">
            <div class="d-flex justify-content-between"><strong>${esc(ap.applicant)}</strong>${statusBadge(ap.status)}</div>
            <div class="small text-muted">${esc(ap.email)} · ${esc(ap.phone || "")} · ${fmtDate(ap.created_at)}</div>
            <div class="small my-1">${esc(ap.message)}</div>
            ${ap.status === "pending" ? `<form method="post" action="/applications/${ap.id}/decision" class="d-inline"><button name="decision" value="approved" class="btn btn-success btn-sm me-1">Approve</button><button name="decision" value="rejected" class="btn btn-outline-danger btn-sm">Reject</button></form>` : ""}
          </div>`).join("") || '<p class="small text-muted mb-0">No applications yet.</p>'}
        </div>` : ""}
      </div>
    </div>
  </div>`;
  return layout({ title: a.name, user, body, active: "adoptions" });
}

/* ---------------- lost & found ---------------- */

function lostFoundPage(user, url, message = "") {
  const type = url.searchParams.get("type") || "";
  const rows = db.prepare(`SELECT l.*, u.name reporter FROM lostfound l JOIN users u ON u.id = l.user_id ${type ? "WHERE l.type = ?" : ""} ORDER BY l.created_at DESC`).all(...(type ? [type] : []));
  const body = `
  <div class="container py-5">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
      <div><h1 class="section-title mb-0">Lost &amp; Found Pets</h1><p class="text-muted mb-0">Report lost pets or found pets and help reunite them with their owners.</p></div>
      <a href="/lost-found/new" class="btn btn-brand">+ New lost / found report</a>
    </div>
    ${message ? `<div class="alert alert-success">${esc(message)}</div>` : ""}
    <div class="btn-group mb-4">
      <a href="/lost-found" class="btn btn-outline-success ${!type ? "active" : ""}">All</a>
      <a href="/lost-found?type=lost" class="btn btn-outline-success ${type === "lost" ? "active" : ""}">Lost pets</a>
      <a href="/lost-found?type=found" class="btn btn-outline-success ${type === "found" ? "active" : ""}">Found pets</a>
    </div>
    <div class="row g-4">
      ${rows.map((l) => `<div class="col-md-6 col-lg-4"><div class="card h-100 overflow-hidden">
        ${photoBlock(l.photo, l.species, 170)}
        <div class="card-body d-flex flex-column">
          <div class="d-flex justify-content-between mb-2"><span class="badge text-bg-${l.type === "lost" ? "danger" : "success"}">${l.type === "lost" ? "LOST" : "FOUND"}</span>${statusBadge(l.status)}</div>
          <h6 class="fw-bold">${l.pet_name && l.pet_name !== "Unknown" ? esc(l.pet_name) : "Unknown pet"} <span class="text-muted fw-normal">(${esc(l.species)})</span></h6>
          <p class="small text-muted flex-grow-1">${esc(l.description)}</p>
          <div class="small text-muted mb-2">📍 ${esc(l.location_name)}, ${esc(l.district)}<br>☎ ${user ? esc(l.contact) : "Login to view contact"}<br>🗓 ${fmtDate(l.created_at)} · Reported by ${esc(l.reporter)}</div>
          ${user && l.status === "open" && (user.id === l.user_id || user.role === "admin") ? `<form method="post" action="/lost-found/${l.id}/resolve"><button class="btn btn-outline-secondary btn-sm">Mark as resolved</button></form>` : ""}
        </div></div></div>`).join("") || '<div class="col-12"><p class="text-muted">No reports yet.</p></div>'}
    </div>
  </div>`;
  return layout({ title: "Lost & Found", user, body, active: "lostfound" });
}

function lostFoundNewPage(user) {
  const body = `
  <div class="container py-5" style="max-width:760px">
    <h1 class="section-title">Report a Lost or Found Pet</h1>
    <form method="post" action="/lost-found" enctype="multipart/form-data" class="card p-4 row g-3">
      <div class="col-md-4"><label class="form-label">I want to report a</label><select name="type" class="form-select"><option value="lost">Lost pet</option><option value="found">Found pet</option></select></div>
      <div class="col-md-4"><label class="form-label">Pet name (if known)</label><input name="pet_name" class="form-control" placeholder="Optional"></div>
      <div class="col-md-4"><label class="form-label">Species</label><select name="species" class="form-select">${["Dog","Cat","Cow","Goat","Bird","Other"].map(s=>`<option>${s}</option>`).join("")}</select></div>
      <div class="col-md-6"><label class="form-label">District</label><select name="district" class="form-select">${districtOptions()}</select></div>
      <div class="col-md-6"><label class="form-label">Place / landmark</label><input name="location_name" class="form-control" required></div>
      <div class="col-md-6"><label class="form-label">Contact number</label><input name="contact" class="form-control" value="${esc(user.phone || "")}" required></div>
      <div class="col-md-6"><label class="form-label">Photograph</label><input type="file" name="photo" accept="image/*" class="form-control"></div>
      <div class="col-12"><label class="form-label">Description</label><textarea name="description" class="form-control" rows="3" required placeholder="Colour, collar, distinguishing marks, when and where it was last seen…"></textarea></div>
      <div class="col-12"><button class="btn btn-brand">Submit report</button></div>
    </form>
  </div>`;
  return layout({ title: "Lost & found report", user, body, active: "lostfound" });
}

/* ---------------- vets & records ---------------- */

function vetsPage(user, message = "") {
  const rows = vetsList();
  const body = `
  <div class="container py-5">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
      <div><h1 class="section-title mb-0">Veterinary Services</h1><p class="text-muted mb-0">Clinics, hospitals, shelters and NGOs across Kerala.</p></div>
      ${user?.role === "admin" ? '<button class="btn btn-brand" data-bs-toggle="collapse" data-bs-target="#addVet">+ Add service</button>' : ""}
    </div>
    ${message ? `<div class="alert alert-success">${esc(message)}</div>` : ""}
    ${user?.role === "admin" ? `<div class="collapse mb-4" id="addVet"><form method="post" action="/vets" class="card p-4 row g-3">
      <div class="col-md-4"><input name="name" class="form-control" placeholder="Name" required></div>
      <div class="col-md-2"><select name="type" class="form-select"><option>clinic</option><option>hospital</option><option>shelter</option><option>ngo</option></select></div>
      <div class="col-md-3"><select name="district" class="form-select">${districtOptions()}</select></div>
      <div class="col-md-3"><input name="phone" class="form-control" placeholder="Phone"></div>
      <div class="col-md-4"><input name="address" class="form-control" placeholder="Address"></div>
      <div class="col-md-4"><input name="services" class="form-control" placeholder="Services"></div>
      <div class="col-md-2"><input name="lat" class="form-control" placeholder="Lat"></div>
      <div class="col-md-2"><input name="lng" class="form-control" placeholder="Lng"></div>
      <div class="col-12"><button class="btn btn-brand btn-sm">Save</button></div>
    </form></div>` : ""}
    <div class="card p-3 mb-4"><div id="vetsMap"></div></div>
    <div class="row g-4">
      ${rows.map((v) => `<div class="col-md-6 col-lg-4"><div class="card h-100 p-4">
        <div class="d-flex justify-content-between mb-2"><span class="badge text-bg-light border text-uppercase">${esc(v.type)}</span><span class="small text-muted">📍 ${esc(v.district)}</span></div>
        <h6 class="fw-bold">${esc(v.name)}</h6>
        <div class="small text-muted mb-2">${esc(v.address)}</div>
        <div class="small mb-1"><strong>Services:</strong> ${esc(v.services)}</div>
        <div class="small mb-1"><strong>Hours:</strong> ${esc(v.hours)}</div>
        <div class="small mt-auto"><strong>☎</strong> ${esc(v.phone)}</div>
      </div></div>`).join("")}
    </div>
  </div>`;
  const points = rows.map((v) => ({ lat: v.lat, lng: v.lng, html: v.name }));
  return layout({ title: "Veterinary Services", user, body, active: "vets", scripts: multiMap("vetsMap", points) });
}

function recordsPage(user, url, message = "") {
  const q = (url.searchParams.get("q") || "").trim();
  const rows = db.prepare(`SELECT m.*, v.name vet_name, u.name author FROM medical_records m
    LEFT JOIN vets v ON v.id = m.vet_id JOIN users u ON u.id = m.created_by
    ${q ? "WHERE m.animal_name LIKE ? OR m.owner_name LIKE ? OR m.diagnosis LIKE ?" : ""} ORDER BY m.visit_date DESC`).all(...(q ? [`%${q}%`, `%${q}%`, `%${q}%`] : []));
  const canAdd = user && (user.role === "vet" || user.role === "admin");
  const vets = vetsList();
  const body = `
  <div class="container py-5">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
      <div><h1 class="section-title mb-0">Animal Medical Records</h1><p class="text-muted mb-0">Diagnoses, treatments and notes for rescued and adopted animals. This platform does not replace professional veterinary diagnosis or treatment.</p></div>
      ${canAdd ? '<a href="#addRecord" class="btn btn-brand">+ Add medical record</a>' : '<span class="small text-muted">Veterinary professionals can add records.</span>'}
    </div>
    ${message ? `<div class="alert alert-success">${esc(message)}</div>` : ""}
    <form method="get" class="d-flex gap-2 mb-4" style="max-width:420px"><input name="q" value="${esc(q)}" class="form-control" placeholder="Search animal, owner or diagnosis"><button class="btn btn-outline-success">Search</button></form>
    <div class="card table-responsive">
      <table class="table align-middle mb-0">
        <thead class="table-light"><tr><th>Animal</th><th>Species</th><th>Diagnosis</th><th>Treatment</th><th>Vet / Service</th><th>Visit date</th></tr></thead>
        <tbody>
          ${rows.map((m) => `<tr><td><strong>${esc(m.animal_name)}</strong><div class="small text-muted">Owner: ${esc(m.owner_name || "—")}${m.report_id ? ` · <a href="/rescues/${m.report_id}">Rescue #${m.report_id}</a>` : ""}${m.adoption_id ? ` · <a href="/adoptions/${m.adoption_id}">Adoption #${m.adoption_id}</a>` : ""}</div></td>
            <td>${speciesEmoji(m.species)} ${esc(m.species)}</td><td>${esc(m.diagnosis)}</td><td>${esc(m.treatment)}${m.notes ? `<div class="small text-muted">${esc(m.notes)}</div>` : ""}</td><td>${esc(m.vet_name || "—")}<div class="small text-muted">by ${esc(m.author)}</div></td><td>${esc(m.visit_date)}</td></tr>`).join("") || '<tr><td colspan="6" class="text-center text-muted py-4">No medical records found.</td></tr>'}
        </tbody>
      </table>
    </div>
    ${canAdd ? `<form id="addRecord" method="post" action="/records" class="card p-4 mt-4 row g-3">
      <h5 class="fw-bold col-12">Add medical record</h5>
      <div class="col-md-4"><label class="form-label">Animal name</label><input name="animal_name" class="form-control" required></div>
      <div class="col-md-2"><label class="form-label">Species</label><select name="species" class="form-select">${["Dog","Cat","Cow","Goat","Bird","Other"].map(s=>`<option>${s}</option>`).join("")}</select></div>
      <div class="col-md-3"><label class="form-label">Owner / shelter</label><input name="owner_name" class="form-control"></div>
      <div class="col-md-3"><label class="form-label">Vet / service</label><select name="vet_id" class="form-select">${vets.map(v=>`<option value="${v.id}">${esc(v.name)}</option>`).join("")}</select></div>
      <div class="col-md-4"><label class="form-label">Diagnosis</label><input name="diagnosis" class="form-control" required></div>
      <div class="col-md-4"><label class="form-label">Treatment</label><input name="treatment" class="form-control"></div>
      <div class="col-md-2"><label class="form-label">Visit date</label><input type="date" name="visit_date" class="form-control" required></div>
      <div class="col-md-2"><label class="form-label">Rescue report ID</label><input name="report_id" class="form-control" placeholder="Optional"></div>
      <div class="col-md-4"><label class="form-label">Adoption ID</label><input name="adoption_id" class="form-control" placeholder="Optional"></div>
      <div class="col-md-8"><label class="form-label">Notes</label><input name="notes" class="form-control"></div>
      <div class="col-12"><button class="btn btn-brand">Save record</button></div>
    </form>` : ""}
  </div>`;
  return layout({ title: "Medical Records", user, body, active: "records" });
}

/* ---------------- admin dashboard ---------------- */

function dashboardPage(user) {
  const counts = {
    users: db.prepare("SELECT COUNT(*) n FROM users").get().n,
    volunteers: db.prepare("SELECT COUNT(*) n FROM users WHERE role='volunteer'").get().n,
    reports: db.prepare("SELECT COUNT(*) n FROM reports").get().n,
    open: db.prepare("SELECT COUNT(*) n FROM reports WHERE status IN ('pending','assigned','in_progress')").get().n,
    rescues: db.prepare("SELECT COUNT(*) n FROM reports WHERE status IN ('rescued','closed')").get().n,
    adoptions: db.prepare("SELECT COUNT(*) n FROM adoptions").get().n,
    apps: db.prepare("SELECT COUNT(*) n FROM adoption_applications").get().n,
    pendingApps: db.prepare("SELECT COUNT(*) n FROM adoption_applications WHERE status='pending'").get().n,
    lostfound: db.prepare("SELECT COUNT(*) n FROM lostfound").get().n,
    records: db.prepare("SELECT COUNT(*) n FROM medical_records").get().n,
  };
  const users = db.prepare("SELECT id, name, email, role, district, phone, created_at FROM users ORDER BY id").all();
  const reports = db.prepare("SELECT r.*, u.name reporter, a.name assignee FROM reports r JOIN users u ON u.id=r.user_id LEFT JOIN users a ON a.id=r.assigned_to ORDER BY r.id DESC").all();
  const apps = db.prepare("SELECT ap.*, u.name applicant, a.name pet FROM adoption_applications ap JOIN users u ON u.id=ap.user_id JOIN adoptions a ON a.id=ap.adoption_id ORDER BY ap.id DESC").all();
  const acts = db.prepare("SELECT l.*, u.name FROM activity_log l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id DESC LIMIT 15").all();
  const byStatus = db.prepare("SELECT status, COUNT(*) n FROM reports GROUP BY status").all();
  const maxStatus = Math.max(1, ...byStatus.map((s) => s.n));

  const statCard = (label, n, icon) => `<div class="col-6 col-md-3"><div class="stat-card d-flex justify-content-between align-items-start"><div><div class="num">${n}</div><div class="text-muted small mt-1">${label}</div></div><span style="font-size:1.5rem">${icon}</span></div></div>`;

  const body = `
  <div class="container py-5">
    <h1 class="section-title">Administrative Dashboard</h1>
    <p class="text-muted">Monitor users, rescue reports, adoption applications and platform activities.</p>
    <div class="row g-3 mb-4">
      ${statCard("Users", counts.users, "👥")}
      ${statCard("Volunteers", counts.volunteers, "🤝")}
      ${statCard("Rescue reports", counts.reports, "🚨")}
      ${statCard("Open rescues", counts.open, "🕒")}
      ${statCard("Completed rescues", counts.rescues, "✅")}
      ${statCard("Adoption listings", counts.adoptions, "🏠")}
      ${statCard("Adoption applications", counts.apps, "📨")}
      ${statCard("Pending applications", counts.pendingApps, "⏳")}
      ${statCard("Lost & found reports", counts.lostfound, "🔎")}
      ${statCard("Medical records", counts.records, "🩺")}
    </div>

    <div class="row g-4">
      <div class="col-lg-5"><div class="card p-4 h-100">
        <h5 class="fw-bold">Rescue reports by status</h5>
        ${byStatus.map((s) => `<div class="mb-2"><div class="d-flex justify-content-between small"><span>${s.status}</span><strong>${s.n}</strong></div><div class="progress" style="height:8px"><div class="progress-bar bg-success" style="width:${(s.n / maxStatus) * 100}%"></div></div></div>`).join("")}
      </div></div>
      <div class="col-lg-7"><div class="card p-4 h-100">
        <h5 class="fw-bold">Recent platform activity</h5>
        <ul class="small mb-0 mt-2">${acts.map((a) => `<li class="mb-1"><span class="text-muted">${fmtDate(a.created_at)}</span> — <strong>${esc(a.name || "System")}</strong>: ${esc(a.action)}</li>`).join("") || "<li>No activity yet.</li>"}</ul>
      </div></div>
    </div>

    <div class="card p-4 mt-4">
      <h5 class="fw-bold mb-3">Adoption applications</h5>
      <div class="table-responsive"><table class="table align-middle">
        <thead class="table-light"><tr><th>Applicant</th><th>Pet</th><th>Message</th><th>Contact</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>${apps.map((ap) => `<tr>
          <td>${esc(ap.applicant)}</td><td><a href="/adoptions/${ap.adoption_id}">${esc(ap.pet)}</a></td><td class="small">${esc(ap.message)}</td><td class="small">${esc(ap.phone || "")}</td><td>${statusBadge(ap.status)}</td>
          <td>${ap.status === "pending" ? `<form method="post" action="/applications/${ap.id}/decision"><button name="decision" value="approved" class="btn btn-success btn-sm me-1">Approve</button><button name="decision" value="rejected" class="btn btn-outline-danger btn-sm">Reject</button></form>` : "—"}</td>
        </tr>`).join("") || '<tr><td colspan="6" class="text-muted text-center">No applications yet.</td></tr>'}</tbody>
      </table></div>
    </div>

    <div class="card p-4 mt-4">
      <h5 class="fw-bold mb-3">All rescue reports</h5>
      <div class="table-responsive"><table class="table align-middle">
        <thead class="table-light"><tr><th>#</th><th>Title</th><th>Reporter</th><th>AI species / category</th><th>District</th><th>Assigned to</th><th>Status</th><th>Date</th></tr></thead>
        <tbody>${reports.map((r) => `<tr>
          <td>${r.id}</td><td><a href="/rescues/${r.id}">${esc(r.title)}</a>${r.duplicate_of ? ' <span class="badge text-bg-warning">possible duplicate</span>' : ""}</td><td>${esc(r.reporter)}</td>
          <td class="small">${esc(r.ai_species)} / ${esc(r.ai_category)}</td><td>${esc(r.district)}</td><td>${esc(r.assignee || "—")}</td><td>${statusBadge(r.status)}</td><td class="small">${fmtDate(r.created_at)}</td>
        </tr>`).join("")}</tbody>
      </table></div>
    </div>

    <div class="card p-4 mt-4">
      <h5 class="fw-bold mb-3">Registered users</h5>
      <div class="table-responsive"><table class="table align-middle">
        <thead class="table-light"><tr><th>#</th><th>Name</th><th>Email</th><th>Role</th><th>District</th><th>Phone</th><th>Joined</th></tr></thead>
        <tbody>${users.map((u) => `<tr><td>${u.id}</td><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td><span class="badge text-bg-light border text-uppercase">${esc(u.role)}</span></td><td>${esc(u.district)}</td><td>${esc(u.phone)}</td><td class="small">${fmtDate(u.created_at)}</td></tr>`).join("")}</tbody>
      </table></div>
    </div>
  </div>`;
  return layout({ title: "Admin Dashboard", user, body, active: "dashboard" });
}

/* ---------------- server ---------------- */

const server = Bun.serve({
  port: 3000,
  hostname: "127.0.0.1",
  async fetch(req) {
    const url = new URL(req.url);
    const path = url.pathname;
    const method = req.method;
    const user = currentUser(req);

    try {
      if (path === "/style.css") return new Response(Bun.file("public/style.css"), { headers: { "Content-Type": "text/css" } });
      if (path.startsWith("/uploads/")) {
        const name = path.slice("/uploads/".length).replace(/[^a-zA-Z0-9._-]/g, "");
        const f = Bun.file(join("uploads", name));
        if (await f.exists()) return new Response(f);
        return html(layout({ title: "Not found", user, body: errorPage("404", "File not found.") }), 404);
      }

      if (method === "GET" && path === "/") return html(homePage(user));
      if (method === "GET" && path === "/register") return html(registerPage(user));
      if (method === "POST" && path === "/register") {
        const f = await formData(req);
        const name = (f.name || "").trim(), email = (f.email || "").trim().toLowerCase(), password = f.password || "";
        const role = ["public", "volunteer", "vet"].includes(f.role) ? f.role : "public";
        if (!name || !email || password.length < 5) return html(registerPage(user, "Fill all fields. Password must be at least 5 characters."));
        if (db.prepare("SELECT id FROM users WHERE email = ?").get(email)) return html(registerPage(user, "That email is already registered."));
        const id = db.prepare("INSERT INTO users (name, email, password_hash, role, phone, district, lat, lng, skills) VALUES (?,?,?,?,?,?,?,?,?)")
          .run(name, email, Bun.password.hashSync(password), role, (f.phone || "").trim(), f.district || "", num(f.lat), num(f.lng), (f.skills || "").trim()).lastInsertRowid;
        log(id, `Registered as ${role}`);
        return new Response(null, { status: 303, headers: { Location: "/", "Set-Cookie": createSession(id) } });
      }
      if (method === "GET" && path === "/login") return html(loginPage(user));
      if (method === "POST" && path === "/login") {
        const f = await formData(req);
        const u = db.prepare("SELECT * FROM users WHERE email = ?").get((f.email || "").trim().toLowerCase());
        if (!u || !Bun.password.verifySync(f.password || "", u.password_hash)) return html(loginPage(user, "Wrong email or password."));
        log(u.id, "Logged in");
        return new Response(null, { status: 303, headers: { Location: "/", "Set-Cookie": createSession(u.id) } });
      }
      if (method === "POST" && path === "/logout") {
        const token = getCookie(req, "session");
        if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
        return new Response(null, { status: 303, headers: { Location: "/", "Set-Cookie": "session=; Path=/; Max-Age=0" } });
      }

      // Rescue reporting
      if (method === "GET" && path === "/report") {
        if (!user) return redirect("/login");
        return html(reportFormPage(user));
      }
      if (method === "POST" && path === "/report") {
        if (!user) return redirect("/login");
        const f = await formData(req);
        const title = (f.title || "").trim(), description = (f.description || "").trim();
        if (!title || !description) return redirect("/report");
        const lat = num(f.lat), lng = num(f.lng);
        const photoFile = f.photo;
        const photo = await saveUpload(photoFile);
        const ai = analyzeReport(`${title} ${description}`, typeof photoFile === "object" ? photoFile.name : "");
        const dups = findDuplicates({ lat, lng, species: ai.species, category: ai.category });
        const dupOf = dups.map((d) => d.id).join(",");
        const id = db.prepare(`INSERT INTO reports (user_id, title, description, photo, location_name, district, lat, lng, ai_species, ai_species_confidence, ai_category, ai_category_confidence, duplicate_of)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
          .run(user.id, title, description, photo, (f.location_name || "").trim(), f.district || "", lat, lng, ai.species, ai.speciesConfidence, ai.category, ai.categoryConfidence, dupOf).lastInsertRowid;
        log(user.id, `Submitted rescue report #${id}: ${title}`);
        refreshReportCache(db);
        return redirect(`/rescues/${id}`);
      }

      // Rescue list and detail
      if (method === "GET" && path === "/rescues") return html(rescuesPage(user, url));
      let m = path.match(/^\/rescues\/(\d+)$/);
      if (method === "GET" && m) {
        const page = rescueDetailPage(user, Number(m[1]));
        if (!page) return html(layout({ title: "Not found", user, body: errorPage("404", "Rescue request not found.") }), 404);
        return html(page);
      }
      m = path.match(/^\/rescues\/(\d+)\/accept$/);
      if (method === "POST" && m) {
        const id = Number(m[1]);
        if (!user || user.role !== "volunteer") return redirect("/login");
        const r = db.prepare("SELECT * FROM reports WHERE id = ?").get(id);
        if (!r) return redirect("/rescues");
        if (r.status === "pending") {
          db.prepare("UPDATE reports SET status='assigned', assigned_to=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").run(user.id, id);
          db.prepare("INSERT INTO report_updates (report_id, user_id, status, note) VALUES (?,?,?,?)").run(id, user.id, "assigned", `${user.name} accepted this request.`);
          log(user.id, `Accepted rescue report #${id}`);
          refreshReportCache(db);
        }
        return redirect(`/rescues/${id}`);
      }
      m = path.match(/^\/rescues\/(\d+)\/update$/);
      if (method === "POST" && m) {
        const id = Number(m[1]);
        const f = await formData(req);
        if (!user) return redirect("/login");
        const r = db.prepare("SELECT * FROM reports WHERE id = ?").get(id);
        if (r && (user.role === "admin" || r.assigned_to === user.id)) {
          const status = ["assigned", "in_progress", "rescued", "closed"].includes(f.status) ? f.status : r.status;
          const note = (f.note || "").trim() || "Status updated";
          db.prepare("UPDATE reports SET status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?").run(status, id);
          db.prepare("INSERT INTO report_updates (report_id, user_id, status, note) VALUES (?,?,?,?)").run(id, user.id, status, note);
          log(user.id, `Updated rescue report #${id} to ${status}`);
          refreshReportCache(db);
        }
        return redirect(`/rescues/${id}`);
      }

      // Adoptions
      if (method === "GET" && path === "/adoptions") return html(adoptionsPage(user));
      if (method === "GET" && path === "/adoptions/new") {
        if (!user || !["admin", "volunteer"].includes(user.role)) return redirect("/adoptions");
        return html(adoptionNewPage(user));
      }
      if (method === "POST" && path === "/adoptions") {
        if (!user || !["admin", "volunteer"].includes(user.role)) return redirect("/adoptions");
        const f = await formData(req);
        const photo = await saveUpload(f.photo);
        const id = db.prepare("INSERT INTO adoptions (user_id, name, species, breed, age, gender, description, photo, district) VALUES (?,?,?,?,?,?,?,?,?)")
          .run(user.id, (f.name || "").trim(), f.species || "Dog", (f.breed || "").trim(), (f.age || "").trim(), f.gender || "", (f.description || "").trim(), photo, f.district || "").lastInsertRowid;
        log(user.id, `Published adoption listing for ${f.name}`);
        return redirect(`/adoptions/${id}`);
      }
      m = path.match(/^\/adoptions\/(\d+)$/);
      if (method === "GET" && m) {
        const page = adoptionDetailPage(user, Number(m[1]));
        if (!page) return html(layout({ title: "Not found", user, body: errorPage("404", "Adoption listing not found.") }), 404);
        return html(page);
      }
      m = path.match(/^\/adoptions\/(\d+)\/apply$/);
      if (method === "POST" && m) {
        const id = Number(m[1]);
        if (!user) return redirect("/login");
        const f = await formData(req);
        const a = db.prepare("SELECT * FROM adoptions WHERE id = ?").get(id);
        if (a && a.status !== "adopted" && !db.prepare("SELECT id FROM adoption_applications WHERE adoption_id=? AND user_id=?").get(id, user.id)) {
          db.prepare("INSERT INTO adoption_applications (adoption_id, user_id, phone, message) VALUES (?,?,?,?)").run(id, user.id, (f.phone || "").trim(), (f.message || "").trim());
          log(user.id, `Applied to adopt ${a.name} (listing #${id})`);
        }
        return redirect(`/adoptions/${id}`);
      }
      m = path.match(/^\/applications\/(\d+)\/decision$/);
      if (method === "POST" && m) {
        const id = Number(m[1]);
        const f = await formData(req);
        const ap = db.prepare("SELECT * FROM adoption_applications WHERE id = ?").get(id);
        if (ap) {
          const a = db.prepare("SELECT * FROM adoptions WHERE id = ?").get(ap.adoption_id);
          if (user && (user.role === "admin" || a.user_id === user.id)) {
            const decision = f.decision === "approved" ? "approved" : "rejected";
            db.prepare("UPDATE adoption_applications SET status=? WHERE id=?").run(decision, id);
            if (decision === "approved") {
              db.prepare("UPDATE adoptions SET status='adopted' WHERE id=?").run(ap.adoption_id);
              db.prepare("UPDATE adoption_applications SET status='rejected' WHERE adoption_id=? AND id != ? AND status='pending'").run(ap.adoption_id, id);
              log(user.id, `Approved adoption application #${id} for ${a.name}`);
            } else {
              log(user.id, `Rejected adoption application #${id} for ${a.name}`);
            }
          }
        }
        return redirect(user?.role === "admin" ? "/dashboard" : `/adoptions/${ap?.adoption_id || ""}`);
      }

      // Lost & found
      if (method === "GET" && path === "/lost-found") return html(lostFoundPage(user, url));
      if (method === "GET" && path === "/lost-found/new") {
        if (!user) return redirect("/login");
        return html(lostFoundNewPage(user));
      }
      if (method === "POST" && path === "/lost-found") {
        if (!user) return redirect("/login");
        const f = await formData(req);
        const photo = await saveUpload(f.photo);
        const type = f.type === "found" ? "found" : "lost";
        const id = db.prepare("INSERT INTO lostfound (user_id, type, pet_name, species, description, photo, district, location_name, contact) VALUES (?,?,?,?,?,?,?,?,?)")
          .run(user.id, type, (f.pet_name || "").trim(), f.species || "Dog", (f.description || "").trim(), photo, f.district || "", (f.location_name || "").trim(), (f.contact || "").trim()).lastInsertRowid;
        log(user.id, `Reported ${type} pet #${id}`);
        return redirect("/lost-found");
      }
      m = path.match(/^\/lost-found\/(\d+)\/resolve$/);
      if (method === "POST" && m) {
        const id = Number(m[1]);
        const l = db.prepare("SELECT * FROM lostfound WHERE id = ?").get(id);
        if (user && l && (user.id === l.user_id || user.role === "admin")) {
          db.prepare("UPDATE lostfound SET status='resolved' WHERE id=?").run(id);
          log(user.id, `Resolved lost & found report #${id}`);
        }
        return redirect("/lost-found");
      }

      // Vets
      if (method === "GET" && path === "/vets") return html(vetsPage(user));
      if (method === "POST" && path === "/vets") {
        if (!user || user.role !== "admin") return redirect("/vets");
        const f = await formData(req);
        db.prepare("INSERT INTO vets (name, type, district, address, phone, services, hours, lat, lng) VALUES (?,?,?,?,?,?,?,?,?)")
          .run((f.name || "").trim(), f.type || "clinic", f.district || "", (f.address || "").trim(), (f.phone || "").trim(), (f.services || "").trim(), (f.hours || "").trim(), num(f.lat), num(f.lng));
        log(user.id, `Added veterinary service ${f.name}`);
        return redirect("/vets");
      }

      // Medical records
      if (method === "GET" && path === "/records") return html(recordsPage(user, url));
      if (method === "POST" && path === "/records") {
        if (!user || !["vet", "admin"].includes(user.role)) return redirect("/records");
        const f = await formData(req);
        db.prepare("INSERT INTO medical_records (animal_name, species, owner_name, report_id, adoption_id, vet_id, diagnosis, treatment, notes, visit_date, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
          .run((f.animal_name || "").trim(), f.species || "Dog", (f.owner_name || "").trim(), num(f.report_id), num(f.adoption_id), num(f.vet_id), (f.diagnosis || "").trim(), (f.treatment || "").trim(), (f.notes || "").trim(), f.visit_date || "", user.id);
        log(user.id, `Added medical record for ${f.animal_name}`);
        return redirect("/records");
      }

      // Admin dashboard
      if (method === "GET" && path === "/dashboard") {
        if (!user || user.role !== "admin") return redirect("/login");
        return html(dashboardPage(user));
      }

      return html(layout({ title: "Not found", user, body: errorPage("404", "The page you asked for does not exist.") }), 404);
    } catch (err) {
      console.error(err);
      return html(layout({ title: "Error", user, body: errorPage("Something went wrong", "Please go back and try again.") }), 500);
    }
  },
});

console.log(`PetRescue Kerala running at http://127.0.0.1:${server.port}`);
