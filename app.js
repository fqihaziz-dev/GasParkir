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
  const STORAGE_KEY = "gasparkir_realtime_state_v3";
  const CHANNEL_NAME = "gasparkir_realtime_channel_v3";

  function nowTime() {
    return new Date().toTimeString().slice(0, 8);
  }

  function createDefaultState() {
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

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const base = createDefaultState();
      return {
        role: parsed.role === "admin" || parsed.role === "guest" ? parsed.role : null,
        gateStatus: parsed.gateStatus === "TERBUKA" ? "TERBUKA" : "NORMAL",
        hcDistanceCm: typeof parsed.hcDistanceCm === "number" ? parsed.hcDistanceCm : 45,
        lastUpdated: parsed.lastUpdated || nowTime(),
        slots:
          Array.isArray(parsed.slots) && parsed.slots.length === 3
            ? parsed.slots.map((s, i) => ({
                id: s.id || base.slots[i].id,
                irName: s.irName || base.slots[i].irName,
                occupied: Boolean(s.occupied),
                rfidHolder: s.rfidHolder || null
              }))
            : base.slots,
        logs: Array.isArray(parsed.logs) && parsed.logs.length ? parsed.logs : base.logs
      };
    } catch {
      return createDefaultState();
    }
  }

  let state = loadState();
  let dbRef = null;
  let broadcastCh = null;

  const $ = (id) => document.getElementById(id);

  function setHidden(el, hidden) {
    if (!el) return;
    el.classList.toggle("hidden", hidden);
    el.style.display = hidden ? "none" : "";
  }

  function pushLog(tag, text) {
    state.logs.unshift({
      time: nowTime(),
      tag,
      text
    });
    if (state.logs.length > 50) {
      state.logs.length = 50;
    }
  }

  function saveLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }

  function pushFirebase(sharedData) {
    if (!dbRef) return;
    try {
      dbRef.set(sharedData).catch((err) => {
        console.warn("Firebase write info:", err && err.message ? err.message : err);
      });
    } catch {}
  }

  function saveAndSync(syncRemote = true) {
    state.lastUpdated = nowTime();
    saveLocal();
    renderAll();

    if (syncRemote) {
      const sharedData = {
        gateStatus: state.gateStatus,
        hcDistanceCm: state.hcDistanceCm,
        lastUpdated: state.lastUpdated,
        slots: state.slots,
        logs: state.logs
      };
      if (broadcastCh) {
        try {
          broadcastCh.postMessage(sharedData);
        } catch {}
      }
      pushFirebase(sharedData);
    }
  }

  function applyRemoteState(incoming) {
    if (!incoming || typeof incoming !== "object") return;
    const base = createDefaultState();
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

  function initChannels() {
    try {
      if ("BroadcastChannel" in window) {
        broadcastCh = new BroadcastChannel(CHANNEL_NAME);
        broadcastCh.onmessage = (ev) => applyRemoteState(ev.data);
      }
    } catch {}

    window.addEventListener("storage", (ev) => {
      if (ev.key === STORAGE_KEY && ev.newValue) {
        try {
          const parsed = JSON.parse(ev.newValue);
          applyRemoteState(parsed);
        } catch {}
      }
    });

    const syncBadge = $("syncSourceBadge");
    const modePill = $("firebaseModePill");
    const statusDesc = $("firebaseStatusDesc");

    if (!window.firebase || !FIREBASE_CONFIG.databaseURL) {
      if (syncBadge) syncBadge.textContent = "Lokal";
      if (modePill) modePill.textContent = "Lokal Real-Time";
      return;
    }

    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(FIREBASE_CONFIG);
      }
      dbRef = firebase.database().ref("gasparkir/gedungUtama");
      if (syncBadge) {
        syncBadge.textContent = "Firebase";
        syncBadge.className = "pill pill-green";
      }
      if (modePill) {
        modePill.textContent = "Firebase Live";
        modePill.className = "pill pill-green";
      }
      if (statusDesc) {
        statusDesc.textContent =
          "Terhubung ke Firebase Realtime Database (gasparkir/gedungUtama).";
      }

      dbRef.on("value", (snap) => {
        const val = snap.val();
        if (val) {
          applyRemoteState(val);
        }
      });
    } catch (err) {
      console.warn("Firebase init info:", err && err.message ? err.message : err);
      if (syncBadge) syncBadge.textContent = "Lokal";
      if (modePill) modePill.textContent = "Fallback Lokal";
    }
  }

  function isAdmin() {
    return state.role === "admin";
  }

  function closeSidebar() {
    const sidebar = $("sidebar");
    const backdrop = $("sidebarBackdrop");
    if (sidebar) sidebar.classList.remove("open");
    setHidden(backdrop, true);
  }

  function openSidebar() {
    const sidebar = $("sidebar");
    const backdrop = $("sidebarBackdrop");
    if (sidebar) sidebar.classList.add("open");
    setHidden(backdrop, false);
  }

  function setSection(sectionId, titleText) {
    const adminOnlySections = ["sec-sensors", "sec-logs", "sec-settings"];
    let target = sectionId || "sec-home";
    let label = titleText || "Ringkasan";

    if (!isAdmin() && adminOnlySections.includes(target)) {
      target = "sec-home";
      label = "Ringkasan";
    }

    document.querySelectorAll(".page-section").forEach((sec) => {
      sec.classList.toggle("active", sec.id === target);
    });

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.section === target);
    });

    if ($("currentSectionTitle")) {
      $("currentSectionTitle").textContent = label;
    }
    closeSidebar();
  }

  function enterRole(role) {
    state.role = role;
    setHidden($("roleGate"), true);
    setHidden($("appShell"), false);

    if (role === "admin") {
      pushLog("ADMIN", "Admin masuk ke mode monitoring & kontrol.");
      saveAndSync(true);
    } else {
      setSection("sec-home", "Ringkasan");
      saveAndSync(false);
    }
  }

  function showRoleGate() {
    closeSidebar();
    setHidden($("appShell"), true);
    setHidden($("roleGate"), false);
    setHidden($("adminLoginForm"), true);
    setHidden($("adminLoginError"), true);
    if ($("adminPasswordInput")) $("adminPasswordInput").value = "";
  }

  function renderAll() {
    const admin = isAdmin();
    const rolePill = $("activeRolePill");
    if (rolePill) {
      rolePill.textContent = admin ? "ADMIN" : "TAMU";
      rolePill.className = `pill ${admin ? "pill-admin" : "pill-demo"}`;
    }

    if ($("lastUpdateText")) {
      $("lastUpdateText").textContent = state.lastUpdated || nowTime();
    }

    if ($("homeHintText")) {
      $("homeHintText").textContent = admin
        ? "Monitoring penuh slot, palang, sensor RFID/HC-SR04/IR, dan log aktivitas"
        : "Pantau ketersediaan slot & status gerbang secara real-time";
    }

    document.querySelectorAll(".admin-nav, .admin-only-btn").forEach((el) => {
      setHidden(el, !admin);
    });

    const totalSlots = state.slots.length;
    const occupiedList = state.slots.filter((s) => s.occupied);
    const availableCount = totalSlots - occupiedList.length;

    const areaBadge = $("areaStatusBadge");
    if (areaBadge) {
      areaBadge.textContent = availableCount > 0 ? "TERSEDIA" : "PENUH";
      areaBadge.className = `status-badge ${availableCount > 0 ? "status-available" : "status-full"}`;
    }

    if ($("statAvailable")) $("statAvailable").textContent = String(availableCount);
    if ($("statAvailableSub")) $("statAvailableSub").textContent = `dari ${totalSlots} slot`;
    if ($("statOccupied")) $("statOccupied").textContent = String(occupiedList.length);
    if ($("statOccupiedList")) {
      $("statOccupiedList").textContent = occupiedList.length
        ? `Posisi terisi: ${occupiedList.map((s) => s.id).join(", ")}`
        : "Posisi terisi: Tidak ada";
    }

    if ($("statGateText")) $("statGateText").textContent = state.gateStatus;
    if ($("statGateSub")) {
      $("statGateSub").textContent =
        state.gateStatus === "TERBUKA" ? "Palang terbuka • Servo aktif" : "RFID & Sensor Aktif";
    }

    const dist = Number(state.hcDistanceCm) || 45;
    const isNear = dist <= 25;
    if ($("hcDistanceSlider")) $("hcDistanceSlider").value = String(dist);
    if ($("hcDistanceBadge")) $("hcDistanceBadge").textContent = `${dist} cm`;
    if ($("hcDistanceLabel")) {
      $("hcDistanceLabel").textContent = `${dist} cm • ${isNear ? "Dekat palang" : "Tidak dekat"}`;
    }
    if ($("hcDetectionText")) {
      $("hcDetectionText").textContent = isNear ? "Kendaraan terdeteksi" : "Belum terdeteksi";
      $("hcDetectionText").className = isNear ? "text-green" : "text-amber";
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
              <div class="muted">
                ${slot.irName} • ${slot.occupied ? "Kendaraan terdeteksi" : "Tidak ada kendaraan"}
              </div>
            </div>
            <button
              type="button"
              class="btn btn-sm ${slot.occupied ? "btn-secondary" : "btn-primary"}"
              data-toggle-slot="${idx}"
            >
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

  function bindEvents() {
    const btnGuest = $("btnEnterGuest");
    const btnOpenAdmin = $("btnOpenAdminLogin");
    const adminForm = $("adminLoginForm");
    const pwInput = $("adminPasswordInput");
    const pwError = $("adminLoginError");

    if (btnGuest) {
      btnGuest.addEventListener("click", () => enterRole("guest"));
    }

    if (btnOpenAdmin) {
      btnOpenAdmin.addEventListener("click", () => {
        const isHidden = !adminForm || adminForm.classList.contains("hidden");
        setHidden(adminForm, !isHidden);
        setHidden(pwError, true);
        if (isHidden && pwInput) pwInput.focus();
      });
    }

    if (adminForm) {
      adminForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const val = pwInput ? pwInput.value.trim() : "";
        if (val === ADMIN_PASSCODE) {
          setHidden(pwError, true);
          enterRole("admin");
        } else {
          setHidden(pwError, false);
        }
      });
    }

    if ($("btnSwitchRole")) $("btnSwitchRole").addEventListener("click", showRoleGate);
    if ($("btnOpenSidebar")) $("btnOpenSidebar").addEventListener("click", openSidebar);
    if ($("btnCloseSidebar")) $("btnCloseSidebar").addEventListener("click", closeSidebar);
    if ($("sidebarBackdrop")) $("sidebarBackdrop").addEventListener("click", closeSidebar);

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const label = btn.textContent.replace(/\d+$/, "").trim();
        setSection(btn.dataset.section, label);
      });
    });

    document.querySelectorAll("[data-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.jump;
        const navBtn = document.querySelector(`.nav-item[data-section="${target}"]`);
        const label = navBtn ? navBtn.textContent.replace(/\d+$/, "").trim() : "GasParkir";
        setSection(target, label);
      });
    });

    if ($("btnScanIn")) {
      $("btnScanIn").addEventListener("click", () => {
        if (!isAdmin()) return;
        const card = $("rfidSelect") ? $("rfidSelect").value : "RFID-001 • Pengguna A";
        const freeSlot = state.slots.find((s) => !s.occupied);
        if (!freeSlot) {
          pushLog("RFID", `Scan masuk ${card} ditolak: semua slot penuh.`);
          saveAndSync(true);
          return;
        }
        freeSlot.occupied = true;
        freeSlot.rfidHolder = card;
        state.gateStatus = "TERBUKA";
        state.hcDistanceCm = 15;
        pushLog("RFID", `${card} scan masuk → palang terbuka, menempati ${freeSlot.id}.`);
        saveAndSync(true);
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
          saveAndSync(true);
          return;
        }
        const slotId = target.id;
        target.occupied = false;
        target.rfidHolder = null;
        state.gateStatus = "TERBUKA";
        pushLog("RFID", `${card} scan keluar → ${slotId} kosong, palang terbuka.`);
        saveAndSync(true);
      });
    }

    if ($("btnManualGate")) {
      $("btnManualGate").addEventListener("click", () => {
        if (!isAdmin()) return;
        state.gateStatus = state.gateStatus === "TERBUKA" ? "NORMAL" : "TERBUKA";
        pushLog("PALANG", `Kendali manual: status gerbang menjadi ${state.gateStatus}.`);
        saveAndSync(true);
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
        const near = state.hcDistanceCm <= 25;
        pushLog(
          "HC-SR04",
          `Jarak gerbang diatur ke ${state.hcDistanceCm} cm (${near ? "dekat" : "tidak dekat"}).`
        );
        saveAndSync(true);
      });
    }

    if ($("irSensorsList")) {
      $("irSensorsList").addEventListener("click", (e) => {
        if (!isAdmin()) return;
        const btn = e.target.closest("[data-toggle-slot]");
        if (!btn) return;
        const idx = Number(btn.dataset.toggleSlot);
        const slot = state.slots[idx];
        if (!slot) return;
        slot.occupied = !slot.occupied;
        slot.rfidHolder = slot.occupied ? "Sensor IR" : null;
        pushLog("IR", `${slot.irName} (${slot.id}) diubah menjadi ${slot.occupied ? "TERISI" : "KOSONG"}.`);
        saveAndSync(true);
      });
    }

    if ($("btnClearLogs")) {
      $("btnClearLogs").addEventListener("click", () => {
        if (!isAdmin()) return;
        state.logs = [{ time: nowTime(), tag: "SISTEM", text: "Log aktivitas dibersihkan." }];
        saveAndSync(true);
      });
    }

    if ($("btnResetParkir")) {
      $("btnResetParkir").addEventListener("click", () => {
        if (!isAdmin()) return;
        const keepRole = state.role;
        const fresh = createDefaultState();
        state = {
          ...fresh,
          role: keepRole,
          logs: [{ time: nowTime(), tag: "SISTEM", text: "Data parkir direset ke kondisi awal." }]
        };
        saveAndSync(true);
      });
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    setInterval(() => {
      if ($("liveClock")) $("liveClock").textContent = nowTime();
    }, 1000);
    if ($("liveClock")) $("liveClock").textContent = nowTime();

    bindEvents();
    initChannels();

    // Selalu tampilkan layar pemilihan role dulu saat buka web agar jelas bisa pilih Tamu / Admin
    showRoleGate();
    renderAll();
  });
})();