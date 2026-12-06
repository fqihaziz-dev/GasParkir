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
  const STORAGE_KEY = "gasparkir_realtime_v4";
  const CHANNEL_NAME = "gasparkir_realtime_channel_v4";

  function nowTime() {
    return new Date().toTimeString().slice(0, 8);
  }

  function defaultState() {
    return {
      role: null,
      gateStatus: "NORMAL",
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
          text: "GasParkir IoT real-time siap. Kondisi awal: 3 slot kosong."
        }
      ]
    };
  }

  let state = defaultState();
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

  function pushLog(tag, text) {
    state.logs.unshift({ time: nowTime(), tag, text });
    if (state.logs.length > 50) state.logs.length = 50;
  }

  function saveLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      const base = defaultState();
      state.gateStatus = p.gateStatus === "TERBUKA" ? "TERBUKA" : "NORMAL";
      state.hcDistanceCm = typeof p.hcDistanceCm === "number" ? p.hcDistanceCm : 45;
      state.lastUpdated = p.lastUpdated || nowTime();
      if (Array.isArray(p.slots) && p.slots.length === 3) {
        state.slots = p.slots.map((s, i) => ({
          id: (s && s.id) || base.slots[i].id,
          irName: (s && s.irName) || base.slots[i].irName,
          occupied: Boolean(s && s.occupied),
          rfidHolder: (s && s.rfidHolder) || null
        }));
      }
      if (Array.isArray(p.logs) && p.logs.length) {
        state.logs = p.logs.slice(0, 50);
      }
    } catch (_) {}
  }

  function applyRemote(incoming) {
    if (!incoming || typeof incoming !== "object") return;
    const base = defaultState();
    state.gateStatus = incoming.gateStatus === "TERBUKA" ? "TERBUKA" : "NORMAL";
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

  function closeSidebar() {
    if ($("sidebar")) $("sidebar").classList.remove("open");
    hideEl($("sidebarBackdrop"), true);
  }

  function openSidebar() {
    if ($("sidebar")) $("sidebar").classList.add("open");
    hideEl($("sidebarBackdrop"), false);
  }

  function goToSection(sectionId, label) {
    const adminOnly = ["sec-sensors", "sec-logs", "sec-settings"];
    let target = sectionId || "sec-home";
    let title = label || "Home";

    if (!isAdmin() && adminOnly.includes(target)) {
      target = "sec-home";
      title = "Home";
    }

    document.querySelectorAll(".page-section").forEach((sec) => {
      const active = sec.id === target;
      sec.classList.toggle("active", active);
      sec.style.display = active ? "flex" : "none";
    });

    document.querySelectorAll(".nav-item, .menu-chip").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.section === target);
    });

    if ($("currentSectionTitle")) $("currentSectionTitle").textContent = title;
    closeSidebar();
  }

  function enterRole(role) {
    state.role = role;
    hideEl($("roleGate"), true);
    hideEl($("appShell"), false);

    if (role === "admin") {
      pushLog("ADMIN", "Admin masuk ke mode monitoring & kontrol.");
      goToSection("sec-home", "Home");
      syncAll(true);
    } else {
      goToSection("sec-home", "Home");
      saveLocal();
      renderAll();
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

    if ($("activeRolePill")) {
      $("activeRolePill").textContent = admin ? "ADMIN" : "TAMU";
      $("activeRolePill").className = `pill ${admin ? "pill-admin" : "pill-demo"}`;
    }

    if ($("lastUpdateText")) $("lastUpdateText").textContent = state.lastUpdated || nowTime();
    if ($("homeHintText")) {
      $("homeHintText").textContent = admin
        ? "Pilih fitur untuk monitoring slot, palang, RFID, HC-SR04, IR, log & pengaturan"
        : "Pilih fitur untuk melihat Home atau Denah & Slot secara real-time";
    }

    document.querySelectorAll(".admin-nav, .admin-only-btn").forEach((el) => {
      hideEl(el, !admin);
    });

    const total = state.slots.length;
    const occupied = state.slots.filter((s) => s.occupied);
    const available = total - occupied.length;

    if ($("areaStatusBadge")) {
      $("areaStatusBadge").textContent = available > 0 ? "TERSEDIA" : "PENUH";
      $("areaStatusBadge").className = `status-badge ${available > 0 ? "status-available" : "status-full"}`;
    }

    if ($("statAvailable")) $("statAvailable").textContent = String(available);
    if ($("statAvailableSub")) $("statAvailableSub").textContent = `dari ${total} slot`;
    if ($("statOccupied")) $("statOccupied").textContent = String(occupied.length);
    if ($("statOccupiedList")) {
      $("statOccupiedList").textContent = occupied.length
        ? `Posisi terisi: ${occupied.map((s) => s.id).join(", ")}`
        : "Posisi terisi: Tidak ada";
    }

    if ($("statGateText")) $("statGateText").textContent = state.gateStatus;
    if ($("statGateSub")) {
      $("statGateSub").textContent =
        state.gateStatus === "TERBUKA" ? "Palang terbuka • Servo aktif" : "RFID & Sensor Aktif";
    }

    const dist = Number(state.hcDistanceCm) || 45;
    const near = dist <= 25;
    if ($("hcDistanceSlider")) $("hcDistanceSlider").value = String(dist);
    if ($("hcDistanceBadge")) $("hcDistanceBadge").textContent = `${dist} cm`;
    if ($("hcDistanceLabel")) $("hcDistanceLabel").textContent = `${dist} cm • ${near ? "Dekat palang" : "Tidak dekat"}`;
    if ($("hcDetectionText")) {
      $("hcDetectionText").textContent = near ? "Kendaraan terdeteksi" : "Belum terdeteksi";
      $("hcDetectionText").className = near ? "text-green" : "text-amber";
    }

    if ($("slotsGrid")) {
      $("slotsGrid").innerHTML = state.slots
        .map(
          (slot) => `
          <div class="slot-card ${slot.occupied ? "occupied" : "empty"}">
            <div class="slot-top">
              <span class="slot-code">POSISI: ${slot.id}</span>
              <span class="pill ${slot.occupied ? "pill-neutral" : "pill-green"}">${slot.id}</span>
            </div>
            <div class="slot-status ${slot.occupied ? "text-amber" : "text-green"}">
              ${slot.occupied ? "TERISI" : "KOSONG"}
            </div>
            <div class="muted">
              ${
                admin && slot.occupied && slot.rfidHolder
                  ? `Terisi (${slot.rfidHolder})`
                  : slot.occupied
                    ? "Slot sedang digunakan"
                    : "Siap ditempati"
              }
            </div>
          </div>
        `
        )
        .join("");
    }

    if ($("irSensorsList")) {
      $("irSensorsList").innerHTML = state.slots
        .map(
          (slot, idx) => `
          <div class="ir-item">
            <div>
              <strong>${slot.id}</strong>
              <div class="muted">${slot.irName} • ${slot.occupied ? "Kendaraan terdeteksi" : "Tidak ada kendaraan"}</div>
            </div>
            <button type="button" class="btn btn-sm ${slot.occupied ? "btn-secondary" : "btn-primary"}" data-toggle-slot="${idx}">
              ${slot.occupied ? "Set Kosong" : "Set Terisi"}
            </button>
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

  function bindAll() {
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

    if ($("btnSwitchRole")) $("btnSwitchRole").addEventListener("click", openGate);
    if ($("btnOpenSidebar")) $("btnOpenSidebar").addEventListener("click", openSidebar);
    if ($("btnCloseSidebar")) $("btnCloseSidebar").addEventListener("click", closeSidebar);
    if ($("sidebarBackdrop")) $("sidebarBackdrop").addEventListener("click", closeSidebar);

    document.querySelectorAll(".nav-item, .menu-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const label = btn.textContent.replace(/\d+$/, "").trim();
        goToSection(btn.dataset.section, label);
      });
    });

    document.querySelectorAll("[data-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.jump;
        const chip = document.querySelector(`.menu-chip[data-section="${target}"]`);
        goToSection(target, chip ? chip.textContent.trim() : "Home");
      });
    });

    if ($("btnScanIn")) {
      $("btnScanIn").addEventListener("click", () => {
        if (!isAdmin()) return;
        const card = $("rfidSelect") ? $("rfidSelect").value : "RFID-001 • Pengguna A";
        const free = state.slots.find((s) => !s.occupied);
        if (!free) {
          pushLog("RFID", `Scan masuk ${card} ditolak: semua slot penuh.`);
          syncAll(true);
          return;
        }
        free.occupied = true;
        free.rfidHolder = card;
        state.gateStatus = "TERBUKA";
        state.hcDistanceCm = 15;
        pushLog("RFID", `${card} scan masuk → palang terbuka, menempati ${free.id}.`);
        syncAll(true);
      });
    }

    if ($("btnScanOut")) {
      $("btnScanOut").addEventListener("click", () => {
        if (!isAdmin()) return;
        const card = $("rfidSelect") ? $("rfidSelect").value : "RFID-001 • Pengguna A";
        const target =
          state.slots.find((s) => s.occupied && s.rfidHolder === card) ||
          state.slots.find((s) => s.occupied);
        if (!target) {
          pushLog("RFID", `Scan keluar ${card}: tidak ada kendaraan di slot.`);
          syncAll(true);
          return;
        }
        const idSlot = target.id;
        target.occupied = false;
        target.rfidHolder = null;
        state.gateStatus = "TERBUKA";
        pushLog("RFID", `${card} scan keluar → ${idSlot} kosong, palang terbuka.`);
        syncAll(true);
      });
    }

    if ($("btnManualGate")) {
      $("btnManualGate").addEventListener("click", () => {
        if (!isAdmin()) return;
        state.gateStatus = state.gateStatus === "TERBUKA" ? "NORMAL" : "TERBUKA";
        pushLog("PALANG", `Kendali manual: gerbang ${state.gateStatus}.`);
        syncAll(true);
      });
    }

    if ($("hcDistanceSlider")) {
      $("hcDistanceSlider").addEventListener("input", (e) => {
        if (!isAdmin()) return;
        state.hcDistanceCm = Number(e.target.value);
        renderAll();
      });
      $("hcDistanceSlider").addEventListener("change", (e) => {
        if (!isAdmin()) return;
        state.hcDistanceCm = Number(e.target.value);
        pushLog("HC-SR04", `Jarak gerbang ${state.hcDistanceCm} cm.`);
        syncAll(true);
      });
    }

    if ($("irSensorsList")) {
      $("irSensorsList").addEventListener("click", (e) => {
        if (!isAdmin()) return;
        const btn = e.target.closest("[data-toggle-slot]");
        if (!btn) return;
        const slot = state.slots[Number(btn.dataset.toggleSlot)];
        if (!slot) return;
        slot.occupied = !slot.occupied;
        slot.rfidHolder = slot.occupied ? "Sensor IR" : null;
        pushLog("IR", `${slot.irName} (${slot.id}) → ${slot.occupied ? "TERISI" : "KOSONG"}.`);
        syncAll(true);
      });
    }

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
          logs: [{ time: nowTime(), tag: "SISTEM", text: "Data parkir direset ke kondisi awal." }]
        };
        syncAll(true);
      });
    }
  }

  function start() {
    loadLocal();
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