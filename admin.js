const cfg = window.CINECAM_ADMIN || {};
const loginScreen = document.getElementById("loginScreen");
const login = document.getElementById("login");
const resetForm = document.getElementById("resetForm");
const dash = document.getElementById("dash");
const loginErr = document.getElementById("loginErr");
const resetErr = document.getElementById("resetErr");
const signOut = document.getElementById("signOut");
const who = document.getElementById("who");
const recordDialog = document.getElementById("recordDialog");
const passwordInput = document.getElementById("password");
const togglePass = document.getElementById("togglePass");
const signInBtn = document.getElementById("signInBtn");
const seasons = ["Christmas", "New Year", "CineCam"];
let authClient = null;
let session = null;
let allRows = [];
let allBugs = [];
let rangeDays = "all";
let dashView = "install";

const LANG = { en: "English", es: "Spanish", ru: "Russian", uk: "Ukrainian", fr: "French", de: "German", pt: "Portuguese" };
const INPUT = { controller: "Controller", mkb: "Mouse and keyboard" };
const CARS = { auto: "Every car", hotkey: "Camera key" };
const PRESET = {
  "b:cinematic": "Cinematic chase",
  "b:street_chase": "Street chase",
  "b:low_tight": "Low and tight",
  "b:coil_v15": "Coil V15",
  "b:rider_close": "Rider close",
  "b:rider_far": "Rider far",
  "b:scooter": "Scooter",
  "b:fly_drone": "Flying drone",
  "b:fly_drone_dyn": "Dynamic drone",
  "b:chopper_chase": "Chopper chase"
};

function themeLogo(name) {
  return "media/" + ({ Christmas: "xlogo", "New Year": "ny-logo", CineCam: "logo" })[name] + ".png";
}

function setTheme(name) {
  document.body.dataset.theme = name;
  document.body.classList.toggle("classic", name === "CineCam");
  document.body.classList.toggle("newyear", name === "New Year");
  document.querySelectorAll(".wordmark").forEach((img) => { img.src = themeLogo(name); });
  const label = name === "New Year" ? "2027" : name;
  document.querySelectorAll(".seasonBtn").forEach((btn) => { btn.textContent = label; });
}

function nextTheme() {
  const current = document.body.dataset.theme || "Christmas";
  setTheme(seasons[(seasons.indexOf(current) + 1) % seasons.length]);
}

function apiBase() {
  const configured = String(cfg.apiUrl || "").replace(/\/$/, "");
  if (configured) return configured;
  if (location.hostname === "127.0.0.1" || location.hostname === "localhost") return "http://127.0.0.1:8787";
  return "";
}

function authReady() {
  return Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
}

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/[<]/g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function label(map, value, fallback) {
  if (!value) return fallback;
  return map[value] || value;
}

function versionLabel(value) {
  const text = String(value || "");
  if (/^\d\.\d+\.\d+$/.test(text)) return text;
  if (/^\d{3}$/.test(text)) return text[0] + "." + text[1] + "." + text[2];
  return text || "Unknown";
}

function setupLabel(row) {
  if (row.kept_settings) return "Kept last settings";
  if (row.answered_setup) return "Answered setup";
  return "Setup not recorded";
}

function fieldLabel(row, key, map) {
  if (row.kept_settings || !row[key]) return row.kept_settings ? "Kept last settings" : "Not recorded";
  return label(map, row[key], row[key]);
}

function pct(part, whole) {
  if (!whole) return "0%";
  return Math.round((part / whole) * 100) + "%";
}

function parseWhen(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dayKey(date) {
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}

function formatWhen(value) {
  const date = parseWhen(value);
  return date ? date.toLocaleString() : String(value || "");
}

function formatDay(key) {
  const date = new Date(key + "T12:00:00");
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function countBy(rows, getter) {
  const out = {};
  rows.forEach((row) => {
    const value = getter(row);
    out[value] = (out[value] || 0) + 1;
  });
  return out;
}

function ranked(map) {
  return Object.keys(map).sort((a, b) => map[b] - map[a] || a.localeCompare(b));
}

function topEntry(map) {
  const names = ranked(map);
  if (!names.length) return { name: "None yet", count: 0 };
  return { name: names[0], count: map[names[0]] };
}

function fillSelect(id, values) {
  const select = document.getElementById(id);
  const current = select.value;
  select.innerHTML = `<option value="">All</option>` + values.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
  select.value = values.includes(current) ? current : "";
  syncPick(select);
}

function closePicks(except) {
  document.querySelectorAll(".pick.open").forEach((pick) => {
    if (pick !== except) setPickOpen(pick, false);
  });
}

function setPickOpen(pick, open) {
  pick.classList.toggle("open", open);
  pick.querySelector(".pickBtn").setAttribute("aria-expanded", String(open));
  pick.querySelector(".pickList").classList.toggle("hide", !open);
}

function syncPick(select) {
  const pick = select.closest(".pick");
  if (!pick) return;
  const button = pick.querySelector(".pickBtn");
  const list = pick.querySelector(".pickList");
  const current = select.options[select.selectedIndex];
  button.textContent = current ? current.textContent : "All";
  list.innerHTML = "";
  [...select.options].forEach((option) => {
    const item = document.createElement("button");
    item.type = "button";
    item.setAttribute("role", "option");
    item.dataset.value = option.value;
    item.textContent = option.textContent;
    item.setAttribute("aria-selected", String(option.value === select.value));
    item.addEventListener("click", () => {
      select.value = option.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      syncPick(select);
      setPickOpen(pick, false);
      button.focus();
    });
    list.appendChild(item);
  });
}

function enhanceSelect(select) {
  if (!select || select.closest(".pick")) {
    if (select) syncPick(select);
    return;
  }
  const pick = document.createElement("div");
  pick.className = "pick";
  select.parentNode.insertBefore(pick, select);
  pick.appendChild(select);
  select.classList.add("pickNative");
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "pickBtn";
  button.id = select.id + "Btn";
  button.setAttribute("aria-haspopup", "listbox");
  button.setAttribute("aria-expanded", "false");
  const list = document.createElement("div");
  list.className = "pickList hide";
  list.id = select.id + "List";
  list.setAttribute("role", "listbox");
  button.setAttribute("aria-controls", list.id);
  pick.append(button, list);
  const label = select.closest("label");
  if (label) label.htmlFor = button.id;
  button.addEventListener("click", () => {
    const open = !pick.classList.contains("open");
    closePicks(pick);
    setPickOpen(pick, open);
    if (open) {
      const selected = list.querySelector('[aria-selected="true"]') || list.querySelector("button");
      if (selected) selected.focus();
    }
  });
  button.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      closePicks(pick);
      setPickOpen(pick, true);
      const selected = list.querySelector('[aria-selected="true"]') || list.querySelector("button");
      if (selected) selected.focus();
    }
  });
  list.addEventListener("keydown", (event) => {
    const items = [...list.querySelectorAll("button")];
    const index = items.indexOf(document.activeElement);
    if (event.key === "Escape") {
      event.preventDefault();
      setPickOpen(pick, false);
      button.focus();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      (items[index + 1] || items[0]).focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      (items[index - 1] || items[items.length - 1]).focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0].focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1].focus();
    }
  });
  syncPick(select);
}

function enhanceFilters() {
  ["filterLang", "filterInput", "filterSetup", "filterVersion"].forEach((id) => {
    enhanceSelect(document.getElementById(id));
  });
}

function currentFilters() {
  return {
    lang: document.getElementById("filterLang").value,
    input: document.getElementById("filterInput").value,
    setup: document.getElementById("filterSetup").value,
    version: document.getElementById("filterVersion").value,
    query: document.getElementById("recordSearch").value.trim().toLowerCase()
  };
}

function inRange(row) {
  if (rangeDays === "all") return true;
  const date = parseWhen(row.created_at);
  if (!date) return false;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (Number(rangeDays) - 1));
  return date >= start;
}

function filteredRows() {
  const filters = currentFilters();
  return allRows.filter((row) => {
    if (!inRange(row)) return false;
    if (filters.lang && label(LANG, row.lang, row.lang) !== filters.lang) return false;
    if (filters.input && fieldLabel(row, "input", INPUT) !== filters.input) return false;
    if (filters.version && versionLabel(row.version) !== filters.version) return false;
    if (filters.setup === "answered" && !row.answered_setup) return false;
    if (filters.setup === "kept" && !row.kept_settings) return false;
    if (filters.query) {
      const hay = [
        formatWhen(row.created_at),
        versionLabel(row.version),
        setupLabel(row),
        label(LANG, row.lang, row.lang),
        fieldLabel(row, "input", INPUT),
        fieldLabel(row, "cars", CARS),
        fieldLabel(row, "preset", PRESET)
      ].join(" ").toLowerCase();
      if (!hay.includes(filters.query)) return false;
    }
    return true;
  });
}

function renderBars(kicker, title, map, whole) {
  const names = ranked(map);
  const max = names.reduce((n, name) => Math.max(n, map[name]), 1);
  const rows = names.map((name) => {
    const width = Math.round((map[name] / max) * 100);
    return `<div class="breakRow"><span>${escapeHtml(name)}</span><b>${map[name]}</b><em>${pct(map[name], whole)}</em><div class="track"><div class="fill" style="width:${width}%"></div></div></div>`;
  }).join("");
  return `<article class="breakCard"><small>${escapeHtml(kicker)}</small><h2>${escapeHtml(title)}</h2>${rows || `<p class="empty">No answers in this view.</p>`}</article>`;
}

function trendDays(rows) {
  const counts = {};
  rows.forEach((row) => {
    const date = parseWhen(row.created_at);
    if (!date) return;
    const key = dayKey(date);
    counts[key] = (counts[key] || 0) + 1;
  });
  const keys = Object.keys(counts).sort();
  if (!keys.length) return [];
  const start = new Date(keys[0] + "T12:00:00");
  const end = new Date(keys[keys.length - 1] + "T12:00:00");
  const days = [];
  for (let cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
    const key = dayKey(cursor);
    days.push({ key, count: counts[key] || 0 });
  }
  return days;
}

function renderTrend(rows) {
  const days = trendDays(rows);
  const host = document.getElementById("trend");
  const note = document.getElementById("trendNote");
  if (!days.length) {
    host.innerHTML = `<p class="empty">No dated shares in this view.</p>`;
    note.textContent = "";
    return;
  }
  const max = days.reduce((n, day) => Math.max(n, day.count), 1);
  const peak = days.reduce((best, day) => day.count > best.count ? day : best, days[0]);
  const active = days.filter((day) => day.count).length;
  note.textContent = active === 1
    ? "All of these shares landed on one day, so there is no day-to-day trend yet."
    : `${active} days have shares. The busiest day is ${formatDay(peak.key)} with ${peak.count}.`;
  host.innerHTML = days.map((day) => {
    const height = Math.max(4, Math.round((day.count / max) * 140));
    return `<div class="trendCol"><b>${day.count}</b><div class="trendBar" style="height:${height}px"></div><span>${escapeHtml(formatDay(day.key))}</span></div>`;
  }).join("");
}

function freshRows(rows) {
  return rows.filter((row) => row.answered_setup && row.preset);
}

function renderCross(hostId, rows, rowKey, rowMap, colKey, colMap) {
  const host = document.getElementById(hostId);
  const source = freshRows(rows);
  if (!source.length) {
    host.innerHTML = `<p class="empty">No fresh setup answers in this view.</p>`;
    return;
  }
  const rowNames = ranked(countBy(source, (row) => label(rowMap, row[rowKey], row[rowKey])));
  const colNames = ranked(countBy(source, (row) => label(colMap, row[colKey], row[colKey])));
  const head = `<tr><th></th>${colNames.map((name) => `<th>${escapeHtml(name)}</th>`).join("")}<th>Total</th></tr>`;
  const body = rowNames.map((rowName) => {
    const cells = colNames.map((colName) => {
      const n = source.filter((row) => label(rowMap, row[rowKey], row[rowKey]) === rowName && label(colMap, row[colKey], row[colKey]) === colName).length;
      return `<td>${n}</td>`;
    }).join("");
    const total = source.filter((row) => label(rowMap, row[rowKey], row[rowKey]) === rowName).length;
    return `<tr><th>${escapeHtml(rowName)}</th>${cells}<td>${total}</td></tr>`;
  }).join("");
  host.innerHTML = `<table><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

function buildInsights(rows) {
  const n = rows.length;
  if (!n) return ["No shares match this view."];
  const fresh = rows.filter((row) => row.answered_setup);
  const kept = rows.filter((row) => row.kept_settings);
  const langs = countBy(rows, (row) => label(LANG, row.lang, row.lang || "Unknown"));
  const inputs = countBy(fresh, (row) => label(INPUT, row.input, "Not recorded"));
  const cars = countBy(fresh, (row) => label(CARS, row.cars, "Not recorded"));
  const cameras = countBy(fresh, (row) => label(PRESET, row.preset, row.preset || "Not recorded"));
  const versions = countBy(rows, (row) => versionLabel(row.version));
  const days = trendDays(rows);
  const topLang = topEntry(langs);
  const topInput = topEntry(inputs);
  const topCars = topEntry(cars);
  const topCam = topEntry(cameras);
  const topVer = topEntry(versions);
  const lines = [];
  lines.push(`${n} shared ${n === 1 ? "install" : "installs"} in this view. ${fresh.length} answered setup. ${kept.length} kept the settings already on the PC.`);
  if (n < 5) lines.push("This is still a small sample. Treat the percentages as a first look, then watch them as more players share.");
  lines.push(`${topLang.name} is the leading language at ${topLang.count} of ${n} (${pct(topLang.count, n)}).`);
  if (fresh.length) {
    lines.push(`Among fresh setups, ${topInput.name} leads input at ${pct(topInput.count, fresh.length)}. ${topCars.name} leads start mode at ${pct(topCars.count, fresh.length)}. ${topCam.name} is the most common starting camera at ${pct(topCam.count, fresh.length)}.`);
  } else {
    lines.push("None of these shares include fresh setup answers, so input, start mode, and camera stay blank.");
  }
  lines.push(`${topVer.name} is the leading version at ${pct(topVer.count, n)}.`);
  if (days.length === 1) lines.push(`Every share in this view arrived on ${formatDay(days[0].key)}.`);
  else if (days.length > 1) {
    const first = days[0];
    const last = days[days.length - 1];
    lines.push(`Shares run from ${formatDay(first.key)} to ${formatDay(last.key)}. ${last.count} arrived on the latest day.`);
  }
  return lines;
}

function recordReport(row) {
  const lang = label(LANG, row.lang, row.lang || "Unknown");
  if (row.kept_settings) {
    return `This player chose ${lang} and kept the CineCam settings already on the PC. The installer did not ask input, start mode, or starting camera again.`;
  }
  if (row.answered_setup) {
    return `This player chose ${lang}, answered setup, plays with ${fieldLabel(row, "input", INPUT).toLowerCase()}, starts CineCam with ${fieldLabel(row, "cars", CARS).toLowerCase()}, and begins on ${fieldLabel(row, "preset", PRESET)}.`;
  }
  return `This share recorded ${lang} on version ${versionLabel(row.version)}. Setup answers were not stored.`;
}

function openRecord(row) {
  document.getElementById("recordTitle").textContent = "Share " + (row.id || "") + ".";
  document.querySelector("#recordDialog .recordHead small").textContent = "Install share";
  document.getElementById("recordLead").textContent = recordReport(row);
  const fields = [
    ["Record", row.id || "Unnumbered"],
    ["When", formatWhen(row.created_at)],
    ["Version", versionLabel(row.version)],
    ["Language", label(LANG, row.lang, row.lang || "Unknown")],
    ["Setup", setupLabel(row)],
    ["Answered setup", row.answered_setup ? "Yes" : "No"],
    ["Kept last settings", row.kept_settings ? "Yes" : "No"],
    ["Input", fieldLabel(row, "input", INPUT)],
    ["Start mode", fieldLabel(row, "cars", CARS)],
    ["Starting camera", fieldLabel(row, "preset", PRESET)],
    ["Raw language", row.lang || ""],
    ["Raw input", row.input || ""],
    ["Raw start mode", row.cars || ""],
    ["Raw camera", row.preset || ""]
  ];
  document.getElementById("recordFields").innerHTML = fields.map(([name, value]) => `<dt>${escapeHtml(name)}</dt><dd>${escapeHtml(value)}</dd>`).join("");
  recordDialog.showModal();
}

function exportCsv(rows) {
  const header = ["id", "created_at", "version", "lang", "setup", "input", "cars", "preset", "answered_setup", "kept_settings"];
  const lines = [header.join(",")].concat(rows.map((row) => [
    row.id || "",
    row.created_at || "",
    versionLabel(row.version),
    label(LANG, row.lang, row.lang),
    setupLabel(row),
    fieldLabel(row, "input", INPUT),
    fieldLabel(row, "cars", CARS),
    fieldLabel(row, "preset", PRESET),
    row.answered_setup ? "yes" : "no",
    row.kept_settings ? "yes" : "no"
  ].map((value) => `"${String(value).replace(/"/g, '""')}"`).join(",")));
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "cinecam-install-answers.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}

function renderDash() {
  const rows = filteredRows();
  const fresh = rows.filter((row) => row.answered_setup);
  const langs = countBy(rows, (row) => label(LANG, row.lang, row.lang || "Unknown"));
  const inputs = countBy(fresh, (row) => label(INPUT, row.input, "Not recorded"));
  const cars = countBy(fresh, (row) => label(CARS, row.cars, "Not recorded"));
  const cameras = countBy(fresh, (row) => label(PRESET, row.preset, row.preset || "Not recorded"));
  const versions = countBy(rows, (row) => versionLabel(row.version));
  const setups = countBy(rows, setupLabel);
  const topLang = topEntry(langs);
  const topCam = topEntry(cameras);
  document.getElementById("dashStamp").textContent = rows.length + " shares in this view";
  document.getElementById("insights").innerHTML = buildInsights(rows).map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  document.getElementById("totals").innerHTML =
    `<article class="statTile"><span>Shared installs</span><b>${rows.length}</b><em>${allRows.length} stored in total</em></article>` +
    `<article class="statTile"><span>Fresh setups</span><b>${fresh.length}</b><em>${pct(fresh.length, rows.length)} answered the questions</em></article>` +
    `<article class="statTile"><span>Top language</span><b>${escapeHtml(topLang.name)}</b><em>${topLang.count} shares · ${pct(topLang.count, rows.length)}</em></article>` +
    `<article class="statTile"><span>Top start camera</span><b>${escapeHtml(topCam.name)}</b><em>${fresh.length ? topCam.count + " fresh setups · " + pct(topCam.count, fresh.length) : "No fresh setups"}</em></article>`;
  renderTrend(rows);
  document.getElementById("breaks").innerHTML =
    renderBars("Answers", "Language.", langs, rows.length) +
    renderBars("Answers", "Setup path.", setups, rows.length) +
    renderBars("Answers", "Version.", versions, rows.length) +
    renderBars("Fresh setups", "Input.", inputs, fresh.length) +
    renderBars("Fresh setups", "Start mode.", cars, fresh.length) +
    renderBars("Fresh setups", "Starting camera.", cameras, fresh.length);
  renderCross("cameraByInput", rows, "preset", PRESET, "input", INPUT);
  renderCross("cameraByCars", rows, "preset", PRESET, "cars", CARS);
  document.getElementById("rows").innerHTML = rows.length
    ? rows.map((row, index) =>
      `<tr data-index="${index}"><td>${escapeHtml(formatWhen(row.created_at))}</td><td>${escapeHtml(versionLabel(row.version))}</td><td>${escapeHtml(setupLabel(row))}</td><td>${escapeHtml(label(LANG, row.lang, row.lang))}</td><td>${escapeHtml(fieldLabel(row, "input", INPUT))}</td><td>${escapeHtml(fieldLabel(row, "cars", CARS))}</td><td>${escapeHtml(fieldLabel(row, "preset", PRESET))}</td><td><button type="button">Open report</button></td></tr>`
    ).join("")
    : `<tr><td colspan="8">No shared answers in this view.</td></tr>`;
  [...document.getElementById("rows").querySelectorAll("tr[data-index]")].forEach((tr) => {
    tr.onclick = () => openRecord(rows[Number(tr.dataset.index)]);
  });
}

function prepareFilters(rows) {
  fillSelect("filterLang", ranked(countBy(rows, (row) => label(LANG, row.lang, row.lang || "Unknown"))));
  fillSelect("filterInput", ranked(countBy(rows, (row) => fieldLabel(row, "input", INPUT))));
  fillSelect("filterVersion", ranked(countBy(rows, (row) => versionLabel(row.version))));
}

async function loadRows() {
  if (!session || !session.access_token) throw new Error("Sign in to read install answers.");
  if (!apiBase()) throw new Error("The answers store is not connected yet.");
  const res = await fetch(apiBase() + "/admin/answers", {
    headers: { Authorization: "Bearer " + session.access_token }
  });
  if (res.status === 403) throw new Error("This account is not an admin on the CineCam project.");
  if (!res.ok) throw new Error("Could not read install answers.");
  const rows = await res.json();
  return rows.map((row, index) => Object.assign({ id: row.id || index + 1 }, row));
}

async function loadBugs() {
  if (!session || !session.access_token) throw new Error("Sign in to read bug reports.");
  if (!apiBase()) throw new Error("The answers store is not connected yet.");
  const res = await fetch(apiBase() + "/admin/bugs", {
    headers: { Authorization: "Bearer " + session.access_token }
  });
  if (res.status === 403) throw new Error("This account is not an admin on the CineCam project.");
  if (!res.ok) throw new Error("Could not read bug reports.");
  const rows = await res.json();
  return rows.map((row, index) => Object.assign({ id: row.id || index + 1 }, row));
}

function setDashView(name) {
  dashView = name === "bugs" ? "bugs" : "install";
  document.getElementById("installDash").classList.toggle("hide", dashView !== "install");
  document.getElementById("bugDash").classList.toggle("hide", dashView !== "bugs");
  document.getElementById("viewInstall").classList.toggle("active", dashView === "install");
  document.getElementById("viewBugs").classList.toggle("active", dashView === "bugs");
  document.getElementById("viewInstall").setAttribute("aria-selected", String(dashView === "install"));
  document.getElementById("viewBugs").setAttribute("aria-selected", String(dashView === "bugs"));
  document.getElementById("appTitle").textContent = dashView === "bugs" ? "Bug reports" : "Install reports";
  if (dashView === "bugs") renderBugs();
}

function bugPayload(row) {
  return row && row.payload && typeof row.payload === "object" ? row.payload : {};
}

function filteredBugs() {
  const query = String(document.getElementById("bugSearch").value || "").trim().toLowerCase();
  return allBugs.filter((row) => {
    if (!query) return true;
    const payload = bugPayload(row);
    const hay = [
      row.version, row.lang, row.input, row.preset, payload.preset_name,
      ...(payload.errors || []).map((item) => item && item.text)
    ].join(" ").toLowerCase();
    return hay.includes(query);
  });
}

function renderBugs() {
  const rows = filteredBugs();
  const withErrors = rows.filter((row) => Number(row.error_count || 0) > 0);
  document.getElementById("bugStamp").textContent = rows.length + (rows.length === 1 ? " bug report" : " bug reports") + " in this view";
  document.getElementById("bugTotals").innerHTML =
    `<article class="statTile"><span>Submitted reports</span><b>${rows.length}</b><em>${allBugs.length} stored in total</em></article>` +
    `<article class="statTile"><span>Reports with errors</span><b>${withErrors.length}</b><em>${pct(withErrors.length, rows.length)} logged a script error</em></article>` +
    `<article class="statTile"><span>Top camera</span><b>${escapeHtml(topEntry(countBy(rows, (row) => label(PRESET, row.preset, bugPayload(row).preset_name || "Unknown"))).name)}</b><em>Most common submitted camera</em></article>` +
    `<article class="statTile"><span>Top version</span><b>${escapeHtml(topEntry(countBy(rows, (row) => versionLabel(row.version))).name)}</b><em>Most common submitted version</em></article>`;
  document.getElementById("bugRows").innerHTML = rows.length
    ? rows.map((row, index) =>
      `<tr data-bug="${index}"><td>${escapeHtml(formatWhen(row.created_at))}</td><td>${escapeHtml(versionLabel(row.version))}</td><td>${escapeHtml(label(LANG, row.lang, row.lang || "Unknown"))}</td><td>${escapeHtml(label(INPUT, row.input, row.input || "Not recorded"))}</td><td>${escapeHtml(label(PRESET, row.preset, bugPayload(row).preset_name || row.preset || "Unknown"))}</td><td>${escapeHtml(String(row.session_seconds || 0))} s</td><td>${escapeHtml(String(row.error_count || 0))}</td><td><button type="button">Open report</button></td></tr>`
    ).join("")
    : `<tr><td colspan="8">No submitted bug reports in this view.</td></tr>`;
  [...document.getElementById("bugRows").querySelectorAll("tr[data-bug]")].forEach((tr) => {
    tr.onclick = () => openBug(rows[Number(tr.dataset.bug)]);
  });
}

function openBug(row) {
  const payload = bugPayload(row);
  document.getElementById("recordTitle").textContent = "Bug report.";
  document.querySelector("#recordDialog .recordHead small").textContent = "Submitted session";
  document.getElementById("recordLead").textContent = formatWhen(row.created_at) + " · " + versionLabel(row.version);
  const fields = [
    ["Version", versionLabel(row.version)],
    ["Language", label(LANG, row.lang, row.lang || "Unknown")],
    ["Input", label(INPUT, row.input, row.input || "Not recorded")],
    ["Camera", label(PRESET, row.preset, payload.preset_name || row.preset || "Unknown")],
    ["Session", String(row.session_seconds || payload.session_seconds || 0) + " seconds"],
    ["Errors", String(row.error_count || (payload.errors || []).length || 0)]
  ];
  document.getElementById("recordFields").innerHTML = fields.map(([name, value]) => `<dt>${escapeHtml(name)}</dt><dd>${escapeHtml(value)}</dd>`).join("")
    + `<dt>Debug</dt><dd class="reportBlock">${escapeHtml(JSON.stringify(payload.debug || {}, null, 2))}</dd>`
    + `<dt>Settings</dt><dd class="reportBlock">${escapeHtml(JSON.stringify(payload.settings || {}, null, 2))}</dd>`
    + `<dt>Errors</dt><dd class="reportBlock">${escapeHtml(JSON.stringify(payload.errors || [], null, 2))}</dd>`
    + `<dt>Events</dt><dd class="reportBlock">${escapeHtml(JSON.stringify(payload.events || [], null, 2))}</dd>`
    + `<dt>Samples</dt><dd class="reportBlock">${escapeHtml(JSON.stringify(payload.samples || [], null, 2))}</dd>`;
  recordDialog.showModal();
}

function showLogin(message) {
  allRows = [];
  allBugs = [];
  setDashView("install");
  document.body.classList.add("signed-out");
  loginScreen.classList.remove("hide");
  login.classList.remove("hide");
  resetForm.classList.add("hide");
  dash.classList.add("hide");
  who.classList.add("hide");
  who.textContent = "";
  if (recordDialog.open) recordDialog.close();
  loginErr.textContent = message || "";
}

function showReset() {
  login.classList.add("hide");
  resetForm.classList.remove("hide");
  resetErr.textContent = "";
  document.getElementById("resetEmail").value = document.getElementById("email").value;
}

function showDash(rows, bugs) {
  allRows = rows.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  if (Array.isArray(bugs)) allBugs = bugs.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  document.body.classList.remove("signed-out");
  loginScreen.classList.add("hide");
  dash.classList.remove("hide");
  if (session && session.user && session.user.email) {
    who.textContent = session.user.email;
    who.classList.remove("hide");
  }
  prepareFilters(allRows);
  renderDash();
  if (dashView === "bugs") renderBugs();
}

async function openWithSession(nextSession) {
  session = nextSession;
  if (!session) {
    showLogin("");
    return;
  }
  try {
    const rows = await loadRows();
    let bugs = [];
    try {
      bugs = await loadBugs();
    } catch (_err) {
      bugs = [];
    }
    showDash(rows, bugs);
  } catch (err) {
    showLogin(err.message || "Could not open the reports.");
  }
}

login.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginErr.textContent = "";
  if (!authReady()) {
    return;
  }
  signInBtn.disabled = true;
  signInBtn.textContent = "Signing in…";
  try {
    const { data, error } = await authClient.auth.signInWithPassword({
      email: document.getElementById("email").value.trim(),
      password: passwordInput.value
    });
    if (error) throw new Error(error.message === "Invalid login credentials" ? "Email or password is wrong." : (error.message || "Sign in failed."));
    await openWithSession(data.session);
  } catch (err) {
    loginErr.textContent = err.message || "Sign in failed.";
  } finally {
    signInBtn.disabled = false;
    signInBtn.textContent = "Sign in";
  }
});

try {
togglePass.addEventListener("click", () => {
  const show = passwordInput.type === "password";
  passwordInput.type = show ? "text" : "password";
  togglePass.textContent = show ? "Hide" : "Show";
  togglePass.setAttribute("aria-pressed", String(show));
});

document.getElementById("forgotOpen").onclick = showReset;
document.getElementById("resetBack").onclick = () => {
  resetForm.classList.add("hide");
  login.classList.remove("hide");
};

resetForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  resetErr.textContent = "";
  if (!authReady()) {
    resetErr.textContent = "Sign-in is not configured on this admin site yet.";
    return;
  }
  const resetBtn = document.getElementById("resetBtn");
  resetBtn.disabled = true;
  try {
    const email = document.getElementById("resetEmail").value.trim();
    const { error } = await authClient.auth.resetPasswordForEmail(email, {
      redirectTo: location.origin + location.pathname
    });
    if (error) throw new Error(error.message || "Could not send the reset link.");
    resetErr.textContent = "If that email is an admin account, the reset link is on its way.";
  } catch (err) {
    resetErr.textContent = err.message || "Could not send the reset link.";
  } finally {
    resetBtn.disabled = false;
  }
});

document.getElementById("refreshDash").onclick = async () => {
  try {
    showDash(await loadRows(), await loadBugs());
  } catch (err) {
    showLogin(err.message || "Refresh failed.");
  }
};
document.getElementById("refreshBugs").onclick = async () => {
  try {
    allBugs = (await loadBugs()).slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    renderBugs();
  } catch (err) {
    showLogin(err.message || "Refresh failed.");
  }
};
document.getElementById("viewInstall").onclick = () => setDashView("install");
document.getElementById("viewBugs").onclick = () => setDashView("bugs");
document.getElementById("bugSearch").oninput = renderBugs;
document.getElementById("exportCsv").onclick = () => exportCsv(filteredRows());
document.getElementById("rangeChips").onclick = (event) => {
  const button = event.target.closest("button[data-range]");
  if (!button) return;
  rangeDays = button.dataset.range;
  [...document.querySelectorAll("#rangeChips button")].forEach((item) => item.classList.toggle("active", item === button));
  renderDash();
};
enhanceFilters();
["filterLang", "filterInput", "filterSetup", "filterVersion"].forEach((id) => {
  document.getElementById(id).onchange = renderDash;
});
document.addEventListener("click", (event) => {
  if (!event.target.closest(".pick")) closePicks();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closePicks();
});
document.getElementById("recordSearch").oninput = renderDash;
document.getElementById("closeRecord").onclick = () => recordDialog.close();
recordDialog.addEventListener("click", (event) => {
  if (event.target === recordDialog) recordDialog.close();
});
signOut.addEventListener("click", async () => {
  if (authClient) await authClient.auth.signOut();
  session = null;
  showLogin("");
});
document.getElementById("seasonAuth").onclick = nextTheme;
document.getElementById("seasonDash").onclick = nextTheme;
  setTheme("Christmas");
  if (!authReady()) {
    showLogin("");
  } else {
    authClient = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
    authClient.auth.getSession().then(({ data }) => openWithSession(data.session));
    authClient.auth.onAuthStateChange((_event, next) => {
      if (!next) {
        session = null;
        if (!dash.classList.contains("hide")) showLogin("");
      }
    });
  }
  window.CINECAM_ADMIN_PREVIEW = showDash;
  window.CINECAM_BUG_PREVIEW = (bugs) => {
    showDash(allRows, bugs || []);
    setDashView("bugs");
  };
} catch (err) {
  if (loginErr) loginErr.textContent = err.message || "The sign-in page failed to start.";
}
