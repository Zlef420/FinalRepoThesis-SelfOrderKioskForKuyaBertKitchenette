-- Create storage buckets for product images and advertisements
INSERT INTO storage.buckets (id, name, owner, public, avif_autodetection, file_size_limit, allowed_mime_types)
VALUES 
    ('product_images', 'product_images', null, true, false, 5242880, array['image/jpeg', 'image/png', 'image/gif', 'image/webp']),
    ('advertisement_images', 'advertisement_images', null, true, false, 5242880, array['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

-- Set up storage policies for product images
CREATE POLICY "Public Access product_images"
    ON storage.objects FOR SELECT
    TO public
    USING (bucket_id = 'product_images');

CREATE POLICY "Admin manage product_images"
    ON storage.objects FOR ALL
    TO authenticated
    USING (bucket_id = 'product_images' AND get_user_role() = 'admin')
    WITH CHECK (bucket_id = 'product_images' AND get_user_role() = 'admin');

-- Set up storage policies for advertisement images
CREATE POLICY "Public Access advertisement_images"
    ON storage.objects FOR SELECT
    TO public
    USING (bucket_id = 'advertisement_images');

CREATE POLICY "Admin manage advertisement_images"
    ON storage.objects FOR ALL
    TO authenticated
    USING (bucket_id = 'advertisement_images' AND get_user_role() = 'admin')
    WITH CHECK (bucket_id = 'advertisement_images' AND get_user_role() = 'admin');
