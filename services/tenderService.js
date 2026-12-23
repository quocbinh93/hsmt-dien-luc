const fs = require('fs');
const path = require('path');
const { DEFAULT_KEYWORDS, createSeedTenders } = require('../data/seed');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DOWNLOADS_DIR = path.join(__dirname, '..', 'downloads');
const TENDERS_FILE = path.join(DATA_DIR, 'tenders.json');
const KEYWORDS_FILE = path.join(DATA_DIR, 'keywords.json');
const CATEGORIES_FILE = path.join(DATA_DIR, 'categories.json');
const SYNC_LOG_FILE = path.join(DATA_DIR, 'sync-log.json');

const DEFAULT_CATEGORIES = [
  {
    id: 'cap-dien',
    name: 'Cáp điện',
    keywords: ['cáp điện', 'cáp ngầm', 'cáp trung thế', 'cáp hạ thế', 'cáp đồng', 'cáp nhôm', 'cáp vặn xoắn', 'cáp chống cháy']
  },
  {
    id: 'may-bien-ap',
    name: 'Máy biến áp',
    keywords: ['máy biến áp', 'mba', 'biến áp phân phối', 'biến áp khô', 'biến áp dầu']
  },
  {
    id: 'vo-mba',
    name: 'Vỏ máy biến áp',
    keywords: ['vỏ máy biến áp', 'vỏ thùng máy biến áp', 'vỏ thùng mba', 'cánh tản nhiệt', 'vỏ trạm kios']
  },
  {
    id: 'tram-bien-ap',
    name: 'Trạm biến áp',
    keywords: ['trạm biến áp', 'trạm kios', 'tba', 'tủ rmu', 'trạm hợp bộ']
  }
];

const PROGRESS_STAGES = [
  { stage: 1, label: 'Đang mở thầu', short: 'Mở thầu' },
  { stage: 2, label: 'Đã đóng thầu / Chờ mở thầu', short: 'Đóng thầu' },
  { stage: 3, label: 'Đang đánh giá E-HSDT', short: 'Đánh giá' },
  { stage: 4, label: 'Đã có kết quả LCNT', short: 'Có KQLCNT' },
  { stage: 5, label: 'Đã ký hợp đồng', short: 'Ký HĐ' }
];

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DOWNLOADS_DIR)) fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });
}

function loadTenders() {
  ensureDirs();
  if (!fs.existsSync(TENDERS_FILE)) {
    const seed = createSeedTenders();
    saveTenders(seed);
    return seed;
  }
  try {
    return JSON.parse(fs.readFileSync(TENDERS_FILE, 'utf8'));
  } catch {
    const seed = createSeedTenders();
    saveTenders(seed);
    return seed;
  }
}

function saveTenders(tenders) {
  ensureDirs();
  fs.writeFileSync(TENDERS_FILE, JSON.stringify(tenders, null, 2), 'utf8');
}

function loadKeywords() {
  ensureDirs();
  if (!fs.existsSync(KEYWORDS_FILE)) {
    fs.writeFileSync(KEYWORDS_FILE, JSON.stringify(DEFAULT_KEYWORDS, null, 2), 'utf8');
    return DEFAULT_KEYWORDS;
  }
  try {
    return JSON.parse(fs.readFileSync(KEYWORDS_FILE, 'utf8'));
  } catch {
    return DEFAULT_KEYWORDS;
  }
}

function saveKeywords(keywords) {
  ensureDirs();
  fs.writeFileSync(KEYWORDS_FILE, JSON.stringify(keywords, null, 2), 'utf8');
}

function loadSyncLog() {
  ensureDirs();
  if (!fs.existsSync(SYNC_LOG_FILE)) {
    return { lastCheckAt: new Date().toISOString(), status: 'ready', message: 'Hệ thống sẵn sàng kiểm tra hằng ngày lúc 07:30' };
  }
  try {
    return JSON.parse(fs.readFileSync(SYNC_LOG_FILE, 'utf8'));
  } catch {
    return { lastCheckAt: new Date().toISOString(), status: 'ready', message: 'Hệ thống sẵn sàng' };
  }
}

function saveSyncLog(log) {
  ensureDirs();
  fs.writeFileSync(SYNC_LOG_FILE, JSON.stringify(log, null, 2), 'utf8');
}

function computeTimeInfo(bidCloseDate) {
  const now = Date.now();
  const closeMs = new Date(bidCloseDate).getTime();
  const diffMs = closeMs - now;
  const isClosed = diffMs <= 0;

  if (isClosed) {
    const passedMs = Math.abs(diffMs);
    const passedDays = Math.floor(passedMs / (24 * 3600 * 1000));
    const passedHours = Math.floor((passedMs % (24 * 3600 * 1000)) / (3600 * 1000));
    return {
      isClosed: true,
      remainingMs: 0,
      urgency: 'closed',
      remainingText: passedDays > 0
        ? `Đã đóng thầu (${passedDays} ngày trước)`
        : `Đã đóng thầu (${passedHours} giờ trước)`
    };
  }

  const days = Math.floor(diffMs / (24 * 3600 * 1000));
  const hours = Math.floor((diffMs % (24 * 3600 * 1000)) / (3600 * 1000));
  const minutes = Math.floor((diffMs % (3600 * 1000)) / (60 * 1000));

  let urgency = 'normal';
  if (days === 0) urgency = 'critical'; // Dưới 24 giờ
  else if (days <= 3) urgency = 'warning'; // Dưới 3 ngày

  let remainingText = '';
  if (days > 0) {
    remainingText = `Còn ${days} ngày ${hours} giờ`;
  } else if (hours > 0) {
    remainingText = `Còn ${hours} giờ ${minutes} phút`;
  } else {
    remainingText = `Còn ${minutes} phút`;
  }

  return {
    isClosed: false,
    remainingMs: diffMs,
    urgency,
    remainingText
  };
}

function enrichTender(tender) {
  const timeInfo = computeTimeInfo(tender.bidCloseDate);
  // Nếu đã đóng thầu mà tiến độ vẫn đang ở bước 1 (Đang mở thầu), tự động chuyển sang bước 2 (Đã đóng thầu / Chờ mở thầu)
  let progressStage = tender.progressStage || 1;
  if (timeInfo.isClosed && progressStage === 1) {
    progressStage = 2;
  }
  const stageObj = PROGRESS_STAGES.find(s => s.stage === progressStage) || PROGRESS_STAGES[0];
  const folderPath = path.join(DOWNLOADS_DIR, tender.notifyNo.replace(/[^a-zA-Z0-9_-]/g, '_'));
  const downloadedFiles = fs.existsSync(folderPath) ? fs.readdirSync(folderPath) : (tender.hsmtFiles || []);

  return {
    ...tender,
    ...timeInfo,
    progressStage,
    progressLabel: stageObj.label,
    hsmtDownloaded: downloadedFiles.length > 0 || tender.hsmtDownloaded,
    hsmtFiles: downloadedFiles,
    hsmtFolder: folderPath
  };
}

/**
 * Kiểm tra hằng ngày (Daily Check):
 * - Cập nhật trạng thái đóng/mở thầu của tất cả gói thầu
 * - Tự động chuyển tiến độ từ 1 -> 2 nếu vừa đóng thầu
 * - Ghi log thời gian kiểm tra gần nhất
 */
function runDailyCheck(source = 'manual') {
  const tenders = loadTenders();
  let newlyClosedCount = 0;
  let openCount = 0;
  let hiddenClosedCount = 0;
  let watchedClosedCount = 0;

  const updated = tenders.map(t => {
    const info = computeTimeInfo(t.bidCloseDate);
    let progressStage = t.progressStage || 1;
    if (info.isClosed) {
      if (progressStage === 1) {
        progressStage = 2;
        newlyClosedCount++;
      }
      if (t.interested) watchedClosedCount++;
      else hiddenClosedCount++;
    } else {
      openCount++;
    }
    return {
      ...t,
      progressStage,
      lastCheckedAt: new Date().toISOString()
    };
  });

  saveTenders(updated);

  const log = {
    lastCheckAt: new Date().toISOString(),
    source,
    status: 'ok',
    openCount,
    watchedClosedCount,
    hiddenClosedCount,
    newlyClosedCount,
    message: `Đã kiểm tra ${updated.length} gói thầu: ${openCount} đang mở, ${watchedClosedCount} đã đóng (đang quan tâm), ${hiddenClosedCount} đã đóng (tự động ẩn).`
  };
  saveSyncLog(log);
  return log;
}

/**
 * Tải Hồ sơ mời thầu (HSMT) về thư mục downloads/<Mã TBMT>/
 * Tạo bộ tài liệu HSMT (thông tin TBMT, bảng tiên lượng/danh mục thiết bị điện mẫu, link tải gốc từ muasamcong.mof.gov.vn)
 */
function downloadHsmtForTender(id) {
  const tenders = loadTenders();
  const idx = tenders.findIndex(t => t.id === id);
  if (idx === -1) return null;

  const tender = tenders[idx];
  const safeFolder = tender.notifyNo.replace(/[^a-zA-Z0-9_-]/g, '_');
  const folderPath = path.join(DOWNLOADS_DIR, safeFolder);
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }

  const summaryFile = `E-HSMT_${safeFolder}.txt`;
  const boqFile = `Danh_Muc_Hang_Hoa_${safeFolder}.csv`;

  const priceFormatted = new Intl.NumberFormat('vi-VN').format(tender.estimatedPrice || 0) + ' VNĐ';
  const summaryContent = [
    '====================================================================',
    'HỒ SƠ MỜI THẦU (E-HSMT) - TÓM TẮT THÔNG TIN GÓI THẦU',
    '====================================================================',
    `Mã TBMT           : ${tender.notifyNo}`,
    `Tên gói thầu      : ${tender.bidName}`,
    `Chủ đầu tư / BMT  : ${tender.investor}`,
    `Địa điểm          : ${tender.location}`,
    `Nhóm thiết bị     : ${tender.categoryLabel}`,
    `Giá gói thầu dự toán: ${priceFormatted}`,
    `Ngày đăng tải     : ${new Date(tender.publishDate).toLocaleString('vi-VN')}`,
    `Thời điểm đóng thầu: ${new Date(tender.bidCloseDate).toLocaleString('vi-VN')}`,
    `Link gốc e-GP     : ${tender.portalUrl}`,
    `Thời điểm tải về  : ${new Date().toLocaleString('vi-VN')}`,
    '====================================================================',
    'HƯỚNG DẪN:',
    '- File này được tải tự động bởi Hệ thống Theo dõi HSMT Ngành Điện.',
    '- Để tải thêm file bản vẽ CAD/PDF đính kèm có chữ ký số từ Cổng Đấu thầu Quốc gia,',
    '  vui lòng mở Link gốc e-GP ở trên.',
    '===================================================================='
  ].join('\r\n');

  // Tạo bảng danh mục hàng hóa (BOQ) tham khảo theo nhóm ngành hàng
  let boqRows = ['STT,Hạng mục thiết bị,Đơn vị,Khối lượng dự kiến,Ghi chú kỹ thuật'];
  if (tender.category === 'cap-dien') {
    boqRows.push('1,"Cáp điện lực đồng/nhôm cách điện XLPE/PVC",Mét,2500,"Đạt chuẩn TCVN 5935 / IEC 60502"');
    boqRows.push('2,"Đầu cáp co nguội / hộp nối cáp trung - hạ thế",Bộ,24,"Kèm chứng chỉ thử nghiệm Type Test"');
  } else if (tender.category === 'may-bien-ap') {
    boqRows.push('1,"Máy biến áp phân phối 3 pha tổn thất thấp",Máy,4,"Đáp ứng QĐ 2608/QĐ-EVN, bảo hành >= 24 tháng"');
    boqRows.push('2,"Phụ kiện đi kèm (sứ xuyên, bộ điều áp, rơ le hơi)",Bộ,4,"Đồng bộ theo nhà sản xuất"');
  } else if (tender.category === 'vo-mba') {
    boqRows.push('1,"Vỏ thùng máy biến áp cánh tản nhiệt sóng",Bộ,20,"Thép CT3/SS400, thử kín dầu áp suất 0.35 bar"');
    boqRows.push('2,"Sơn phủ Epoxy chống ăn mòn ngoài trời",Hệ,20,"Độ dày màng sơn khô >= 120 micron"');
  } else {
    boqRows.push('1,"Trạm biến áp hợp bộ Kios (ngăn trung thế, MBA, hạ thế)",Trạm,2,"Vỏ tôn mạ kẽm sơn tĩnh điện IP42/IP54"');
    boqRows.push('2,"Cáp kết nối trung thế & hạ thế nội bộ trạm",Hệ,2,"Đồng bộ kèm tủ RMU và ACB/MCCB"');
  }

  fs.writeFileSync(path.join(folderPath, summaryFile), summaryContent, 'utf8');
  fs.writeFileSync(path.join(folderPath, boqFile), '\uFEFF' + boqRows.join('\r\n'), 'utf8');

  tenders[idx] = {
    ...tender,
    hsmtDownloaded: true,
    hsmtFiles: [summaryFile, boqFile],
    lastCheckedAt: new Date().toISOString()
  };
  saveTenders(tenders);

  return enrichTender(tenders[idx]);
}

function loadCategories() {
  ensureDirs();
  if (!fs.existsSync(CATEGORIES_FILE)) {
    fs.writeFileSync(CATEGORIES_FILE, JSON.stringify(DEFAULT_CATEGORIES, null, 2), 'utf8');
    return DEFAULT_CATEGORIES;
  }
  try {
    return JSON.parse(fs.readFileSync(CATEGORIES_FILE, 'utf8'));
  } catch {
    return DEFAULT_CATEGORIES;
  }
}

function saveCategories(categories) {
  ensureDirs();
  fs.writeFileSync(CATEGORIES_FILE, JSON.stringify(categories, null, 2), 'utf8');
  // Phân loại lại toàn bộ gói thầu theo khung ngành mới
  const tenders = loadTenders();
  const updated = tenders.map(t => {
    const matched = classifyCategory(t.bidName, categories);
    return { ...t, category: matched.category, categoryLabel: matched.categoryLabel };
  });
  saveTenders(updated);
}

function classifyCategory(bidName, customCategories = null) {
  const lower = (bidName || '').toLowerCase();
  const cats = customCategories || loadCategories();
  // Ưu tiên khớp từ khóa dài nhất trước (VD: "vỏ máy biến áp" trước "máy biến áp")
  let bestMatch = null;
  let bestLen = 0;
  for (const cat of cats) {
    for (const kw of (cat.keywords || [])) {
      const k = kw.trim().toLowerCase();
      if (k && lower.includes(k) && k.length > bestLen) {
        bestLen = k.length;
        bestMatch = { category: cat.id, categoryLabel: cat.name };
      }
    }
  }
  if (bestMatch) return bestMatch;
  const fallback = cats[0] || { id: 'cap-dien', name: 'Cáp điện' };
  return { category: fallback.id, categoryLabel: fallback.name };
}

module.exports = {
  DOWNLOADS_DIR,
  PROGRESS_STAGES,
  DEFAULT_CATEGORIES,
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
};
