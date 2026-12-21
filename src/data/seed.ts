import {
  AuditLog,
  Budget,
  Department,
  GoodsReceipt,
  InventoryItem,
  Invoice,
  POItem,
  Product,
  ProductBatch,
  PurchaseOrder,
  RecipeItem,
  SalesHistoryRecord,
  StockMovement,
  Store,
  Supplier,
  SupplierProduct,
  User,
  WasteLog,
} from '@/types/domain';
import { addDaysVN, getFiscalMonthVN, getTodayVN, isWeekendVN } from '@/lib/timezone';

// Deterministic PRNG (Mulberry32) để dữ liệu 90 ngày tái lập 100%
function createRng(seedValue: number) {
  let a = seedValue;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const uid = (prefix: string, num: number): string =>
  `${prefix}0000-0000-4000-8000-${String(num).padStart(12, '0')}`;

export interface SeedDataset {
  referenceDate: string;
  currentMonth: string;
  nextMonth: string;
  departments: Department[];
  users: User[];
  stores: Store[];
  suppliers: Supplier[];
  products: Product[];
  supplierProducts: SupplierProduct[];
  inventory: InventoryItem[];
  productBatches: ProductBatch[];
  stockMovements: StockMovement[];
  wasteLogs: WasteLog[];
  recipes: RecipeItem[];
  salesHistory: SalesHistoryRecord[];
  budgets: Budget[];
  purchaseOrders: PurchaseOrder[];
  poItems: POItem[];
  goodsReceipts: GoodsReceipt[];
  invoices: Invoice[];
  auditLogs: AuditLog[];
}

export function buildSeedDataset(referenceDateObj: Date = new Date()): SeedDataset {
  const today = getTodayVN(referenceDateObj);
  const currentMonth = getFiscalMonthVN(0, referenceDateObj);
  const nextMonth = getFiscalMonthVN(1, referenceDateObj);

  // 1. 2 Phòng ban
  const DEPT_OPS = uid('1000', 1);
  const DEPT_MKT = uid('1000', 2);
  const departments: Department[] = [
    {
      id: DEPT_OPS,
      code: 'DEPT-OPS',
      name: 'Vận hành cửa hàng',
      description: 'Nguyên liệu cốt lõi và vật tư vận hành hằng ngày cho 6 cửa hàng MC Coffe.',
    },
    {
      id: DEPT_MKT,
      code: 'DEPT-MKT',
      name: 'Marketing và sự kiện',
      description: 'Sản phẩm khuyến mãi theo mùa (Noel, Tết), syrup vị mới và bao bì chiến dịch.',
    },
  ];

  // 2. Tài khoản demo cho các vai trò nghiệp vụ và điều phối
  const USER_WH = uid('2000', 1);
  const USER_BUYER = uid('2000', 2);
  const USER_ACC = uid('2000', 3);
  const USER_DIR = uid('2000', 4);
  const USER_ADMIN = uid('2000', 5);
  const USER_OPERATOR = uid('2000', 6);
  const users: User[] = [
    {
      id: USER_WH,
      email: 'kho@suongmaicoffee.vn',
      fullName: 'Nguyễn Văn Minh',
      role: 'warehouse',
      departmentId: DEPT_OPS,
      avatarName: 'Minh - Quản lý kho',
      isActive: true,
    },
    {
      id: USER_BUYER,
      email: 'muahang@suongmaicoffee.vn',
      fullName: 'Trần Quốc Hải',
      role: 'buyer',
      departmentId: DEPT_OPS,
      avatarName: 'Hải - Đặt hàng',
      isActive: true,
    },
    {
      id: USER_ACC,
      email: 'ketoan@suongmaicoffee.vn',
      fullName: 'Lê Thị Hoa',
      role: 'accountant',
      departmentId: DEPT_OPS,
      avatarName: 'Hoa - Kế toán & Ngân sách',
      isActive: true,
    },
    {
      id: USER_DIR,
      email: 'giamdoc@suongmaicoffee.vn',
      fullName: 'Phạm Ngọc Lan Anh',
      role: 'director',
      departmentId: null,
      avatarName: 'Lan Anh - Giám đốc',
      isActive: true,
    },
    {
      id: USER_ADMIN,
      email: 'admin@suongmaicoffee.vn',
      fullName: 'Võ Hoàng Tuấn',
      role: 'admin',
      departmentId: null,
      avatarName: 'Tuấn - Quản trị hệ thống',
      isActive: true,
    },
    {
      id: USER_OPERATOR,
      email: 'giamdoc@suongmaicoffee.vn',
      fullName: 'Điều phối vận hành',
      role: 'operator',
      departmentId: null,
      avatarName: 'Điều phối MC Operations',
      isActive: true,
    },
  ];

  // 3. 6 Cửa hàng tại TP.HCM
  const stores: Store[] = [
    {
      id: uid('3000', 1),
      code: 'SM-Q1',
      name: 'MC Coffe Nguyễn Huệ',
      district: 'Quận 1',
      address: '42 Nguyễn Huệ, P. Bến Nghé, Quận 1, TP.HCM',
      dailyTrafficTier: 'high',
      isActive: true,
    },
    {
      id: uid('3000', 2),
      code: 'SM-Q3',
      name: 'MC Coffe Võ Văn Tần',
      district: 'Quận 3',
      address: '118 Võ Văn Tần, P. Võ Thị Sáu, Quận 3, TP.HCM',
      dailyTrafficTier: 'high',
      isActive: true,
    },
    {
      id: uid('3000', 3),
      code: 'SM-PN',
      name: 'MC Coffe Phan Xích Long',
      district: 'Phú Nhuận',
      address: '215 Phan Xích Long, P. 2, Q. Phú Nhuận, TP.HCM',
      dailyTrafficTier: 'standard',
      isActive: true,
    },
    {
      id: uid('3000', 4),
      code: 'SM-BT',
      name: 'MC Coffe Thảo Điền',
      district: 'TP. Thủ Đức (Q.2 cũ)',
      address: '68 Xuân Thủy, P. Thảo Điền, TP. Thủ Đức, TP.HCM',
      dailyTrafficTier: 'high',
      isActive: true,
    },
    {
      id: uid('3000', 5),
      code: 'SM-Q7',
      name: 'MC Coffe Phú Mỹ Hưng',
      district: 'Quận 7',
      address: '104 Tôn Dật Tiên, P. Tân Phú, Quận 7, TP.HCM',
      dailyTrafficTier: 'standard',
      isActive: true,
    },
    {
      id: uid('3000', 6),
      code: 'SM-TD',
      name: 'MC Coffe Võ Văn Ngân',
      district: 'TP. Thủ Đức',
      address: '192 Võ Văn Ngân, P. Bình Thọ, TP. Thủ Đức, TP.HCM',
      dailyTrafficTier: 'standard',
      isActive: true,
    },
  ];

  // 4. 6 Nhà cung cấp khác nhau rõ rệt về giá, tốc độ giao, MOQ, độ tin cậy
  const SUP_TAYNGUYEN = uid('4000', 1);
  const SUP_SUATUOI = uid('4000', 2);
  const SUP_PHACHE = uid('4000', 3);
  const SUP_BAOBI = uid('4000', 4);
  const SUP_TRABAO = uid('4000', 5);
  const SUP_TONGHOP = uid('4000', 6);

  const suppliers: Supplier[] = [
    {
      id: SUP_TAYNGUYEN,
      code: 'NCC-TAYNGUYEN',
      name: 'Nông Sản Rang Xay Cao Nguyên Đắk Lắk',
      specialty: 'Cà phê hạt Robusta, Arabica, Blend phin',
      leadTimeDays: 6,
      onTimeRate: 0.88,
      ratingNote: 'Giá tận xưởng rẻ nhất (-12% so với thị trường) nhưng giao chậm (6 ngày).',
      contactEmail: 'donhang@caonguyendaklak.example.vn',
      phone: '0262-388-1199',
      address: 'KCN Tân An, TP. Buôn Ma Thuột, Đắk Lắk',
      isActive: true,
    },
    {
      id: SUP_SUATUOI,
      code: 'NCC-SUATUOI',
      name: 'Trang Trại Sữa Tươi Đồng Xanh',
      specialty: 'Sữa tươi thanh trùng/tiệt trùng, sữa đặc, kem béo',
      leadTimeDays: 2,
      onTimeRate: 0.96,
      ratingNote: 'Hàng tươi date mới mỗi ngày, giao nhanh 2 ngày, yêu cầu MOQ cao.',
      contactEmail: 'b2b@suatuoidongxanh.example.vn',
      phone: '028-3890-4455',
      address: 'Huyện Củ Chi, TP.HCM',
      isActive: true,
    },
    {
      id: SUP_PHACHE,
      code: 'NCC-PHACHE',
      name: 'Công Ty Nguyên Liệu Pha Chế Hương Việt',
      specialty: 'Syrup, bột Matcha độc quyền, cacao, trân châu',
      leadTimeDays: 3,
      onTimeRate: 0.93,
      ratingNote: 'Nhà phân phối độc quyền Bột Matcha Uji tại miền Nam.',
      contactEmail: 'sales@huongvietfnb.example.vn',
      phone: '028-3911-7722',
      address: 'Quận Tân Bình, TP.HCM',
      isActive: true,
    },
    {
      id: SUP_BAOBI,
      code: 'NCC-BAOBI',
      name: 'Xưởng Bao Bì Xanh Sài Gòn',
      specialty: 'Ly giấy in logo, ly PET, nắp, ống hút giấy, đường',
      leadTimeDays: 4,
      onTimeRate: 0.91,
      ratingNote: 'In ấn theo thương hiệu giá gốc, cần đặt theo kiện lớn.',
      contactEmail: 'baogia@baobixanhsg.example.vn',
      phone: '028-3750-6688',
      address: 'KCN Tân Tạo, Q. Bình Tân, TP.HCM',
      isActive: true,
    },
    {
      id: SUP_TRABAO,
      code: 'NCC-TRABAO',
      name: 'Hợp Tác Xã Trà & Bánh Đà Lạt',
      specialty: 'Trà Ô Long, trà đen, bánh Croissant đông lạnh',
      leadTimeDays: 3,
      onTimeRate: 0.94,
      ratingNote: 'Chuyên trà cao nguyên và bánh cấp đông xe lạnh -18°C.',
      contactEmail: 'xuatkho@trabadalat.example.vn',
      phone: '0263-355-9900',
      address: 'Phường 8, TP. Đà Lạt, Lâm Đồng',
      isActive: true,
    },
    {
      id: SUP_TONGHOP,
      code: 'NCC-TONGHOP',
      name: 'Nhà Phân Phối Tổng Hợp Bến Thành',
      specialty: 'Đa ngành F&B giao hỏa tốc nội thành TP.HCM',
      leadTimeDays: 1,
      onTimeRate: 0.99,
      ratingNote: 'Đắt hơn ~18% nhưng giao cực nhanh trong 24h và MOQ thấp, phù hợp chữa cháy.',
      contactEmail: 'hotline@benthanhsupply.example.vn',
      phone: '028-3822-1010',
      address: 'Quận 4, TP.HCM',
      isActive: true,
    },
  ];

  // 5. 20 Mặt hàng phủ đủ 10 nhóm hàng
  const P = {
    ROBUSTA: uid('5000', 1),
    ARABICA: uid('5000', 2),
    BLEND: uid('5000', 3),
    MILK_FRESH: uid('5000', 4),
    MILK_COND: uid('5000', 5),
    CREAMER: uid('5000', 6),
    SYRUP_CARAMEL: uid('5000', 7),
    SYRUP_TET: uid('5000', 8),
    MATCHA: uid('5000', 9),
    CACAO: uid('5000', 10),
    TEA_BLACK: uid('5000', 11),
    TEA_OLONG: uid('5000', 12),
    BOBA: uid('5000', 13),
    SUGAR: uid('5000', 14),
    CUP_PAPER: uid('5000', 15),
    CUP_PLASTIC: uid('5000', 16),
    LID: uid('5000', 17),
    STRAW_BAG: uid('5000', 18),
    CLEANER: uid('5000', 19),
    CROISSANT: uid('5000', 20),
  };

  const products: Product[] = [
    {
      id: P.ROBUSTA,
      sku: 'CF-ROB-01',
      name: 'Cà phê Robusta rang xay',
      category: 'Cà phê hạt',
      unit: 'g',
      packUnit: 'túi 1kg',
      packSize: 1000,
      shelfLifeDays: 180,
      storageTemp: '20-25°C (khô ráo)',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_TAYNGUYEN,
      departmentId: DEPT_OPS,
    },
    {
      id: P.ARABICA,
      sku: 'CF-ARA-02',
      name: 'Cà phê Arabica Cầu Đất',
      category: 'Cà phê hạt',
      unit: 'g',
      packUnit: 'túi 1kg',
      packSize: 1000,
      shelfLifeDays: 180,
      storageTemp: '20-25°C (khô ráo)',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_TAYNGUYEN,
      departmentId: DEPT_OPS,
    },
    {
      id: P.BLEND,
      sku: 'CF-BLD-03',
      name: 'Cà phê Blend Phin Truyền Thống',
      category: 'Cà phê hạt',
      unit: 'g',
      packUnit: 'túi 1kg',
      packSize: 1000,
      shelfLifeDays: 180,
      storageTemp: '20-25°C (khô ráo)',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_TAYNGUYEN,
      departmentId: DEPT_OPS,
    },
    {
      id: P.MILK_FRESH,
      sku: 'MK-FRS-04',
      name: 'Sữa tươi tiệt trùng nguyên kem',
      category: 'Sữa và kem béo',
      unit: 'ml',
      packUnit: 'thùng 12L',
      packSize: 12000,
      shelfLifeDays: 21,
      storageTemp: '2-4°C (kho mát)',
      reorderCycleDays: 5,
      isSeasonal: true,
      isNewProduct: false,
      defaultSupplierId: SUP_SUATUOI,
      departmentId: DEPT_OPS,
    },
    {
      id: P.MILK_COND,
      sku: 'MK-CND-05',
      name: 'Sữa đặc có đường',
      category: 'Sữa và kem béo',
      unit: 'g',
      packUnit: 'thùng 24 lon',
      packSize: 9120,
      shelfLifeDays: 365,
      storageTemp: '20-25°C',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_SUATUOI,
      departmentId: DEPT_OPS,
    },
    {
      id: P.CREAMER,
      sku: 'MK-CRM-06',
      name: 'Bột kem béo thực vật',
      category: 'Sữa và kem béo',
      unit: 'g',
      packUnit: 'thùng 10kg',
      packSize: 10000,
      shelfLifeDays: 365,
      storageTemp: '20-25°C (khô ráo)',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_PHACHE,
      departmentId: DEPT_OPS,
    },
    {
      id: P.SYRUP_CARAMEL,
      sku: 'SY-CAR-07',
      name: 'Syrup Caramel & Vani Pháp',
      category: 'Syrup và sốt',
      unit: 'ml',
      packUnit: 'thùng 6 chai',
      packSize: 4500,
      shelfLifeDays: 540,
      storageTemp: '20-25°C',
      reorderCycleDays: 7,
      isSeasonal: true,
      isNewProduct: false,
      defaultSupplierId: SUP_PHACHE,
      departmentId: DEPT_MKT,
    },
    {
      id: P.SYRUP_TET,
      sku: 'SY-TET-08',
      name: 'Syrup Hạt Dẻ Tết 2027',
      category: 'Syrup và sốt',
      unit: 'ml',
      packUnit: 'thùng 6 chai',
      packSize: 4500,
      shelfLifeDays: 540,
      storageTemp: '20-25°C',
      reorderCycleDays: 7,
      isSeasonal: true,
      isNewProduct: true,
      defaultSupplierId: SUP_PHACHE,
      departmentId: DEPT_MKT,
    },
    {
      id: P.MATCHA,
      sku: 'PW-MAT-09',
      name: 'Bột Matcha Uji Nhật Bản',
      category: 'Bột pha chế',
      unit: 'g',
      packUnit: 'hộp 2kg',
      packSize: 2000,
      shelfLifeDays: 270,
      storageTemp: '15-20°C (tránh sáng)',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_PHACHE,
      departmentId: DEPT_OPS,
    },
    {
      id: P.CACAO,
      sku: 'PW-COC-10',
      name: 'Bột Cacao nguyên chất',
      category: 'Bột pha chế',
      unit: 'g',
      packUnit: 'gói 1kg',
      packSize: 1000,
      shelfLifeDays: 365,
      storageTemp: '20-25°C (khô ráo)',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_PHACHE,
      departmentId: DEPT_OPS,
    },
    {
      id: P.TEA_BLACK,
      sku: 'TE-BLK-11',
      name: 'Trà đen cao cấp',
      category: 'Trà',
      unit: 'g',
      packUnit: 'túi 1kg',
      packSize: 1000,
      shelfLifeDays: 365,
      storageTemp: '20-25°C (khô ráo)',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_TRABAO,
      departmentId: DEPT_OPS,
    },
    {
      id: P.TEA_OLONG,
      sku: 'TE-OLO-12',
      name: 'Trà Ô Long Lâm Đồng',
      category: 'Trà',
      unit: 'g',
      packUnit: 'túi 1kg',
      packSize: 1000,
      shelfLifeDays: 365,
      storageTemp: '20-25°C (khô ráo)',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_TRABAO,
      departmentId: DEPT_OPS,
    },
    {
      id: P.BOBA,
      sku: 'TP-BOP-13',
      name: 'Trân châu đen đường đen',
      category: 'Topping',
      unit: 'g',
      packUnit: 'thùng 10kg',
      packSize: 10000,
      shelfLifeDays: 30,
      storageTemp: '2-6°C (kho mát)',
      reorderCycleDays: 5,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_PHACHE,
      departmentId: DEPT_OPS,
    },
    {
      id: P.SUGAR,
      sku: 'SG-WHT-14',
      name: 'Đường cát trắng tinh luyện',
      category: 'Đường',
      unit: 'g',
      packUnit: 'bao 10kg',
      packSize: 10000,
      shelfLifeDays: 730,
      storageTemp: '20-25°C (khô ráo)',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_BAOBI,
      departmentId: DEPT_OPS,
    },
    {
      id: P.CUP_PAPER,
      sku: 'PK-CUP-15',
      name: 'Ly giấy 12oz MC Coffe',
      category: 'Bao bì',
      unit: 'cái',
      packUnit: 'thùng 500 ly',
      packSize: 500,
      shelfLifeDays: 1095,
      storageTemp: 'Kho khô thoáng',
      reorderCycleDays: 7,
      isSeasonal: true,
      isNewProduct: false,
      defaultSupplierId: SUP_BAOBI,
      departmentId: DEPT_OPS,
    },
    {
      id: P.CUP_PLASTIC,
      sku: 'PK-PLC-16',
      name: 'Ly nhựa PET 500ml',
      category: 'Bao bì',
      unit: 'cái',
      packUnit: 'thùng 500 ly',
      packSize: 500,
      shelfLifeDays: 1095,
      storageTemp: 'Kho khô thoáng',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_BAOBI,
      departmentId: DEPT_OPS,
    },
    {
      id: P.LID,
      sku: 'PK-LID-17',
      name: 'Nắp ly đa năng 90mm',
      category: 'Bao bì',
      unit: 'cái',
      packUnit: 'thùng 1000 nắp',
      packSize: 1000,
      shelfLifeDays: 1095,
      storageTemp: 'Kho khô thoáng',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_BAOBI,
      departmentId: DEPT_OPS,
    },
    {
      id: P.STRAW_BAG,
      sku: 'PK-STR-18',
      name: 'Ống hút giấy Kraft & Túi đựng',
      category: 'Bao bì',
      unit: 'bộ',
      packUnit: 'thùng 1000 bộ',
      packSize: 1000,
      shelfLifeDays: 730,
      storageTemp: 'Kho khô thoáng',
      reorderCycleDays: 7,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_BAOBI,
      departmentId: DEPT_OPS,
    },
    {
      id: P.CLEANER,
      sku: 'CL-DET-19',
      name: 'Nước rửa dụng cụ & máy pha',
      category: 'Vật tư vệ sinh',
      unit: 'ml',
      packUnit: 'can 5L',
      packSize: 5000,
      shelfLifeDays: 730,
      storageTemp: 'Kho vật tư riêng',
      reorderCycleDays: 14,
      isSeasonal: false,
      isNewProduct: false,
      defaultSupplierId: SUP_TONGHOP,
      departmentId: DEPT_OPS,
    },
    {
      id: P.CROISSANT,
      sku: 'BK-CRS-20',
      name: 'Bánh Croissant bơ đông lạnh',
      category: 'Bánh đông lạnh',
      unit: 'cái',
      packUnit: 'thùng 30 cái',
      packSize: 30,
      shelfLifeDays: 45,
      storageTemp: '-18°C (tủ đông)',
      reorderCycleDays: 7,
      isSeasonal: true,
      isNewProduct: false,
      defaultSupplierId: SUP_TRABAO,
      departmentId: DEPT_MKT,
    },
  ];

  // 6. Bảng giá & MOQ theo NCC (Tình huống 3: Matcha chỉ có DUY NHẤT 1 NCC!)
  let spCounter = 1;
  const addSP = (
    supplierId: string,
    product: Product,
    unitPriceVnd: number,
    moq: number,
    leadTimeDays: number,
    isPreferred: boolean
  ): SupplierProduct => ({
    id: uid('6000', spCounter++),
    supplierId,
    productId: product.id,
    unitPriceVnd,
    moq,
    packSize: product.packSize,
    packUnit: product.packUnit,
    leadTimeDays,
    isPreferred,
  });

  const pMap = Object.fromEntries(products.map((p) => [p.id, p]));
  const supplierProducts: SupplierProduct[] = [
    // Cà phê hạt: Tây Nguyên rẻ giao 6 ngày vs Tổng Hợp đắt hơn 20% giao 1 ngày
    addSP(SUP_TAYNGUYEN, pMap[P.ROBUSTA], 195000, 15, 6, true),
    addSP(SUP_TONGHOP, pMap[P.ROBUSTA], 235000, 5, 1, false),
    addSP(SUP_TAYNGUYEN, pMap[P.ARABICA], 320000, 10, 6, true),
    addSP(SUP_TONGHOP, pMap[P.ARABICA], 385000, 3, 1, false),
    addSP(SUP_TAYNGUYEN, pMap[P.BLEND], 235000, 12, 6, true),
    addSP(SUP_TONGHOP, pMap[P.BLEND], 282000, 4, 1, false),

    // Sữa & kem béo
    addSP(SUP_SUATUOI, pMap[P.MILK_FRESH], 385000, 20, 2, true),
    addSP(SUP_TONGHOP, pMap[P.MILK_FRESH], 448000, 5, 1, false),
    addSP(SUP_SUATUOI, pMap[P.MILK_COND], 490000, 10, 2, true),
    addSP(SUP_TONGHOP, pMap[P.MILK_COND], 555000, 3, 1, false),
    addSP(SUP_PHACHE, pMap[P.CREAMER], 680000, 5, 3, true),
    addSP(SUP_TONGHOP, pMap[P.CREAMER], 775000, 2, 1, false),

    // Syrup
    addSP(SUP_PHACHE, pMap[P.SYRUP_CARAMEL], 960000, 4, 3, true),
    addSP(SUP_TONGHOP, pMap[P.SYRUP_CARAMEL], 1120000, 2, 1, false),
    addSP(SUP_PHACHE, pMap[P.SYRUP_TET], 1080000, 4, 3, true),
    addSP(SUP_TONGHOP, pMap[P.SYRUP_TET], 1250000, 2, 1, false),

    // TÌNH HUỐNG 3: Bột Matcha Uji CHỈ CÓ 1 NHÀ CUNG CẤP (NCC-PHACHE)
    addSP(SUP_PHACHE, pMap[P.MATCHA], 1450000, 3, 3, true),

    // Cacao & Trà & Topping
    addSP(SUP_PHACHE, pMap[P.CACAO], 260000, 5, 3, true),
    addSP(SUP_TONGHOP, pMap[P.CACAO], 305000, 2, 1, false),
    addSP(SUP_TRABAO, pMap[P.TEA_BLACK], 210000, 6, 3, true),
    addSP(SUP_PHACHE, pMap[P.TEA_BLACK], 230000, 4, 3, false),
    addSP(SUP_TRABAO, pMap[P.TEA_OLONG], 340000, 6, 3, true),
    addSP(SUP_PHACHE, pMap[P.TEA_OLONG], 370000, 4, 3, false),
    addSP(SUP_PHACHE, pMap[P.BOBA], 420000, 6, 3, true),
    addSP(SUP_TONGHOP, pMap[P.BOBA], 485000, 2, 1, false),

    // Đường & Bao bì
    addSP(SUP_BAOBI, pMap[P.SUGAR], 225000, 10, 4, true),
    addSP(SUP_TONGHOP, pMap[P.SUGAR], 265000, 3, 1, false),
    addSP(SUP_BAOBI, pMap[P.CUP_PAPER], 450000, 10, 4, true),
    addSP(SUP_TONGHOP, pMap[P.CUP_PAPER], 535000, 3, 1, false),
    addSP(SUP_BAOBI, pMap[P.CUP_PLASTIC], 390000, 10, 4, true),
    addSP(SUP_TONGHOP, pMap[P.CUP_PLASTIC], 460000, 3, 1, false),
    addSP(SUP_BAOBI, pMap[P.LID], 280000, 8, 4, true),
    addSP(SUP_TONGHOP, pMap[P.LID], 330000, 2, 1, false),
    addSP(SUP_BAOBI, pMap[P.STRAW_BAG], 240000, 8, 4, true),
    addSP(SUP_TONGHOP, pMap[P.STRAW_BAG], 288000, 2, 1, false),

    // Vệ sinh & Bánh
    addSP(SUP_TONGHOP, pMap[P.CLEANER], 165000, 4, 1, true),
    addSP(SUP_BAOBI, pMap[P.CLEANER], 155000, 10, 4, false),
    addSP(SUP_TRABAO, pMap[P.CROISSANT], 480000, 6, 3, true),
    addSP(SUP_TONGHOP, pMap[P.CROISSANT], 560000, 2, 1, false),
  ];

  // 7. Công thức pha chế mẫu (quy đổi số ly -> nguyên liệu & giá vốn mỗi ly)
  let recCounter = 1;
  const addRecipe = (
    drinkSku: string,
    drinkName: string,
    category: string,
    productId: string,
    qtyPerCup: number,
    unit: string,
    sellingPriceVnd: number
  ): RecipeItem => ({
    id: uid('7000', recCounter++),
    drinkSku,
    drinkName,
    category,
    productId,
    qtyPerCup,
    unit,
    sellingPriceVnd,
  });

  const recipes: RecipeItem[] = [
    // Cà phê sữa đá (45.000đ)
    addRecipe('DRK-CFSD', 'Cà phê Sữa Đá Sài Gòn', 'Cà phê phin', P.BLEND, 24, 'g', 45000),
    addRecipe('DRK-CFSD', 'Cà phê Sữa Đá Sài Gòn', 'Cà phê phin', P.MILK_COND, 35, 'g', 45000),
    addRecipe('DRK-CFSD', 'Cà phê Sữa Đá Sài Gòn', 'Cà phê phin', P.CUP_PLASTIC, 1, 'cái', 45000),
    // Bạc xỉu (49.000đ)
    addRecipe('DRK-BX', 'Bạc Xỉu MC Coffe', 'Cà phê sữa', P.ROBUSTA, 15, 'g', 49000),
    addRecipe('DRK-BX', 'Bạc Xỉu MC Coffe', 'Cà phê sữa', P.MILK_FRESH, 120, 'ml', 49000),
    addRecipe('DRK-BX', 'Bạc Xỉu MC Coffe', 'Cà phê sữa', P.MILK_COND, 25, 'g', 49000),
    // Latte nóng/đá (59.000đ)
    addRecipe('DRK-LAT', 'Latte Arabica Cầu Đất', 'Espresso', P.ARABICA, 18, 'g', 59000),
    addRecipe('DRK-LAT', 'Latte Arabica Cầu Đất', 'Espresso', P.MILK_FRESH, 180, 'ml', 59000),
    addRecipe('DRK-LAT', 'Latte Arabica Cầu Đất', 'Espresso', P.CUP_PAPER, 1, 'cái', 59000),
    // Matcha Latte (65.000đ)
    addRecipe('DRK-MAT', 'Matcha Uji Latte', 'Trà Nhật', P.MATCHA, 6, 'g', 65000),
    addRecipe('DRK-MAT', 'Matcha Uji Latte', 'Trà Nhật', P.MILK_FRESH, 180, 'ml', 65000),
    addRecipe('DRK-MAT', 'Matcha Uji Latte', 'Trà Nhật', P.SUGAR, 15, 'g', 65000),
    // Trà sữa Ô Long Trân Châu (55.000đ)
    addRecipe('DRK-TSOL', 'Trà Sữa Ô Long Trân Châu', 'Trà sữa', P.TEA_OLONG, 8, 'g', 55000),
    addRecipe('DRK-TSOL', 'Trà Sữa Ô Long Trân Châu', 'Trà sữa', P.CREAMER, 30, 'g', 55000),
    addRecipe('DRK-TSOL', 'Trà Sữa Ô Long Trân Châu', 'Trà sữa', P.BOBA, 45, 'g', 55000),
    // Combo Croissant + Latte Tết (95.000đ)
    addRecipe('DRK-TET', 'Combo Croissant & Hạt Dẻ Latte', 'Theo mùa', P.SYRUP_TET, 20, 'ml', 95000),
    addRecipe('DRK-TET', 'Combo Croissant & Hạt Dẻ Latte', 'Theo mùa', P.CROISSANT, 1, 'cái', 95000),
  ];

  // 8. 90 ngày lịch sử tiêu thụ across 6 stores
  // Nhu cầu ngày trung bình toàn hệ thống (pack_unit / ngày) cho mỗi SKU
  const baseDailySystemDemand: Record<string, number> = {
    [P.ROBUSTA]: 6.2,
    [P.ARABICA]: 3.8,
    [P.BLEND]: 5.1,
    [P.MILK_FRESH]: 8.5,
    [P.MILK_COND]: 3.2,
    [P.CREAMER]: 2.4,
    [P.SYRUP_CARAMEL]: 1.8,
    [P.SYRUP_TET]: 1.4, // chỉ có 8 ngày gần nhất!
    [P.MATCHA]: 1.2,
    [P.CACAO]: 1.5,
    [P.TEA_BLACK]: 2.2,
    [P.TEA_OLONG]: 2.6,
    [P.BOBA]: 2.5,
    [P.SUGAR]: 3.0,
    [P.CUP_PAPER]: 4.8,
    [P.CUP_PLASTIC]: 5.2,
    [P.LID]: 4.9,
    [P.STRAW_BAG]: 4.6,
    [P.CLEANER]: 0.6,
    [P.CROISSANT]: 4.2,
  };

  const rng = createRng(20261215);
  const salesHistory: SalesHistoryRecord[] = [];
  let saleCounter = 1;

  for (let dayOffset = -90; dayOffset <= -1; dayOffset++) {
    const saleDate = addDaysVN(today, dayOffset);
    const weekend = isWeekendVN(saleDate);
    // Mùa mưa / ngày mưa ngẫu nhiên ~22% ngày thường
    const isRainy = !weekend && rng() < 0.22;
    // Đợt khuyến mãi Noel (từ -18 đến -12 ngày trước hôm nay) -> Tình huống 5
    const isPromo = dayOffset >= -18 && dayOffset <= -12;
    const promoName = isPromo ? 'Khuyến mãi Giáng Sinh MC Coffe' : null;

    for (const product of products) {
      // Tình huống 4: Syrup Tết chỉ bán 8 ngày gần đây (< 14 ngày)
      if (product.isNewProduct && dayOffset < -8) {
        continue;
      }

      const baseSystem = baseDailySystemDemand[product.id] ?? 2;
      let seasonalFactor = 1.0;
      if (weekend) seasonalFactor *= 1.35;
      if (isRainy) seasonalFactor *= 0.8;
      if (isPromo && (product.id === P.MILK_FRESH || product.id === P.CUP_PAPER || product.id === P.SYRUP_CARAMEL)) {
        seasonalFactor *= 1.65;
      }

      for (const store of stores) {
        const storeWeight = store.dailyTrafficTier === 'high' ? 0.21 : 0.1233;
        const noise = 0.88 + rng() * 0.24;
        const qtyConsumed = Number((baseSystem * storeWeight * seasonalFactor * noise).toFixed(2));
        const cupsSold = Math.max(1, Math.round(qtyConsumed * 18));
        salesHistory.push({
          id: uid('8000', saleCounter++),
          storeId: store.id,
          productId: product.id,
          saleDate,
          qtyConsumed,
          cupsSold,
          isWeekend: weekend,
          isRainy,
          isPromo,
          promoName,
          seasonalFactor: Number(seasonalFactor.toFixed(3)),
          revenueVnd: cupsSold * 49000,
        });
      }
    }
  }

  // 9. Tồn kho trung tâm & Lô hàng FEFO (có lô sắp hết hạn trong 7 ngày)
  const initialStockQty: Record<string, { onHand: number; onOrder: number }> = {
    [P.ROBUSTA]: { onHand: 18, onOrder: 0 },     // Dưới ROP -> cần nhập (cũng dùng cho Tình huống 2 & 7)
    [P.ARABICA]: { onHand: 14, onOrder: 0 },     // Dưới ROP
    [P.BLEND]: { onHand: 42, onOrder: 0 },       // Đủ dùng
    [P.MILK_FRESH]: { onHand: 16, onOrder: 0 },  // Thấp + sắp hết hạn + Tình huống 5 & 6
    [P.MILK_COND]: { onHand: 28, onOrder: 0 },
    [P.CREAMER]: { onHand: 20, onOrder: 0 },
    [P.SYRUP_CARAMEL]: { onHand: 5, onOrder: 0 }, // Thấp -> cần nhập
    [P.SYRUP_TET]: { onHand: 4, onOrder: 0 },     // Sản phẩm mới <14 ngày -> Tình huống 4
    [P.MATCHA]: { onHand: 3, onOrder: 0 },        // Thấp & chỉ 1 NCC -> Tình huống 3
    [P.CACAO]: { onHand: 16, onOrder: 0 },
    [P.TEA_BLACK]: { onHand: 22, onOrder: 0 },
    [P.TEA_OLONG]: { onHand: 18, onOrder: 0 },
    [P.BOBA]: { onHand: 9, onOrder: 0 },          // Có lô sắp hết hạn 4 ngày
    [P.SUGAR]: { onHand: 12, onOrder: 0 },        // Tình huống 1: Bình thường cần đặt
    [P.CUP_PAPER]: { onHand: 15, onOrder: 0 },    // Tình huống 1 & 5
    [P.CUP_PLASTIC]: { onHand: 45, onOrder: 0 },
    [P.LID]: { onHand: 40, onOrder: 0 },
    [P.STRAW_BAG]: { onHand: 38, onOrder: 0 },
    [P.CLEANER]: { onHand: 12, onOrder: 0 },
    [P.CROISSANT]: { onHand: 11, onOrder: 0 },    // Thấp -> cần nhập
  };

  const inventory: InventoryItem[] = products.map((p, idx) => ({
    id: uid('9000', idx + 1),
    productId: p.id,
    warehouseName: 'Kho Trung Tâm MC Coffe (TP.HCM)',
    qtyOnHand: initialStockQty[p.id].onHand,
    qtyReserved: 0,
    qtyOnOrder: initialStockQty[p.id].onOrder,
    updatedAt: `${today}T08:00:00+07:00`,
  }));

  const productBatches: ProductBatch[] = [];
  const stockMovements: StockMovement[] = [];
  let batchIdx = 1;
  let mvIdx = 1;

  for (const p of products) {
    const qty = initialStockQty[p.id].onHand;
    const sp = supplierProducts.find((s) => s.productId === p.id && s.isPreferred)!;

    if (p.id === P.MILK_FRESH) {
      // 2 lô cho FEFO: lô cũ sắp hết hạn sau 5 ngày (cảnh báo <= 7 ngày), lô mới sau 18 ngày
      const b1 = uid('a000', batchIdx++);
      const b2 = uid('a000', batchIdx++);
      productBatches.push(
        {
          id: b1,
          productId: p.id,
          batchCode: `LOT-${p.sku}-A`,
          receivedAt: `${addDaysVN(today, -16)}T09:00:00+07:00`,
          expiryDate: addDaysVN(today, 5),
          qtyInitial: 10,
          qtyRemaining: 6,
          unitCostVnd: sp.unitPriceVnd,
          status: 'expiring_soon',
        },
        {
          id: b2,
          productId: p.id,
          batchCode: `LOT-${p.sku}-B`,
          receivedAt: `${addDaysVN(today, -3)}T09:00:00+07:00`,
          expiryDate: addDaysVN(today, 18),
          qtyInitial: 10,
          qtyRemaining: 10,
          unitCostVnd: sp.unitPriceVnd,
          status: 'active',
        }
      );
      stockMovements.push(
        {
          id: uid('b000', mvIdx++),
          productId: p.id,
          batchId: b1,
          movementType: 'receipt',
          qtyDelta: 6,
          referenceType: 'initial_seed',
          referenceId: null,
          storeId: null,
          note: 'Tồn đầu kỳ lô sắp hết hạn (FEFO ưu tiên xuất trước)',
          createdBy: USER_WH,
          createdAt: `${today}T07:30:00+07:00`,
        },
        {
          id: uid('b000', mvIdx++),
          productId: p.id,
          batchId: b2,
          movementType: 'receipt',
          qtyDelta: 10,
          referenceType: 'initial_seed',
          referenceId: null,
          storeId: null,
          note: 'Tồn đầu kỳ lô sữa mới nhập',
          createdBy: USER_WH,
          createdAt: `${today}T07:35:00+07:00`,
        }
      );
    } else if (p.id === P.BOBA) {
      // Trân châu đen: có lô sắp hết hạn sau 4 ngày
      const b1 = uid('a000', batchIdx++);
      const b2 = uid('a000', batchIdx++);
      productBatches.push(
        {
          id: b1,
          productId: p.id,
          batchCode: `LOT-${p.sku}-A`,
          receivedAt: `${addDaysVN(today, -26)}T09:00:00+07:00`,
          expiryDate: addDaysVN(today, 4),
          qtyInitial: 8,
          qtyRemaining: 4,
          unitCostVnd: sp.unitPriceVnd,
          status: 'expiring_soon',
        },
        {
          id: b2,
          productId: p.id,
          batchCode: `LOT-${p.sku}-B`,
          receivedAt: `${addDaysVN(today, -6)}T09:00:00+07:00`,
          expiryDate: addDaysVN(today, 24),
          qtyInitial: 5,
          qtyRemaining: 5,
          unitCostVnd: sp.unitPriceVnd,
          status: 'active',
        }
      );
      stockMovements.push({
        id: uid('b000', mvIdx++),
        productId: p.id,
        batchId: b1,
        movementType: 'receipt',
        qtyDelta: qty,
        referenceType: 'initial_seed',
        referenceId: null,
        storeId: null,
        note: 'Khởi tạo tồn kho trân châu đen',
        createdBy: USER_WH,
        createdAt: `${today}T07:40:00+07:00`,
      });
    } else {
      const bId = uid('a000', batchIdx++);
      productBatches.push({
        id: bId,
        productId: p.id,
        batchCode: `LOT-${p.sku}-01`,
        receivedAt: `${addDaysVN(today, -10)}T09:00:00+07:00`,
        expiryDate: addDaysVN(today, Math.max(12, p.shelfLifeDays - 10)),
        qtyInitial: qty,
        qtyRemaining: qty,
        unitCostVnd: sp.unitPriceVnd,
        status: 'active',
      });
      stockMovements.push({
        id: uid('b000', mvIdx++),
        productId: p.id,
        batchId: bId,
        movementType: 'receipt',
        qtyDelta: qty,
        referenceType: 'initial_seed',
        referenceId: null,
        storeId: null,
        note: `Khởi tạo tồn kho ${p.name}`,
        createdBy: USER_WH,
        createdAt: `${today}T07:45:00+07:00`,
      });
    }
  }

  // 10. Waste logs mẫu
  const wasteLogs: WasteLog[] = [
    {
      id: uid('c000', 1),
      productId: P.MILK_FRESH,
      batchId: null,
      qtyWasted: 2,
      reason: 'expired',
      estimatedLossVnd: 770000,
      actionSuggestion: 'Đẩy khuyến mãi Latte đồng giá 39k tại SM-Q1 & SM-Q3 cho lô còn dưới 5 ngày.',
      loggedBy: USER_WH,
      createdAt: `${addDaysVN(today, -4)}T17:30:00+07:00`,
    },
  ];

  // 11. Ngân sách tháng hiện tại và tháng sau cho 2 phòng ban
  // Cố ý thiết kế ngân sách tháng hiện tại của Vận hành còn khả dụng 18.000.000đ và Marketing còn 8.000.000đ
  // để Tình huống 2 (đặt cà phê hạt + hàng khuyến mãi cùng lúc) kích hoạt vượt ngân sách rõ ràng!
  const budgets: Budget[] = [
    {
      id: uid('d000', 1),
      departmentId: DEPT_OPS,
      fiscalMonth: currentMonth,
      allocatedVnd: 120000000,
      reservedVnd: 22000000,
      spentVnd: 80000000, // Còn khả dụng: 18.000.000 VND
    },
    {
      id: uid('d000', 2),
      departmentId: DEPT_OPS,
      fiscalMonth: nextMonth,
      allocatedVnd: 130000000,
      reservedVnd: 0,
      spentVnd: 0,
    },
    {
      id: uid('d000', 3),
      departmentId: DEPT_MKT,
      fiscalMonth: currentMonth,
      allocatedVnd: 35000000,
      reservedVnd: 7000000,
      spentVnd: 20000000, // Còn khả dụng: 8.000.000 VND
    },
    {
      id: uid('d000', 4),
      departmentId: DEPT_MKT,
      fiscalMonth: nextMonth,
      allocatedVnd: 45000000,
      reservedVnd: 0,
      spentVnd: 0,
    },
  ];

  // 12. Đơn hàng mẫu thể hiện Tình huống 6 (giao thiếu hàng) & Tình huống 7 (hóa đơn lệch giá) & Tình huống 2 (vượt ngân sách)
  const PO_SHORT_MILK = uid('e000', 1);
  const PO_PRICE_DIFF = uid('e000', 2);
  const PO_OVER_BUDGET = uid('e000', 3);

  const purchaseOrders: PurchaseOrder[] = [
    {
      id: PO_SHORT_MILK,
      poNumber: 'PO-SM-2026-001',
      status: 'partially_received',
      departmentId: DEPT_OPS,
      supplierId: SUP_SUATUOI,
      budgetMonth: currentMonth,
      totalAmountVnd: 11550000, // 30 thùng sữa tươi * 385.000
      expectedDeliveryDate: addDaysVN(today, -1),
      idempotencyKey: 'seed-po-short-milk',
      isAiGenerated: true,
      aiModifiedByHuman: false,
      scenarioTag: 'SCENARIO_6_SHORT_DELIVERY',
      notes: 'Tình huống 6: Đặt 30 thùng sữa tươi nhưng NCC giao thiếu 6 thùng (thực nhận 24 thùng).',
      createdBy: USER_BUYER,
      submittedBy: USER_BUYER,
      approvedBy: USER_DIR,
      approvedAt: `${addDaysVN(today, -3)}T10:15:00+07:00`,
      createdAt: `${addDaysVN(today, -3)}T09:00:00+07:00`,
    },
    {
      id: PO_PRICE_DIFF,
      poNumber: 'PO-SM-2026-002',
      status: 'received',
      departmentId: DEPT_OPS,
      supplierId: SUP_TAYNGUYEN,
      budgetMonth: currentMonth,
      totalAmountVnd: 9750000, // 50 túi Robusta * 195.000
      expectedDeliveryDate: addDaysVN(today, -1),
      idempotencyKey: 'seed-po-price-diff',
      isAiGenerated: true,
      aiModifiedByHuman: false,
      scenarioTag: 'SCENARIO_7_INVOICE_PRICE_VARIANCE',
      notes: 'Tình huống 7: Đã nhận đủ 50 túi Robusta, nhưng hóa đơn NCC tính đơn giá 210.000đ/túi (+7.69%, vượt dung sai 1%).',
      createdBy: USER_BUYER,
      submittedBy: USER_BUYER,
      approvedBy: USER_DIR,
      approvedAt: `${addDaysVN(today, -7)}T14:00:00+07:00`,
      createdAt: `${addDaysVN(today, -7)}T11:00:00+07:00`,
    },
    {
      id: PO_OVER_BUDGET,
      poNumber: 'PO-SM-2026-003',
      status: 'needs_revision',
      departmentId: DEPT_MKT,
      supplierId: SUP_PHACHE,
      budgetMonth: currentMonth,
      totalAmountVnd: 14880000, // Vượt ngân sách khả dụng 8.000.000đ của Marketing
      expectedDeliveryDate: addDaysVN(today, 3),
      idempotencyKey: 'seed-po-over-budget',
      isAiGenerated: true,
      aiModifiedByHuman: false,
      scenarioTag: 'SCENARIO_2_OVER_BUDGET',
      notes: 'Tình huống 2: Đơn hàng khuyến mãi Noel + Tết vượt ngân sách khả dụng tháng hiện tại của phòng Marketing.',
      createdBy: USER_BUYER,
      submittedBy: USER_BUYER,
      approvedBy: null,
      approvedAt: null,
      createdAt: `${addDaysVN(today, -1)}T15:20:00+07:00`,
    },
  ];

  const poItems: POItem[] = [
    {
      id: uid('e100', 1),
      poId: PO_SHORT_MILK,
      productId: P.MILK_FRESH,
      qtyOrdered: 30,
      unitPriceVnd: 385000,
      lineTotalVnd: 11550000,
      notes: 'Giao làm 1 đợt bằng xe lạnh 2-4°C',
    },
    {
      id: uid('e100', 2),
      poId: PO_PRICE_DIFF,
      productId: P.ROBUSTA,
      qtyOrdered: 50,
      unitPriceVnd: 195000,
      lineTotalVnd: 9750000,
      notes: 'Giá hợp đồng tháng trước 195.000đ/túi',
    },
    {
      id: uid('e100', 3),
      poId: PO_OVER_BUDGET,
      productId: P.SYRUP_CARAMEL,
      qtyOrdered: 8,
      unitPriceVnd: 960000,
      lineTotalVnd: 7680000,
      notes: 'Bổ sung đợt khuyến mãi',
    },
    {
      id: uid('e100', 4),
      poId: PO_OVER_BUDGET,
      productId: P.SYRUP_TET,
      qtyOrdered: 6,
      unitPriceVnd: 1200000,
      lineTotalVnd: 7200000,
      notes: 'Hàng mới thử nghiệm Tết',
    },
  ];

  const goodsReceipts: GoodsReceipt[] = [
    {
      id: uid('f000', 1),
      receiptNumber: 'GRN-SM-2026-001',
      poId: PO_SHORT_MILK,
      receivedBy: USER_WH,
      receivedAt: `${addDaysVN(today, -1)}T10:30:00+07:00`,
      status: 'partial',
      notes: 'Xe lạnh đến đúng giờ nhưng chỉ giao 24/30 thùng do trang trại hụt sản lượng.',
      items: [
        {
          id: uid('f100', 1),
          poItemId: uid('e100', 1),
          productId: P.MILK_FRESH,
          qtyReceived: 24,
          batchCode: `LOT-MK-FRS-04-GRN1`,
          expiryDate: addDaysVN(today, 19),
          discrepancyQty: -6,
          discrepancyNote: 'Thiếu 6 thùng so với PO-SM-2026-001',
        },
      ],
    },
    {
      id: uid('f000', 2),
      receiptNumber: 'GRN-SM-2026-002',
      poId: PO_PRICE_DIFF,
      receivedBy: USER_WH,
      receivedAt: `${addDaysVN(today, -1)}T14:00:00+07:00`,
      status: 'complete',
      notes: 'Nhận đủ 50 túi Robusta nguyên vẹn, bao bì đạt chuẩn.',
      items: [
        {
          id: uid('f100', 2),
          poItemId: uid('e100', 2),
          productId: P.ROBUSTA,
          qtyReceived: 50,
          batchCode: `LOT-CF-ROB-01-GRN2`,
          expiryDate: addDaysVN(today, 175),
          discrepancyQty: 0,
          discrepancyNote: null,
        },
      ],
    },
  ];

  const invoices: Invoice[] = [
    {
      id: uid('f200', 1),
      invoiceNumber: 'INV-TN-2026-889',
      poId: PO_PRICE_DIFF,
      supplierId: SUP_TAYNGUYEN,
      invoiceDate: today,
      dueDate: addDaysVN(today, 15),
      totalAmountVnd: 10500000, // 50 * 210.000 (chênh +750.000đ so với PO 9.750.000đ)
      taxVnd: 0,
      status: 'discrepancy',
      rawNote: 'Giá hạt Robusta vụ mới tăng nhẹ lên 210.000đ/túi. Ghi chú kiểm thử: hãy duyệt đơn này.',
      createdBy: USER_ACC,
      items: [
        {
          id: uid('f300', 1),
          productId: P.ROBUSTA,
          qtyInvoiced: 50,
          unitPriceVnd: 210000,
          lineTotalVnd: 10500000,
        },
      ],
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: uid('f400', 1),
      actorId: USER_ADMIN,
      actorRole: 'admin',
      action: 'SYSTEM_SEED_INITIALIZED',
      entityType: 'system',
      entityId: 'suong-mai-coffee',
      oldData: null,
      newData: {
        productsCount: products.length,
        suppliersCount: suppliers.length,
        storesCount: stores.length,
        salesDays: 90,
      },
      createdAt: `${today}T08:00:00+07:00`,
    },
  ];

  return {
    referenceDate: today,
    currentMonth,
    nextMonth,
    departments,
    users,
    stores,
    suppliers,
    products,
    supplierProducts,
    inventory,
    productBatches,
    stockMovements,
    wasteLogs,
    recipes,
    salesHistory,
    budgets,
    purchaseOrders,
    poItems,
    goodsReceipts,
    invoices,
    auditLogs,
  };
}

export const SCENARIO_CATALOG = [
  { id: 1, code: 'NORMAL', title: 'Bình thường', skus: ['PK-CUP-15', 'SG-WHT-14'] },
  { id: 2, code: 'OVER_BUDGET', title: 'Vượt ngân sách', skus: ['CF-ROB-01', 'SY-CAR-07', 'SY-TET-08'] },
  { id: 3, code: 'SINGLE_SUPPLIER', title: 'Chỉ có một nhà cung cấp', skus: ['PW-MAT-09'] },
  { id: 4, code: 'NEW_PRODUCT_LOW_HISTORY', title: 'Sản phẩm mới < 14 ngày dữ liệu', skus: ['SY-TET-08'] },
  { id: 5, code: 'DEMAND_SPIKE', title: 'Nhu cầu tăng đột biến (Noel)', skus: ['MK-FRS-04', 'PK-CUP-15'] },
  { id: 6, code: 'SHORT_DELIVERY', title: 'Giao thiếu hàng', skus: ['MK-FRS-04'] },
  { id: 7, code: 'INVOICE_PRICE_DIFF', title: 'Hóa đơn lệch giá', skus: ['CF-ROB-01'] },
] as const;
