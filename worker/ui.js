// Shared HTML layout and helpers for the hosted (Workers) build.
// Same templates as src/ui.js.

export { DISTRICTS } from "./db.js";
import { DISTRICTS } from "./db.js";

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function fmtDate(s) {
  if (!s) return "";
  const d = new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function statusBadge(status) {
  const map = {
    pending: ["warning", "Pending"],
    assigned: ["info", "Assigned"],
    in_progress: ["primary", "In progress"],
    rescued: ["success", "Rescued"],
    closed: ["secondary", "Closed"],
    available: ["success", "Available"],
    on_hold: ["warning", "On hold"],
    adopted: ["secondary", "Adopted"],
    open: ["primary", "Open"],
    resolved: ["success", "Resolved"],
    approved: ["success", "Approved"],
    rejected: ["danger", "Rejected"],
  };
  const [color, label] = map[status] || ["secondary", status];
  return `<span class="badge text-bg-${color}">${esc(label)}</span>`;
}

export function speciesEmoji(species = "") {
  const s = species.toLowerCase();
  if (s.includes("dog")) return "🐕";
  if (s.includes("cat")) return "🐈";
  if (s.includes("cow")) return "🐄";
  if (s.includes("bird")) return "🦜";
  if (s.includes("monkey")) return "🐒";
  if (s.includes("goat")) return "🐐";
  if (s.includes("snake")) return "🐍";
  return "🐾";
}

export function photoBlock(photo, species, height = 220) {
  if (photo) {
    return `<img src="${esc(photo)}" alt="photo" class="w-100 rounded" style="height:${height}px;object-fit:cover">`;
  }
  return `<div class="photo-fallback rounded d-flex align-items-center justify-content-center" style="height:${height}px;font-size:4rem">${speciesEmoji(species)}</div>`;
}

export function districtOptions(selected = "") {
  return DISTRICTS.map(
    (d) => `<option value="${d}" ${d === selected ? "selected" : ""}>${d}</option>`
  ).join("");
}

export function layout({ title, user, body, active = "", scripts = "" }) {
  const link = (href, key, label) =>
    `<li class="nav-item"><a class="nav-link ${active === key ? "active" : ""}" href="${href}">${label}</a></li>`;
  const isAdmin = user?.role === "admin";
  const isVolunteer = user?.role === "volunteer" || isAdmin;
  const isVet = user?.role === "vet" || isAdmin;

  const authArea = user
    ? `<span class="navbar-text me-2 d-none d-lg-inline"><span class="role-tag">${esc(user.role)}</span> ${esc(user.name)}</span>
       <form method="post" action="/logout" class="d-inline"><button class="btn btn-outline-light btn-sm">Logout</button></form>`
    : `<a href="/login" class="btn btn-outline-light btn-sm me-2">Login</a><a href="/register" class="btn btn-warning btn-sm">Register</a>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · PetRescue Kerala</title>
<link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<link rel="stylesheet" href="/style.css">
</head>
<body>
<nav class="navbar navbar-expand-lg navbar-dark bg-brand sticky-top">
  <div class="container">
    <a class="navbar-brand fw-bold" href="/">🐾 PetRescue <span class="text-warning">Kerala</span></a>
    <button class="navbar-toggler" data-bs-toggle="collapse" data-bs-target="#nav"><span class="navbar-toggler-icon"></span></button>
    <div class="collapse navbar-collapse" id="nav">
      <ul class="navbar-nav me-auto">
        ${link("/", "home", "Home")}
        ${link("/rescues", "rescues", "Rescue Requests")}
        ${link("/adoptions", "adoptions", "Adoptions")}
        ${link("/lost-found", "lostfound", "Lost & Found")}
        ${link("/vets", "vets", "Vets & Services")}
        ${link("/records", "records", "Medical Records")}
        ${isAdmin ? link("/dashboard", "dashboard", "Admin Dashboard") : ""}
      </ul>
      <div class="d-flex align-items-center gap-2">${authArea}</div>
    </div>
  </div>
</nav>
<main>${body}</main>
<footer class="footer mt-5 py-4">
  <div class="container text-center small">
    <div class="fw-semibold text-white mb-1">PetRescue Kerala — An AI-Assisted Animal Rescue and Welfare Management Platform</div>
    <div class="text-white-50 mb-1">St. Berchmans College (Autonomous) · Department of Computer Science · SBU24CS6DSC300 Software Development Lab</div>
    <div class="text-white-50">Jovino Jose (12412750, BCA-A) · Project Guide: Snehamol Selvaraj · Academic Year 2026–2027</div>
    <div class="text-white-50 mt-2">This platform supports coordination and information sharing. It does not replace professional veterinary diagnosis or treatment.</div>
  </div>
</footer>
<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
${scripts}
</body>
</html>`;
}

export function redirect(location) {
  return new Response(null, { status: 303, headers: { Location: location } });
}

export function errorPage(title, message, back = "/") {
  return `<div class="container py-5 text-center">
    <h1 class="display-6 fw-bold">${esc(title)}</h1>
    <p class="lead text-muted">${esc(message)}</p>
    <a class="btn btn-brand" href="${back}">Go back</a>
  </div>`;
}

// Leaflet picker: click on the map to set latitude/longitude hidden inputs.
export function mapPickerScript(lat = 10.0, lng = 76.3, zoom = 7) {
  return `<script>
  (function(){
    const latIn = document.getElementById('lat');
    const lngIn = document.getElementById('lng');
    const label = document.getElementById('coordLabel');
    const map = L.map('pickerMap').setView([${lat}, ${lng}], ${zoom});
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);
    let marker = null;
    if (latIn.value && lngIn.value) {
      marker = L.marker([latIn.value, lngIn.value]).addTo(map);
    }
    function set(latlng){
      latIn.value = latlng.lat.toFixed(6);
      lngIn.value = latlng.lng.toFixed(6);
      if (label) label.textContent = latlng.lat.toFixed(4) + ', ' + latlng.lng.toFixed(4);
      if (marker) marker.setLatLng(latlng); else marker = L.marker(latlng).addTo(map);
    }
    map.on('click', e => set(e.latlng));
    if (navigator.geolocation) {
      const btn = document.getElementById('useGps');
      if (btn) btn.onclick = () => navigator.geolocation.getCurrentPosition(p => {
        set({ lat: p.coords.latitude, lng: p.coords.longitude });
        map.setView([p.coords.latitude, p.coords.longitude], 13);
      });
    }
  })();
  </script>`;
}
