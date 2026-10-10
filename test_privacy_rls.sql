-- ==========================================================
-- RLS & Privacy Verification Test Script
-- Run this in Supabase SQL Editor to verify User B cannot read User A's data
-- ==========================================================

DO $$
DECLARE
    user_a_id uuid := '11111111-1111-1111-1111-111111111111';
    user_b_id uuid := '22222222-2222-2222-2222-222222222222';
    a_image_id uuid;
    b_found_count integer;
BEGIN
    RAISE NOTICE '--- Starting Privacy & RLS Verification Test ---';

    -- 1. Insert a test record as User A (simulating auth context for user A)
    PERFORM set_config('request.jwt.claim.sub', user_a_id::text, true);
    PERFORM set_config('role', 'authenticated', true);

    INSERT INTO public.images (owner_id, serial, colour, design_name, storage_path)
    VALUES (user_a_id, 'TEST-999', 'RED', 'TEST DESIGN', user_a_id || '/test.jpg')
    RETURNING id INTO a_image_id;

    RAISE NOTICE 'User A successfully inserted image with ID: %', a_image_id;

    -- 2. Switch context to User B
    PERFORM set_config('request.jwt.claim.sub', user_b_id::text, true);
    PERFORM set_config('role', 'authenticated', true);

    -- Try to select User A's record as User B
    SELECT count(*) INTO b_found_count
    FROM public.images
    WHERE id = a_image_id;

    IF b_found_count = 0 THEN
        RAISE NOTICE 'PASS: User B cannot select User A image (count = 0)';
    ELSE
        RAISE EXCEPTION 'FAIL: User B was able to see User A image!';
    END IF;

    -- Try to delete User A's record as User B
    DELETE FROM public.images WHERE id = a_image_id;

    -- 3. Switch back to User A to ensure record was NOT deleted by User B
    PERFORM set_config('request.jwt.claim.sub', user_a_id::text, true);
    PERFORM set_config('role', 'authenticated', true);

    SELECT count(*) INTO b_found_count
    FROM public.images
    WHERE id = a_image_id;

    IF b_found_count = 1 THEN
        RAISE NOTICE 'PASS: User B could not delete User A image (record still exists)';
    ELSE
        RAISE EXCEPTION 'FAIL: User B managed to delete User A record!';
    END IF;

    -- Clean up test record
    DELETE FROM public.images WHERE id = a_image_id;
    RAISE NOTICE 'Cleanup complete. ALL RLS PRIVACY CHECKS PASSED!';
END $$;
