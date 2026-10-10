-- ==========================================================
-- Saree Catalogue Generator - Shared Library & Privacy Verification
-- Run this in Supabase SQL Editor to test User A and User B sharing & isolation
-- ==========================================================

DO $$
DECLARE
    user_a_id uuid := '11111111-1111-1111-1111-111111111111';
    user_b_id uuid := '22222222-2222-2222-2222-222222222222';
    a_image_id uuid;
    b_found_images integer;
    b_found_stock integer;
BEGIN
    RAISE NOTICE '--- Starting Shared Library & Privacy Verification ---';

    -- 1. Simulate User A inserting a shared saree photo
    PERFORM set_config('request.jwt.claim.sub', user_a_id::text, true);
    PERFORM set_config('role', 'authenticated', true);

    INSERT INTO public.images (owner_id, serial, colour, design_name, storage_path)
    VALUES (user_a_id, '5524', 'N BLUE', 'TEST DESIGN', 'shared/images/5524_nblue.jpg')
    RETURNING id INTO a_image_id;

    -- Also insert a private stock sheet row for User A
    INSERT INTO public.extracted_rows (owner_id, serial, colour, pcs)
    VALUES (user_a_id, '5524', 'N BLUE', '10');

    RAISE NOTICE 'User A created image % and private stock row', a_image_id;

    -- 2. Switch context to User B
    PERFORM set_config('request.jwt.claim.sub', user_b_id::text, true);
    PERFORM set_config('role', 'authenticated', true);

    -- Check if User B can see User A's shared saree photo
    SELECT count(*) INTO b_found_images
    FROM public.images
    WHERE id = a_image_id;

    IF b_found_images = 1 THEN
        RAISE NOTICE 'PASS 1: User B CAN see User A shared saree image (GLOBAL SHARED LIBRARY)';
    ELSE
        RAISE EXCEPTION 'FAIL 1: User B could not see User A shared image!';
    END IF;

    -- Check if User B can see User A's private stock rows
    SELECT count(*) INTO b_found_stock
    FROM public.extracted_rows
    WHERE owner_id = user_a_id;

    IF b_found_stock = 0 THEN
        RAISE NOTICE 'PASS 2: User B CANNOT see User A private stock rows (STRICT PRIVACY)';
    ELSE
        RAISE EXCEPTION 'FAIL 2: User B was able to see User A private stock data!';
    END IF;

    -- 3. Clean up test records
    PERFORM set_config('request.jwt.claim.sub', user_a_id::text, true);
    PERFORM set_config('role', 'authenticated', true);

    DELETE FROM public.images WHERE id = a_image_id;
    DELETE FROM public.extracted_rows WHERE owner_id = user_a_id;

    RAISE NOTICE 'Cleanup complete. ALL VERIFICATION CHECKS PASSED!';
END $$;
