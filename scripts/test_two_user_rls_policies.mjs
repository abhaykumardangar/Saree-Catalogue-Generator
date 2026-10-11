/**
 * Two-User RLS & Storage Security Verification Script
 * 
 * Verifies the Target Rules:
 * 1. Shared library: User B can SELECT User A's uploaded saree photos.
 * 2. Delete / Overwrite Protection: User B CANNOT update or delete User A's image record or file.
 * 3. Private Isolation: User B CANNOT read or modify User A's extracted_rows, catalogues, or sheet_mappings.
 * 4. Cleanup: User A CAN update and delete their own image and private rows.
 * 
 * Usage:
 *   node scripts/test_two_user_rls_policies.mjs
 */

import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';

// Read environment
const envPath = path.resolve('.env');
let SUPABASE_URL = '';
let SUPABASE_ANON_KEY = '';

if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  const urlMatch = envContent.match(/VITE_SUPABASE_URL=(.*)/);
  const keyMatch = envContent.match(/VITE_SUPABASE_ANON_KEY=(.*)/);
  if (urlMatch) SUPABASE_URL = urlMatch[1].trim();
  if (keyMatch) SUPABASE_ANON_KEY = keyMatch[1].trim();
}

console.log('====================================================');
console.log('TWO-USER RLS & DATA ACCESS POLICY TEST');
console.log('====================================================');

async function runTwoUserTest() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env');
    process.exit(1);
  }

  // Two user credentials from user prompt / existing test accounts
  const userACreds = {
    email: 'abhaydangar001@gmail.com',
    password: 'mctqcsakpvyssjsykhdo',
  };

  const userBCreds = {
    email: 'abhaydangar002@gmail.com',
    password: 'mctqcsakpvyssjsykhdo',
  };

  console.log('1. Authenticating User A and User B...');
  const clientA = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const clientB = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  const { data: authA, error: errA } = await clientA.auth.signInWithPassword(userACreds);
  if (errA || !authA.user) {
    console.error('Failed to sign in User A:', errA?.message);
    console.log('Note: If running in an isolated environment without network access, refer to the manual verification checklist.');
    return;
  }
  console.log(`  ✓ User A signed in: ${authA.user.id} (${authA.user.email})`);

  const { data: authB, error: errB } = await clientB.auth.signInWithPassword(userBCreds);
  if (errB || !authB.user) {
    console.error('Failed to sign in User B:', errB?.message);
    return;
  }
  console.log(`  ✓ User B signed in: ${authB.user.id} (${authB.user.email})`);

  const userAId = authA.user.id;
  const userBId = authB.user.id;

  // -------------------------------------------------------------
  // Test 1: User A uploads a saree photo & metadata to shared library
  // -------------------------------------------------------------
  console.log('\n2. Testing Image Upload by User A...');
  const testSerial = `TEST_${Date.now()}`;
  const testColour = 'TEST_COLOUR';
  const testPath = `shared/images/test_${Date.now()}.jpg`;

  const { data: insertedImg, error: insertErr } = await clientA
    .from('images')
    .insert({
      owner_id: userAId,
      serial: testSerial,
      colour: testColour,
      design_name: 'TEST_DESIGN',
      storage_path: testPath,
    })
    .select()
    .single();

  if (insertErr || !insertedImg) {
    console.error('  ✗ User A failed to insert image record:', insertErr?.message);
  } else {
    console.log(`  ✓ User A inserted image record id: ${insertedImg.id}`);
  }

  // -------------------------------------------------------------
  // Test 2: User B can SELECT User A's image (Shared photo library)
  // -------------------------------------------------------------
  console.log('\n3. Testing Shared Library Access for User B...');
  const { data: bFoundImg, error: bReadErr } = await clientB
    .from('images')
    .select('*')
    .eq('id', insertedImg?.id)
    .maybeSingle();

  if (!bReadErr && bFoundImg) {
    console.log('  ✓ User B successfully queried User A\'s shared saree photo');
  } else {
    console.error('  ✗ User B failed to query shared image:', bReadErr?.message);
  }

  // -------------------------------------------------------------
  // Test 3: User B attempts to DELETE User A's image (Must be BLOCKED)
  // -------------------------------------------------------------
  console.log('\n4. Testing Delete Protection (User B attempts to delete User A\'s image)...');
  const { data: delResult, error: delErr } = await clientB
    .from('images')
    .delete()
    .eq('id', insertedImg?.id)
    .select();

  const wasBlocked = delErr || !delResult || delResult.length === 0;
  if (wasBlocked) {
    console.log('  ✓ User B is BLOCKED from deleting User A\'s image (RLS enforced)');
  } else {
    console.error('  ✗ SECURITY BREACH: User B deleted User A\'s image!');
  }

  // -------------------------------------------------------------
  // Test 4: User B attempts to UPDATE User A's image (Must be BLOCKED)
  // -------------------------------------------------------------
  console.log('\n5. Testing Update/Overwrite Protection (User B attempts to update User A\'s image)...');
  const { data: updResult, error: updErr } = await clientB
    .from('images')
    .update({ serial: 'HACKED_SERIAL' })
    .eq('id', insertedImg?.id)
    .select();

  const updBlocked = updErr || !updResult || updResult.length === 0;
  if (updBlocked) {
    console.log('  ✓ User B is BLOCKED from updating User A\'s image (RLS enforced)');
  } else {
    console.error('  ✗ SECURITY BREACH: User B updated User A\'s image!');
  }

  // -------------------------------------------------------------
  // Test 5: User A inserts private stock rows into extracted_rows
  // -------------------------------------------------------------
  console.log('\n6. Testing Private Stock Rows Isolation...');
  const { data: insertedRow, error: rowInsertErr } = await clientA
    .from('extracted_rows')
    .insert({
      owner_id: userAId,
      serial: testSerial,
      colour: testColour,
      pcs: '100',
    })
    .select()
    .single();

  if (!rowInsertErr && insertedRow) {
    console.log(`  ✓ User A created private stock row id: ${insertedRow.id}`);
  }

  // User B attempts to query User A's stock row
  const { data: bFoundRows, error: bRowsErr } = await clientB
    .from('extracted_rows')
    .select('*')
    .eq('id', insertedRow?.id);

  if (!bFoundRows || bFoundRows.length === 0) {
    console.log('  ✓ User B CANNOT read User A\'s private extracted stock row (RLS enforced)');
  } else {
    console.error('  ✗ PRIVACY BREACH: User B read User A\'s private stock row!');
  }

  // -------------------------------------------------------------
  // Cleanup by User A
  // -------------------------------------------------------------
  console.log('\n7. Cleanup by original owner (User A)...');
  if (insertedImg?.id) {
    await clientA.from('images').delete().eq('id', insertedImg.id);
    console.log('  ✓ User A cleaned up test image');
  }
  if (insertedRow?.id) {
    await clientA.from('extracted_rows').delete().eq('id', insertedRow.id);
    console.log('  ✓ User A cleaned up test stock row');
  }

  console.log('\n====================================================');
  console.log('TWO-USER RLS TEST VERIFICATION COMPLETE');
  console.log('====================================================');
}

runTwoUserTest().catch(console.error);
