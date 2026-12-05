const STORAGE_KEY = "upsmIcuMedicineInventoryV1";
// Google Apps Script Web App URL supplied by the user.
const GOOGLE_SHEETS_API = "https://script.google.com/macros/s/AKfycbwB3Ytol-AcR3LEz5VrU_0Ki-XBXOtYNb9lXVDeGZzcJTMxknwZPEkpVJnvpaYdhHc7/exec";
let inventoryCache = [];
let inventoryLoaded = false;
const ADMIN_ID = "UPSMADMIN";
const ADMIN_PASSWORD = "ICU@2026#";
let isAdmin = sessionStorage.getItem("upsmIcuAdmin") === "true";

const pages = {
  home: `
    <section class="hero">
      <h1>Welcome to UPSM ICU</h1>
      <p>Find medicines in the ICU medicine locker quickly and easily.</p>
      <a class="button" href="#medicines" data-page="medicines">Search Medicines</a>
    </section>`,
  medicines: `
    <section class="content-card medicine-card">
      <h1>ICU Medicine Locker</h1>
      <p class="lead">Search by medicine name, medicine type, or box number (1–400).</p>

      <div class="search-panel">
        <label for="medicine-search">Search medicine or box number</label>
        <input id="medicine-search" type="search" placeholder="Example: Ceftriaxone, Paracetamol, or 125" autocomplete="off">
        <label for="medicine-filter">Medicine type</label>
        <select id="medicine-filter">
          <option value="all">All medicines</option>
          <option value="Injection">Injection</option>
          <option value="Tablet">Tablet</option>
        </select>
        <p class="hint">Search results update automatically as you type.</p>
      </div>

      <div class="inventory-summary" id="inventory-summary" aria-live="polite"></div>
      <p class="sync-status" id="sync-status" role="status">Connecting to Google Sheets...</p>
      <div id="medicine-results" class="medicine-results" aria-live="polite"></div>

      <div class="admin-panel" id="admin-panel"></div>
      <div id="admin-tools" class="admin-tools" hidden>
      <hr class="section-divider">
      <h2>Add medicine to locker</h2>
      <p class="hint">ওষুধের নাম, ধরন, বক্স নম্বর, পরিমাণ ও মেয়াদোত্তীর্ণের তারিখ দিন। একই বক্সে একাধিক ওষুধ রাখা যাবে।</p>
      <form id="medicine-form" class="medicine-form">
        <label>Medicine name
          <input name="name" type="text" placeholder="Enter medicine name" required maxlength="100">
        </label>
        <label>Type
          <select name="type" required>
            <option value="Injection">Injection</option>
            <option value="Tablet">Tablet</option>
          </select>
        </label>
        <label>Box number (1–400)
          <input name="box" type="number" min="1" max="400" step="1" placeholder="e.g. 25" required>
        </label>
        <label>Total Amount
          <input name="amount" type="number" min="0" step="1" placeholder="e.g. 200" required>
        </label>
        <label>Expired date
          <input name="expiry" type="text" placeholder="e.g. 25/2029" required>
        </label>
        <button class="button" type="submit">Save Medicine</button>
        <p id="medicine-message" class="form-message" role="status"></p>
      </form>
      </div>
    </section>`,
  about: `
    <section class="content-card">
      <h1>About Us</h1>
      <p class="lead">Get to know UPSM ICU.</p>
      <p>This section is for your organization introduction. Add your history, mission, vision, team information and other details here.</p>
    </section>`,
  services: `
    <section class="content-card">
      <h1>Our Services</h1>
      <p class="lead">Information about the services we provide.</p>
      <div class="grid">
        <article class="tile"><h3>Service One</h3><p>Write a short description of your first service here.</p></article>
        <article class="tile"><h3>Service Two</h3><p>Write a short description of your second service here.</p></article>
        <article class="tile"><h3>Service Three</h3><p>Write a short description of your third service here.</p></article>
      </div>
    </section>`,
  blog: `
    <section class="content-card">
      <h1>Blog & News</h1>
      <p class="lead">Read our latest news, announcements and articles.</p>
      <div class="grid">
        <article class="tile"><h3>First Update</h3><p>Add the summary of your latest news or article here.</p></article>
        <article class="tile"><h3>Second Update</h3><p>Add another announcement or article summary here.</p></article>
      </div>
    </section>`,
  contact: `
    <section class="content-card">
      <h1>Contact Us</h1>
      <p>Send us a message using the form below.</p>
      <form class="contact-form" id="contact-form">
        <label>Your name<input name="name" type="text" placeholder="Enter your name" required></label>
        <label>Email address<input name="email" type="email" placeholder="Enter your email" required></label>
        <label>Message<textarea name="message" placeholder="Write your message" required></textarea></label>
        <button class="button" type="submit">Send Message</button>
        <p class="form-message" id="form-message" role="status"></p>
      </form>
    </section>`
};

const content = document.getElementById("page-content");
const nav = document.querySelector(".navigation");
const toggle = document.querySelector(".menu-toggle");

function getInventory() {
  if (inventoryLoaded) return inventoryCache;
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch (error) {
    return [];
  }
}

function saveInventory(items) {
  inventoryCache = items;
  inventoryLoaded = true;
  // Local cache keeps the page usable if the network is temporarily unavailable.
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

async function loadInventoryFromGoogle() {
  const response = await fetch(`${GOOGLE_SHEETS_API}?action=list&callback=unused`, {
    method: "GET",
    cache: "no-store",
    redirect: "follow"
  });
  if (!response.ok) throw new Error(`Google Sheets returned HTTP ${response.status}`);
  const payload = await response.json();
  const rows = Array.isArray(payload) ? payload : (payload.data || payload.items || payload.records);
  if (!Array.isArray(rows)) throw new Error("Unexpected response. Apps Script must return an array or {data:[...]}");
  inventoryCache = rows.map((item, index) => ({
    id: String(item.id ?? item.ID ?? item.rowNumber ?? (index + 2)),
    name: String(item.name ?? item.Name ?? item["Name of Medicine"] ?? item["Medicine Name"] ?? ""),
    type: String(item.type ?? item.Type ?? item["TABLET/INJECTION"] ?? "Other").toLowerCase().includes("inject") ? "Injection" : "Tablet",
    box: Number(item.box ?? item.Box ?? item.boxNumber ?? item["Box Number"]),
    amount: Number(item.amount ?? item.Amount ?? item["Total Amount"] ?? 0),
    expiry: String(item.expiry ?? item.Expiry ?? item["Expired date"] ?? ""),
    details: String(item.details ?? item.Details ?? "")
  })).filter(item => item.name && Number.isInteger(item.box));
  inventoryLoaded = true;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(inventoryCache));
  return inventoryCache;
}

async function sendToGoogle(action, item) {
  const response = await fetch(GOOGLE_SHEETS_API, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action, ...item })
  });
  if (!response.ok) throw new Error(`Google Sheets returned HTTP ${response.status}`);
  const result = await response.json();
  if (result && result.success === false) throw new Error(result.message || "Google Sheets rejected the request");
  return result;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[character]);
}

function renderAdminPanel() {
  const panel = document.getElementById("admin-panel");
  const tools = document.getElementById("admin-tools");
  if (!panel || !tools) return;
  tools.hidden = !isAdmin;
  if (isAdmin) {
    panel.innerHTML = `<div class="admin-status"><span>Admin mode active</span><button type="button" class="logout-button" id="admin-logout">Admin Logout</button></div>`;
    document.getElementById("admin-logout").addEventListener("click", () => {
      isAdmin = false; sessionStorage.removeItem("upsmIcuAdmin");
      renderAdminPanel(); renderMedicines();
    });
  } else {
    panel.innerHTML = `<div class="admin-login"><h2>Admin Login</h2><p>শুধুমাত্র Admin ওষুধ Entry, Update ও Delete করতে পারবেন।</p>
      <form id="admin-login-form" class="login-form">
        <label>Admin ID<input name="adminId" type="text" autocomplete="username" required></label>
        <label>Password<input name="adminPassword" type="password" autocomplete="current-password" required></label>
        <button class="button" type="submit">Login as Admin</button><p id="admin-login-message" class="form-message" role="status"></p>
      </form></div>`;
    document.getElementById("admin-login-form").addEventListener("submit", event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      if (String(data.get("adminId")).trim() === ADMIN_ID && String(data.get("adminPassword")) === ADMIN_PASSWORD) {
        isAdmin = true; sessionStorage.setItem("upsmIcuAdmin", "true");
        renderAdminPanel(); renderMedicines();
      } else { document.getElementById("admin-login-message").textContent = "ভুল Admin ID অথবা Password।"; }
    });
  }
}

function renderMedicines() {
  const searchInput = document.getElementById("medicine-search");
  const filterInput = document.getElementById("medicine-filter");
  const results = document.getElementById("medicine-results");
  const summary = document.getElementById("inventory-summary");
  if (!searchInput || !filterInput || !results || !summary) return;
  renderAdminPanel();

  const query = searchInput.value.trim().toLowerCase();
  const selectedType = filterInput.value;
  const inventory = getInventory();
  const filtered = inventory.filter(item => {
    const matchesType = selectedType === "all" || item.type === selectedType;
    const searchable = `${item.name} ${item.type} ${item.box} ${item.details || ""}`.toLowerCase();
    return matchesType && searchable.includes(query);
  }).sort((a, b) => Number(a.box) - Number(b.box) || a.name.localeCompare(b.name));

  summary.textContent = `${filtered.length} medicine record(s) found · ${inventory.length} total record(s) saved`;

  if (filtered.length === 0) {
    results.innerHTML = `<div class="empty-state">No medicine found. ${isAdmin ? "Add the medicine using the admin form below." : "Please check the spelling or try another search."}</div>`;
    return;
  }

  results.innerHTML = filtered.map(item => `
    <article class="medicine-result">
      <div class="medicine-info">
        <h3>${escapeHTML(item.name)}</h3>
        <p><span class="type-tag ${item.type.toLowerCase()}">${escapeHTML(item.type)}</span>
        <strong class="box-number">BOX ${escapeHTML(item.box)}</strong></p>
        <p class="medicine-details">Amount: ${escapeHTML(item.amount ?? "")} · Expiry: ${escapeHTML(item.expiry || "Not specified")}</p>
      </div>
      ${isAdmin ? `<div class="medicine-actions">
        <button class="edit-button" type="button" data-edit-id="${escapeHTML(item.id)}">Update</button>
        <button class="delete-button" type="button" data-delete-id="${escapeHTML(item.id)}" aria-label="Delete ${escapeHTML(item.name)}">Delete</button>
      </div>` : ""}
    </article>`).join("");
}

function showPage(pageName) {
  const page = pages[pageName] ? pageName : "home";
  content.innerHTML = pages[page];

  document.querySelectorAll("[data-page]").forEach(link => {
    link.classList.toggle("active", link.dataset.page === page);
    if (link.closest(".navigation")) {
      if (link.dataset.page === page) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  });

  document.title = `${page === "medicines" ? "Medicine Search" : page[0].toUpperCase() + page.slice(1)} | UPSM ICU`;
  nav.classList.remove("open");
  toggle.setAttribute("aria-expanded", "false");
  content.focus({ preventScroll: true });

  if (page === "medicines") {
    renderMedicines();
    const syncStatus = document.getElementById("sync-status");
    loadInventoryFromGoogle().then(() => {
      syncStatus.textContent = "Connected: medicine list loaded from Google Sheets.";
      renderMedicines();
    }).catch(error => {
      console.error("Google Sheets load failed:", error);
      syncStatus.textContent = "Google Sheets connection failed. Showing locally cached records; check Apps Script setup and access.";
    });
    document.getElementById("medicine-search").addEventListener("input", renderMedicines);
    document.getElementById("medicine-filter").addEventListener("change", renderMedicines);

    document.getElementById("medicine-form").addEventListener("submit", event => {
      event.preventDefault();
      if (!isAdmin) return;
      const form = event.currentTarget;
      const data = new FormData(form);
      const name = String(data.get("name")).trim();
      const type = String(data.get("type"));
      const box = Number(data.get("box"));
      const amount = Number(data.get("amount"));
      const expiry = String(data.get("expiry")).trim();
      const message = document.getElementById("medicine-message");

      if (!name || !Number.isInteger(box) || box < 1 || box > 400 || !Number.isFinite(amount) || amount < 0 || !expiry) {
        message.textContent = "ওষুধের নাম, সঠিক Box Number, Total Amount এবং Expired date দিন।";
        return;
      }

      const item = { name, type, box, amount, expiry };
      const saveButton = form.querySelector('button[type="submit"]');
      saveButton.disabled = true;
      message.textContent = "Saving to Google Sheets...";
      sendToGoogle("add", item).then(result => {
        item.id = String(result.rowNumber || result.id || Date.now());
        const inventory = getInventory();
        inventory.push(item);
        saveInventory(inventory);
        form.reset();
        message.textContent = `সংরক্ষণ হয়েছে: ${name} — Box ${box}।`;
        renderMedicines();
      }).catch(error => {
        console.error("Google Sheets save failed:", error);
        message.textContent = "সংরক্ষণ করা যায়নি। Google Sheets সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।";
      }).finally(() => { saveButton.disabled = false; });
    });

    document.getElementById("medicine-results").addEventListener("click", event => {
      if (!isAdmin) return;
      const deleteButton = event.target.closest("[data-delete-id]");
      const editButton = event.target.closest("[data-edit-id]");
      if (deleteButton) {
        const item = getInventory().find(record => String(record.id) === deleteButton.dataset.deleteId);
        if (!item || !confirm(`Delete ${item.name}?`)) return;
        sendToGoogle("delete", { id: item.id }).then(() => loadInventoryFromGoogle()).then(() => {
          renderMedicines();
        }).catch(error => { console.error(error); alert("Delete failed. Check Apps Script doPost(action=delete)."); });
      }
      if (editButton) {
        const item = getInventory().find(record => String(record.id) === editButton.dataset.editId);
        if (!item) return;
        const name = prompt("Medicine name:", item.name); if (name === null) return;
        const type = prompt("Type (Injection or Tablet):", item.type); if (type === null) return;
        const boxText = prompt("Box number (1–400):", item.box); if (boxText === null) return;
        const box = Number(boxText);
        const amountText = prompt("Total Amount:", item.amount ?? 0); if (amountText === null) return;
        const expiry = prompt("Expired date:", item.expiry || ""); if (expiry === null) return;
        const amount = Number(amountText);
        if (!name.trim() || !["Injection", "Tablet"].includes(type) || !Number.isInteger(box) || box < 1 || box > 400 || !Number.isFinite(amount) || amount < 0 || !expiry.trim()) { alert("সঠিক Medicine, Type, Box, Amount ও Expired date দিন।"); return; }
        const updatedItem = { ...item, name: name.trim(), type, box, amount, expiry: expiry.trim() };
        sendToGoogle("update", updatedItem).then(() => {
          saveInventory(getInventory().map(record => String(record.id) === String(item.id) ? updatedItem : record));
          renderMedicines(); alert("Medicine updated successfully.");
        }).catch(error => { console.error(error); alert("Update failed. Your Google Apps Script must support doPost(action=update)."); });
      }
    });
  }

  const contactForm = document.getElementById("contact-form");
  if (contactForm) {
    contactForm.addEventListener("submit", event => {
      event.preventDefault();
      document.getElementById("form-message").textContent =
        "Thank you! The form is a demo; connect it to a server to receive messages.";
      contactForm.reset();
    });
  }
}

document.addEventListener("click", event => {
  const link = event.target.closest("[data-page]");
  if (!link) return;
  event.preventDefault();
  const page = link.dataset.page;
  history.pushState({ page }, "", `#${page}`);
  showPage(page);
});

toggle.addEventListener("click", () => {
  const isOpen = nav.classList.toggle("open");
  toggle.setAttribute("aria-expanded", String(isOpen));
});

window.addEventListener("popstate", () => showPage(location.hash.slice(1) || "home"));
document.getElementById("year").textContent = new Date().getFullYear();
showPage(location.hash.slice(1) || "home");
