import type { User, UserRole } from '@/types/domain';

export type Permission =
  | 'view_inventory'
  | 'adjust_inventory'
  | 'receive_goods'
  | 'run_agents'
  | 'create_edit_po'
  | 'submit_po'
  | 'approve_reject_po'
  | 'view_orders'
  | 'view_budgets'
  | 'manage_budgets'
  | 'manage_invoices'
  | 'record_payments'
  | 'view_audit'
  | 'view_skills'
  | 'view_skill_history'
  | 'reset_demo_data'
  | 'use_director_assistant';

export const ROLE_LABELS: Record<UserRole, string> = {
  warehouse: 'Nhân viên kho',
  buyer: 'Nhân viên mua hàng',
  accountant: 'Kế toán',
  director: 'Giám đốc',
  admin: 'Quản trị',
  operator: 'Điều phối vận hành',
};

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  warehouse: ['view_inventory', 'adjust_inventory', 'receive_goods', 'view_orders', 'view_skills'],
  buyer: [
    'view_inventory',
    'run_agents',
    'create_edit_po',
    'submit_po',
    'view_orders',
    'view_budgets',
    'view_skills',
  ],
  accountant: [
    'view_inventory',
    'view_orders',
    'view_budgets',
    'manage_budgets',
    'manage_invoices',
    'record_payments',
    'view_audit',
    'view_skills',
  ],
  director: [
    'view_inventory',
    'run_agents',
    'view_orders',
    'approve_reject_po',
    'view_budgets',
    'view_audit',
    'view_skills',
    'use_director_assistant',
  ],
  admin: [
    'view_inventory',
    'adjust_inventory',
    'receive_goods',
    'run_agents',
    'create_edit_po',
    'submit_po',
    'approve_reject_po',
    'view_orders',
    'view_budgets',
    'manage_budgets',
    'manage_invoices',
    'record_payments',
    'view_audit',
    'view_skills',
    'view_skill_history',
    'reset_demo_data',
    'use_director_assistant',
  ],
  operator: [
    'view_inventory',
    'adjust_inventory',
    'receive_goods',
    'run_agents',
    'create_edit_po',
    'submit_po',
    'view_orders',
    'view_budgets',
    'manage_budgets',
    'manage_invoices',
    'record_payments',
    'view_audit',
    'view_skills',
    'view_skill_history',
    'use_director_assistant',
  ],
};

export class UnauthorizedError extends Error {
  readonly statusCode = 401;
  constructor(message = 'Bạn cần đăng nhập để thực hiện thao tác này.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends Error {
  readonly statusCode = 403;
  constructor(message = 'Vai trò của bạn không có quyền thực hiện thao tác này.') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function assertAuthenticated(user: User | null | undefined): asserts user is User {
  if (!user || !user.isActive) {
    throw new UnauthorizedError();
  }
}

export function assertPermission(
  user: User | null | undefined,
  permission: Permission
): asserts user is User {
  assertAuthenticated(user);
  if (!hasPermission(user.role, permission)) {
    throw new ForbiddenError(
      `Vai trò "${ROLE_LABELS[user.role]}" không có quyền "${permission}".`
    );
  }
}
