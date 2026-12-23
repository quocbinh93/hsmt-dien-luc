const { chromium } = require('playwright-core');
const fs = require('fs');
const { loadTenders, saveTenders, loadCategories, classifyCategory } = require('./tenderService');

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function findBrowserPath() {
  if (fs.existsSync(EDGE_PATH)) return EDGE_PATH;
  if (fs.existsSync(CHROME_PATH)) return CHROME_PATH;
  if (fs.existsSync('/usr/bin/google-chrome')) return '/usr/bin/google-chrome';
  if (fs.existsSync('/usr/bin/chromium-browser')) return '/usr/bin/chromium-browser';
  return undefined;
}

/**
 * Xây dựng đường link trực tiếp tới đúng trang chi tiết E-TBMT / Hồ sơ mời thầu trên muasamcong.mof.gov.vn
 */
function buildDirectHsmtUrl(item) {
  if (item.detailUrl && item.detailUrl.startsWith('http')) return item.detailUrl;
  const id = item.id || item.notifyId || '';
  const notifyNo = item.notifyNo || '';
  const planNo = item.planNo || '';
  const bidMode = item.bidMode || '1_MTHS';
  const bidForm = item.bidForm || 'DTRR';
  if (id) {
    return `https://muasamcong.mof.gov.vn/web/guest/contractor-selection?p_p_id=egpportalcontractorselectionv2_WAR_egpportalcontractorselectionv2&p_p_lifecycle=0&p_p_state=normal&p_p_mode=view&_egpportalcontractorselectionv2_WAR_egpportalcontractorselectionv2_render=detail-v2&type=es-notify-contractor&stepCode=notify-contractor-step-1-tbmt&id=${encodeURIComponent(id)}&notifyId=${encodeURIComponent(id)}&processApply=LDT&bidMode=${encodeURIComponent(bidMode)}&notifyNo=${encodeURIComponent(notifyNo)}&planNo=${encodeURIComponent(planNo)}&step=tbmt&isInternet=1&bidForm=${encodeURIComponent(bidForm)}`;
  }
  return `https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index&keyword=${encodeURIComponent(notifyNo)}`;
}

/**
 * Dùng Playwright (Microsoft Edge / Chrome) mở muasamcong.mof.gov.vn,
 * bắt đúng cấu trúc request smart/search của cổng, sau đó gọi tìm kiếm thật
 * cho từng từ khóa ngành điện (cáp điện, máy biến áp, vỏ máy biến áp, trạm biến áp).
 */
async function syncRealTendersWithPlaywright(customKeywords = null) {
  const executablePath = findBrowserPath();
  const categories = loadCategories();
  const allCatKeywords = categories.flatMap(c => c.keywords || []);
  const keywords = customKeywords || allCatKeywords;
  const uniqueKeywords = [...new Set(keywords.map(k => k.trim()).filter(Boolean))].slice(0, 12);

  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox']
  });

  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'
  });
  const page = await context.newPage();

  let capturedSearchReq = null;

  page.on('request', (req) => {
    if (!capturedSearchReq && req.url().includes('/services/smart/search') && req.method() === 'POST') {
      capturedSearchReq = {
        url: req.url(),
        postData: req.postData()
      };
    }
  });

  try {
    await page.goto('https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index', {
      waitUntil: 'domcontentloaded',
      timeout: 35000
    });

    // Đợi trang gửi request smart/search đầu tiên
    for (let i = 0; i < 20 && !capturedSearchReq; i++) {
      await page.waitForTimeout(500);
    }

    if (!capturedSearchReq || !capturedSearchReq.postData) {
      throw new Error('Không bắt được gói tin API smart/search từ muasamcong.mof.gov.vn');
    }

    const basePayload = JSON.parse(capturedSearchReq.postData);
    const fetchedMap = new Map();

    // Gọi API smart/search ngay trong phiên trình duyệt thật cho từng từ khóa ngành điện
    for (const kw of uniqueKeywords) {
      const resultItems = await page.evaluate(async ({ url, basePayload, kw }) => {
        const payload = JSON.parse(JSON.stringify(basePayload));
        const target = Array.isArray(payload) ? payload[0] : payload;
        if (target) {
          target.pageSize = 15;
          target.pageNumber = 0;
          if (Array.isArray(target.query) && target.query[0]) {
            target.query[0].keyWord = kw;
            target.query[0].matchType = 'all-1';
            target.query[0].matchFields = ['notifyNo', 'bidName'];
          }
        }
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res.ok) return [];
        const data = await res.json();
        return data?.page?.content || [];
      }, { url: capturedSearchReq.url, basePayload, kw });

      for (const item of resultItems) {
        const notifyNo = item.notifyNo || item.id;
        if (!notifyNo) continue;
        const bidName = Array.isArray(item.bidName) ? item.bidName[0] : (item.bidName || '');
        const autoCat = classifyCategory(bidName);
        fetchedMap.set(String(notifyNo), {
          id: String(item.id || notifyNo),
          notifyNo: String(notifyNo),
          bidName,
          investor: item.investorName || item.procuringEntityName || 'Chưa cập nhật',
          location: Array.isArray(item.locations)
            ? item.locations.map(l => l.provName).filter(Boolean).join(', ')
            : (item.location || 'Toàn quốc'),
          category: autoCat.category,
          categoryLabel: autoCat.categoryLabel,
          estimatedPrice: Number(item.bidPrice || item.estimatedPrice || 0),
          publishDate: item.publicDate || new Date().toISOString(),
          bidCloseDate: item.bidCloseDate || new Date(Date.now() + 7 * 86400000).toISOString(),
          portalUrl: buildDirectHsmtUrl(item),
          isRealData: true
        });
      }
    }

    await browser.close();

    if (fetchedMap.size === 0) {
      return {
        ok: false,
        added: 0,
        message: 'Không tìm thấy gói thầu nào khớp từ khóa trên muasamcong.mof.gov.vn.'
      };
    }

    // Hợp nhất với dữ liệu hiện có (giữ lại trạng thái Quan tâm, tiến độ & file HSMT đã tải)
    const existing = loadTenders();
    const existingByNo = new Map(existing.filter(t => t.isRealData || t.interested).map(t => [t.notifyNo, t]));
    let addedCount = 0;

    for (const [notifyNo, realItem] of fetchedMap.entries()) {
      const prev = existingByNo.get(notifyNo);
      if (prev) {
        existingByNo.set(notifyNo, {
          ...prev,
          ...realItem,
          interested: prev.interested,
          progressStage: prev.progressStage,
          progressNote: prev.progressNote,
          hsmtDownloaded: prev.hsmtDownloaded,
          hsmtFiles: prev.hsmtFiles,
          lastCheckedAt: new Date().toISOString()
        });
      } else {
        existingByNo.set(notifyNo, {
          ...realItem,
          interested: false,
          progressStage: 1,
          progressNote: '',
          hsmtDownloaded: false,
          hsmtFiles: [],
          lastCheckedAt: new Date().toISOString()
        });
        addedCount++;
      }
    }

    // Chỉ giữ dữ liệu thật khớp với bất kỳ từ khóa nào trong các nhóm ngành của người dùng
    const lowerKeywords = uniqueKeywords.map(k => k.toLowerCase());
    const merged = Array.from(existingByNo.values()).filter(t => {
      if (!t.isRealData) return false;
      const name = (t.bidName || '').toLowerCase();
      return lowerKeywords.some(k => name.includes(k));
    });
    saveTenders(merged);

    // Đồng bộ sang public/data/tenders.json để Cloudflare Pages tự động cập nhật
    const publicDataDir = require('path').join(__dirname, '..', 'public', 'data');
    if (!fs.existsSync(publicDataDir)) fs.mkdirSync(publicDataDir, { recursive: true });
    fs.writeFileSync(require('path').join(publicDataDir, 'tenders.json'), JSON.stringify(merged, null, 2), 'utf8');

    return {
      ok: true,
      added: addedCount,
      totalReal: fetchedMap.size,
      message: `Đã quét thành công ${fetchedMap.size} gói thầu thật ngành Điện từ muasamcong.mof.gov.vn (${addedCount} gói mới).`
    };
  } catch (err) {
    await browser.close().catch(() => {});
    return {
      ok: false,
      added: 0,
      error: err.message,
      message: `Lỗi quét muasamcong.mof.gov.vn: ${err.message.split('\n')[0]}`
    };
  }
}

module.exports = {
  syncRealTendersWithPlaywright,
  buildDirectHsmtUrl
};
