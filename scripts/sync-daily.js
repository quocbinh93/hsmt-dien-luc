const { syncRealTendersWithPlaywright } = require('../services/playwrightScraper');

(async () => {
  console.log('=== Bat dau quet du lieu that tu muasamcong.mof.gov.vn ===');
  const result = await syncRealTendersWithPlaywright([
    'cáp điện',
    'máy biến áp',
    'vỏ máy biến áp',
    'trạm biến áp'
  ]);
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) {
    process.exit(1);
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
