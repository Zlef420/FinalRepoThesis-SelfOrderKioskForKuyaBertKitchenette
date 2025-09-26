-- supabase/seed.sql

-- Sets a specific user as 'admin'.
-- IMPORTANT: Replace with the actual admin email for your project if it changes.
UPDATE auth.users
SET raw_app_meta_data = raw_app_meta_data || '{"role": "admin"}'
WHERE email = 'felizcoboomin@gmail.com';

