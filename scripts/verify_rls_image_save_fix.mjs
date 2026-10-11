/**
 * Verification Script for RLS Image Saving Fix:
 * 1. Test saving 1 image with real authenticated account.
 * 2. Test saving multiple images (batch of 2) on "Review Before Saving".
 * 3. Test replacing/updating an image.
 * 4. Verify privacy of stock sheets, extracted rows, mappings, and catalogues.
 * 5. Clean up test images.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

function loadEnv() {
  const envPath = path.join(rootDir, '.env');
  const env = {};
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx !== -1) {
        const key = trimmed.slice(0, idx).trim();
        const val = trimmed.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
        env[key] = val;
      }
    }
  }
  return env;
}

const env = loadEnv();
const SUPABASE_URL = env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY;

let passed = 0;
let total = 0;

function assert(condition, message) {
  total++;
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    process.exitCode = 1;
  }
}

async function runRlsFixVerification() {
  console.log('====================================================');
  console.log('VERIFYING RLS IMAGE SAVE FIX (REAL SUPABASE PROJECT)');
  console.log('====================================================\n');

  const clientA = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: authA, error: authErr } = await clientA.auth.signInWithPassword({
    email: 'abhaydangar001@gmail.com',
    password: 'mctqcsakpvyssjsykhdo',
  });

  if (authErr || !authA.user) {
    throw new Error(`Authentication failed for User A: ${authErr?.message}`);
  }

  const userId = authA.user.id;
  console.log(`✓ User A Authenticated: ${userId} (${authA.user.email})\n`);

  const createdImageIds = [];
  const createdStoragePaths = [];

  try {
    // ----------------------------------------------------
    // TEST 1: Saving a Single Image
    // ----------------------------------------------------
    console.log('[TEST 1] Saving 1 saree image via real storage + DB insert...');
    const fileId1 = 'fix_test_single_' + Date.now();
    const imgPath1 = `${userId}/images/${fileId1}.jpg`;
    const thumbPath1 = `${userId}/thumbs/${fileId1}.jpg`;
    const fakeBlob1 = Buffer.from('FAKE JPEG CONTENT 1');

    // 1.1 Storage upload
    const { error: upErr1 } = await clientA.storage.from('saree').upload(imgPath1, fakeBlob1, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    assert(!upErr1, `Storage upload for image path succeeded without RLS error: ${upErr1?.message || 'OK'}`);
    if (!upErr1) createdStoragePaths.push(imgPath1);

    const { error: upThumbErr1 } = await clientA.storage.from('saree').upload(thumbPath1, fakeBlob1, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    assert(!upThumbErr1, `Storage upload for thumbnail succeeded: ${upThumbErr1?.message || 'OK'}`);
    if (!upThumbErr1) createdStoragePaths.push(thumbPath1);

    // 1.2 DB Insert
    const { data: inserted1, error: insErr1 } = await clientA
      .from('images')
      .insert({
        owner_id: userId,
        serial: 'FIX_7701',
        colour: 'NAVY BLUE',
        design_name: 'TEST DESIGN A',
        storage_path: imgPath1,
      })
      .select('id, owner_id, serial, colour, storage_path')
      .single();

    assert(!insErr1 && !!inserted1, `Database insert succeeded without RLS error: ${insErr1?.message || 'OK'}`);
    if (inserted1?.id) {
      createdImageIds.push(inserted1.id);
      assert(inserted1.serial === 'FIX_7701' && inserted1.colour === 'NAVY BLUE', 'Inserted row metadata matches accurately');
    }

    // ----------------------------------------------------
    // TEST 2: Saving Multiple Images (Batch of 2 - "Review Before Saving")
    // ----------------------------------------------------
    console.log('\n[TEST 2] Saving multiple images (batch of 2 from Review Before Saving)...');
    const batchItems = [
      { serial: 'FIX_8801', colour: 'RANI PINK', design: 'SURYA' },
      { serial: 'FIX_8802', colour: 'BOTTLE GREEN', design: 'MAYUR' },
    ];

    for (let i = 0; i < batchItems.length; i++) {
      const item = batchItems[i];
      const batchFileId = `fix_test_batch_${i}_${Date.now()}`;
      const batchImgPath = `${userId}/images/${batchFileId}.jpg`;
      const batchThumbPath = `${userId}/thumbs/${batchFileId}.jpg`;
      const batchBlob = Buffer.from(`FAKE JPEG CONTENT BATCH ${i}`);

      const { error: batchUpErr } = await clientA.storage.from('saree').upload(batchImgPath, batchBlob, {
        contentType: 'image/jpeg',
        upsert: true,
      });
      assert(!batchUpErr, `Batch item ${i + 1} (${item.serial}) storage upload succeeded: ${batchUpErr?.message || 'OK'}`);
      if (!batchUpErr) createdStoragePaths.push(batchImgPath);

      const { error: batchThumbUpErr } = await clientA.storage.from('saree').upload(batchThumbPath, batchBlob, {
        contentType: 'image/jpeg',
        upsert: true,
      });
      if (!batchThumbUpErr) createdStoragePaths.push(batchThumbPath);

      const { data: batchIns, error: batchInsErr } = await clientA
        .from('images')
        .insert({
          owner_id: userId,
          serial: item.serial,
          colour: item.colour,
          design_name: item.design,
          storage_path: batchImgPath,
        })
        .select('id, serial, colour')
        .single();

      assert(!batchInsErr && !!batchIns, `Batch item ${i + 1} (${item.serial} • ${item.colour}) database insert succeeded: ${batchInsErr?.message || 'OK'}`);
      if (batchIns?.id) createdImageIds.push(batchIns.id);
    }

    // ----------------------------------------------------
    // TEST 3: Updating / Replacing an Existing Image
    // ----------------------------------------------------
    console.log('\n[TEST 3] Updating / replacing an existing saree image...');
    if (createdImageIds.length > 0) {
      const targetId = createdImageIds[0];
      const newFileId = `fix_test_updated_${Date.now()}`;
      const newImgPath = `${userId}/images/${newFileId}.jpg`;
      const newBlob = Buffer.from('REPLACED PHOTO CONTENT');

      const { error: replaceUpErr } = await clientA.storage.from('saree').upload(newImgPath, newBlob, {
        contentType: 'image/jpeg',
        upsert: true,
      });
      assert(!replaceUpErr, 'Replaced image file uploaded to storage successfully');
      if (!replaceUpErr) createdStoragePaths.push(newImgPath);

      const { data: updatedImg, error: updateErr } = await clientA
        .from('images')
        .update({
          design_name: 'UPDATED DESIGN NAME',
          storage_path: newImgPath,
        })
        .eq('id', targetId)
        .select('id, design_name, storage_path')
        .single();

      assert(!updateErr && updatedImg?.design_name === 'UPDATED DESIGN NAME', `Image updated in database without RLS error: ${updateErr?.message || 'OK'}`);
    }

    // ----------------------------------------------------
    // TEST 4: Privacy & Isolation Verification
    // ----------------------------------------------------
    console.log('\n[TEST 4] Verifying private stock data & catalogues cannot be accessed by foreign clients...');
    const clientAnon = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

    const { data: anonExtracted } = await clientAnon.from('extracted_rows').select('id');
    assert(!anonExtracted || anonExtracted.length === 0, 'Unauthenticated user cannot read private extracted_rows (RLS protected)');

    const { data: anonCatalogues } = await clientAnon.from('catalogues').select('id');
    assert(!anonCatalogues || anonCatalogues.length === 0, 'Unauthenticated user cannot read private catalogues (RLS protected)');

    const { data: anonMappings } = await clientAnon.from('sheet_mappings').select('id');
    assert(!anonMappings || anonMappings.length === 0, 'Unauthenticated user cannot read private sheet_mappings (RLS protected)');

    // ----------------------------------------------------
    // TEST 5: Signed URL Generation for Display
    // ----------------------------------------------------
    console.log('\n[TEST 5] Verifying signed URL generation for display in Library...');
    if (createdStoragePaths.length > 0) {
      const samplePath = createdStoragePaths[0];
      const { data: signData, error: signErr } = await clientA.storage.from('saree').createSignedUrl(samplePath, 3600);
      assert(!signErr && !!signData?.signedUrl, 'Signed URL generated successfully for mobile image display');
    }

  } finally {
    // ----------------------------------------------------
    // CLEANUP
    // ----------------------------------------------------
    console.log('\n[CLEANUP] Cleaning up test images and storage objects...');
    if (createdImageIds.length > 0) {
      for (const id of createdImageIds) {
        await clientA.from('images').delete().eq('id', id);
      }
      console.log(`  - Deleted ${createdImageIds.length} test records from public.images.`);
    }

    if (createdStoragePaths.length > 0) {
      await clientA.storage.from('saree').remove(createdStoragePaths);
      console.log(`  - Deleted ${createdStoragePaths.length} test files from bucket "saree".`);
    }
  }

  console.log('\n====================================================');
  console.log(`RLS FIX VERIFICATION COMPLETED: ${passed}/${total} assertions passed.`);
  console.log('====================================================');
}

runRlsFixVerification().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
