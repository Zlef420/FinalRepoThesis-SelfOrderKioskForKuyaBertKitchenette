-- Enable RLS on all tables
ALTER TABLE public.account_table ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trans_table ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trans_items_table ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_table ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.intro_advertisements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Account table policies
DROP POLICY IF EXISTS "Allow authenticated users to view accounts" ON public.account_table;
DROP POLICY IF EXISTS "Allow users to update their own account" ON public.account_table;
DROP POLICY IF EXISTS "Allow admins to insert new accounts" ON public.account_table;
DROP POLICY IF EXISTS "Allow admins full access to accounts" ON public.account_table;

-- Drop new policies in case of partial migration
DROP POLICY IF EXISTS "Allow admin full access" ON public.account_table;
DROP POLICY IF EXISTS "Allow individual user read access" ON public.account_table;

-- Enable RLS
ALTER TABLE public.account_table ENABLE ROW LEVEL SECURITY;

-- Allow admin full access (adjust 'role' if your JWT uses a different claim, e.g., 'user_role')
CREATE POLICY "Allow admin full access"
ON public.account_table
FOR ALL TO authenticated
USING (get_user_role() = 'admin')
WITH CHECK (get_user_role() = 'admin');

-- Allow users to read their own account
CREATE POLICY "Allow individual user read access"
ON public.account_table
FOR SELECT TO authenticated
USING (auth.uid() = id);

-- Product details policies
DROP POLICY IF EXISTS "Allow public read access to products" ON public.product_details;
CREATE POLICY "Allow public read access to products" ON public.product_details
    FOR SELECT TO public
    USING (true);

DROP POLICY IF EXISTS "Allow admin to manage products" ON public.product_details;
DROP POLICY IF EXISTS "Allow admin to insert products" ON public.product_details;
DROP POLICY IF EXISTS "Allow admin to update products" ON public.product_details;
DROP POLICY IF EXISTS "Allow admin to delete products" ON public.product_details;

CREATE POLICY "Allow admin to insert products" ON public.product_details
    FOR INSERT TO authenticated
    WITH CHECK (get_user_role() = 'admin');

CREATE POLICY "Allow admin to update products" ON public.product_details
    FOR UPDATE TO authenticated
    USING (get_user_role() = 'admin')
    WITH CHECK (get_user_role() = 'admin');

CREATE POLICY "Allow admin to delete products" ON public.product_details
    FOR DELETE TO authenticated
    USING (get_user_role() = 'admin');

-- Transaction table policies
DROP POLICY IF EXISTS "Allow authenticated users to view their transactions" ON public.trans_table;
CREATE POLICY "Allow authenticated users to view their transactions" ON public.trans_table
    FOR SELECT TO authenticated
    USING (
        user_id = auth.uid() OR 
        get_user_role() IN ('admin', 'cashier')
    );

DROP POLICY IF EXISTS "Allow users to create transactions" ON public.trans_table;
CREATE POLICY "Allow users to create transactions" ON public.trans_table
    FOR INSERT TO authenticated
    WITH CHECK (
        user_id = auth.uid() OR 
        get_user_role() IN ('admin', 'cashier')
    );

DROP POLICY IF EXISTS "Allow admin and cashier to update transactions" ON public.trans_table;
CREATE POLICY "Allow admin and cashier to update transactions" ON public.trans_table
    FOR UPDATE TO authenticated
    USING (get_user_role() IN ('admin', 'cashier'))
    WITH CHECK (get_user_role() IN ('admin', 'cashier'));

-- Transaction items policies
DROP POLICY IF EXISTS "Allow users to view their transaction items" ON public.trans_items_table;
CREATE POLICY "Allow users to view their transaction items" ON public.trans_items_table
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.trans_table t 
        WHERE t.trans_id = fk_trans_id 
        AND (t.user_id = auth.uid() OR get_user_role() IN ('admin', 'cashier'))
    ));

DROP POLICY IF EXISTS "Allow users to create transaction items" ON public.trans_items_table;
CREATE POLICY "Allow users to create transaction items" ON public.trans_items_table
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.trans_table t 
        WHERE t.trans_id = fk_trans_id 
        AND (t.user_id = auth.uid() OR get_user_role() IN ('admin', 'cashier'))
    ));

-- Payment table policies
DROP POLICY IF EXISTS "Allow users to view their payments" ON public.payment_table;
CREATE POLICY "Allow users to view their payments" ON public.payment_table
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.trans_table t 
        WHERE t.trans_id = fk_trans_id 
        AND (t.user_id = auth.uid() OR get_user_role() IN ('admin', 'cashier'))
    ));

DROP POLICY IF EXISTS "Allow users to create payments" ON public.payment_table;
CREATE POLICY "Allow users to create payments" ON public.payment_table
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.trans_table t 
        WHERE t.trans_id = fk_trans_id 
        AND (t.user_id = auth.uid() OR get_user_role() IN ('admin', 'cashier'))
    ));

DROP POLICY IF EXISTS "Allow admin and cashier to update payments" ON public.payment_table;
CREATE POLICY "Allow admin and cashier to update payments" ON public.payment_table
    FOR UPDATE TO authenticated
    USING (get_user_role() IN ('admin', 'cashier'))
    WITH CHECK (get_user_role() IN ('admin', 'cashier'));

-- Advertisement policies
DROP POLICY IF EXISTS "Allow public read access to advertisements" ON public.intro_advertisements;
CREATE POLICY "Allow public read access to advertisements" ON public.intro_advertisements
    FOR SELECT TO public
    USING (true);

DROP POLICY IF EXISTS "Allow admin to manage advertisements" ON public.intro_advertisements;
CREATE POLICY "Allow admin to manage advertisements" ON public.intro_advertisements
    FOR ALL TO authenticated
    USING (get_user_role() = 'admin')
    WITH CHECK (get_user_role() = 'admin');

-- Audit logs policies
DROP POLICY IF EXISTS "Allow admins to manage audit logs" ON public.audit_logs;
CREATE POLICY "Allow admins to manage audit logs" ON public.audit_logs
    FOR ALL TO authenticated
    USING (get_user_role() = 'admin')
    WITH CHECK (get_user_role() = 'admin');

-- Allow anonymous access for Kiosk mode (ReviewOrder.jsx)
-- Transaction Table
CREATE POLICY "Allow anon insert" ON public.trans_table FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon select" ON public.trans_table FOR SELECT TO anon USING (true);
CREATE POLICY "Allow anon update" ON public.trans_table FOR UPDATE TO anon USING (true);

-- Transaction Items Table
CREATE POLICY "Allow anon insert" ON public.trans_items_table FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon select" ON public.trans_items_table FOR SELECT TO anon USING (true);

-- Payment Table
CREATE POLICY "Allow anon insert" ON public.payment_table FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Allow anon select" ON public.payment_table FOR SELECT TO anon USING (true);

