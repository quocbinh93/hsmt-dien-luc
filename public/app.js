let currentTab = 'active';
let currentCategory = 'all';
let searchQuery = '';
let isStaticMode = false;

const PROGRESS_STAGES = [
  { stage: 1, label: 'Đang mở thầu', short: 'Mở thầu' },
  { stage: 2, label: 'Đã đóng thầu / Chờ mở thầu', short: 'Đóng thầu' },
  { stage: 3, label: 'Đang đánh giá E-HSDT', short: 'Đánh giá' },
  { stage: 4, label: 'Đã có kết quả LCNT', short: 'Có KQLCNT' },
  { stage: 5, label: 'Đã ký hợp đồng', short: 'Ký HĐ' }
];
let stagesList = PROGRESS_STAGES;

const tenderListEl = document.getElementById('tenderList');
const syncStatusEl = document.getElementById('syncStatus');
const toastEl = document.getElementById('toast');

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  setTimeout(() => toastEl.classList.add('hidden'), 3500);
}

function formatMoney(vnd) {
  if (!vnd) return 'Chưa công bố';
  return new Intl.NumberFormat('vi-VN').format(vnd) + ' VNĐ';
}

function formatDate(iso) {
  return new Date(iso).toLocaleString('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

// --- Static / Cloudflare Pages fallback helpers ---
function getLocalState() {
  try {
    return JSON.parse(localStorage.getItem('hsmt_user_state') || '{}');
  } catch {
    return {};
  }
}

function saveLocalState(state) {
  localStorage.setItem('hsmt_user_state', JSON.stringify(state));
}

function getLocalCustomTenders() {
  try {
    return JSON.parse(localStorage.getItem('hsmt_custom_tenders') || '[]');
  } catch {
    return [];
  }
}

function computeTimeInfo(bidCloseDate) {
  const diffMs = new Date(bidCloseDate).getTime() - Date.now();
  if (diffMs <= 0) {
    const passedMs = Math.abs(diffMs);
    const d = Math.floor(passedMs / 86400000);
    const h = Math.floor((passedMs % 86400000) / 3600000);
    return {
      isClosed: true,
      remainingMs: 0,
      urgency: 'closed',
      remainingText: d > 0 ? `Đã đóng thầu (${d} ngày trước)` : `Đã đóng thầu (${h} giờ trước)`
    };
  }
  const d = Math.floor(diffMs / 86400000);
  const h = Math.floor((diffMs % 86400000) / 3600000);
  const m = Math.floor((diffMs % 3600000) / 60000);
  const urgency = d === 0 ? 'critical' : (d <= 3 ? 'warning' : 'normal');
  const remainingText = d > 0 ? `Còn ${d} ngày ${h} giờ` : (h > 0 ? `Còn ${h} giờ ${m} phút` : `Còn ${m} phút`);
  return { isClosed: false, remainingMs: diffMs, urgency, remainingText };
}

async function loadStaticData() {
  const res = await fetch('./data/tenders.json');
  const baseList = await res.json();
  const customList = getLocalCustomTenders();
  const userState = getLocalState();

  const all = [...customList, ...baseList].map(t => {
    const ov = userState[t.id] || {};
    const timeInfo = computeTimeInfo(t.bidCloseDate);
    let progressStage = ov.progressStage ?? t.progressStage ?? 1;
    if (timeInfo.isClosed && progressStage === 1) progressStage = 2;
    const stageObj = PROGRESS_STAGES.find(s => s.stage === progressStage) || PROGRESS_STAGES[0];
    return {
      ...t,
      ...timeInfo,
      interested: ov.interested ?? Boolean(t.interested),
      progressStage,
      progressLabel: stageObj.label,
      progressNote: ov.progressNote ?? t.progressNote ?? '',
      hsmtDownloaded: ov.hsmtDownloaded ?? Boolean(t.hsmtDownloaded),
      hsmtFiles: ov.hsmtFiles ?? t.hsmtFiles ?? []
    };
  });

  const stats = {
    totalOpen: all.filter(t => !t.isClosed).length,
    closingSoon: all.filter(t => !t.isClosed && (t.urgency === 'critical' || t.urgency === 'warning')).length,
    interestedTotal: all.filter(t => t.interested).length,
    interestedClosed: all.filter(t => t.interested && t.isClosed).length,
    hiddenClosed: all.filter(t => t.isClosed && !t.interested).length,
    downloadedHsmt: all.filter(t => t.hsmtDownloaded).length
  };

  let filtered = all;
  if (currentTab === 'active') filtered = filtered.filter(t => !t.isClosed || t.interested);
  else if (currentTab === 'open-only') filtered = filtered.filter(t => !t.isClosed);
  else if (currentTab === 'interested') filtered = filtered.filter(t => t.interested);
  else if (currentTab === 'hidden-closed') filtered = filtered.filter(t => t.isClosed && !t.interested);

  if (currentCategory && currentCategory !== 'all') {
    filtered = filtered.filter(t => t.category === currentCategory);
  }
  if (searchQuery && searchQuery.trim()) {
    const term = searchQuery.trim().toLowerCase();
    filtered = filtered.filter(t =>
      t.bidName.toLowerCase().includes(term) ||
      t.notifyNo.toLowerCase().includes(term) ||
      t.investor.toLowerCase().includes(term) ||
      t.location.toLowerCase().includes(term)
    );
  }
  filtered.sort((a, b) => {
    if (a.isClosed !== b.isClosed) return a.isClosed ? 1 : -1;
    if (!a.isClosed) return a.remainingMs - b.remainingMs;
    return new Date(b.bidCloseDate) - new Date(a.bidCloseDate);
  });

  return {
    tenders: filtered,
    stats,
    stages: PROGRESS_STAGES,
    syncLog: { lastCheckAt: new Date().toISOString() }
  };
}

let cachedTenders = [];

async function fetchTenders() {
  let data;
  try {
    if (isStaticMode) throw new Error('static');
    const params = new URLSearchParams({
      tab: currentTab,
      category: currentCategory,
      q: searchQuery
    });
    const res = await fetch(`/api/tenders?${params.toString()}`);
    if (!res.ok) throw new Error('no-api');
    data = await res.json();
  } catch {
    isStaticMode = true;
    data = await loadStaticData();
  }

  stagesList = data.stages || PROGRESS_STAGES;
  cachedTenders = data.tenders || [];

  document.getElementById('statOpen').textContent = data.stats.totalOpen;
  document.getElementById('statSoon').textContent = data.stats.closingSoon;
  document.getElementById('statInterested').textContent = data.stats.interestedTotal;
  document.getElementById('statInterestedHint').textContent =
    data.stats.interestedClosed > 0
      ? `Gồm ${data.stats.interestedClosed} gói đã đóng vẫn theo dõi`
      : 'Vẫn hiện tiến độ dù đã đóng';
  document.getElementById('statDownloaded').textContent = data.stats.downloadedHsmt;
  document.getElementById('hiddenCountBadge').textContent = data.stats.hiddenClosed;

  if (data.syncLog && data.syncLog.lastCheckAt) {
    syncStatusEl.textContent = `Kiểm tra lúc: ${formatDate(data.syncLog.lastCheckAt)}`;
  }

  renderTenders(cachedTenders);
}

function renderTenders(tenders) {
  if (!tenders.length) {
    tenderListEl.innerHTML = `<div class="empty-state">Không có gói thầu nào phù hợp với bộ lọc hiện tại.</div>`;
    return;
  }

  tenderListEl.innerHTML = tenders.map(t => {
    const safeFolder = t.notifyNo.replace(/[^a-zA-Z0-9_-]/g, '_');
    const hsmtSection = (!isStaticMode && t.hsmtDownloaded && t.hsmtFiles.length)
      ? `
        <div class="hsmt-box">
          <div><strong>📁 Hồ sơ mời thầu đã tải về máy:</strong></div>
          <div class="hsmt-files">
            ${t.hsmtFiles.map(f => `
              <a class="hsmt-file-link" href="/api/downloads/${encodeURIComponent(safeFolder)}/${encodeURIComponent(f)}" download>
                ⬇ ${f}
              </a>
            `).join('')}
          </div>
        </div>
      `
      : '';

    const progressSection = t.interested
      ? `
        <div class="progress-panel">
          <div class="progress-header">
            <strong>📊 Tiến độ hiện tại: ${t.progressLabel}</strong>
            <span>(Bấm vào từng bước để cập nhật tiến độ)</span>
          </div>
          <div class="stepper">
            ${stagesList.map(s => {
              const cls = s.stage < t.progressStage ? 'done' : (s.stage === t.progressStage ? 'current' : '');
              return `<div class="step ${cls}" onclick="updateProgress('${t.id}', ${s.stage})">${s.stage}. ${s.short}</div>`;
            }).join('')}
          </div>
          <div class="progress-note-row">
            <input type="text" id="note-${t.id}" value="${(t.progressNote || '').replace(/"/g, '&quot;')}" placeholder="Ghi chú tiến độ (VD: đã báo giá, chờ kết quả mở thầu...)" />
            <button class="btn btn-outline" onclick="saveNote('${t.id}')">Lưu ghi chú</button>
          </div>
        </div>
      `
      : '';

    return `
      <article class="tender-card ${t.interested ? 'is-interested' : ''} ${t.isClosed ? 'is-closed' : ''}">
        <div class="card-top">
          <div class="badges">
            <span class="code-badge">${t.notifyNo}</span>
            <span class="cat-badge">${t.categoryLabel}</span>
            ${t.isClosed && t.interested ? '<span class="watched-closed-badge">★ Đã đóng — Giữ lại theo dõi tiến độ</span>' : ''}
          </div>
          <span class="countdown-badge ${t.urgency}">${t.remainingText}</span>
        </div>

        <h3 class="tender-title">${t.bidName}</h3>

        <div class="meta-grid">
          <div>Chủ đầu tư: <strong>${t.investor}</strong></div>
          <div>Địa điểm: <strong>${t.location}</strong></div>
          <div>Giá dự toán: <strong>${formatMoney(t.estimatedPrice)}</strong></div>
          <div>Đóng thầu: <strong>${formatDate(t.bidCloseDate)}</strong></div>
        </div>

        <div class="card-actions">
          <button class="btn btn-interest ${t.interested ? 'active' : ''}" onclick="toggleInterest('${t.id}')">
            ${t.interested ? '★ Đang quan tâm' : '☆ Quan tâm'}
          </button>
          <button class="btn btn-download" onclick="downloadHsmt('${t.id}')">
            ${t.hsmtDownloaded ? '✅ Tải lại HSMT' : '⬇ Tải HSMT về máy'}
          </button>
          <a class="btn btn-outline" href="${t.portalUrl}" target="_blank" rel="noopener">
            🔗 Mở đúng E-HSMT trên Muasamcong
          </a>
        </div>

        ${hsmtSection}
        ${progressSection}
      </article>
    `;
  }).join('');
}

window.toggleInterest = async (id) => {
  if (isStaticMode) {
    const state = getLocalState();
    const t = cachedTenders.find(x => x.id === id);
    const nextVal = !(state[id]?.interested ?? t?.interested ?? false);
    state[id] = { ...(state[id] || {}), interested: nextVal };
    saveLocalState(state);
    showToast(nextVal
      ? '★ Đã thêm vào Quan tâm — sẽ luôn hiển thị tiến độ kể cả khi đóng thầu!'
      : 'Đã bỏ Quan tâm gói thầu.');
    fetchTenders();
    return;
  }
  const res = await fetch(`/api/tenders/${id}/interest`, { method: 'POST' });
  const updated = await res.json();
  showToast(updated.interested
    ? '★ Đã thêm vào Quan tâm — sẽ luôn hiển thị tiến độ kể cả khi đóng thầu!'
    : 'Đã bỏ Quan tâm gói thầu.');
  fetchTenders();
};

window.downloadHsmt = async (id) => {
  if (isStaticMode) {
    const t = cachedTenders.find(x => x.id === id);
    if (!t) return;
    const content = [
      'HỒ SƠ MỜI THẦU (E-HSMT) - TÓM TẮT THÔNG TIN GÓI THẦU',
      `Mã TBMT      : ${t.notifyNo}`,
      `Tên gói thầu : ${t.bidName}`,
      `Chủ đầu tư   : ${t.investor}`,
      `Địa điểm     : ${t.location}`,
      `Đóng thầu    : ${formatDate(t.bidCloseDate)}`,
      `Link E-HSMT  : ${t.portalUrl}`
    ].join('\r\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `E-HSMT_${t.notifyNo}.txt`;
    a.click();
    const state = getLocalState();
    state[id] = { ...(state[id] || {}), hsmtDownloaded: true };
    saveLocalState(state);
    showToast(`📁 Đã tải E-HSMT_${t.notifyNo}.txt về máy!`);
    fetchTenders();
    return;
  }
  const res = await fetch(`/api/tenders/${id}/download-hsmt`, { method: 'POST' });
  const updated = await res.json();
  showToast(`📁 Đã tải bộ HSMT gói ${updated.notifyNo} về thư mục downloads/!`);
  fetchTenders();
};

window.updateProgress = async (id, stage) => {
  if (isStaticMode) {
    const state = getLocalState();
    state[id] = { ...(state[id] || {}), progressStage: stage };
    saveLocalState(state);
    showToast('Đã cập nhật giai đoạn tiến độ gói thầu!');
    fetchTenders();
    return;
  }
  await fetch(`/api/tenders/${id}/progress`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ progressStage: stage })
  });
  showToast('Đã cập nhật giai đoạn tiến độ gói thầu!');
  fetchTenders();
};

window.saveNote = async (id) => {
  const input = document.getElementById(`note-${id}`);
  if (isStaticMode) {
    const state = getLocalState();
    state[id] = { ...(state[id] || {}), progressNote: input.value };
    saveLocalState(state);
    showToast('Đã lưu ghi chú tiến độ!');
    return;
  }
  await fetch(`/api/tenders/${id}/progress`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ progressNote: input.value })
  });
  showToast('Đã lưu ghi chú tiến độ!');
};

document.getElementById('viewTabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab');
  if (!btn) return;
  document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentTab = btn.dataset.tab;
  fetchTenders();
});

document.getElementById('categoryPills').addEventListener('click', (e) => {
  const btn = e.target.closest('.pill');
  if (!btn) return;
  document.querySelectorAll('.pill').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentCategory = btn.dataset.cat;
  fetchTenders();
});

document.getElementById('searchInput').addEventListener('input', (e) => {
  searchQuery = e.target.value;
  fetchTenders();
});

document.getElementById('btnCheckNow').addEventListener('click', async () => {
  if (isStaticMode) {
    fetchTenders();
    showToast('✅ Đã kiểm tra lại thời gian đóng thầu hiện tại!');
    return;
  }
  const res = await fetch('/api/check-now', { method: 'POST' });
  const log = await res.json();
  showToast(log.message);
  fetchTenders();
});

document.getElementById('btnSyncReal').addEventListener('click', async () => {
  if (isStaticMode) {
    showToast('ℹ️ Quét Playwright chạy trên máy cục bộ (npm start) rồi đồng bộ lên GitHub/Cloudflare.');
    return;
  }
  const btn = document.getElementById('btnSyncReal');
  btn.disabled = true;
  btn.textContent = '⏳ Đang chạy Playwright...';
  try {
    const res = await fetch('/api/sync-real', { method: 'POST' });
    const data = await res.json();
    showToast(data.message || 'Hoàn tất quét Playwright');
    fetchTenders();
  } catch (e) {
    showToast('Lỗi khi gọi Playwright: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '🌐 Quét thật (Playwright)';
  }
});

const addModal = document.getElementById('addModal');
document.getElementById('btnOpenAddModal').addEventListener('click', () => addModal.classList.remove('hidden'));
document.getElementById('btnCloseAddModal').addEventListener('click', () => addModal.classList.add('hidden'));
document.getElementById('btnCancelAdd').addEventListener('click', () => addModal.classList.add('hidden'));

document.getElementById('addTenderForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const payload = {
    notifyNo: fd.get('notifyNo'),
    bidName: fd.get('bidName'),
    category: fd.get('category'),
    bidCloseDate: fd.get('bidCloseDate'),
    investor: fd.get('investor'),
    location: fd.get('location'),
    estimatedPrice: fd.get('estimatedPrice'),
    interested: fd.get('interested') === 'on'
  };
  if (isStaticMode) {
    const catMap = { 'cap-dien': 'Cáp điện', 'may-bien-ap': 'Máy biến áp', 'vo-mba': 'Vỏ máy biến áp', 'tram-bien-ap': 'Trạm biến áp' };
    const code = payload.notifyNo || `IB${Date.now().toString().slice(-8)}`;
    const list = getLocalCustomTenders();
    list.unshift({
      id: code,
      notifyNo: code,
      bidName: payload.bidName,
      investor: payload.investor || 'Chưa cập nhật',
      location: payload.location || 'Toàn quốc',
      category: payload.category,
      categoryLabel: catMap[payload.category] || 'Cáp điện',
      estimatedPrice: Number(payload.estimatedPrice) || 0,
      bidCloseDate: new Date(payload.bidCloseDate).toISOString(),
      portalUrl: `https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index&keyword=${encodeURIComponent(code)}`,
      interested: payload.interested,
      progressStage: 1
    });
    localStorage.setItem('hsmt_custom_tenders', JSON.stringify(list));
    e.target.reset();
    addModal.classList.add('hidden');
    showToast('✅ Đã thêm gói thầu mới!');
    fetchTenders();
    return;
  }
  const res = await fetch('/api/tenders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (res.ok) {
    e.target.reset();
    addModal.classList.add('hidden');
    showToast('✅ Đã thêm gói thầu mới!');
    fetchTenders();
  }
});

// --- Modal Bóc tách HSMT (Skill boc_tach_HSDT) ---
const bocTachModal = document.getElementById('bocTachModal');
const bocTachFileList = document.getElementById('bocTachFileList');
const bocTachDirInput = document.getElementById('bocTachDirInput');
const bocTachLog = document.getElementById('bocTachLog');
const btnDownloadExcel = document.getElementById('btnDownloadExcel');
const btnViewAudit = document.getElementById('btnViewAudit');

async function refreshBocTachFiles() {
  if (isStaticMode) {
    bocTachFileList.innerHTML = 'ℹ️ Tính năng bóc tách PDF/DOCX bằng PowerShell/PdfPig chạy trên bản cục bộ (<strong>http://localhost:3000</strong>).';
    return;
  }
  const dir = bocTachDirInput.value.trim();
  const q = dir ? `?targetDir=${encodeURIComponent(dir)}` : '';
  const res = await fetch(`/api/boctach/files${q}`);
  const data = await res.json();
  if (data.files && data.files.length) {
    bocTachFileList.innerHTML = `<strong>Thư mục:</strong> ${data.dir}<br/><strong>Đã có ${data.files.length} file E-HSMT:</strong> ${data.files.join(', ')}`;
  } else {
    bocTachFileList.innerHTML = `<strong>Thư mục:</strong> ${data.dir}<br/>Chưa có file .pdf hoặc .docx nào. Hãy chọn file ở trên để tải lên.`;
  }
  btnDownloadExcel.href = `/api/boctach/excel${q}`;
  btnViewAudit.href = `/api/boctach/audit${q}`;
  btnDownloadExcel.classList.toggle('hidden', !data.excelReady);
  btnViewAudit.classList.toggle('hidden', !data.auditReady);
}

document.getElementById('btnOpenBocTach').addEventListener('click', () => {
  bocTachModal.classList.remove('hidden');
  refreshBocTachFiles();
});
document.getElementById('btnCloseBocTach').addEventListener('click', () => bocTachModal.classList.add('hidden'));
bocTachDirInput.addEventListener('change', refreshBocTachFiles);

document.getElementById('btnUploadBocTach').addEventListener('click', async () => {
  if (isStaticMode) return showToast('Vui lòng dùng trên http://localhost:3000');
  const input = document.getElementById('bocTachFileInput');
  if (!input.files.length) return showToast('Vui lòng chọn ít nhất 1 file PDF hoặc DOCX.');
  const fd = new FormData();
  for (const f of input.files) fd.append('files', f);
  const res = await fetch('/api/boctach/upload', { method: 'POST', body: fd });
  const data = await res.json();
  showToast(`✅ Đã tải lên ${data.count} file E-HSMT!`);
  input.value = '';
  refreshBocTachFiles();
});

document.getElementById('btnRunBocTach').addEventListener('click', async () => {
  if (isStaticMode) return showToast('Vui lòng chạy trên http://localhost:3000');
  const btn = document.getElementById('btnRunBocTach');
  btn.disabled = true;
  btn.textContent = '⏳ Đang bóc tách & kiểm toán...';
  bocTachLog.classList.remove('hidden');
  bocTachLog.textContent = 'Đang chạy 4 giai đoạn: Đổi tên -> Bóc tách PdfPig -> Kiểm toán 2 lớp -> Xuất Excel...';
  try {
    const res = await fetch('/api/boctach/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetDir: bocTachDirInput.value.trim() || undefined })
    });
    const data = await res.json();
    showToast(data.message);
    const logLines = (data.steps || []).map(s =>
      `[Giai đoạn ${s.stage}: ${s.name}] => ${s.ok ? 'OK' : 'FAIL (code ' + s.code + ')'}\n${s.stdout || s.stderr || ''}`
    ).join('\n\n');
    bocTachLog.textContent = logLines || data.message;
    refreshBocTachFiles();
  } catch (e) {
    bocTachLog.textContent = 'Lỗi: ' + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = '⚙️ Chạy Bóc tách & Xuất Excel';
  }
});

fetchTenders();
setInterval(fetchTenders, 60000);
