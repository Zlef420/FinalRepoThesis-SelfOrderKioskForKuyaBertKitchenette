-- Function to get the next daily order number (for display purposes)
CREATE OR REPLACE FUNCTION get_next_daily_order_number()
RETURNS NUMERIC
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    next_order_number NUMERIC;
BEGIN
    -- Get the max order number for the current date and add 1
    SELECT COALESCE(MAX(order_number), 0) + 1
    INTO next_order_number
    FROM trans_table
    WHERE trans_date = CURRENT_DATE;

    RETURN next_order_number;
END;
$$ LANGUAGE plpgsql;

-- Function to set the daily order number using a trigger
CREATE OR REPLACE FUNCTION set_daily_order_number()
RETURNS TRIGGER AS $$
DECLARE
    current_max_order_number NUMERIC;
    lock_key BIGINT;
BEGIN
    -- Generate a unique lock key for the current date
    lock_key := to_char(CURRENT_DATE, 'YYYYMMDD')::BIGINT;

    -- Acquire a transaction-level advisory lock
    PERFORM pg_advisory_xact_lock(lock_key);

    -- Get the max order number for the current date
    SELECT COALESCE(MAX(order_number), 0)
    INTO current_max_order_number
    FROM trans_table
    WHERE trans_date = CURRENT_DATE;

    -- Set the new order number
    NEW.order_number := current_max_order_number + 1;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Drop the old function if it exists
DROP FUNCTION IF EXISTS get_next_daily_order_number();

-- Create the trigger to set the order number before insert
DROP TRIGGER IF EXISTS before_insert_trans_table ON trans_table;
CREATE TRIGGER before_insert_trans_table
BEFORE INSERT ON trans_table
FOR EACH ROW
EXECUTE FUNCTION set_daily_order_number();

-- Function to update payment status on successful payment
CREATE OR REPLACE FUNCTION update_payment_on_success(p_payment_ref_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_trans_id bigint;
    ph_time timestamptz;
BEGIN
    -- Get current time in Philippines timezone
    ph_time := now() AT TIME ZONE 'Asia/Manila';

    -- Get the transaction ID from payment table
    SELECT fk_trans_id
    INTO v_trans_id
    FROM payment_table
    WHERE pymnt_ref_id = p_payment_ref_id
    LIMIT 1;

    -- If payment ref ID not found, raise exception
    IF v_trans_id IS NULL THEN
        RAISE EXCEPTION 'Payment reference ID not found';
    END IF;

    -- Update payment status
    UPDATE payment_table
    SET
        pymnt_status = 'paid',
        pymnt_date = ph_time::date,
        pymnt_time = ph_time::time
    WHERE pymnt_ref_id = p_payment_ref_id;

    -- Update transaction status
    UPDATE trans_table
    SET 
        pymnt_status = 'paid',
        order_status = CASE 
            WHEN order_status = 'pending' THEN 'preparing'
            ELSE order_status
        END
    WHERE trans_id = v_trans_id;
END;
$$;

-- Function to calculate daily sales
CREATE OR REPLACE FUNCTION get_daily_sales(p_date date DEFAULT CURRENT_DATE)
RETURNS TABLE (
    total_sales numeric,
    total_orders bigint,
    avg_order_value numeric,
    sales_by_payment_method json
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    WITH daily_sales AS (
        SELECT
            COALESCE(SUM(total_amntdue), 0) as total_sales,
            COUNT(*) as total_orders,
            COALESCE(AVG(total_amntdue), 0) as avg_order_value,
            json_object_agg(
                COALESCE(pymnt_method::text, 'unknown'),
                COUNT(*)
            ) as sales_by_payment_method
        FROM public.trans_table
        WHERE 
            trans_date = p_date
            AND pymnt_status = 'paid'
    )
    SELECT * FROM daily_sales;
END;
$$;

-- Function to get sales metrics for a date range
CREATE OR REPLACE FUNCTION get_sales_metrics(
    start_date date,
    end_date date
)
RETURNS TABLE (
    total_sales numeric,
    total_orders bigint,
    total_items bigint,
    avg_order_value numeric,
    vat_amount numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        COALESCE(SUM(t.total_amntdue), 0) as total_sales,
        COUNT(DISTINCT t.trans_id) as total_orders,
        COALESCE(SUM(ti.quantity), 0) as total_items,
        COALESCE(AVG(t.total_amntdue), 0) as avg_order_value,
        COALESCE(SUM(t.total_amntdue - (t.total_amntdue / 1.12)), 0) as vat_amount
    FROM trans_table t
    LEFT JOIN trans_items_table ti ON t.trans_id = ti.fk_trans_id
    WHERE t.trans_date BETWEEN start_date AND end_date
    AND t.pymnt_status = 'paid';
END;
$$;

-- Function to get top/bottom selling products
CREATE OR REPLACE FUNCTION get_product_sales_ranking(
    p_start_date date,
    p_end_date date,
    p_limit integer DEFAULT 5,
    p_order_by text DEFAULT 'top' -- 'top' or 'bottom'
)
RETURNS TABLE (
    product_id bigint,
    product_name text,
    total_quantity bigint,
    total_sales numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        pd.product_id,
        pd.prdct_name as product_name,
        COALESCE(SUM(ti.quantity), 0)::bigint as total_quantity,
        COALESCE(SUM(ti.item_subtotal), 0) as total_sales
    FROM product_details pd
    LEFT JOIN trans_items_table ti ON pd.product_id = ti.fk_prod_id::bigint
    LEFT JOIN trans_table t ON ti.fk_trans_id = t.trans_id
    WHERE (t.trans_date BETWEEN p_start_date AND p_end_date OR t.trans_date IS NULL)
    AND (t.pymnt_status = 'paid' OR t.pymnt_status IS NULL)
    GROUP BY pd.product_id, pd.prdct_name
    ORDER BY 
        CASE WHEN p_order_by = 'top' THEN total_quantity END DESC,
        CASE WHEN p_order_by = 'bottom' THEN total_quantity END ASC
    LIMIT p_limit;
END;
$$;

-- Function to generate receipt number
CREATE OR REPLACE FUNCTION generate_receipt_number()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    receipt_prefix text := 'KBR-';
    current_date_str text;
    next_seq integer;
    receipt_number text;
BEGIN
    -- Get current date in YYYYMMDD format
    current_date_str := to_char(now() AT TIME ZONE 'Asia/Manila', 'YYYYMMDD');
    
    -- Get next sequence for today
    WITH next_val AS (
        SELECT COALESCE(
            MAX(NULLIF(
                regexp_replace(ref_number, '^KBR-[0-9]{8}-', ''),
                ''
            )::integer
        ), 0) + 1 as seq
        FROM trans_table
        WHERE ref_number LIKE 'KBR-' || current_date_str || '-%'
    )
    SELECT seq INTO next_seq FROM next_val;
    
    -- Generate receipt number
    receipt_number := receipt_prefix || current_date_str || '-' || 
                     LPAD(next_seq::text, 4, '0');
    
    RETURN receipt_number;
END;
$$;

-- Function to calculate VAT for a transaction
CREATE OR REPLACE FUNCTION calculate_vat(amount numeric)
RETURNS TABLE (
    subtotal numeric,
    vat_amount numeric,
    total_amount numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        ROUND((amount / 1.12)::numeric, 2) as subtotal,
        ROUND((amount - (amount / 1.12))::numeric, 2) as vat_amount,
        amount as total_amount;
END;
$$;

-- Function to update product availability
CREATE OR REPLACE FUNCTION update_product_availability(p_product_id bigint, p_is_available boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE product_details
    SET 
        is_available = p_is_available,
        updated_at = now()
    WHERE product_id = p_product_id;
END;
$$;

-- Function to get user role
CREATE OR REPLACE FUNCTION public.get_user_role(user_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN (
    SELECT role
    FROM public.account_table
    WHERE id = user_id
  );
END;
$$;

-- Correct daily order numbering with composite unique constraint
-- First, drop foreign key references to order_number if they exist
ALTER TABLE payment_table DROP CONSTRAINT IF EXISTS payment_table_order_number_fkey;

-- Drop the existing unique constraint on order_number alone if it exists
ALTER TABLE trans_table DROP CONSTRAINT IF EXISTS trans_table_order_number_key;

-- Add composite unique constraint for (trans_date, order_number)
ALTER TABLE trans_table ADD CONSTRAINT trans_table_trans_date_order_number_key UNIQUE (trans_date, order_number);
