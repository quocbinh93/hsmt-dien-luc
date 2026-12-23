const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const cron = require('node-cron');
const multer = require('multer');
const {
  DOWNLOADS_DIR,
  PROGRESS_STAGES,
  loadTenders,
  saveTenders,
  loadKeywords,
  saveKeywords,
  loadCategories,
  saveCategories,
  loadSyncLog,
  enrichTender,
  runDailyCheck,
  downloadHsmtForTender,
  classifyCategory
} = require('./services/tenderService');
const { syncRealTendersWithPlaywright } = require('./services/playwrightScraper');
const { DEFAULT_UPLOAD_DIR, ensureUploadDir, runFullBocTachPipeline } = require('./services/bocTachService');

ensureUploadDir();
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, ensureUploadDir()),
    filename: (req, file, cb) => {
      const original = Buffer.from(file.originalname, 'latin1').toString('utf8');
      cb(null, original.replace(/[<>:"/\\|?*]/g, '_'));
    }
  })
});

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Chạy kiểm tra trạng thái ngay khi khởi động server
runDailyCheck('startup');

// Lịch kiểm tra tự động hằng ngày lúc 07:30 sáng
cron.schedule('30 7 * * *', () => {
  const log = runDailyCheck('daily-cron-07:30');
  console.log('[Daily Check 07:30]', log.message);
});

// Kiểm tra bổ sung mỗi giờ để tự động ẩn các gói thầu vừa đóng thầu
cron.schedule('0 * * * *', () => {
  const log = runDailyCheck('hourly-check');
  console.log('[Hourly Check]', log.message);
});

// GET /api/tenders - Lấy danh sách gói thầu
// Quy tắc hiển thị mặc định:
// - Gói đã đóng thầu & KHÔNG quan tâm => TỰ ĐỘNG ẨN
// - Gói đã đóng thầu & CÓ quan tâm => VẪN HIỆN kèm tiến độ hiện tại
app.get('/api/tenders', (req, res) => {
  const { tab = 'active', category = 'all', q = '' } = req.query;
  const raw = loadTenders();
  const enriched = raw.map(enrichTender);

  // Thống kê tổng quan
  const stats = {
    totalOpen: enriched.filter(t => !t.isClosed).length,
    closingSoon: enriched.filter(t => !t.isClosed && (t.urgency === 'critical' || t.urgency === 'warning')).length,
    interestedTotal: enriched.filter(t => t.interested).length,
    interestedClosed: enriched.filter(t => t.interested && t.isClosed).length,
    hiddenClosed: enriched.filter(t => t.isClosed && !t.interested).length,
    downloadedHsmt: enriched.filter(t => t.hsmtDownloaded).length
  };

  let filtered = enriched;
  if (tab === 'active') {
    // Hiện tất cả gói đang mở thầu + các gói đã đóng nhưng người dùng bấm "Quan tâm"
    filtered = filtered.filter(t => !t.isClosed || t.interested);
  } else if (tab === 'open-only') {
    filtered = filtered.filter(t => !t.isClosed);
  } else if (tab === 'interested') {
    filtered = filtered.filter(t => t.interested);
  } else if (tab === 'hidden-closed') {
    filtered = filtered.filter(t => t.isClosed && !t.interested);
  }

  if (category && category !== 'all') {
    filtered = filtered.filter(t => t.category === category);
  }

  if (q && q.trim()) {
    const term = q.trim().toLowerCase();
    filtered = filtered.filter(t =>
      t.bidName.toLowerCase().includes(term) ||
      t.notifyNo.toLowerCase().includes(term) ||
      t.investor.toLowerCase().includes(term) ||
      t.location.toLowerCase().includes(term)
    );
  }

  // Sắp xếp: gói đang mở sắp đóng thầu lên trước, sau đó tới gói đã đóng đang quan tâm
  filtered.sort((a, b) => {
    if (a.isClosed !== b.isClosed) return a.isClosed ? 1 : -1;
    if (!a.isClosed) return a.remainingMs - b.remainingMs;
    return new Date(b.bidCloseDate) - new Date(a.bidCloseDate);
  });

  res.json({
    tenders: filtered,
    stats,
    stages: PROGRESS_STAGES,
    categories: loadCategories(),
    syncLog: loadSyncLog()
  });
});

// POST /api/tenders - Thêm gói thầu mới thủ công (nhập mã TBMT / tên gói thầu)
app.post('/api/tenders', (req, res) => {
  const { notifyNo, bidName, investor, location, estimatedPrice, bidCloseDate, category, interested } = req.body;
  if (!bidName || !bidCloseDate) {
    return res.status(400).json({ error: 'Vui lòng nhập tên gói thầu và thời điểm đóng thầu.' });
  }

  const tenders = loadTenders();
  const code = (notifyNo && notifyNo.trim()) || `IB${Date.now().toString().slice(-8)}-00`;
  const autoCat = classifyCategory(bidName);
  const catMap = {
    'cap-dien': 'Cáp điện',
    'may-bien-ap': 'Máy biến áp',
    'vo-mba': 'Vỏ máy biến áp',
    'tram-bien-ap': 'Trạm biến áp'
  };
  const finalCategory = category && catMap[category] ? category : autoCat.category;

  const newTender = {
    id: code.replace(/-00$/, ''),
    notifyNo: code,
    bidName: bidName.trim(),
    investor: (investor || 'Chưa cập nhật chủ đầu tư').trim(),
    location: (location || 'Toàn quốc').trim(),
    category: finalCategory,
    categoryLabel: catMap[finalCategory] || autoCat.categoryLabel,
    estimatedPrice: Number(estimatedPrice) || 0,
    publishDate: new Date().toISOString(),
    bidCloseDate: new Date(bidCloseDate).toISOString(),
    portalUrl: `https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index&keyword=${encodeURIComponent(code)}`,
    interested: Boolean(interested),
    progressStage: 1,
    progressNote: '',
    hsmtDownloaded: false,
    hsmtFiles: [],
    lastCheckedAt: new Date().toISOString()
  };

  tenders.unshift(newTender);
  saveTenders(tenders);
  res.status(201).json(enrichTender(newTender));
});

// POST /api/tenders/:id/interest - Bật/tắt nút "Quan tâm"
app.post('/api/tenders/:id/interest', (req, res) => {
  const tenders = loadTenders();
  const idx = tenders.findIndex(t => t.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Không tìm thấy gói thầu' });

  tenders[idx].interested = !tenders[idx].interested;
  saveTenders(tenders);
  res.json(enrichTender(tenders[idx]));
});

// PATCH /api/tenders/:id/progress - Cập nhật tiến độ & ghi chú cho gói thầu quan tâm
app.patch('/api/tenders/:id/progress', (req, res) => {
  const tenders = loadTenders();
  const idx = tenders.findIndex(t => t.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Không tìm thấy gói thầu' });

  const { progressStage, progressNote } = req.body;
  if (progressStage !== undefined) {
    const stageNum = Number(progressStage);
    if (stageNum >= 1 && stageNum <= 5) {
      tenders[idx].progressStage = stageNum;
    }
  }
  if (progressNote !== undefined) {
    tenders[idx].progressNote = String(progressNote);
  }
  tenders[idx].lastCheckedAt = new Date().toISOString();
  saveTenders(tenders);
  res.json(enrichTender(tenders[idx]));
});

// POST /api/tenders/:id/download-hsmt - Tải bộ Hồ sơ mời thầu về máy
app.post('/api/tenders/:id/download-hsmt', (req, res) => {
  const updated = downloadHsmtForTender(req.params.id);
  if (!updated) return res.status(404).json({ error: 'Không tìm thấy gói thầu' });
  res.json(updated);
});

// GET /api/downloads/:folder/:file - Tải trực tiếp file HSMT về trình duyệt
app.get('/api/downloads/:folder/:file', (req, res) => {
  const safeFolder = path.basename(req.params.folder);
  const safeFile = path.basename(req.params.file);
  const filePath = path.join(DOWNLOADS_DIR, safeFolder, safeFile);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Không tìm thấy file HSMT' });
  }
  res.download(filePath, safeFile);
});

// POST /api/check-now - Chạy kiểm tra thời gian & trạng thái đóng thầu ngay lập tức
app.post('/api/check-now', (req, res) => {
  const log = runDailyCheck('manual-button');
  res.json(log);
});

// POST /api/sync-real - Chạy Playwright quét dữ liệu thật từ muasamcong.mof.gov.vn
app.post('/api/sync-real', async (req, res) => {
  const result = await syncRealTendersWithPlaywright();
  res.status(result.ok ? 200 : 502).json(result);
});

// --- Skill boc_tach_HSDT: Tải lên PDF/DOCX & Bóc tách 4 giai đoạn -> Excel ---
app.get('/api/boctach/files', (req, res) => {
  const dir = (req.query.targetDir && req.query.targetDir.trim()) || ensureUploadDir();
  if (!fs.existsSync(dir)) return res.json({ dir, files: [], excelReady: false, auditReady: false });
  const files = fs.readdirSync(dir).filter(f => /\.(pdf|docx)$/i.test(f));
  const excelReady = fs.existsSync(path.join(dir, 'Ket_qua_Boc_tach_HSMT.xlsx'));
  const auditReady = fs.existsSync(path.join(dir, '_boc_tach_audit', 'audit_report.md'));
  res.json({ dir, files, excelReady, auditReady });
});

app.post('/api/boctach/upload', upload.array('files', 50), (req, res) => {
  const uploaded = (req.files || []).map(f => f.filename);
  res.json({ ok: true, count: uploaded.length, files: uploaded, dir: DEFAULT_UPLOAD_DIR });
});

app.post('/api/boctach/run', async (req, res) => {
  const { targetDir } = req.body || {};
  const result = await runFullBocTachPipeline(targetDir);
  res.status(result.ok ? 200 : 400).json(result);
});

app.get('/api/boctach/excel', (req, res) => {
  const dir = (req.query.targetDir && req.query.targetDir.trim()) || ensureUploadDir();
  const excelPath = path.join(dir, 'Ket_qua_Boc_tach_HSMT.xlsx');
  if (!fs.existsSync(excelPath)) return res.status(404).json({ error: 'Chưa có file Excel kết quả.' });
  res.download(excelPath, 'Ket_qua_Boc_tach_HSMT.xlsx');
});

app.get('/api/boctach/audit', (req, res) => {
  const dir = (req.query.targetDir && req.query.targetDir.trim()) || ensureUploadDir();
  const auditPath = path.join(dir, '_boc_tach_audit', 'audit_report.md');
  if (!fs.existsSync(auditPath)) return res.status(404).json({ error: 'Chưa có báo cáo Audit.' });
  res.type('text/plain; charset=utf-8').send(fs.readFileSync(auditPath, 'utf8'));
});

// Quản lý từ khóa theo dõi (cáp điện, máy biến áp, vỏ máy biến áp, trạm biến áp...)
app.get('/api/keywords', (req, res) => {
  res.json(loadKeywords());
});

app.post('/api/keywords', (req, res) => {
  const { text, category = 'cap-dien' } = req.body;
  if (!text || !text.trim()) return res.status(400).json({ error: 'Thiếu từ khóa' });
  const keywords = loadKeywords();
  const item = { id: `kw-${Date.now()}`, text: text.trim(), category, active: true };
  keywords.push(item);
  saveKeywords(keywords);
  res.status(201).json(item);
});

app.delete('/api/keywords/:id', (req, res) => {
  const keywords = loadKeywords().filter(k => k.id !== req.params.id);
  saveKeywords(keywords);
  res.json({ ok: true });
});

// Quản lý Nhóm ngành & Từ khóa (tự ghép khung các ngành)
app.get('/api/categories', (req, res) => {
  res.json(loadCategories());
});

app.post('/api/categories', (req, res) => {
  const { name, keywords = [] } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ error: 'Vui lòng nhập tên nhóm ngành' });
  const cats = loadCategories();
  const slug = name.trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `nganh-${Date.now()}`;
  const kwList = Array.isArray(keywords)
    ? keywords.map(k => String(k).trim()).filter(Boolean)
    : String(keywords).split(',').map(k => k.trim()).filter(Boolean);
  const newCat = { id: slug, name: name.trim(), keywords: kwList.length ? kwList : [name.trim().toLowerCase()] };
  cats.push(newCat);
  saveCategories(cats);
  res.status(201).json(cats);
});

app.patch('/api/categories/:id', (req, res) => {
  const cats = loadCategories();
  const idx = cats.findIndex(c => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Không tìm thấy nhóm ngành' });
  const { name, keywords } = req.body;
  if (name && name.trim()) cats[idx].name = name.trim();
  if (keywords !== undefined) {
    cats[idx].keywords = Array.isArray(keywords)
      ? keywords.map(k => String(k).trim()).filter(Boolean)
      : String(keywords).split(',').map(k => k.trim()).filter(Boolean);
  }
  saveCategories(cats);
  res.json(cats);
});

app.delete('/api/categories/:id', (req, res) => {
  const cats = loadCategories().filter(c => c.id !== req.params.id);
  saveCategories(cats);
  res.json(cats);
});

app.listen(PORT, () => {
  console.log(`HSMT Tracker dang chay tai http://localhost:${PORT}`);
});
