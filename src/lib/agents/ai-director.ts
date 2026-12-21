import type { ErpStore } from '@/lib/store/erp-store';
import type { User } from '@/types/domain';

export function getAIDirector(store: ErpStore): User {
  const director = store
    .getSnapshot()
    .users.find((user) => user.role === 'director' && user.isActive);
  if (!director) {
    throw new Error('Không tìm thấy tài khoản AI Giám đốc đang hoạt động.');
  }
  return director;
}

export function approveOrderAsAIDirector(store: ErpStore, poId: string, reason: string) {
  const order = store.getSnapshot().purchaseOrders.find((candidate) => candidate.id === poId);
  if (!order) throw new Error('Không tìm thấy đơn hàng cần AI Giám đốc duyệt.');
  if (order.status !== 'pending_approval') {
    throw new Error(`AI Giám đốc chỉ duyệt đơn đang chờ duyệt; đơn hiện ở trạng thái ${order.status}.`);
  }

  return store.approveOrder(
    getAIDirector(store),
    poId,
    `AI Giám đốc Lan Anh tự động phê duyệt: ${reason}`
  );
}
