-- Keep the inventory position consistent when cancelling an order already sent to a supplier.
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

  IF v_po.status = 'sent' THEN
    UPDATE inventory AS inv
    SET qty_on_order = GREATEST(0, inv.qty_on_order - po_item.qty_ordered),
        updated_at = NOW()
    FROM po_items AS po_item
    WHERE po_item.po_id = p_po_id
      AND po_item.product_id = inv.product_id;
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
