import { z } from 'zod';

export const UserRoleSchema = z.enum([
  'warehouse',
  'buyer',
  'accountant',
  'director',
  'admin',
  'operator',
]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const POStatusSchema = z.enum([
  'draft',
  'pending_budget_check',
  'needs_revision',
  'pending_approval',
  'approved',
  'sent',
  'partially_received',
  'received',
  'reconciled',
  'paid',
  'rejected',
  'cancelled',
  'needs_human',
]);
export type POStatus = z.infer<typeof POStatusSchema>;

export const MovementTypeSchema = z.enum([
  'receipt',
  'issue_to_store',
  'adjustment',
  'waste',
  'return',
]);
export type MovementType = z.infer<typeof MovementTypeSchema>;

export const BatchStatusSchema = z.enum([
  'active',
  'expiring_soon',
  'expired',
  'depleted',
]);
export type BatchStatus = z.infer<typeof BatchStatusSchema>;

export const WasteReasonSchema = z.enum([
  'expired',
  'damaged',
  'spoilage',
  'quality_reject',
]);
export type WasteReason = z.infer<typeof WasteReasonSchema>;

export interface Department {
  id: string;
  code: string;
  name: string;
  description: string;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  departmentId: string | null;
  avatarName: string;
  isActive: boolean;
}

export interface Store {
  id: string;
  code: string;
  name: string;
  district: string;
  address: string;
  dailyTrafficTier: 'high' | 'standard';
  isActive: boolean;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  specialty: string;
  leadTimeDays: number;
  onTimeRate: number;
  ratingNote: string;
  contactEmail: string;
  phone: string;
  address: string;
  isActive: boolean;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  packUnit: string;
  packSize: number;
  shelfLifeDays: number;
  storageTemp: string;
  reorderCycleDays: number;
  isSeasonal: boolean;
  isNewProduct: boolean;
  defaultSupplierId: string;
  departmentId: string;
}

export interface SupplierProduct {
  id: string;
  supplierId: string;
  productId: string;
  unitPriceVnd: number;
  moq: number;
  packSize: number;
  packUnit: string;
  leadTimeDays: number;
  isPreferred: boolean;
}

export interface InventoryItem {
  id: string;
  productId: string;
  warehouseName: string;
  qtyOnHand: number;
  qtyReserved: number;
  qtyOnOrder: number;
  updatedAt: string;
}

export interface ProductBatch {
  id: string;
  productId: string;
  batchCode: string;
  receivedAt: string;
  expiryDate: string;
  qtyInitial: number;
  qtyRemaining: number;
  unitCostVnd: number;
  status: BatchStatus;
}

export interface StockMovement {
  id: string;
  productId: string;
  batchId: string | null;
  movementType: MovementType;
  qtyDelta: number;
  referenceType: string | null;
  referenceId: string | null;
  storeId: string | null;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface WasteLog {
  id: string;
  productId: string;
  batchId: string | null;
  qtyWasted: number;
  reason: WasteReason;
  estimatedLossVnd: number;
  actionSuggestion: string;
  loggedBy: string;
  createdAt: string;
}

export interface RecipeItem {
  id: string;
  drinkSku: string;
  drinkName: string;
  category: string;
  productId: string;
  qtyPerCup: number;
  unit: string;
  sellingPriceVnd: number;
}

export interface SalesHistoryRecord {
  id: string;
  storeId: string;
  productId: string;
  saleDate: string; // YYYY-MM-DD (Asia/Ho_Chi_Minh)
  qtyConsumed: number; // pack_unit
  cupsSold: number;
  isWeekend: boolean;
  isRainy: boolean;
  isPromo: boolean;
  promoName: string | null;
  seasonalFactor: number;
  revenueVnd: number;
}

export interface Budget {
  id: string;
  departmentId: string;
  fiscalMonth: string; // YYYY-MM
  allocatedVnd: number;
  reservedVnd: number;
  spentVnd: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: POStatus;
  departmentId: string;
  supplierId: string;
  budgetMonth: string;
  totalAmountVnd: number;
  expectedDeliveryDate: string | null;
  idempotencyKey: string | null;
  isAiGenerated: boolean;
  aiModifiedByHuman: boolean;
  scenarioTag: string | null;
  notes: string;
  createdBy: string;
  submittedBy: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
}

export interface POItem {
  id: string;
  poId: string;
  productId: string;
  qtyOrdered: number;
  unitPriceVnd: number;
  lineTotalVnd: number;
  notes: string | null;
}

export interface ApprovalRecord {
  id: string;
  poId: string;
  approverId: string;
  decision: 'approved' | 'rejected' | 'needs_revision';
  comment: string;
  budgetSnapshotVnd: number;
  createdAt: string;
}

export interface GoodsReceipt {
  id: string;
  receiptNumber: string;
  poId: string;
  receivedBy: string;
  receivedAt: string;
  status: 'partial' | 'complete';
  notes: string;
  items: {
    id: string;
    poItemId: string;
    productId: string;
    qtyReceived: number;
    batchCode: string;
    expiryDate: string;
    discrepancyQty: number;
    discrepancyNote: string | null;
  }[];
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  poId: string;
  supplierId: string;
  invoiceDate: string;
  dueDate: string;
  totalAmountVnd: number;
  taxVnd: number;
  status: 'pending' | 'matched' | 'discrepancy' | 'approved_for_payment' | 'paid';
  rawNote: string;
  createdBy: string;
  items: {
    id: string;
    productId: string;
    qtyInvoiced: number;
    unitPriceVnd: number;
    lineTotalVnd: number;
  }[];
}

export interface Payment {
  id: string;
  paymentNumber: string;
  invoiceId: string;
  poId: string;
  amountVnd: number;
  paymentMethod: string;
  status: 'scheduled' | 'completed' | 'failed';
  paidBy: string;
  paidAt: string;
  referenceCode: string;
}

export interface AgentRun {
  id: string;
  runGroupId: string;
  poId: string | null;
  agentName: string;
  stepOrder: number;
  status: 'waiting' | 'running' | 'transferring' | 'completed' | 'error' | 'waiting_approval';
  inputSummary: string;
  outputJson: Record<string, unknown>;
  reasoning: string;
  modelUsed?: string | null;
  confidence: number;
  skillsUsed: { skillName: string; version: string; loadedAt: string }[];
  tokenUsage: number;
  durationMs: number;
  errorMessage: string | null;
  isDemoReplay: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  oldData: Record<string, unknown> | null;
  newData: Record<string, unknown> | null;
  createdAt: string;
}
