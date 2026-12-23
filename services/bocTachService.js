const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');

const SKILL_SCRIPTS_DIR = 'C:\\Users\\Binh\\.gemini\\config\\skills\\boc_tach_HSDT\\scripts';
const DEFAULT_UPLOAD_DIR = path.join(__dirname, '..', 'hsmt_uploads');

function ensureUploadDir() {
  if (!fs.existsSync(DEFAULT_UPLOAD_DIR)) {
    fs.mkdirSync(DEFAULT_UPLOAD_DIR, { recursive: true });
  }
  return DEFAULT_UPLOAD_DIR;
}

function runPsScript(scriptName, targetDir) {
  return new Promise((resolve) => {
    const scriptPath = path.join(SKILL_SCRIPTS_DIR, scriptName);
    if (!fs.existsSync(scriptPath)) {
      return resolve({ ok: false, code: -1, stdout: '', stderr: `Không tìm thấy script: ${scriptPath}` });
    }
    execFile(
      'powershell',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-TargetDir', targetDir],
      { maxBuffer: 10 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
        resolve({
          ok: code === 0,
          code,
          stdout: (stdout || '').trim(),
          stderr: (stderr || '').trim()
        });
      }
    );
  });
}

async function runFullBocTachPipeline(customTargetDir = null) {
  const targetDir = (customTargetDir && customTargetDir.trim()) || ensureUploadDir();
  if (!fs.existsSync(targetDir)) {
    return { ok: false, message: `Thư mục không tồn tại: ${targetDir}`, steps: [] };
  }

  const files = fs.readdirSync(targetDir).filter(f => /\.(pdf|docx)$/i.test(f));
  if (files.length === 0) {
    return {
      ok: false,
      message: 'Chưa có file E-HSMT (.pdf hoặc .docx) nào trong thư mục để bóc tách.',
      steps: []
    };
  }

  const steps = [];

  // Giai đoạn 1: Đổi tên theo Số hiệu gói thầu & xóa trùng lặp
  const s1 = await runPsScript('rename_hsmt.ps1', targetDir);
  steps.push({ stage: 1, name: 'Đổi tên & xóa file trùng lặp', ...s1 });

  // Giai đoạn 2: Bóc tách phạm vi cung cấp & tiêu chí đánh giá
  const s2 = await runPsScript('extract_hsmt.ps1', targetDir);
  steps.push({ stage: 2, name: 'Bóc tách Phạm vi & Tiêu chí E-HSMT', ...s2 });

  // Giai đoạn 3: Kiểm toán (Audit) 2 lớp
  const s3 = await runPsScript('audit_extraction.ps1', targetDir);
  steps.push({ stage: 3, name: 'Kiểm toán đối chiếu file PDF gốc', ...s3 });

  // Giai đoạn 4: Xuất file Excel 5 sheet (chỉ chạy nếu Audit không có lỗi FAIL)
  let s4 = { ok: false, code: 2, stdout: '', stderr: 'Bỏ qua xuất Excel vì Audit còn lỗi FAIL.' };
  if (s3.ok) {
    s4 = await runPsScript('export_excel.ps1', targetDir);
  }
  steps.push({ stage: 4, name: 'Xuất file Excel 5 sheet chuẩn', ...s4 });

  const excelPath = path.join(targetDir, 'Ket_qua_Boc_tach_HSMT.xlsx');
  const auditPath = path.join(targetDir, '_boc_tach_audit', 'audit_report.md');
  const extractedPath = path.join(targetDir, '_boc_tach_audit', 'extracted_data.json');

  let summary = null;
  if (fs.existsSync(extractedPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(extractedPath, 'utf8'));
      const list = Array.isArray(parsed) ? parsed : (parsed.packages || parsed.files || []);
      summary = { totalProcessed: list.length };
    } catch {
      // ignore
    }
  }

  return {
    ok: s4.ok && fs.existsSync(excelPath),
    targetDir,
    excelReady: fs.existsSync(excelPath),
    excelPath,
    auditReady: fs.existsSync(auditPath),
    summary,
    steps,
    message: s4.ok && fs.existsSync(excelPath)
      ? '✅ Bóc tách, Kiểm toán (PASS) & Xuất Excel thành công!'
      : '⚠️ Hoàn tất chạy quy trình nhưng có cảnh báo/lỗi ở một bước — xem chi tiết bên dưới.'
  };
}

module.exports = {
  DEFAULT_UPLOAD_DIR,
  ensureUploadDir,
  runFullBocTachPipeline
};
