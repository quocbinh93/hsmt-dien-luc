@echo off
cd /d C:\Users\Binh\Desktop\HSMT
echo [%date% %time%] Dang quet du lieu that tu muasamcong.mof.gov.vn...
node scripts\sync-daily.js
if %errorlevel% neq 0 (
  echo Loi khi quet Playwright!
  exit /b 1
)
git add data\tenders.json public\data\tenders.json data\categories.json
git commit -m "chore: tu dong cap nhat goi thau hang ngay"
git push origin main
echo [%date% %time%] Hoan tat! Cloudflare Pages se tu dong cap nhat trong 30 giay.
