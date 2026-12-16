-- =============================================================================
-- SƯƠNG MAI COFFEE - AI PROCUREMENT & SUPPLY CHAIN OFFICE
-- Migration 001: Initial Schema, Constraints, Triggers, RPCs & RLS Policies
-- Múi giờ chuẩn: Asia/Ho_Chi_Minh | Tiền tệ: VND (BIGINT)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. ENUMS
-- -----------------------------------------------------------------------------
CREATE TYPE user_role AS ENUM (
  'warehouse',   -- Nhân viên kho
  'buyer',       -- Nhân viên mua hàng
  'accountant',  -- Kế toán
  'director',    -- Giám đốc
  'admin'        -- Quản trị
);

CREATE TYPE po_status AS ENUM (
  'draft',                -- nháp
  'pending_budget_check', -- chờ kiểm ngân sách
  'needs_revision',       -- cần sửa
  'pending_approval',     -- chờ duyệt
  'approved',             -- đã duyệt
  'sent',                 -- đã gửi
  'partially_received',   -- nhận một phần
  'received',             -- nhận đủ
  'reconciled',           -- đã đối chiếu
  'paid',                 -- đã thanh toán
  'rejected',             -- từ chối
  'cancelled',            -- đã hủy
  'needs_human'           -- cần người xử lý
);

CREATE TYPE movement_type AS ENUM (
  'receipt',        -- nhập kho từ PO
  'issue_to_store', -- xuất cấp cho cửa hàng (FEFO)
  'adjustment',     -- kiểm kê điều chỉnh
  'waste',          -- hủy hàng hết hạn / hư hỏng
  'return'          -- trả hàng NCC
);

CREATE TYPE batch_status AS ENUM (
  'active',
  'expiring_soon',
  'expired',
  'depleted'
);

CREATE TYPE waste_reason AS ENUM (
  'expired',
  'damaged',
  'spoilage',
  'quality_reject'
);

CREATE TYPE approval_decision AS ENUM (
  'approved',
  'rejected',
  'needs_revision'
);

CREATE TYPE invoice_status AS ENUM (
  'pending',
  'matched',
  'discrepancy',
  'approved_for_payment',
  'paid'
);

CREATE TYPE payment_status AS ENUM (
  'scheduled',
  'completed',
  'failed'
);

CREATE TYPE agent_run_status AS ENUM (
  'waiting',
  'running',
  'transferring',
  'completed',
  'error',
  'waiting_approval'
);

-- -----------------------------------------------------------------------------
-- 2. CORE ORGANIZATION & RBAC TABLES
-- -----------------------------------------------------------------------------
CREATE TABLE departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role user_role NOT NULL,
  department_id UUID REFERENCES departments(id) ON DELETE SET NULL,
  avatar_name TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  district TEXT NOT NULL,
  address TEXT NOT NULL,
  daily_traffic_tier TEXT NOT NULL DEFAULT 'standard',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 3. SUPPLIERS & PRODUCTS CATALOG
-- -----------------------------------------------------------------------------
CREATE TABLE suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  specialty TEXT NOT NULL,
  lead_time_days INTEGER NOT NULL CHECK (lead_time_days > 0),
  on_time_rate NUMERIC(5,4) NOT NULL CHECK (on_time_rate >= 0 AND on_time_rate <= 1),
  rating_note TEXT,
  contact_email TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,             -- Đơn vị tiêu chuẩn tính toán (gram, ml, cái, chai, kg)
  pack_unit TEXT NOT NULL,        -- Đơn vị nhập hàng (bao, thùng, hộp, túi, chai)
  pack_size NUMERIC(12,3) NOT NULL CHECK (pack_size > 0),
  shelf_life_days INTEGER NOT NULL CHECK (shelf_life_days > 0),
  storage_temp TEXT NOT NULL,     -- Ví dụ: '2-4°C', '-18°C', 'Nhiệt độ phòng (20-25°C)'
  reorder_cycle_days INTEGER NOT NULL DEFAULT 7 CHECK (reorder_cycle_days > 0),
  is_seasonal BOOLEAN NOT NULL DEFAULT FALSE,
  is_new_product BOOLEAN NOT NULL DEFAULT FALSE,
  default_supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  department_id UUID NOT NULL REFERENCES departments(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE supplier_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  unit_price_vnd BIGINT NOT NULL CHECK (unit_price_vnd > 0), -- Giá theo 1 pack_unit (đơn vị nhập)
  moq INTEGER NOT NULL CHECK (moq > 0),                      -- Số lượng pack_unit tối thiểu mỗi đơn
  pack_size NUMERIC(12,3) NOT NULL CHECK (pack_size > 0),
  pack_unit TEXT NOT NULL,
  lead_time_days INTEGER NOT NULL CHECK (lead_time_days > 0),
  is_preferred BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (supplier_id, product_id)
);

-- -----------------------------------------------------------------------------
-- 4. INVENTORY, BATCHES (FEFO), MOVEMENTS & WASTE
-- -----------------------------------------------------------------------------
CREATE TABLE inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL UNIQUE REFERENCES products(id) ON DELETE CASCADE,
  warehouse_name TEXT NOT NULL DEFAULT 'Kho Trung Tâm Sương Mai (TP.HCM)',
  qty_on_hand NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0), -- tính theo pack_unit
  qty_reserved NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (qty_reserved >= 0),
  qty_on_order NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (qty_on_order >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE product_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  batch_code TEXT NOT NULL UNIQUE,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expiry_date DATE NOT NULL,
  qty_initial NUMERIC(14,3) NOT NULL CHECK (qty_initial > 0),
  qty_remaining NUMERIC(14,3) NOT NULL CHECK (qty_remaining >= 0),
  unit_cost_vnd BIGINT NOT NULL CHECK (unit_cost_vnd >= 0),
  status batch_status NOT NULL DEFAULT 'active',
  goods_receipt_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES product_batches(id) ON DELETE SET NULL,
  movement_type movement_type NOT NULL,
  qty_delta NUMERIC(14,3) NOT NULL CHECK (qty_delta <> 0),
  reference_type TEXT, -- 'goods_receipt' | 'store_dispatch' | 'manual_adjustment' | 'waste'
  reference_id UUID,
  store_id UUID REFERENCES stores(id) ON DELETE SET NULL,
  note TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE waste_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES product_batches(id) ON DELETE SET NULL,
  qty_wasted NUMERIC(14,3) NOT NULL CHECK (qty_wasted > 0),
  reason waste_reason NOT NULL,
  estimated_loss_vnd BIGINT NOT NULL CHECK (estimated_loss_vnd >= 0),
  action_suggestion TEXT,
  logged_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 5. RECIPES & SALES HISTORY (90 DAYS)
-- -----------------------------------------------------------------------------
CREATE TABLE recipes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  drink_sku TEXT NOT NULL,
  drink_name TEXT NOT NULL,
  category TEXT NOT NULL,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  qty_per_cup NUMERIC(12,4) NOT NULL CHECK (qty_per_cup > 0), -- theo đơn vị tiêu chuẩn (products.unit)
  unit TEXT NOT NULL,
  selling_price_vnd BIGINT NOT NULL CHECK (selling_price_vnd > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (drink_sku, product_id)
);

CREATE TABLE sales_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sale_date DATE NOT NULL,
  qty_consumed NUMERIC(14,3) NOT NULL CHECK (qty_consumed >= 0), -- tính theo pack_unit
  cups_sold INTEGER NOT NULL DEFAULT 0 CHECK (cups_sold >= 0),
  is_weekend BOOLEAN NOT NULL DEFAULT FALSE,
  is_rainy BOOLEAN NOT NULL DEFAULT FALSE,
  is_promo BOOLEAN NOT NULL DEFAULT FALSE,
  promo_name TEXT,
  seasonal_factor NUMERIC(6,3) NOT NULL DEFAULT 1.000,
  revenue_vnd BIGINT NOT NULL DEFAULT 0 CHECK (revenue_vnd >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, product_id, sale_date)
);

-- -----------------------------------------------------------------------------
-- 6. BUDGETS, PURCHASE ORDERS & APPROVALS
-- -----------------------------------------------------------------------------
CREATE TABLE budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  fiscal_month TEXT NOT NULL, -- định dạng 'YYYY-MM' theo Asia/Ho_Chi_Minh
  allocated_vnd BIGINT NOT NULL CHECK (allocated_vnd >= 0),
  reserved_vnd BIGINT NOT NULL DEFAULT 0 CHECK (reserved_vnd >= 0),
  spent_vnd BIGINT NOT NULL DEFAULT 0 CHECK (spent_vnd >= 0),
  available_vnd BIGINT GENERATED ALWAYS AS (allocated_vnd - reserved_vnd - spent_vnd) STORED,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (department_id, fiscal_month)
);

CREATE TABLE purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number TEXT NOT NULL UNIQUE,
  status po_status NOT NULL DEFAULT 'draft',
  department_id UUID NOT NULL REFERENCES departments(id),
  supplier_id UUID NOT NULL REFERENCES suppliers(id),
  budget_month TEXT NOT NULL,
  total_amount_vnd BIGINT NOT NULL CHECK (total_amount_vnd >= 0),
  expected_delivery_date DATE,
  idempotency_key TEXT UNIQUE,
  is_ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
  ai_modified_by_human BOOLEAN NOT NULL DEFAULT FALSE,
  scenario_tag TEXT,
  notes TEXT,
  created_by UUID NOT NULL REFERENCES users(id),
  submitted_by UUID REFERENCES users(id),
  approved_by UUID REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES users(id),
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_no_self_approve CHECK (approved_by IS NULL OR approved_by <> created_by)
);

CREATE TABLE po_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id),
  qty_ordered NUMERIC(14,3) NOT NULL CHECK (qty_ordered > 0), -- tính theo pack_unit
  unit_price_vnd BIGINT NOT NULL CHECK (unit_price_vnd > 0),
  line_total_vnd BIGINT GENERATED ALWAYS AS (ROUND(qty_ordered)::BIGINT * unit_price_vnd) STORED,
  calc_details_json JSONB DEFAULT '{}'::JSONB,
  notes TEXT,
  UNIQUE (po_id, product_id)
);

CREATE TABLE approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  approver_id UUID NOT NULL REFERENCES users(id),
  decision approval_decision NOT NULL,
  comment TEXT,
  budget_snapshot_vnd BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 7. RECEIPTS, INVOICES, PAYMENTS (3-WAY MATCH)
-- -----------------------------------------------------------------------------
CREATE TABLE goods_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number TEXT NOT NULL UNIQUE,
  po_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  received_by UUID NOT NULL REFERENCES users(id),
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL CHECK (status IN ('partial', 'complete')),
  notes TEXT
);

CREATE TABLE goods_receipt_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goods_receipt_id UUID NOT NULL REFERENCES goods_receipts(id) ON DELETE CASCADE,
  po_item_id UUID REFERENCES po_items(id) ON DELETE SET NULL,
  product_id UUID NOT NULL REFERENCES products(id),
  qty_received NUMERIC(14,3) NOT NULL CHECK (qty_received >= 0),
  batch_code TEXT NOT NULL,
  expiry_date DATE NOT NULL,
  discrepancy_qty NUMERIC(14,3) NOT NULL DEFAULT 0,
  discrepancy_note TEXT
);

CREATE TABLE invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  po_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  supplier_id UUID NOT NULL REFERENCES suppliers(id),
  invoice_date DATE NOT NULL,
  due_date DATE NOT NULL,
  total_amount_vnd BIGINT NOT NULL CHECK (total_amount_vnd >= 0),
  tax_vnd BIGINT NOT NULL DEFAULT 0 CHECK (tax_vnd >= 0),
  status invoice_status NOT NULL DEFAULT 'pending',
  raw_note TEXT,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id),
  qty_invoiced NUMERIC(14,3) NOT NULL CHECK (qty_invoiced > 0),
  unit_price_vnd BIGINT NOT NULL CHECK (unit_price_vnd >= 0),
  line_total_vnd BIGINT NOT NULL CHECK (line_total_vnd >= 0)
);

CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_number TEXT NOT NULL UNIQUE,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  po_id UUID NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  amount_vnd BIGINT NOT NULL CHECK (amount_vnd > 0),
  payment_method TEXT NOT NULL DEFAULT 'bank_transfer_sim',
  status payment_status NOT NULL DEFAULT 'completed',
  paid_by UUID NOT NULL REFERENCES users(id),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reference_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 8. AI AGENT RUNS & APPEND-ONLY AUDIT LOGS
-- -----------------------------------------------------------------------------
CREATE TABLE agent_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_group_id UUID NOT NULL,
  po_id UUID REFERENCES purchase_orders(id) ON DELETE SET NULL,
  agent_name TEXT NOT NULL,
  step_order INTEGER NOT NULL DEFAULT 1,
  status agent_run_status NOT NULL DEFAULT 'waiting',
  input_summary TEXT,
  output_json JSONB DEFAULT '{}'::JSONB,
  reasoning TEXT,
  confidence NUMERIC(4,3) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  skills_used_json JSONB NOT NULL DEFAULT '[]'::JSONB, -- [{ skill_name, version, loaded_at }]
  token_usage INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  is_demo_replay BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  old_data JSONB,
  new_data JSONB,
  metadata JSONB DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 9. INDEXES
-- -----------------------------------------------------------------------------
CREATE INDEX idx_sales_history_product_date ON sales_history(product_id, sale_date DESC);
CREATE INDEX idx_sales_history_store_date ON sales_history(store_id, sale_date DESC);
CREATE INDEX idx_batches_product_expiry ON product_batches(product_id, expiry_date ASC);
CREATE INDEX idx_stock_movements_product ON stock_movements(product_id, created_at DESC);
CREATE INDEX idx_po_status ON purchase_orders(status, created_at DESC);
CREATE INDEX idx_agent_runs_group ON agent_runs(run_group_id, step_order ASC);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 10. TRIGGERS & ATOMIC BUSINESS FUNCTIONS
-- -----------------------------------------------------------------------------

-- 10a. Chặn tuyệt đối UPDATE và DELETE trên audit_logs (Append-only)
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only: % is forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

-- 10b. Mọi thay đổi tồn kho đi qua stock_movements
CREATE OR REPLACE FUNCTION apply_stock_movement()
RETURNS TRIGGER AS $$
DECLARE
  v_new_qty NUMERIC(14,3);
BEGIN
  UPDATE inventory
  SET
    qty_on_hand = qty_on_hand + NEW.qty_delta,
    updated_at = NOW()
  WHERE product_id = NEW.product_id
  RETURNING qty_on_hand INTO v_new_qty;

  IF NOT FOUND THEN
    INSERT INTO inventory (product_id, qty_on_hand)
    VALUES (NEW.product_id, GREATEST(NEW.qty_delta, 0));
  ELSIF v_new_qty < 0 THEN
    RAISE EXCEPTION 'Inventory qty_on_hand cannot become negative for product %', NEW.product_id;
  END IF;

  IF NEW.batch_id IS NOT NULL THEN
    UPDATE product_batches
    SET
      qty_remaining = qty_remaining + NEW.qty_delta,
      status = CASE
        WHEN qty_remaining + NEW.qty_delta <= 0 THEN 'depleted'::batch_status
        ELSE status
      END
    WHERE id = NEW.batch_id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_stock_movements_apply
  AFTER INSERT ON stock_movements
  FOR EACH ROW
  EXECUTE FUNCTION apply_stock_movement();

-- 10c. Chặn người tạo đơn tự duyệt đơn của chính mình ở bảng approvals
CREATE OR REPLACE FUNCTION check_no_self_approval()
RETURNS TRIGGER AS $$
DECLARE
  v_creator UUID;
BEGIN
  SELECT created_by INTO v_creator FROM purchase_orders WHERE id = NEW.po_id;
  IF v_creator = NEW.approver_id THEN
    RAISE EXCEPTION 'Người tạo đơn (%) không được tự duyệt đơn hàng của chính mình', NEW.approver_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_approvals_no_self
  BEFORE INSERT ON approvals
  FOR EACH ROW
  EXECUTE FUNCTION check_no_self_approval();

-- 10d. Duyệt đơn nguyên tử (Single Transaction: kiểm tra vai trò, không tự duyệt, kiểm & giữ ngân sách)
CREATE OR REPLACE FUNCTION approve_purchase_order(
  p_po_id UUID,
  p_approver_id UUID,
  p_comment TEXT DEFAULT NULL
)
RETURNS purchase_orders AS $$
DECLARE
  v_po purchase_orders;
  v_budget budgets;
  v_approver_role user_role;
BEGIN
  SELECT role INTO v_approver_role FROM users WHERE id = p_approver_id AND is_active = TRUE;
  IF v_approver_role IS NULL OR v_approver_role NOT IN ('director', 'admin') THEN
    RAISE EXCEPTION 'Chỉ Giám đốc mới có quyền phê duyệt đơn hàng';
  END IF;

  SELECT * INTO v_po FROM purchase_orders WHERE id = p_po_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy đơn hàng %', p_po_id;
  END IF;

  IF v_po.status <> 'pending_approval' THEN
    RAISE EXCEPTION 'Đơn hàng % đang ở trạng thái %, không thể duyệt lại', v_po.po_number, v_po.status;
  END IF;

  IF v_po.created_by = p_approver_id THEN
    RAISE EXCEPTION 'Người tạo đơn không được tự duyệt đơn của mình';
  END IF;

  SELECT * INTO v_budget
  FROM budgets
  WHERE department_id = v_po.department_id AND fiscal_month = v_po.budget_month
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Chưa cấu hình ngân sách cho phòng ban kỳ %', v_po.budget_month;
  END IF;

  IF (v_budget.allocated_vnd - v_budget.reserved_vnd - v_budget.spent_vnd) < v_po.total_amount_vnd THEN
    RAISE EXCEPTION 'Vượt ngân sách khả dụng: cần % VND nhưng chỉ còn % VND',
      v_po.total_amount_vnd,
      (v_budget.allocated_vnd - v_budget.reserved_vnd - v_budget.spent_vnd);
  END IF;

  UPDATE budgets
  SET reserved_vnd = reserved_vnd + v_po.total_amount_vnd, updated_at = NOW()
  WHERE id = v_budget.id;

  UPDATE purchase_orders
  SET
    status = 'approved',
    approved_by = p_approver_id,
    approved_at = NOW(),
    updated_at = NOW()
  WHERE id = p_po_id
  RETURNING * INTO v_po;

  INSERT INTO approvals (po_id, approver_id, decision, comment, budget_snapshot_vnd)
  VALUES (p_po_id, p_approver_id, 'approved', p_comment, v_budget.available_vnd - v_po.total_amount_vnd);

  INSERT INTO audit_logs (actor_id, actor_role, action, entity_type, entity_id, new_data)
  VALUES (
    p_approver_id,
    v_approver_role::TEXT,
    'PO_APPROVED',
    'purchase_orders',
    p_po_id::TEXT,
    jsonb_build_object('po_number', v_po.po_number, 'total_amount_vnd', v_po.total_amount_vnd)
  );

  RETURN v_po;
END;
$$ LANGUAGE plpgsql;

-- 10e. Hủy đơn & hoàn trả ngân sách đã giữ nếu có
CREATE OR REPLACE FUNCTION cancel_purchase_order(
  p_po_id UUID,
  p_actor_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS purchase_orders AS $$
DECLARE
  v_po purchase_orders;
  v_actor_role user_role;
BEGIN
  SELECT role INTO v_actor_role FROM users WHERE id = p_actor_id AND is_active = TRUE;
  SELECT * INTO v_po FROM purchase_orders WHERE id = p_po_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy đơn hàng';
  END IF;

  IF v_po.status IN ('reconciled', 'paid', 'cancelled') THEN
    RAISE EXCEPTION 'Không thể hủy đơn ở trạng thái %', v_po.status;
  END IF;

  IF v_po.status IN ('approved', 'sent') THEN
    UPDATE budgets
    SET reserved_vnd = GREATEST(0, reserved_vnd - v_po.total_amount_vnd), updated_at = NOW()
    WHERE department_id = v_po.department_id AND fiscal_month = v_po.budget_month;
  END IF;

  UPDATE purchase_orders
  SET
    status = 'cancelled',
    cancelled_by = p_actor_id,
    cancelled_at = NOW(),
    notes = COALESCE(notes || E'\n', '') || COALESCE('Hủy: ' || p_reason, ''),
    updated_at = NOW()
  WHERE id = p_po_id
  RETURNING * INTO v_po;

  INSERT INTO audit_logs (actor_id, actor_role, action, entity_type, entity_id, new_data)
  VALUES (
    p_actor_id,
    COALESCE(v_actor_role::TEXT, 'system'),
    'PO_CANCELLED',
    'purchase_orders',
    p_po_id::TEXT,
    jsonb_build_object('po_number', v_po.po_number, 'reason', p_reason)
  );

  RETURN v_po;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- 11. ROW LEVEL SECURITY (RLS) ON ALL TABLES
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION current_app_user_role()
RETURNS user_role AS $$
  SELECT role FROM public.users WHERE auth_user_id = auth.uid() AND is_active = TRUE LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER;

ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE supplier_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE waste_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE po_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE goods_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE goods_receipt_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Đọc dữ liệu nội bộ cho nhân viên đã đăng nhập (khách chưa đăng nhập không đọc được)
DO $$
DECLARE
  t TEXT;
  all_tables TEXT[] := ARRAY[
    'departments', 'users', 'stores', 'suppliers', 'products', 'supplier_products',
    'inventory', 'product_batches', 'stock_movements', 'waste_logs', 'recipes',
    'sales_history', 'budgets', 'purchase_orders', 'po_items', 'approvals',
    'goods_receipts', 'goods_receipt_items', 'invoices', 'invoice_items',
    'payments', 'agent_runs', 'audit_logs'
  ];
BEGIN
  FOREACH t IN ARRAY all_tables LOOP
    EXECUTE format(
      'CREATE POLICY "authenticated_read_%1$s" ON %1$I FOR SELECT TO authenticated USING (current_app_user_role() IS NOT NULL);',
      t
    );
  END LOOP;
END $$;

-- Quyền ghi theo từng vai trò
CREATE POLICY "warehouse_manage_movements" ON stock_movements
  FOR INSERT TO authenticated
  WITH CHECK (current_app_user_role() IN ('warehouse', 'admin'));

CREATE POLICY "warehouse_manage_waste" ON waste_logs
  FOR INSERT TO authenticated
  WITH CHECK (current_app_user_role() IN ('warehouse', 'admin'));

CREATE POLICY "warehouse_manage_receipts" ON goods_receipts
  FOR INSERT TO authenticated
  WITH CHECK (current_app_user_role() IN ('warehouse', 'admin'));

CREATE POLICY "warehouse_manage_receipt_items" ON goods_receipt_items
  FOR INSERT TO authenticated
  WITH CHECK (current_app_user_role() IN ('warehouse', 'admin'));

CREATE POLICY "buyer_manage_po" ON purchase_orders
  FOR ALL TO authenticated
  USING (current_app_user_role() IN ('buyer', 'director', 'admin'))
  WITH CHECK (current_app_user_role() IN ('buyer', 'director', 'admin'));

CREATE POLICY "buyer_manage_po_items" ON po_items
  FOR ALL TO authenticated
  USING (current_app_user_role() IN ('buyer', 'admin'))
  WITH CHECK (current_app_user_role() IN ('buyer', 'admin'));

CREATE POLICY "director_manage_approvals" ON approvals
  FOR INSERT TO authenticated
  WITH CHECK (current_app_user_role() IN ('director', 'admin'));

CREATE POLICY "accountant_manage_budgets" ON budgets
  FOR ALL TO authenticated
  USING (current_app_user_role() IN ('accountant', 'admin'))
  WITH CHECK (current_app_user_role() IN ('accountant', 'admin'));

CREATE POLICY "accountant_manage_invoices" ON invoices
  FOR ALL TO authenticated
  USING (current_app_user_role() IN ('accountant', 'admin'))
  WITH CHECK (current_app_user_role() IN ('accountant', 'admin'));

CREATE POLICY "accountant_manage_invoice_items" ON invoice_items
  FOR ALL TO authenticated
  USING (current_app_user_role() IN ('accountant', 'admin'))
  WITH CHECK (current_app_user_role() IN ('accountant', 'admin'));

CREATE POLICY "accountant_manage_payments" ON payments
  FOR INSERT TO authenticated
  WITH CHECK (current_app_user_role() IN ('accountant', 'admin'));

CREATE POLICY "staff_insert_agent_runs" ON agent_runs
  FOR INSERT TO authenticated
  WITH CHECK (current_app_user_role() IN ('buyer', 'director', 'admin'));

CREATE POLICY "staff_insert_audit_logs" ON audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (current_app_user_role() IS NOT NULL);

CREATE POLICY "admin_manage_master_data" ON products
  FOR ALL TO authenticated
  USING (current_app_user_role() = 'admin')
  WITH CHECK (current_app_user_role() = 'admin');
