(() => {
  const DEFAULT_FIREBASE_URL =
    "https://gasparkir-default-rtdb.asia-southeast1.firebasedatabase.app/gasparkir/gedungUtama.json";
  const STORAGE_KEY = "gasparkir_v10_state";

  function nowTime() {
    return new Date().toTimeString().slice(0, 8);
  }

  function todayKey(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatLogDayLabel(item) {
    if (!item || !item.dateKey) return "Hari ini";
    if (item.dateKey === todayKey(0)) return "Hari ini";
    if (item.dateKey === todayKey(-1)) return "Kemarin";

    const parts = item.dateKey.split("-");
    if (parts.length === 3) {
      const parsed = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleDateString("id-ID", {
          day: "2-digit",
          month: "short",
          year: "numeric"
        });
      }
    }
    return item.dateKey;
  }

  function formatLogTimeLabel(item) {
    if (item && item.time) return item.time;
    if (item && typeof item.timestamp === "number") {
      return new Date(item.timestamp).toTimeString().slice(0, 8);
    }
    return nowTime();
  }

  function normalizeLogItem(item) {
    if (!item || typeof item !== "object") {
      return {
        time: nowTime(),
        dateKey: todayKey(0),
        timestamp: Date.now(),
        tag: "SISTEM",
        text: ""
      };
    }
    const ts = typeof item.timestamp === "number" ? item.timestamp : Date.now();
    return {
      time: item.time || new Date(ts).toTimeString().slice(0, 8),
      dateKey: item.dateKey || todayKey(0),
      timestamp: ts,
      tag: item.tag || "SISTEM",
      text: item.text || ""
    };
  }

  const defaultState = {
    role: "guest", // "guest" | "admin"
    theme: "dark", // "dark" | "light"
    activePage: "home",
    firebaseUrl: DEFAULT_FIREBASE_URL,
    autoSync: true,
    syncIntervalMs: 2000,
    gateStatus: "TERTUTUP", // "TERTUTUP" | "TERBUKA"
    hcDistanceCm: 45,
    lastRfidUid: "A3-9F-21-08",
    lastUpdated: nowTime(),
    slots: [
      { id: "SLOT 01", irName: "Sensor IR 1", occupied: false, rfidHolder: null },
      { id: "SLOT 02", irName: "Sensor IR 2", occupied: false, rfidHolder: null },
      { id: "SLOT 03", irName: "Sensor IR 3", occupied: false, rfidHolder: null }
    ],
    logs: [
      {
        time: nowTime(),
        dateKey: todayKey(0),
        timestamp: Date.now(),
        tag: "SISTEM",
        text: "GasParkir v10 siap digunakan. Mode default: Tamu."
      }
    ]
  };

  function loadLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(defaultState),
        ...parsed,
        slots:
          Array.isArray(parsed.slots) && parsed.slots.length === 3
            ? parsed.slots
            : structuredClone(defaultState.slots),
        logs:
          Array.isArray(parsed.logs) && parsed.logs.length
            ? parsed.logs.slice(0, 50).map(normalizeLogItem)
            : structuredClone(defaultState.logs)
      };
    } catch {
      return structuredClone(defaultState);
    }
  }

  let state = loadLocalState();
  let firebaseConnected = false;
  let syncTimer = null;
  let isSyncing = false;

  const $ = (id) => document.getElementById(id);

  function saveLocalState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Abaikan jika storage penuh
    }
  }

  function pushLog(tag, text, customDateKey = null, customTime = null) {
    const ts = Date.now();
    state.logs.unshift({
      time: customTime || nowTime(),
      dateKey: customDateKey || todayKey(0),
      timestamp: ts,
      tag,
      text
    });
    if (state.logs.length > 50) state.logs.length = 50;
  }

  function applyTheme() {
    document.body.classList.toggle("theme-light", state.theme === "light");
    if ($("themeLabel")) {
      $("themeLabel").textContent = state.theme === "light" ? "Tema: Terang" : "Tema: Gelap";
    }
  }

  function applyRoleUI() {
    const isAdmin = state.role === "admin";
    document.querySelectorAll(".admin-only").forEach((el) => {
      el.classList.toggle("hidden", !isAdmin);
    });

    if ($("roleBadge")) {
      $("roleBadge").textContent = isAdmin ? "ADMIN" : "TAMU";
    }
    if ($("modePill")) {
      $("modePill").textContent = isAdmin ? "Mode: Admin" : "Mode: Tamu";
    }
    if ($("roleSelect")) {
      $("roleSelect").value = state.role;
    }

    if (!isAdmin && state.activePage.startsWith("admin-")) {
      state.activePage = "home";
    }
  }

  function applyActivePage() {
    const pages = document.querySelectorAll(".page-section");
    pages.forEach((sec) => {
      sec.classList.toggle("active", sec.id === `page-${state.activePage}`);
    });

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.page === state.activePage);
    });

    closeSidebarMobile();
  }

  function openSidebarMobile() {
    $("sidebar")?.classList.add("open");
    $("sidebarBackdrop")?.classList.add("show");
  }

  function closeSidebarMobile() {
    $("sidebar")?.classList.remove("open");
    $("sidebarBackdrop")?.classList.remove("show");
  }

  function updateConnectionBadge() {
    const dot = $("connDot");
    const txt = $("connText");
    if (!dot || !txt) return;

    if (firebaseConnected) {
      dot.className = "dot dot-ok";
      txt.textContent = "Firebase Terhubung";
    } else {
      dot.className = "dot dot-warn";
      txt.textContent = "Mode Lokal / Simulasi";
    }
  }

  function renderAll() {
    applyTheme();
    applyRoleUI();
    applyActivePage();
    updateConnectionBadge();

    const freeCount = state.slots.filter((s) => !s.occupied).length;
    const occCount = state.slots.length - freeCount;
    const gateOpen = state.gateStatus === "TERBUKA";

    if ($("freeSlotCount")) $("freeSlotCount").textContent = String(freeCount);
    if ($("occupiedSlotCount")) $("occupiedSlotCount").textContent = String(occCount);
    if ($("lastUpdateText")) $("lastUpdateText").textContent = `Update: ${state.lastUpdated}`;

    if ($("gateStatusText")) {
      $("gateStatusText").textContent = state.gateStatus;
      $("gateStatusText").className = `status-badge ${gateOpen ? "badge-open" : "badge-closed"}`;
    }
    if ($("gateVisualText")) {
      $("gateVisualText").textContent = gateOpen ? "PALANG TERBUKA" : "PALANG TERTUTUP";
    }
    if ($("gateArm")) {
      $("gateArm").classList.toggle("open", gateOpen);
    }

    if ($("hcDistanceText")) $("hcDistanceText").textContent = `${state.hcDistanceCm} cm`;
    if ($("hcRangeInput")) $("hcRangeInput").value = String(state.hcDistanceCm);
    if ($("lastRfidText")) $("lastRfidText").textContent = state.lastRfidUid || "-";
    if ($("rfidInput")) $("rfidInput").value = state.lastRfidUid || "";

    if ($("firebaseUrlInput")) $("firebaseUrlInput").value = state.firebaseUrl || "";
    if ($("autoSyncToggle")) $("autoSyncToggle").checked = Boolean(state.autoSync);

    if ($("guestSlotGrid")) {
      $("guestSlotGrid").innerHTML = state.slots
        .map(
          (slot) => `
          <div class="slot-card ${slot.occupied ? "occupied" : "free"}">
            <div class="slot-top">
              <span class="slot-id">${slot.id}</span>
              <span class="slot-state ${slot.occupied ? "state-occ" : "state-free"}">
                ${slot.occupied ? "TERISI" : "KOSONG"}
              </span>
            </div>
            <div class="slot-sub">${slot.irName}</div>
            <div class="slot-meta">
              ${slot.occupied ? `Terdeteksi IR${slot.rfidHolder ? ` • ${slot.rfidHolder}` : ""}` : "Siap ditempati"}
            </div>
          </div>
        `
        )
        .join("");
    }

    if ($("adminIrList")) {
      $("adminIrList").innerHTML = state.slots
        .map(
          (slot, idx) => `
          <div class="ir-control-row">
            <div>
              <div class="ir-title">${slot.id} — ${slot.irName}</div>
              <div class="ir-sub">Status saat ini: <strong>${slot.occupied ? "TERISI (LOW)" : "KOSONG (HIGH)"}</strong></div>
            </div>
            <button type="button" class="btn btn-sm ${slot.occupied ? "btn-warning" : "btn-primary"}" data-toggle-slot="${idx}">
              ${slot.occupied ? "Set Kosong" : "Set Terisi"}
            </button>
          </div>
        `
        )
        .join("");
    }

    if ($("activityLogList")) {
      $("activityLogList").innerHTML = state.logs
        .map((rawItem) => {
          const item = normalizeLogItem(rawItem);
          const dayLabel = formatLogDayLabel(item);
          const timeLabel = formatLogTimeLabel(item);
          return `
          <li class="log-item">
            <div class="log-meta">
              <span>${dayLabel} • ${timeLabel}</span>
              <span class="pill pill-neutral">${item.tag}</span>
            </div>
            <div>${item.text}</div>
          </li>
        `;
        })
        .join("");
    }

    saveLocalState();
  }

  function buildFirebasePayload() {
    return {
      gateStatus: state.gateStatus,
      hcDistanceCm: Number(state.hcDistanceCm) || 0,
      lastRfidUid: state.lastRfidUid || "-",
      lastUpdated: state.lastUpdated,
      slots: state.slots.map((s) => ({
        id: s.id,
        irName: s.irName,
        occupied: Boolean(s.occupied),
        rfidHolder: s.rfidHolder || null
      })),
      logs: state.logs.slice(0, 30).map(normalizeLogItem)
    };
  }

  function applyRemote(incoming) {
    if (!incoming || typeof incoming !== "object") return;

    if (incoming.gateStatus === "TERBUKA" || incoming.gateStatus === "TERTUTUP") {
      state.gateStatus = incoming.gateStatus;
    }
    if (typeof incoming.hcDistanceCm === "number") {
      state.hcDistanceCm = incoming.hcDistanceCm;
    }
    if (typeof incoming.lastRfidUid === "string" && incoming.lastRfidUid.trim()) {
      state.lastRfidUid = incoming.lastRfidUid.trim();
    }
    if (typeof incoming.lastUpdated === "string" && incoming.lastUpdated.trim()) {
      state.lastUpdated = incoming.lastUpdated.trim();
    }
    if (Array.isArray(incoming.slots) && incoming.slots.length === 3) {
      state.slots = incoming.slots.map((s, idx) => ({
        id: s?.id || `SLOT 0${idx + 1}`,
        irName: s?.irName || `Sensor IR ${idx + 1}`,
        occupied: Boolean(s?.occupied),
        rfidHolder: s?.rfidHolder || null
      }));
    }
    if (Array.isArray(incoming.logs) && incoming.logs.length) {
      state.logs = incoming.logs.slice(0, 50).map(normalizeLogItem);
    }
  }

  async function pullFromFirebase(silent = true) {
    const url = (state.firebaseUrl || "").trim();
    if (!url || isSyncing) return;

    isSyncing = true;
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      firebaseConnected = true;
      if (data && typeof data === "object") {
        applyRemote(data);
      }
      renderAll();
    } catch (err) {
      firebaseConnected = false;
      updateConnectionBadge();
      if (!silent) {
        pushLog("FIREBASE", `Gagal ambil data: ${err.message}`);
        renderAll();
      }
    } finally {
      isSyncing = false;
    }
  }

  async function pushToFirebase(silent = true) {
    const url = (state.firebaseUrl || "").trim();
    if (!url || isSyncing) return;

    isSyncing = true;
    try {
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildFirebasePayload())
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      firebaseConnected = true;
      updateConnectionBadge();
      if (!silent) {
        pushLog("FIREBASE", "Sinkronisasi PATCH ke Firebase berhasil.");
        renderAll();
      }
    } catch (err) {
      firebaseConnected = false;
      updateConnectionBadge();
      if (!silent) {
        pushLog("FIREBASE", `Gagal kirim ke Firebase: ${err.message}`);
        renderAll();
      }
    } finally {
      isSyncing = false;
    }
  }

  function markUpdatedAndSync(tag, logText) {
    state.lastUpdated = nowTime();
    if (tag && logText) {
      pushLog(tag, logText);
    }
    renderAll();
    if (state.autoSync) {
      pushToFirebase(true);
    }
  }

  function restartSyncLoop() {
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
    if (state.autoSync) {
      syncTimer = setInterval(() => {
        pullFromFirebase(true);
      }, state.syncIntervalMs);
    }
  }

  function bindEvents() {
    $("openSidebarBtn")?.addEventListener("click", openSidebarMobile);
    $("closeSidebarBtn")?.addEventListener("click", closeSidebarMobile);
    $("sidebarBackdrop")?.addEventListener("click", closeSidebarMobile);

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.page;
        if (!target) return;
        if (target.startsWith("admin-") && state.role !== "admin") {
          state.role = "admin";
          pushLog("AKSES", "Admin masuk ke mode monitoring.");
        }
        state.activePage = target;
        renderAll();
      });
    });

    $("roleSelect")?.addEventListener("change", (e) => {
      state.role = e.target.value === "admin" ? "admin" : "guest";
      pushLog("AKSES", `Mode akses diubah ke ${state.role === "admin" ? "Admin" : "Tamu"}.`);
      renderAll();
    });

    $("switchToGuestBtn")?.addEventListener("click", () => {
      state.role = "guest";
      state.activePage = "home";
      pushLog("AKSES", "Beralih ke mode Tamu.");
      renderAll();
    });

    $("switchToAdminBtn")?.addEventListener("click", () => {
      state.role = "admin";
      state.activePage = "admin-overview";
      pushLog("AKSES", "Admin masuk ke mode monitoring.");
      renderAll();
    });

    $("themeToggleBtn")?.addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      renderAll();
    });

    $("openGateBtn")?.addEventListener("click", () => {
      state.gateStatus = "TERBUKA";
      markUpdatedAndSync("PALANG", "Palang parkir dibuka manual oleh Admin.");
    });

    $("closeGateBtn")?.addEventListener("click", () => {
      state.gateStatus = "TERTUTUP";
      markUpdatedAndSync("PALANG", "Palang parkir ditutup manual oleh Admin.");
    });

    $("hcRangeInput")?.addEventListener("input", (e) => {
      state.hcDistanceCm = Number(e.target.value) || 0;
      if ($("hcDistanceText")) $("hcDistanceText").textContent = `${state.hcDistanceCm} cm`;
    });

    $("hcRangeInput")?.addEventListener("change", (e) => {
      state.hcDistanceCm = Number(e.target.value) || 0;
      markUpdatedAndSync("HC-SR04", `Jarak sensor gerbang diperbarui ke ${state.hcDistanceCm} cm.`);
    });

    $("simulateRfidBtn")?.addEventListener("click", () => {
      const uid = ($("rfidInput")?.value || "").trim() || "A3-9F-21-08";
      state.lastRfidUid = uid;
      state.gateStatus = "TERBUKA";
      markUpdatedAndSync("RFID", `Kartu UID ${uid} terverifikasi, palang dibuka.`);
    });

    $("adminIrList")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-toggle-slot]");
      if (!btn) return;
      const idx = Number(btn.dataset.toggleSlot);
      if (!state.slots[idx]) return;
      state.slots[idx].occupied = !state.slots[idx].occupied;
      const statusLabel = state.slots[idx].occupied ? "TERISI" : "KOSONG";
      markUpdatedAndSync("IR", `${state.slots[idx].id} (${state.slots[idx].irName}) diubah menjadi ${statusLabel}.`);
    });

    $("saveFirebaseBtn")?.addEventListener("click", () => {
      const val = ($("firebaseUrlInput")?.value || "").trim();
      state.firebaseUrl = val || DEFAULT_FIREBASE_URL;
      markUpdatedAndSync("FIREBASE", "URL Firebase Realtime Database disimpan.");
    });

    $("testSyncBtn")?.addEventListener("click", async () => {
      await pushToFirebase(false);
      await pullFromFirebase(false);
    });

    $("autoSyncToggle")?.addEventListener("change", (e) => {
      state.autoSync = Boolean(e.target.checked);
      restartSyncLoop();
      pushLog("SINKRONISASI", `Auto-sync ${state.autoSync ? "diaktifkan" : "dinonaktifkan"}.`);
      renderAll();
    });

    $("clearLogBtn")?.addEventListener("click", () => {
      state.logs = [];
      pushLog("LOG", "Riwayat log aktivitas dibersihkan.");
      renderAll();
      if (state.autoSync) pushToFirebase(true);
    });
  }

  bindEvents();
  renderAll();
  restartSyncLoop();
  pullFromFirebase(true);
})();