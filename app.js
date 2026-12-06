import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, onValue, set, push, remove } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyBSSPFPCnfKNRzJ1ku4LV1r51rnyJl8BoA",
  authDomain: "gasparkir.firebaseapp.com",
  databaseURL: "https://gasparkir-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "gasparkir",
  storageBucket: "gasparkir.firebasestorage.app",
  messagingSenderId: "169848930136",
  appId: "1:169848930136:web:69e454c1ed7a941f88af2d"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

const MAX_SLOTS = 3;
let currentSlots = { slot_1: false, slot_2: false, slot_3: false };
let isEmergencyOpen = false;
let currentLocationName = "Area Parkir Gedung Utama";

// ==================== 1. REALTIME LISTENER FIREBASE ====================
const parkingRef = ref(db, 'parking');

onValue(parkingRef, (snapshot) => {
  const data = snapshot.val() || {};

  currentSlots = data.slots || { slot_1: false, slot_2: false, slot_3: false };
  isEmergencyOpen = Boolean(data.emergency_open);
  currentLocationName = data.location_name || "Area Parkir Gedung Utama";

  // Hitung kendaraan di dalam & posisi slotnya
  const occupiedPositions = [];
  if (currentSlots.slot_1) occupiedPositions.push("Slot 01");
  if (currentSlots.slot_2) occupiedPositions.push("Slot 02");
  if (currentSlots.slot_3) occupiedPositions.push("Slot 03");

  const occupiedCount = occupiedPositions.length;
  const availableCount = Math.max(0, MAX_SLOTS - occupiedCount);
  const positionsText = occupiedPositions.length > 0 ? occupiedPositions.join(", ") : "Tidak ada";

  // Update nama lokasi
  document.getElementById('nav-location-name').innerText = currentLocationName;
  document.getElementById('demo-location-text').innerText = currentLocationName;
  const locInput = document.getElementById('input-location-name');
  if (locInput && document.activeElement !== locInput) {
    locInput.value = currentLocationName;
  }

  // Update angka & posisi kendaraan
  document.getElementById('available-count').innerText = availableCount;
  document.getElementById('occupied-count').innerText = occupiedCount;
  document.getElementById('occupied-positions-summary').innerText = `Posisi terisi: ${positionsText}`;

  const adminCountEl = document.getElementById('admin-vehicle-count');
  const adminPosEl = document.getElementById('admin-vehicle-positions');
  if (adminCountEl) adminCountEl.innerText = occupiedCount;
  if (adminPosEl) adminPosEl.innerText = positionsText;

  // Update status area lokasi & banner penuh
  const areaBadge = document.getElementById('area-status-badge');
  const banner = document.getElementById('full-warning-banner');
  if (availableCount === 0) {
    banner.classList.remove('hidden');
    areaBadge.innerText = "PENUH (0 SLOT)";
    areaBadge.className = "inline-block px-4 py-1.5 rounded-full text-sm font-bold bg-red-900/70 text-red-200 border border-red-500/50";
  } else if (availableCount === 1) {
    banner.classList.add('hidden');
    areaBadge.innerText = "HAMPIR PENUH (1 SLOT)";
    areaBadge.className = "inline-block px-4 py-1.5 rounded-full text-sm font-bold bg-amber-900/60 text-amber-300 border border-amber-500/40";
  } else {
    banner.classList.add('hidden');
    areaBadge.innerText = `TERSEDIA (${availableCount} SLOT)`;
    areaBadge.className = "inline-block px-4 py-1.5 rounded-full text-sm font-bold bg-emerald-900/60 text-emerald-300 border border-emerald-500/40";
  }

  // Notifikasi khusus "SILAKAN KELUAR" saat ada tap ketika slot penuh
  const tapFullAlert = document.getElementById('tap-full-alert');
  if (tapFullAlert) {
    if (availableCount === 0 && Boolean(data.full_tap_alert)) {
      tapFullAlert.classList.remove('hidden');
    } else {
      tapFullAlert.classList.add('hidden');
    }
  }

  // Update status gerbang
  const gateText = document.getElementById('gate-status-text');
  if (isEmergencyOpen) {
    gateText.innerText = "DARURAT TERBUKA";
    gateText.className = "text-2xl font-extrabold text-red-400 mt-1.5";
  } else if (availableCount === 0) {
    gateText.innerText = "TERKUNCI (PENUH)";
    gateText.className = "text-2xl font-extrabold text-amber-400 mt-1.5";
  } else {
    gateText.innerText = "NORMAL";
    gateText.className = "text-2xl font-extrabold text-sky-400 mt-1.5";
  }

  // Update kartu 3 slot
  updateSlotCard(1, currentSlots.slot_1);
  updateSlotCard(2, currentSlots.slot_2);
  updateSlotCard(3, currentSlots.slot_3);

  updateEmergencyUI(isEmergencyOpen);
  renderLogs(data.logs);
});

function updateSlotCard(slotNum, isOccupied) {
  const card = document.getElementById(`card-slot-${slotNum}`);
  const badge = document.getElementById(`badge-slot-${slotNum}`);
  const status = document.getElementById(`status-slot-${slotNum}`);
  const detail = document.getElementById(`detail-slot-${slotNum}`);

  if (isOccupied) {
    card.className = "border-2 border-red-500/60 bg-red-950/30 rounded-xl p-6 flex flex-col items-center justify-center transition-all";
    badge.innerText = "TERISI";
    badge.className = "text-xs font-bold px-2.5 py-1 rounded-full bg-red-900/70 text-red-300 mb-2";
    status.innerText = "TERISI";
    status.className = "font-bold text-lg text-red-400";
    detail.innerText = `Kendaraan di Slot 0${slotNum}`;
  } else {
    card.className = "border-2 border-emerald-500/50 bg-emerald-950/20 rounded-xl p-6 flex flex-col items-center justify-center transition-all";
    badge.innerText = "TERSEDIA";
    badge.className = "text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-900/70 text-emerald-300 mb-2";
    status.innerText = "KOSONG";
    status.className = "font-bold text-lg text-emerald-400";
    detail.innerText = "Siap ditempati";
  }
}

// ==================== 2. UPDATE LOKASI & KENDALI DARURAT ====================
window.updateLocationName = function() {
  const val = document.getElementById('input-location-name').value.trim();
  if (!val) return;
  set(ref(db, 'parking/location_name'), val);
};

window.toggleEmergency = function() {
  const newState = !isEmergencyOpen;
  set(ref(db, 'parking/emergency_open'), newState);

  push(ref(db, 'parking/logs'), {
    uid: "ADMIN-CONTROL",
    status: newState ? "EMERGENCY GATE OPEN" : "EMERGENCY GATE CLOSED",
    time: new Date().toLocaleString('id-ID')
  });
};

function updateEmergencyUI(state) {
  const statusText = document.getElementById('emergency-status-text');
  const btn = document.getElementById('btn-emergency');

  if (!statusText || !btn) return;
  if (state) {
    statusText.innerText = "DARURAT AKTIF (PALANG TERBUKA)";
    statusText.className = "font-bold text-red-400";
    btn.innerText = "TUTUP & KEMBALIKAN KE NORMAL";
    btn.className = "px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-bold text-white shadow-lg transition whitespace-nowrap";
  } else {
    statusText.innerText = "NORMAL (TERTUTUP)";
    statusText.className = "font-bold text-emerald-400";
    btn.innerText = "BUKA PALANG DARURAT";
    btn.className = "px-6 py-3 rounded-xl bg-red-600 hover:bg-red-500 font-bold text-white shadow-lg transition whitespace-nowrap";
  }
}

// ==================== 3. RENDER TABEL LOG RFID ====================
function renderLogs(logsData) {
  const tbody = document.getElementById('log-table-body');
  if (!tbody) return;

  if (!logsData) {
    tbody.innerHTML = `<tr><td colspan="3" class="px-6 py-4 text-center text-slate-500">Belum ada riwayat aktivitas.</td></tr>`;
    return;
  }

  const entries = Object.values(logsData).reverse();
  tbody.innerHTML = entries.map(item => {
    let badgeColor = "bg-slate-700 text-slate-200";
    if (item.status === "MASUK" || item.status === "IN") badgeColor = "bg-emerald-900/60 text-emerald-300 border border-emerald-500/40";
    if (item.status === "KELUAR" || item.status === "OUT") badgeColor = "bg-amber-900/60 text-amber-300 border border-amber-500/40";
    if (item.status && (item.status.includes("EMERGENCY") || item.status.includes("SILAKAN KELUAR"))) {
      badgeColor = "bg-red-900/60 text-red-300 border border-red-500/40";
    }

    return `
      <tr class="hover:bg-slate-700/30">
        <td class="px-6 py-3 text-slate-300">${item.time || '-'}</td>
        <td class="px-6 py-3 font-mono text-sky-400">${item.uid || '-'}</td>
        <td class="px-6 py-3"><span class="px-2.5 py-1 rounded-full text-xs font-semibold ${badgeColor}">${item.status}</span></td>
      </tr>
    `;
  }).join('');
}

window.clearLogs = function() {
  if (confirm("Hapus semua riwayat log parkir?")) {
    remove(ref(db, 'parking/logs'));
  }
};

// ==================== 4. NAVIGASI DEMO & ADMIN ====================
window.switchTab = function(tab) {
  const viewDemo = document.getElementById('view-demo');
  const viewAdmin = document.getElementById('view-admin');
  const btnDemo = document.getElementById('btn-tab-demo');
  const btnAdmin = document.getElementById('btn-tab-admin');

  if (tab === 'demo') {
    viewDemo.classList.remove('hidden');
    viewAdmin.classList.add('hidden');
    btnDemo.className = "px-4 py-2 rounded-lg bg-sky-600 text-white font-medium text-sm transition";
    btnAdmin.className = "px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 font-medium text-sm transition";
  } else {
    viewDemo.classList.add('hidden');
    viewAdmin.classList.remove('hidden');
    btnAdmin.className = "px-4 py-2 rounded-lg bg-sky-600 text-white font-medium text-sm transition";
    btnDemo.className = "px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 font-medium text-sm transition";
  }
};

window.loginAdmin = function() {
  const user = document.getElementById('admin-user').value;
  const pass = document.getElementById('admin-pass').value;
  const errorMsg = document.getElementById('login-error');

  if (user === "admin" && pass === "admin123") {
    document.getElementById('admin-login-box').classList.add('hidden');
    document.getElementById('admin-dashboard').classList.remove('hidden');
    errorMsg.classList.add('hidden');
  } else {
    errorMsg.classList.remove('hidden');
  }
};

window.logoutAdmin = function() {
  document.getElementById('admin-login-box').classList.remove('hidden');
  document.getElementById('admin-dashboard').classList.add('hidden');
  document.getElementById('admin-user').value = "";
  document.getElementById('admin-pass').value = "";
};

// ==================== 5. SIMULATOR TESTING ====================
window.simulateSlot = function(slotNum) {
  const key = `slot_${slotNum}`;
  const nextVal = !currentSlots[key];
  set(ref(db, `parking/slots/${key}`), nextVal);
};

window.simulateRFID = function(direction) {
  const dummyUID = "E4:9A:21:0B";
  push(ref(db, 'parking/logs'), {
    uid: dummyUID,
    status: direction === 'IN' ? "MASUK" : "KELUAR",
    time: new Date().toLocaleString('id-ID')
  });
};

window.simulateFullTap = function() {
  set(ref(db, 'parking/full_tap_alert'), true);
  push(ref(db, 'parking/logs'), {
    uid: "A7:3C:19:F2",
    status: "SILAKAN KELUAR (PENUH)",
    time: new Date().toLocaleString('id-ID')
  });
};

window.resetFullTapAlert = function() {
  set(ref(db, 'parking/full_tap_alert'), false);
};
```[cite: 4, 5, 10]