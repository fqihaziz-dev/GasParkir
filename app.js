(() => {
  const DEFAULT_FIREBASE_URL =
    "https://gasparkir-default-rtdb.asia-southeast1.firebasedatabase.app/gasparkir/gedungUtama.json";
  const STORAGE_KEY = "gasparkir_v13_state";
  const ADMIN_PASSCODE = "mantapjiwa00";

  const GUEST_MENU = [
    { id: "home", label: "Home" },
    { id: "gate-slots", label: "Slot & Palang" },
    { id: "slot-map", label: "Lokasi Slot" }
  ];

  const ADMIN_MENU = [
    { id: "home", label: "Home" },
    { id: "gate-slots", label: "Slot & Palang" },
    { id: "admin-hc", label: "Sensor Gerbang HC-SR04" },
    { id: "admin-ir", label: "Status Sensor IR per Slot" },
    { id: "admin-logs", label: "Log Aktivitas & Event Sistem", showLogCount: true },
    { id: "admin-settings", label: "Pengaturan & Sinkronisasi" }
  ];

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
    authenticated: false,
    role: "guest", // "guest" | "admin"
    theme: "dark", // "dark" | "light"
    activePage: "home",
    sidebarOpen: false,
    firebaseUrl: DEFAULT_FIREBASE_URL,
    autoSync: true,
    syncIntervalMs: 2000,
    gateStatus: "TERTUTUP", // "TERTUTUP" | "TERBUKA"
    hcDistanceCm: 45,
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
        text: "Sistem GasParkir aktif dan siap memantau perangkat."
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
        sidebarOpen: false,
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

  function getAllowedPagesForRole() {
    const list = state.role === "admin" ? ADMIN_MENU : GUEST_MENU;
    return list.map((m) => m.id);
  }

  function applyTheme() {
    document.body.classList.toggle("theme-light", state.theme === "light");
    if ($("themeLabel")) {
      $("themeLabel").textContent = state.theme === "light" ? "Tema: Terang" : "Tema: Gelap";
    }
  }

  function renderSidebarMenu() {
    const container = $("sidebarMenuContainer");
    if (!container) return;
    const menuItems = state.role === "admin" ? ADMIN_MENU : GUEST_MENU;

    container.innerHTML = menuItems
      .map((item) => {
        const activeClass = state.activePage === item.id ? "active" : "";
        const countBadge = item.showLogCount
          ? `<span class="nav-count">${state.logs.length}</span>`
          : "";
        return `
          <button type="button" class="nav-item ${activeClass}" data-page="${item.id}">
            <span>${item.label}</span>
            ${countBadge}
          </button>
        `;
      })
      .join("");
  }

  function applyRoleAndAuthUI() {
    const loggedIn = Boolean(state.authenticated);
    $("loginGateOverlay")?.classList.toggle("hidden", loggedIn);
    $("appShell")?.classList.toggle("hidden", !loggedIn);

    const isAdmin = state.role === "admin";
    if ($("roleBadge")) {
      $("roleBadge").textContent = isAdmin ? "ADMIN" : "TAMU";
    }
    if ($("modePill")) {
      $("modePill").textContent = isAdmin ? "Mode: Admin" : "Mode: Tamu";
    }

    $("adminGateControls")?.classList.toggle("hidden", !isAdmin);

    const allowed = getAllowedPagesForRole();
    if (!allowed.includes(state.activePage)) {
      state.activePage = "home";
    }

    renderSidebarMenu();
  }

  function applySidebarState() {
    const open = Boolean(state.sidebarOpen);
    $("sidebar")?.classList.toggle("open", open);
    $("sidebarBackdrop")?.classList.toggle("show", open);
  }

  function applyActivePage() {
    document.querySelectorAll(".page-section").forEach((sec) => {
      sec.classList.toggle("active", sec.id === `page-${state.activePage}`);
    });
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
    applyRoleAndAuthUI();
    applyActivePage();
    applySidebarState();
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
              ${slot.occupied ? "Terdeteksi kendaraan di slot" : "Slot parkir kosong"}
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
              <div class="ir-sub">Status saat ini: <strong>${slot.occupied ? "TERISI" : "KOSONG"}</strong></div>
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

  function enterSession(role) {
    state.role = role;
    state.authenticated = true;
    state.activePage = "home";
    state.sidebarOpen = false;
    if ($("adminPasswordInput")) $("adminPasswordInput").value = "";
    $("loginErrorText")?.classList.add("hidden");
    pushLog("AKSES", `Masuk ke sistem sebagai ${role === "admin" ? "Admin" : "Tamu"}.`);
    renderAll();
    if (state.autoSync) pushToFirebase(true);
  }

  function bindEvents() {
    // Login Tamu / Admin
    $("selectGuestLoginBtn")?.addEventListener("click", () => {
      enterSession("guest");
    });

    $("selectAdminLoginBtn")?.addEventListener("click", () => {
      $("adminLoginForm")?.classList.remove("hidden");
      $("loginErrorText")?.classList.add("hidden");
      $("adminPasswordInput")?.focus();
    });

    $("togglePasswordBtn")?.addEventListener("click", () => {
      const input = $("adminPasswordInput");
      const btn = $("togglePasswordBtn");
      if (!input || !btn) return;
      const isHidden = input.type === "password";
      input.type = isHidden ? "text" : "password";
      btn.textContent = isHidden ? "Sembunyi" : "Tampil";
    });

    $("adminLoginForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const inputVal = $("adminPasswordInput")?.value || "";
      if (inputVal === ADMIN_PASSCODE) {
        enterSession("admin");
      } else if ($("loginErrorText")) {
        $("loginErrorText").textContent = "Password admin salah. Silakan coba lagi.";
        $("loginErrorText").classList.remove("hidden");
      }
    });

    // Buka / Tutup Sidebar
    $("openSidebarBtn")?.addEventListener("click", () => {
      state.sidebarOpen = true;
      applySidebarState();
    });

    $("closeSidebarBtn")?.addEventListener("click", () => {
      state.sidebarOpen = false;
      applySidebarState();
    });

    $("sidebarBackdrop")?.addEventListener("click", () => {
      state.sidebarOpen = false;
      applySidebarState();
    });

    // Navigasi Menu Sidebar
    $("sidebarMenuContainer")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-page]");
      if (!btn) return;
      const pageId = btn.dataset.page;
      if (!getAllowedPagesForRole().includes(pageId)) return;
      state.activePage = pageId;
      state.sidebarOpen = false;
      renderAll();
    });

    // Ganti Role kembali ke layar awal login
    $("changeRoleBtn")?.addEventListener("click", () => {
      state.authenticated = false;
      state.sidebarOpen = false;
      state.activePage = "home";
      $("adminLoginForm")?.classList.add("hidden");
      if ($("adminPasswordInput")) {
        $("adminPasswordInput").value = "";
        $("adminPasswordInput").type = "password";
      }
      if ($("togglePasswordBtn")) {
        $("togglePasswordBtn").textContent = "Tampil";
      }
      renderAll();
    });

    // Tema Gelap / Terang
    $("themeToggleBtn")?.addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      renderAll();
    });

    // Kontrol Palang Manual (Admin)
    $("openGateBtn")?.addEventListener("click", () => {
      if (state.role !== "admin") return;
      state.gateStatus = "TERBUKA";
      markUpdatedAndSync("PALANG", "Palang parkir dibuka manual oleh Admin.");
    });

    $("closeGateBtn")?.addEventListener("click", () => {
      if (state.role !== "admin") return;
      state.gateStatus = "TERTUTUP";
      markUpdatedAndSync("PALANG", "Palang parkir ditutup manual oleh Admin.");
    });

    // Simulasi Sensor Gerbang HC-SR04 (Admin)
    $("hcRangeInput")?.addEventListener("input", (e) => {
      if (state.role !== "admin") return;
      state.hcDistanceCm = Number(e.target.value) || 0;
      if ($("hcDistanceText")) $("hcDistanceText").textContent = `${state.hcDistanceCm} cm`;
    });

    $("hcRangeInput")?.addEventListener("change", (e) => {
      if (state.role !== "admin") return;
      state.hcDistanceCm = Number(e.target.value) || 0;
      markUpdatedAndSync("HC-SR04", `Jarak sensor gerbang diperbarui ke ${state.hcDistanceCm} cm.`);
    });

    // Toggle Status Sensor IR per Slot (Admin)
    $("adminIrList")?.addEventListener("click", (e) => {
      if (state.role !== "admin") return;
      const btn = e.target.closest("[data-toggle-slot]");
      if (!btn) return;
      const idx = Number(btn.dataset.toggleSlot);
      if (!state.slots[idx]) return;
      state.slots[idx].occupied = !state.slots[idx].occupied;
      const statusLabel = state.slots[idx].occupied ? "TERISI" : "KOSONG";
      markUpdatedAndSync("IR", `${state.slots[idx].id} (${state.slots[idx].irName}) diubah menjadi ${statusLabel}.`);
    });

    // Pengaturan & Sinkronisasi (Admin)
    $("saveFirebaseBtn")?.addEventListener("click", () => {
      if (state.role !== "admin") return;
      const val = ($("firebaseUrlInput")?.value || "").trim();
      state.firebaseUrl = val || DEFAULT_FIREBASE_URL;
      markUpdatedAndSync("FIREBASE", "URL Firebase Realtime Database disimpan.");
    });

    $("testSyncBtn")?.addEventListener("click", async () => {
      if (state.role !== "admin") return;
      await pushToFirebase(false);
      await pullFromFirebase(false);
    });

    $("autoSyncToggle")?.addEventListener("change", (e) => {
      if (state.role !== "admin") return;
      state.autoSync = Boolean(e.target.checked);
      restartSyncLoop();
      pushLog("SINKRONISASI", `Auto-sync ${state.autoSync ? "diaktifkan" : "dinonaktifkan"}.`);
      renderAll();
    });

    $("clearLogBtn")?.addEventListener("click", () => {
      if (state.role !== "admin") return;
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