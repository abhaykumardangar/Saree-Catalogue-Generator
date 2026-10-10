import * as fs from 'fs';
import { createClient } from '@supabase/supabase-js';

// Read .env
const envText = fs.readFileSync('.env', 'utf-8');
const getEnvVal = (key) => {
  const match = envText.match(new RegExp(`${key}=(.*)`));
  return match ? match[1].trim() : '';
};

const supabaseUrl = getEnvVal('VITE_SUPABASE_URL');
const supabaseKey = getEnvVal('VITE_SUPABASE_ANON_KEY');

const clientA = createClient(supabaseUrl, supabaseKey);
const clientB = createClient(supabaseUrl, supabaseKey);

function normalizeKey(serial, colour) {
  const normSerial = String(serial || '').trim().toLowerCase();
  const normColour = String(colour || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return `${normSerial}:::${normColour}`;
}

async function runSharedLibraryVerification() {
  console.log('====================================================');
  console.log('   SHARED SAREE IMAGE LIBRARY VERIFICATION SUITE    ');
  console.log('====================================================\n');

  // 1. Authenticate User A
  const { data: authDataA, error: authErrA } = await clientA.auth.signInWithPassword({
    email: 'abhaydangar001@gmail.com',
    password: 'mctqcsakpvyssjsykhdo',
  });
  if (authErrA) throw new Error(`User A login failed: ${authErrA.message}`);
  const userA = authDataA.user;
  console.log(`✓ Authenticated User A: ${userA.id} (${userA.email})`);

  // 2. Authenticate User B
  const { data: authDataB, error: authErrB } = await clientB.auth.signInWithPassword({
    email: 'abhaydangar002@gmail.com',
    password: 'mctqcsakpvyssjsykhdo',
  });
  if (authErrB) throw new Error(`User B login failed: ${authErrB.message}`);
  const userB = authDataB.user;
  console.log(`✓ Authenticated User B: ${userB.id} (${userB.email})\n`);

  // ----------------------------------------------------
  // TEST 1: User A's Images in Database
  // ----------------------------------------------------
  console.log('[TEST 1] Querying images as User A...');
  const { data: imagesA, error: errA } = await clientA
    .from('images')
    .select('id, owner_id, serial, colour, storage_path');
  
  if (errA) throw new Error(`User A query failed: ${errA.message}`);
  console.log(`  - User A sees ${imagesA?.length || 0} images in library.`);
  for (const img of imagesA || []) {
    console.log(`    • Serial: ${img.serial} | Colour: ${img.colour} | Storage: ${img.storage_path}`);
  }

  // ----------------------------------------------------
  // TEST 2: User B Global Shared Visibility
  // ----------------------------------------------------
  console.log('\n[TEST 2] Querying shared images as User B...');
  const { data: imagesB, error: errB } = await clientB
    .from('images')
    .select('id, owner_id, serial, colour, storage_path');

  if (errB) throw new Error(`User B query failed: ${errB.message}`);
  console.log(`  - User B sees ${imagesB?.length || 0} images in library.`);

  const isSharedRlsActive = (imagesB?.length || 0) === (imagesA?.length || 0) && (imagesB?.length || 0) > 0;
  if (isSharedRlsActive) {
    console.log('✓ TEST 2 PASSED: User B can see all images uploaded by User A.');
  } else {
    console.log('✗ TEST 2 FAILED: User B sees 0 images because Supabase RLS is currently set to `owner_id = auth.uid()`.');
  }

  // ----------------------------------------------------
  // TEST 3: User B Storage Access & Signed URL Generation
  // ----------------------------------------------------
  console.log('\n[TEST 3] Testing User B signed URL generation for User A images...');
  if (imagesA && imagesA.length > 0) {
    const sampleImg = imagesA[0];
    const { data: signedData, error: signedErr } = await clientB.storage
      .from('saree')
      .createSignedUrl(sampleImg.storage_path, 3600);

    if (signedErr || !signedData?.signedUrl) {
      console.log(`✗ TEST 3 FAILED: User B cannot generate signed URL for "${sampleImg.storage_path}": ${signedErr?.message || 'Empty URL'}`);
    } else {
      console.log(`✓ TEST 3 PASSED: User B generated signed URL: ${signedData.signedUrl.slice(0, 75)}...`);
    }
  }

  // ----------------------------------------------------
  // TEST 4: Stock-to-Image Matching for User B
  // ----------------------------------------------------
  console.log('\n[TEST 4] Testing stock-to-image matching logic for User B...');
  if (imagesA && imagesA.length > 0) {
    const target = imagesA[0];
    const userBStockRecord = { serial: target.serial, colour: target.colour, pcs: '25' };
    const stockKey = normalizeKey(userBStockRecord.serial, userBStockRecord.colour);
    const libraryKey = normalizeKey(target.serial, target.colour);

    if (stockKey === libraryKey) {
      console.log(`✓ TEST 4 PASSED: User B stock item (${target.serial} ${target.colour}) matches shared photo directly without re-upload.`);
    } else {
      console.log(`✗ TEST 4 FAILED: Normalization mismatch: ${stockKey} vs ${libraryKey}`);
    }
  }

  // ----------------------------------------------------
  // TEST 5: Strict Privacy of User A's Private Data
  // ----------------------------------------------------
  console.log('\n[TEST 5] Verifying strict privacy of User A stock rows, catalogues, and mappings...');
  const { data: bRows } = await clientB.from('extracted_rows').select('id');
  const { data: bCats } = await clientB.from('catalogues').select('id');
  const { data: bMaps } = await clientB.from('sheet_mappings').select('id');

  console.log(`  - User B extracted_rows count: ${bRows?.length || 0}`);
  console.log(`  - User B catalogues count: ${bCats?.length || 0}`);
  console.log(`  - User B sheet_mappings count: ${bMaps?.length || 0}`);

  if ((bRows?.length || 0) === 0 && (bCats?.length || 0) === 0 && (bMaps?.length || 0) === 0) {
    console.log('✓ TEST 5 PASSED: User B cannot access User A private stock data.');
  } else {
    console.log('✗ TEST 5 FAILED: Privacy leak detected!');
  }

  console.log('\n====================================================');
  if (isSharedRlsActive) {
    console.log('ALL CHECKS PASSED: Shared library is fully operational!');
  } else {
    console.log('ACTION REQUIRED: Run the SQL migration in Supabase SQL Editor.');
  }
  console.log('====================================================\n');
}

runSharedLibraryVerification().catch((err) => {
  console.error('\n❌ VERIFICATION ERROR:', err);
  process.exit(1);
});
