export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';

/**
 * Trả về chuỗi YYYY-MM-DD hiện tại theo múi giờ Asia/Ho_Chi_Minh.
 */
export function getTodayVN(referenceDate: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(referenceDate);
}

/**
 * Cộng/trừ số ngày vào chuỗi YYYY-MM-DD một cách thuần túy (không lệch múi giờ).
 */
export function addDaysVN(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d + deltaDays);
  return new Date(utc).toISOString().slice(0, 10);
}

/**
 * Lấy mã tháng ngân sách YYYY-MM (offsetMonths = 0 cho tháng hiện tại, 1 cho tháng sau).
 */
export function getFiscalMonthVN(offsetMonths = 0, referenceDate: Date = new Date()): string {
  const today = getTodayVN(referenceDate);
  const [y, m] = today.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + offsetMonths, 1));
  return target.toISOString().slice(0, 7);
}

/**
 * Kiểm tra một ngày YYYY-MM-DD có rơi vào cuối tuần (Thứ 7 / Chủ Nhật) hay không.
 */
export function isWeekendVN(dateStr: string): boolean {
  const [y, m, d] = dateStr.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 || day === 6;
}

/**
 * Định dạng tiền tệ VND số nguyên chuẩn Việt Nam.
 */
export function formatVND(amount: number): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

/**
 * Định dạng ngày dd/MM/yyyy.
 */
export function formatDateVN(dateStr: string): string {
  const [y, m, d] = dateStr.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
