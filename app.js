(() => {
  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyBSSPFPcnfKNRzJ1kU4LVlr51rnyJl8BoA",
    authDomain: "gasparkir.firebaseapp.com",
    databaseURL: "https://gasparkir-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "gasparkir",
    storageBucket: "gasparkir.firebasestorage.app",
    messagingSenderId: "169848930136",
    appId: "1:169848930136:web:69e454c1ed7a941f88af2d",
    measurementId: "G-4TTRJ1EGW8"
  };

  const ADMIN_PASSCODE = "kerenbanget00";
  const STORAGE_KEY = "gasparkir_realtime_v7";
  const THEME_KEY = "gasparkir_theme_mode";
  const CHANNEL_NAME = "gasparkir_realtime_channel_v7";

  function nowTime() {
    return new Date().toTimeString().slice(0, 8);
  }

  function normalizeGateStatus(raw) {
    if (!raw) return "TERTUTUP";
    const s = String(raw).toUpperCase().trim();
    if (s === "TERBUKA" || s === "OPEN" || s === "BUKA") return "TERBUKA";
    return "TERTUTUP";
  }

  function defaultState() {
    return {
      role: null,
      gateStatus: "TERTUTUP",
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
          tag: "SISTEM",
          text: "GasParkir real-time siap. Palang TERTUTUP, 3 slot kosong."
        }
      ]
    };
  }

  let state = defaultState();
  let currentTheme = "dark";
  let dbRef = null;
  let broadcastCh = null;

  const $ = (id) => document.getElementById(id);

  function hideEl(el, hide) {
    if (!el) return;
    if (hide) {
      el.classList.add("hidden");
      el.style.setProperty("display", "none", "important");
    } else {
      el.classList.remove("hidden");
      el.style.removeProperty("display");
    }
  }

  function applyTheme(theme) {
    currentTheme = theme === "light" ? "light" : "dark";
    document.body.classList.toggle("theme-light", currentTheme === "light");
    document.body.classList.toggle("theme-dark", currentTheme === "dark");

    if ($("btnToggleTheme")) {
      $("btnToggleTheme").textContent = currentTheme === "light" ? "Mode Gelap" : "Mode Terang";
    }

    try {
      localStorage.setItem(THEME_KEY, currentTheme);
    } catch (_) {}
  }

  function loadSavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      applyTheme(saved === "light" ? "light" : "dark");
    } catch (_) {
      applyTheme("dark");
    }
  }

  function pushLog(tag, text) {
    state.logs.unshift({ time: nowTime(), tag, text });
    if (state.logs.length > 50) state.logs.length = 50;
  }

  function saveLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function applyRemote(incoming) {
    if (!incoming || typeof incoming !== "object") return;
    const base = defaultState();
    state.gateStatus = normalizeGateStatus(incoming.gateStatus);
    state.hcDistanceCm =
      typeof incoming.hcDistanceCm === "number" ? incoming.hcDistanceCm : state.hcDistanceCm;
    state.lastUpdated = incoming.lastUpdated || nowTime();

    if (Array.isArray(incoming.slots) && incoming.slots.length === 3) {
      state.slots = incoming.slots.map((s, i) => ({
        id: (s && s.id) || base.slots[i].id,
        irName: (s && s.irName) || base.slots[i].irName,
        occupied: Boolean(s && s.occupied),
        rfidHolder: (s && s.rfidHolder) || null
      }));
    }
    if (Array.isArray(incoming.logs) && incoming.logs.length) {
      state.logs = incoming.logs.slice(0, 50);
    }
    saveLocal();
    renderAll();
  }

  function syncAll(pushRemote = true) {
    state.lastUpdated = nowTime();
    saveLocal();
    renderAll();

    if (!pushRemote) return;
    const payload = {
      gateStatus: state.gateStatus,
      hcDistanceCm: state.hcDistanceCm,
      lastUpdated: state.lastUpdated,
      slots: state.slots,
      logs: state.logs
    };

    try {
      if (broadcastCh) broadcastCh.postMessage(payload);
    } catch (_) {}

    if (dbRef) {
      try {
        dbRef.set(payload).catch((err) => {
          console.warn("Firebase set:", err);
        });
      } catch (_) {}
    }
  }

  function initFirebaseAndRealtime() {
    try {
      if ("BroadcastChannel" in window) {
        broadcastCh = new BroadcastChannel(CHANNEL_NAME);
        broadcastCh.onmessage = (e) => applyRemote(e.data);
      }
    } catch (_) {}

    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          applyRemote(JSON.parse(e.newValue));
        } catch (_) {}
      }
    });

    if (!window.firebase || !FIREBASE_CONFIG.databaseURL) {
      if ($("syncSourceBadge")) $("syncSourceBadge").textContent = "Lokal";
      if ($("firebaseModePill")) $("firebaseModePill").textContent = "Lokal Real-Time";
      return;
    }

    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(FIREBASE_CONFIG);
      }
      dbRef = firebase.database().ref("gasparkir/gedungUtama");
      if ($("syncSourceBadge")) {
        $("syncSourceBadge").textContent = "Firebase";
        $("syncSourceBadge").className = "pill pill-green";
      }
      if ($("firebaseModePill")) {
        $("firebaseModePill").textContent = "Firebase Live";
        $("firebaseModePill").className = "pill pill-green";
      }
      if ($("firebaseStatusDesc")) {
        $("firebaseStatusDesc").textContent =
          "Terhubung ke Firebase Realtime Database (gasparkir/gedungUtama).";
      }

      dbRef.on("value", (snap) => {
        const val = snap.val();
        if (val) applyRemote(val);
      });
    } catch (err) {
      console.warn("Firebase init:", err);
      if ($("syncSourceBadge")) $("syncSourceBadge").textContent = "Lokal";
      if ($("firebaseModePill")) $("firebaseModePill").textContent = "Fallback Lokal";
    }
  }

  function isAdmin() {
    return state.role === "admin";
  }

  function allowedSections() {
    return isAdmin()
      ? ["sec-home", "sec-admin-overview", "sec-hcsr04", "sec-ir", "sec-logs", "sec-settings"]
      : ["sec-home", "sec-guest-overview", "sec-slots"];
  }

  function closeSidebar() {
    if ($("sidebar")) $("sidebar").classList.remove("open");
    hideEl($("sidebarBackdrop"), true);
  }

  function openSidebar() {
    if ($("sidebar")) $("sidebar").classList.add("open");
    hideEl($("sidebarBackdrop"), false);
  }

  function goToSection(sectionId, label) {
    const allowed = allowedSections();
    const target = allowed.includes(sectionId) ? sectionId : "sec-home";
    const title = target === "sec-home" ? "Home" : label || "Home";

    document.querySelectorAll(".page-section").forEach((sec) => {
      const active = sec.id === target;
      sec.classList.toggle("active", active);
      sec.style.display = active ? "flex" : "none";
    });

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.section === target);
    });

    if ($("currentSectionTitle")) $("currentSectionTitle").textContent = title;
    closeSidebar();
  }

  function enterRole(role) {
    state.role = role;
    hideEl($("guestNavList"), role !== "guest");
    hideEl($("adminNavList"), role !== "admin");
    hideEl($("roleGate"), true);
    hideEl($("appShell"), false);

    goToSection("sec-home", "Home");
    renderAll();

    if (role === "admin") {
      pushLog("ADMIN", "Admin masuk ke mode monitoring.");
      syncAll(true);
    } else {
      saveLocal();
    }
  }

  function openGate() {
    closeSidebar();
    hideEl($("appShell"), true);
    hideEl($("roleGate"), false);
    hideEl($("adminLoginForm"), true);
    hideEl($("adminLoginError"), true);
    if ($("adminPasswordInput")) $("adminPasswordInput").value = "";
  }

  function renderAll() {
    const admin = isAdmin();
    const gate = normalizeGateStatus(state.gateStatus);
    const isGateOpen = gate === "TERBUKA";

    if ($("activeRolePill")) {
      $("activeRolePill").textContent = admin ? "ADMIN" : "TAMU";
      $("activeRolePill").className = `pill ${admin ? "pill-admin" : "pill-demo"}`;
    }

    if ($("welcomeHeading")) {
      $("welcomeHeading").textContent = "Welcome • Smart Parking";
    }

    if ($("lastUpdateText")) $("lastUpdateText").textContent = state.lastUpdated || nowTime();

    const total = state.slots.length;
    const occupied = state.slots.filter((s) => s.occupied);
    const available = Math.max(0, total - occupied.length);

    if ($("guestAvailableCount")) $("guestAvailableCount").textContent = String(available);
    if ($("guestAvailableSub")) $("guestAvailableSub").textContent = `dari maks. ${total} slot`;
    if ($("guestGateStatus")) {
      $("guestGateStatus").textContent = gate;
      $("guestGateStatus").className = `stat-value ${isGateOpen ? "text-green" : "text-cyan"}`;
    }
    if ($("guestGateSub")) {
      $("guestGateSub").textContent = isGateOpen
        ? "Palang terbuka • Kendaraan melintas"
        : "Palang tertutup • Menunggu tap kartu";
    }

    if ($("adminAvailableCount")) $("adminAvailableCount").textContent = String(available);
    if ($("adminAvailableSub")) $("adminAvailableSub").textContent = `dari maks. ${total} slot`;
    if ($("adminGateStatus")) {
      $("adminGateStatus").textContent = gate;
      $("adminGateStatus").className = `stat-value ${isGateOpen ? "text-green" : "text-cyan"}`;
    }
    if ($("adminGateSub")) {
      $("adminGateSub").textContent = isGateOpen
        ? "Palang terbuka • Servo aktif"
        : "Palang tertutup";
    }

    const dist = Number(state.hcDistanceCm) || 45;
    const near = dist <= 25;
    if ($("hcDistanceBadge")) $("hcDistanceBadge").textContent = `${dist} cm`;
    if ($("hcDistanceLabel")) {
      $("hcDistanceLabel").textContent = `${dist} cm • ${near ? "Dekat gerbang" : "Tidak dekat"}`;
    }
    if ($("hcDetectionText")) {
      $("hcDetectionText").textContent = near ? "Kendaraan terdeteksi" : "Belum terdeteksi";
      $("hcDetectionText").className = near ? "text-green" : "text-amber";
    }
    if ($("hcDistanceInput") && document.activeElement !== $("hcDistanceInput")) {
      $("hcDistanceInput").value = String(dist);
    }

    if ($("slotsGrid")) {
      $("slotsGrid").innerHTML = state.slots
        .map(
          (slot) => `
          <div class="slot-card ${slot.occupied ? "occupied" : "empty"}">
            <div class="slot-top">
              <span class="slot-code">LOKASI: ${slot.id}</span>
              <span class="pill ${slot.occupied ? "pill-neutral" : "pill-green"}">${slot.id}</span>
            </div>
            <div class="slot-status ${slot.occupied ? "text-amber" : "text-green"}">
              ${slot.occupied ? "TERISI" : "KOSONG"}
            </div>
            <div class="muted">${slot.occupied ? "Slot sedang terisi" : "Slot kosong"}</div>
          </div>
        `
        )
        .join("");
    }

    if ($("irSensorsReadonlyList")) {
      $("irSensorsReadonlyList").innerHTML = state.slots
        .map(
          (slot) => `
          <div class="ir-item">
            <div>
              <strong>${slot.id} • ${slot.irName}</strong>
              <div class="muted">
                ${slot.occupied ? "Terdeteksi kendaraan (TERISI)" : "Tidak ada kendaraan (KOSONG)"}
              </div>
            </div>
            <span class="pill ${slot.occupied ? "pill-neutral" : "pill-green"}">
              ${slot.occupied ? "TERISI" : "KOSONG"}
            </span>
          </div>
        `
        )
        .join("");
    }

    if ($("logCountBadge")) $("logCountBadge").textContent = String(state.logs.length);
    if ($("activityLogList")) {
      $("activityLogList").innerHTML = state.logs
        .map(
          (item) => `
          <li class="log-item">
            <div class="log-meta">
              <span>${item.time}</span>
              <span class="pill pill-neutral">${item.tag}</span>
            </div>
            <div>${item.text}</div>
          </li>
        `
        )
        .join("");
    }
  }

  function handleAdminSubmit(e) {
    if (e) e.preventDefault();
    const input = $("adminPasswordInput");
    const val = input ? input.value.trim() : "";
    if (val === ADMIN_PASSCODE) {
      hideEl($("adminLoginError"), true);
      enterRole("admin");
    } else {
      hideEl($("adminLoginError"), false);
    }
  }

  function handleSaveHcDistance(e) {
    if (e) e.preventDefault();
    if (!isAdmin()) return;
    const input = $("hcDistanceInput");
    if (!input) return;
    const parsed = Number(input.value);
    if (Number.isNaN(parsed)) return;
    const clamped = Math.max(2, Math.min(400, Math.round(parsed)));
    state.hcDistanceCm = clamped;
    pushLog("HC-SR04", `Jarak terukur diperbarui menjadi ${clamped} cm.`);
    syncAll(true);
  }

  function bindAll() {
    if ($("btnToggleTheme")) {
      $("btnToggleTheme").addEventListener("click", () => {
        applyTheme(currentTheme === "dark" ? "light" : "dark");
      });
    }

    if ($("btnEnterGuest")) {
      $("btnEnterGuest").addEventListener("click", () => enterRole("guest"));
    }

    if ($("btnOpenAdminLogin")) {
      $("btnOpenAdminLogin").addEventListener("click", () => {
        const form = $("adminLoginForm");
        const isHidden = !form || form.classList.contains("hidden");
        hideEl(form, !isHidden);
        hideEl($("adminLoginError"), true);
        if (isHidden && $("adminPasswordInput")) $("adminPasswordInput").focus();
      });
    }

    if ($("adminLoginForm")) {
      $("adminLoginForm").addEventListener("submit", handleAdminSubmit);
    }
    if ($("btnSubmitAdmin")) {
      $("btnSubmitAdmin").addEventListener("click", handleAdminSubmit);
    }

    if ($("hcDistanceForm")) {
      $("hcDistanceForm").addEventListener("submit", handleSaveHcDistance);
    }

    if ($("btnSwitchRole")) $("btnSwitchRole").addEventListener("click", openGate);
    if ($("btnOpenSidebar")) $("btnOpenSidebar").addEventListener("click", openSidebar);
    if ($("btnCloseSidebar")) $("btnCloseSidebar").addEventListener("click", closeSidebar);
    if ($("sidebarBackdrop")) $("sidebarBackdrop").addEventListener("click", closeSidebar);

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const customTitle = btn.dataset.title;
        const fallback = btn.textContent.replace(/\d+$/, "").trim();
        goToSection(btn.dataset.section, customTitle || fallback);
      });
    });

    if ($("btnClearLogs")) {
      $("btnClearLogs").addEventListener("click", () => {
        if (!isAdmin()) return;
        state.logs = [{ time: nowTime(), tag: "SISTEM", text: "Log aktivitas dibersihkan." }];
        syncAll(true);
      });
    }

    if ($("btnResetParkir")) {
      $("btnResetParkir").addEventListener("click", () => {
        if (!isAdmin()) return;
        const keepRole = state.role;
        const fresh = defaultState();
        state = {
          ...fresh,
          role: keepRole,
          logs: [
            {
              time: nowTime(),
              tag: "SISTEM",
              text: "Data parkir direset: 3 slot kosong, palang TERTUTUP."
            }
          ]
        };
        syncAll(true);
      });
    }
  }

  function start() {
    loadSavedTheme();
    bindAll();
    initFirebaseAndRealtime();

    setInterval(() => {
      if ($("liveClock")) $("liveClock").textContent = nowTime();
    }, 1000);
    if ($("liveClock")) $("liveClock").textContent = nowTime();

    openGate();
    renderAll();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();