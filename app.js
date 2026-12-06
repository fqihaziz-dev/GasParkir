(() => {
  // Konfigurasi Firebase Realtime Database proyek GasParkir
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
  const STORAGE_KEY = "gasparkir_realtime_state_v2";
  const CHANNEL_NAME = "gasparkir_realtime_channel_v2";

  const DEFAULT_STATE = {
    role: null, // "guest" | "admin"
    gateStatus: "NORMAL", // "NORMAL" | "TERBUKA"
    hcDistanceCm: 45,
    lastUpdated: formatTime(new Date()),
    slots: [
      { id: "SLOT 01", irName: "Sensor IR 1", occupied: false, rfidHolder: null },
      { id: "SLOT 02", irName: "Sensor IR 2", occupied: false, rfidHolder: null },
      { id: "SLOT 03", irName: "Sensor IR 3", occupied: false, rfidHolder: null }
    ],
    logs: [
      {
        time: formatTime(new Date()),
        tag: "SISTEM",
        text: "GasParkir IoT real-time aktif. Kondisi awal: 3 slot kosong."
      }
    ]
  };

  let state = loadLocalState();
  let dbRef = null;
  let broadcastCh = null;

  const roleGate = document.getElementById("roleGate");
  const appShell = document.getElementById("appShell");
  const btnEnterGuest = document.getElementById("btnEnterGuest");
  const btnOpenAdminLogin = document.getElementById("btnOpenAdminLogin");
  const adminLoginForm = document.getElementById("adminLoginForm");
  const adminPasswordInput = document.getElementById("adminPasswordInput");
  const adminLoginError = document.getElementById("adminLoginError");

  const sidebar = document.getElementById("sidebar");
  const sidebarBackdrop = document.getElementById("sidebarBackdrop");
  const btnOpenSidebar = document.getElementById("btnOpenSidebar");
  const btnCloseSidebar = document.getElementById("btnCloseSidebar");
  const btnSwitchRole = document.getElementById("btnSwitchRole");

  const currentSectionTitle = document.getElementById("currentSectionTitle");
  const activeRolePill = document.getElementById("activeRolePill");
  const liveClock = document.getElementById("liveClock");
  const lastUpdateText = document.getElementById("lastUpdateText");
  const syncSourceBadge = document.getElementById("syncSourceBadge");
  const homeHintText = document.getElementById("homeHintText");

  const areaStatusBadge = document.getElementById("areaStatusBadge");
  const statAvailable = document.getElementById("statAvailable");
  const statAvailableSub = document.getElementById("statAvailableSub");
  const statOccupied = document.getElementById("statOccupied");
  const statOccupiedList = document.getElementById("statOccupiedList");
  const statGateText = document.getElementById("statGateText");
  const statGateSub = document.getElementById("statGateSub");

  const slotsGrid = document.getElementById("slotsGrid");
  const irSensorsList = document.getElementById("irSensorsList");
  const rfidSelect = document.getElementById("rfidSelect");
  const btnScanIn = document.getElementById("btnScanIn");
  const btnScanOut = document.getElementById("btnScanOut");
  const btnManualGate = document.getElementById("btnManualGate");

  const hcDistanceBadge = document.getElementById("hcDistanceBadge");
  const hcDistanceLabel = document.getElementById("hcDistanceLabel");
  const hcDistanceSlider = document.getElementById("hcDistanceSlider");
  const hcDetectionText = document.getElementById("hcDetectionText");

  const activityLogList = document.getElementById("activityLogList");
  const logCountBadge = document.getElementById("logCountBadge");
  const btnClearLogs = document.getElementById("btnClearLogs");
  const btnResetParkir = document.getElementById("btnResetParkir");

  const firebaseModePill = document.getElementById("firebaseModePill");
  const firebaseStatusDesc = document.getElementById("firebaseStatusDesc");

  function formatTime(date) {
    return date.toTimeString().slice(0, 8);
  }

  function cloneDefault() {
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  function loadLocalState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return cloneDefault();
      const parsed = JSON.parse(raw);
      return {
        ...cloneDefault(),
        ...parsed,
        slots: Array.isArray(parsed.slots) && parsed.slots.length === 3
          ? parsed.slots
          : cloneDefault().slots,
        logs: Array.isArray(parsed.logs) ? parsed.logs : cloneDefault().logs
      };
    } catch {
      return cloneDefault();
    }
  }

  function applyIncomingSharedState(incoming) {
    if (!incoming) return;
    const currentRole = state.role;
    state = {
      ...state,
      ...incoming,
      role: currentRole,
      slots: Array.isArray(incoming.slots) && incoming.slots.length === 3
        ? incoming.slots
        : state.slots,
      logs: Array.isArray(incoming.logs) ? incoming.logs : state.logs
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    renderAll();
  }

  function saveAndSync(pushShared = true) {
    state.lastUpdated = formatTime(new Date());
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

    if (pushShared) {
      const { role, ...sharedData } = state;
      if (broadcastCh) {
        broadcastCh.postMessage(sharedData);
      }
      if (dbRef) {
        dbRef.set(sharedData).catch(() => {});
      }
    }
    renderAll();
  }

  function pushLog(tag, text) {
    state.logs.unshift({
      time: formatTime(new Date()),
      tag,
      text
    });
    if (state.logs.length > 50) {
      state.logs = state.logs.slice(0, 50);
    }
  }

  function initRealtimeChannels() {
    if ("BroadcastChannel" in window) {
      broadcastCh = new BroadcastChannel(CHANNEL_NAME);
      broadcastCh.onmessage = (event) => {
        applyIncomingSharedState(event.data);
      };
    }

    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          const { role, ...sharedData } = parsed;
          applyIncomingSharedState(sharedData);
        } catch {}
      }
    });

    if (!FIREBASE_CONFIG.databaseURL || !window.firebase) {
      syncSourceBadge.textContent = "Sync Lokal";
      firebaseModePill.textContent = "Lokal Real-Time";
      return;
    }

    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(FIREBASE_CONFIG);
      }
      dbRef = firebase.database().ref("gasparkir/gedungUtama");
      syncSourceBadge.textContent = "Firebase";
      syncSourceBadge.className = "pill pill-green";
      firebaseModePill.textContent = "Firebase Live";
      firebaseModePill.className = "pill pill-green";
      firebaseStatusDesc.textContent = "Terhubung langsung ke Firebase Realtime Database (gasparkir/gedungUtama).";

      dbRef.on("value", (snap) => {
        const remote = snap.val();
        if (remote) {
          applyIncomingSharedState(remote);
        }
      });
    } catch {
      syncSourceBadge.textContent = "Sync Lokal";
      firebaseModePill.textContent = "Fallback Lokal";
    }
  }

  function isAdmin() {
    return state.role === "admin";
  }

  function enterApp(newRole) {
    state.role = newRole;
    roleGate.classList.add("hidden");
    appShell.classList.remove("hidden");

    const activeSec = document.querySelector(".page-section.active");
    if (!isAdmin() && activeSec && ["sec-sensors", "sec-logs", "sec-settings"].includes(activeSec.id)) {
      setSection("sec-home", "Ringkasan");
    }

    if (isAdmin()) {
      pushLog("ADMIN", "Admin masuk ke mode monitoring & kontrol.");
      saveAndSync(true);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      renderAll();
    }
  }

  function setSection(sectionId, labelText) {
    if (!isAdmin() && ["sec-sensors", "sec-logs", "sec-settings"].includes(sectionId)) {
      sectionId = "sec-home";
      labelText = "Ringkasan";
    }
    document.querySelectorAll(".page-section").forEach((sec) => {
      sec.classList.toggle("active", sec.id === sectionId);
    });
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.section === sectionId);
    });
    if (labelText) {
      currentSectionTitle.textContent = labelText;
    }
    closeSidebar();
  }

  function openSidebar() {
    sidebar.classList.add("open");
    sidebarBackdrop.classList.remove("hidden");
  }

  function closeSidebar() {
    sidebar.classList.remove("open");
    sidebarBackdrop.classList.add("hidden");
  }

  function renderAll() {
    const admin = isAdmin();

    activeRolePill.textContent = admin ? "ADMIN" : "TAMU";
    activeRolePill.className = `pill ${admin ? "pill-admin" : "pill-demo"}`;
    lastUpdateText.textContent = state.lastUpdated || formatTime(new Date());

    homeHintText.textContent = admin
      ? "Monitoring penuh status slot, gerbang, sensor, dan log aktivitas"
      : "Pantau ketersediaan slot & status gerbang secara real-time";

    document.querySelectorAll(".admin-nav, .admin-only-btn").forEach((el) => {
      el.classList.toggle("hidden", !admin);
    });

    const totalSlots = state.slots.length;
    const occupiedSlots = state.slots.filter((s) => s.occupied);
    const availableCount = totalSlots - occupiedSlots.length;

    areaStatusBadge.textContent = availableCount > 0 ? "TERSEDIA" : "PENUH";
    areaStatusBadge.className = `status-badge ${availableCount > 0 ? "status-available" : "status-full"}`;

    statAvailable.textContent = String(availableCount);
    statAvailableSub.textContent = `dari ${totalSlots} slot`;
    statOccupied.textContent = String(occupiedSlots.length);
    statOccupiedList.textContent = occupiedSlots.length
      ? `Posisi terisi: ${occupiedSlots.map((s) => s.id).join(", ")}`
      : "Posisi terisi: Tidak ada";

    statGateText.textContent = state.gateStatus;
    statGateSub.textContent =
      state.gateStatus === "TERBUKA"
        ? "Palang terbuka • Servo aktif"
        : "RFID & Sensor Aktif";

    const dist = Number(state.hcDistanceCm) || 45;
    const isNear = dist <= 25;
    hcDistanceSlider.value = String(dist);
    hcDistanceBadge.textContent = `${dist} cm`;
    hcDistanceLabel.textContent = `${dist} cm • ${isNear ? "Dekat palang" : "Tidak dekat"}`;
    hcDetectionText.textContent = isNear ? "Kendaraan terdeteksi" : "Belum terdeteksi";
    hcDetectionText.className = isNear ? "text-green" : "text-amber";

    slotsGrid.innerHTML = state.slots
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

    irSensorsList.innerHTML = state.slots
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

    logCountBadge.textContent = String(state.logs.length);
    activityLogList.innerHTML = state.logs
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

  btnEnterGuest.addEventListener("click", () => enterApp("guest"));

  btnOpenAdminLogin.addEventListener("click", () => {
    admin