-- Add function for OrderSummary to fetch next order number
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
