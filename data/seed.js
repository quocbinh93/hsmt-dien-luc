// Dữ liệu mẫu thực tế các gói thầu ngành Điện (Cáp điện, Máy biến áp, Vỏ MBA, Trạm biến áp)
// Thời gian đóng thầu được tính động tương đối so với thời điểm khởi tạo để dễ kiểm thử tính năng đếm ngược & ẩn gói đóng thầu.

function addHours(hours) {
  return new Date(Date.now() + hours * 3600 * 1000).toISOString();
}

function addDays(days) {
  return new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
}

const DEFAULT_KEYWORDS = [
  { id: 'kw-1', text: 'cáp điện', category: 'cap-dien', active: true },
  { id: 'kw-2', text: 'cáp ngầm trung thế', category: 'cap-dien', active: true },
  { id: 'kw-3', text: 'máy biến áp', category: 'may-bien-ap', active: true },
  { id: 'kw-4', text: 'vỏ máy biến áp', category: 'vo-mba', active: true },
  { id: 'kw-5', text: 'vỏ thùng máy biến áp', category: 'vo-mba', active: true },
  { id: 'kw-6', text: 'trạm biến áp', category: 'tram-bien-ap', active: true },
  { id: 'kw-7', text: 'trạm kios', category: 'tram-bien-ap', active: true }
];

function createSeedTenders() {
  return [
    {
      id: 'IB2600581201',
      notifyNo: 'IB2600581201-00',
      bidName: 'Mua sắm cáp điện ngầm trung thế 24kV Cu/XLPE/PVC/DSTA/PVC 3x240mm2 phục vụ nâng cấp lưới điện phân phối',
      investor: 'Tổng Công ty Điện lực TP. Hồ Chí Minh (EVNHCMC)',
      location: 'TP. Hồ Chí Minh',
      category: 'cap-dien',
      categoryLabel: 'Cáp điện',
      estimatedPrice: 14850000000,
      publishDate: addDays(-4),
      bidCloseDate: addHours(16), // Sắp đóng thầu trong 16 giờ
      portalUrl: 'https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index&keyword=IB2600581201',
      interested: true,
      progressStage: 1, // 1: Đang mở thầu, 2: Đã đóng thầu / Chờ mở thầu, 3: Đang đánh giá E-HSDT, 4: Đã có KQLCNT, 5: Đã ký hợp đồng
      progressNote: 'Đang chuẩn bị báo giá cáp 24kV & hồ sơ năng lực nhà sản xuất',
      hsmtDownloaded: false,
      hsmtFiles: [],
      lastCheckedAt: new Date().toISOString()
    },
    {
      id: 'IB2600582340',
      notifyNo: 'IB2600582340-00',
      bidName: 'Cung cấp máy biến áp phân phối 3 pha ngâm dầu 1000kVA - 22/0.4kV tổn thất thấp theo QĐ 2608/QĐ-EVN',
      investor: 'Công ty Điện lực Đồng Nai',
      location: 'Đồng Nai',
      category: 'may-bien-ap',
      categoryLabel: 'Máy biến áp',
      estimatedPrice: 8920000000,
      publishDate: addDays(-2),
      bidCloseDate: addDays(5),
      portalUrl: 'https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index&keyword=IB2600582340',
      interested: true,
      progressStage: 1,
      progressNote: 'Đã xem yêu cầu kỹ thuật lõi tôn silic, chờ kiểm tra tiến độ giao hàng',
      hsmtDownloaded: false,
      hsmtFiles: [],
      lastCheckedAt: new Date().toISOString()
    },
    {
      id: 'IB2600583105',
      notifyNo: 'IB2600583105-00',
      bidName: 'Gia công, cung cấp vỏ thùng máy biến áp phân phối cánh tản nhiệt sóng (từ 250kVA đến 1600kVA) năm 2027',
      investor: 'Công ty CP Thiết bị Điện Đông Anh',
      location: 'Hà Nội',
      category: 'vo-mba',
      categoryLabel: 'Vỏ máy biến áp',
      estimatedPrice: 5400000000,
      publishDate: addDays(-1),
      bidCloseDate: addDays(9),
      portalUrl: 'https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index&keyword=IB2600583105',
      interested: false,
      progressStage: 1,
      progressNote: '',
      hsmtDownloaded: false,
      hsmtFiles: [],
      lastCheckedAt: new Date().toISOString()
    },
    {
      id: 'IB2600584012',
      notifyNo: 'IB2600584012-00',
      bidName: 'Xây lắp và cung cấp vật tư thiết bị Trạm biến áp hợp bộ Kios 2x1250kVA-22/0.4kV Khu công nghiệp VSIP III',
      investor: 'Ban Quản lý Dự án Đầu tư Xây dựng tỉnh Bình Dương',
      location: 'Bình Dương',
      category: 'tram-bien-ap',
      categoryLabel: 'Trạm biến áp',
      estimatedPrice: 19600000000,
      publishDate: addDays(-3),
      bidCloseDate: addDays(12),
      portalUrl: 'https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index&keyword=IB2600584012',
      interested: false,
      progressStage: 1,
      progressNote: '',
      hsmtDownloaded: false,
      hsmtFiles: [],
      lastCheckedAt: new Date().toISOString()
    },
    {
      id: 'IB2600584899',
      notifyNo: 'IB2600584899-00',
      bidName: 'Cung cấp cáp điện hạ thế CXV 0.6/1kV, cáp chống cháy FR-CXV và phụ kiện đầu cáp cho dự án cải tạo lưới điện',
      investor: 'Công ty Điện lực Đà Nẵng',
      location: 'Đà Nẵng',
      category: 'cap-dien',
      categoryLabel: 'Cáp điện',
      estimatedPrice: 4350000000,
      publishDate: addDays(-1),
      bidCloseDate: addDays(7),
      portalUrl: 'https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index&keyword=IB2600584899',
      interested: false,
      progressStage: 1,
      progressNote: '',
      hsmtDownloaded: false,
      hsmtFiles: [],
      lastCheckedAt: new Date().toISOString()
    },
    {
      id: 'IB2600585120',
      notifyNo: 'IB2600585120-00',
      bidName: 'Mua sắm vỏ trạm biến áp Kios sơn tĩnh điện ngoài trời kèm tủ RMU và tủ hạ thế tổng',
      investor: 'Công ty TNHH MTV Điện lực Hải Phòng',
      location: 'Hải Phòng',
      category: 'vo-mba',
      categoryLabel: 'Vỏ máy biến áp',
      estimatedPrice: 3180000000,
      publishDate: addDays(-2),
      bidCloseDate: addDays(3),
      portalUrl: 'https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index&keyword=IB2600585120',
      interested: false,
      progressStage: 1,
      progressNote: '',
      hsmtDownloaded: false,
      hsmtFiles: [],
      lastCheckedAt: new Date().toISOString()
    },
    {
      id: 'IB2600571008',
      notifyNo: 'IB2600571008-00',
      bidName: 'Cung cấp máy biến áp khô 2000kVA-22/0.4kV và hệ thống thanh cái dẫn điện cho Bệnh viện Đa khoa tỉnh',
      investor: 'Ban QLDA Đầu tư Xây dựng các công trình Dân dụng và Công nghiệp',
      location: 'Bắc Ninh',
      category: 'may-bien-ap',
      categoryLabel: 'Máy biến áp',
      estimatedPrice: 11200000000,
      publishDate: addDays(-18),
      bidCloseDate: addDays(-2), // ĐÃ ĐÓNG THẦU, nhưng đang QUAN TÂM -> vẫn hiện tiến độ!
      portalUrl: 'https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index&keyword=IB2600571008',
      interested: true,
      progressStage: 3, // Đang đánh giá E-HSDT
      progressNote: 'Đã nộp E-HSDT lúc 08:30. Có 3 nhà thầu tham dự, giá dự thầu đứng thứ nhất.',
      hsmtDownloaded: true,
      hsmtFiles: ['E-HSMT_IB2600571008-00.txt', 'Bang_Tien_Luong_Thiet_Bi.csv'],
      lastCheckedAt: new Date().toISOString()
    },
    {
      id: 'IB2600568900',
      notifyNo: 'IB2600568900-00',
      bidName: 'Mua sắm cáp vặn xoắn ABC 4x95mm2 và cáp đồng bọc PVC phục vụ chống quá tải lưới điện hạ thế',
      investor: 'Công ty Điện lực Cần Thơ',
      location: 'Cần Thơ',
      category: 'cap-dien',
      categoryLabel: 'Cáp điện',
      estimatedPrice: 6700000000,
      publishDate: addDays(-20),
      bidCloseDate: addDays(-3), // ĐÃ ĐÓNG THẦU và KHÔNG QUAN TÂM -> tự động ẩn khỏi danh sách chính!
      portalUrl: 'https://muasamcong.mof.gov.vn/web/guest/contractor-selection?render=index&keyword=IB2600568900',
      interested: false,
      progressStage: 2,
      progressNote: '',
      hsmtDownloaded: false,
      hsmtFiles: [],
      lastCheckedAt: new Date().toISOString()
    }
  ];
}

module.exports = {
  DEFAULT_KEYWORDS,
  createSeedTenders
};
