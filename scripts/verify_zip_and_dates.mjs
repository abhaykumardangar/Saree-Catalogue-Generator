import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';
import { createZipBlob, dateToDosDateTime } from '../src/utils/zipGenerator.ts';
import { injectExifTimestamp } from '../src/utils/catalogueRenderer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

let total = 0;
let passed = 0;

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

async function runZipAndDateVerification() {
  console.log('====================================================');
  console.log('VERIFYING CATALOGUE DATE METADATA & ZIP SAFETY');
  console.log('====================================================\n');

  // ----------------------------------------------------
  // TEST 1: EXIF Metadata Date Injection
  // ----------------------------------------------------
  console.log('[TEST 1] Verifying EXIF Date Injection into JPEG...');
  const minimalJpeg = Buffer.from([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, // APP0
    0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08, 0x07, 0x07, 0x07, 0x09, 0x09, 0x08,
    0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12, 0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d,
    0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20, 0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30,
    0x31, 0x34, 0x34, 0x34, 0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32,
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00,
    0xff, 0xc4, 0x00, 0x1f, 0x00, 0x00, 0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0x00,
    0xff, 0xd9 // EOI
  ]);

  const testDate = new Date();
  const taggedJpeg = injectExifTimestamp(new Uint8Array(minimalJpeg), testDate);

  // Validate APP1 marker (0xFF, 0xE1) right after SOI
  assert(taggedJpeg[0] === 0xff && taggedJpeg[1] === 0xd8, 'JPEG starts with SOI (0xFFD8)');
  assert(taggedJpeg[2] === 0xff && taggedJpeg[3] === 0xe1, 'JPEG contains APP1 segment at offset 2');

  const taggedBuf = Buffer.from(taggedJpeg);
  const exifStr = taggedBuf.toString('binary');
  assert(exifStr.includes('Exif\0\0'), 'APP1 contains valid Exif header');
  assert(exifStr.includes('Saree Catalogue Generator'), 'APP1 contains Software tag');

  const pad = (n) => String(n).padStart(2, '0');
  const expectedDatePrefix = `${testDate.getFullYear()}:${pad(testDate.getMonth() + 1)}:${pad(testDate.getDate())}`;
  assert(exifStr.includes(expectedDatePrefix), `APP1 contains valid date string (${expectedDatePrefix})`);

  // ----------------------------------------------------
  // TEST 2: MS-DOS Date Time Encoding
  // ----------------------------------------------------
  console.log('\n[TEST 2] Verifying MS-DOS Date/Time Calculation...');
  const { dosTime, dosDate } = dateToDosDateTime(testDate);
  const decYear = ((dosDate >> 9) & 0x7f) + 1980;
  const decMonth = (dosDate >> 5) & 0x0f;
  const decDay = dosDate & 0x1f;

  assert(decYear === testDate.getFullYear(), `Decoded DOS year matches current year (${decYear})`);
  assert(decMonth === testDate.getMonth() + 1, `Decoded DOS month matches current month (${decMonth})`);
  assert(decDay === testDate.getDate(), `Decoded DOS day matches current day (${decDay})`);
  assert(dosDate > 0 && dosTime > 0, `DOS timestamp is non-zero (avoids 1979 fallback date)`);

  // ----------------------------------------------------
  // TEST 3: ZIP Generation & macOS Archive Extraction Date Check
  // ----------------------------------------------------
  console.log('\n[TEST 3] Verifying ZIP archive extraction timestamps on macOS...');
  const scratchDir = path.join(rootDir, 'test_zip_scratch');
  const extractDir = path.join(scratchDir, 'extracted');
  fs.mkdirSync(scratchDir, { recursive: true });

  const mockZipFiles = [
    { name: 'D.No_1807.jpg', data: Buffer.from('JPEG_DATA_1807'), date: testDate },
    { name: 'D.No_5524.jpg', data: Buffer.from('JPEG_DATA_5524'), date: testDate },
  ];

  const zipBlob = await createZipBlob(mockZipFiles);
  const zipBuffer = Buffer.from(await zipBlob.arrayBuffer());
  const zipFilePath = path.join(scratchDir, 'test_catalogues.zip');
  fs.writeFileSync(zipFilePath, zipBuffer);

  assert(fs.existsSync(zipFilePath), 'ZIP file written to disk');
  assert(zipBuffer.readUInt32LE(0) === 0x04034b50, 'ZIP starts with valid PKZip local header signature');

  // Extract using system unzip
  execSync(`unzip -o "${zipFilePath}" -d "${extractDir}"`);
  const extractedFile1 = path.join(extractDir, 'D.No_1807.jpg');
  const extractedFile2 = path.join(extractDir, 'D.No_5524.jpg');

  assert(fs.existsSync(extractedFile1) && fs.existsSync(extractedFile2), 'All files extracted successfully');

  const stat1 = fs.statSync(extractedFile1);
  const statYear = stat1.mtime.getFullYear();
  assert(statYear === testDate.getFullYear(), `Extracted file modification year is ${statYear} (NOT 1979!)`);
  assert(stat1.mtime.getMonth() === testDate.getMonth(), `Extracted file modification month matches current month`);
  console.log(`  - Extracted file mtime: ${stat1.mtime.toString()}`);

  // Confirm original ZIP was NOT deleted by extraction
  assert(fs.existsSync(zipFilePath), 'ZIP archive remains intact after extraction');

  // ----------------------------------------------------
  // TEST 4: Filename Sanitization & Duplicate Serial Safety
  // ----------------------------------------------------
  console.log('\n[TEST 4] Verifying Duplicate Serial Handling & Filename Sanitization...');
  const usedFilenames = new Set();
  const getUniqueZipFilename = (serial) => {
    const baseClean = serial.trim().replace(/[\\/:*?"<>|]/g, '_') || 'Catalogue';
    let candidate = `D.No_${baseClean}.jpg`;
    let counter = 2;
    while (usedFilenames.has(candidate.toLowerCase())) {
      candidate = `D.No_${baseClean}_${counter}.jpg`;
      counter++;
    }
    usedFilenames.add(candidate.toLowerCase());
    return candidate;
  };

  const name1 = getUniqueZipFilename('1807');
  const name2 = getUniqueZipFilename('1807'); // duplicate serial
  const name3 = getUniqueZipFilename('1807'); // triplicate serial
  const name4 = getUniqueZipFilename('5524/SPECIAL:A'); // illegal chars in filename

  assert(name1 === 'D.No_1807.jpg', `First serial filename is ${name1}`);
  assert(name2 === 'D.No_1807_2.jpg', `Duplicate serial safely disambiguated to ${name2}`);
  assert(name3 === 'D.No_1807_3.jpg', `Triplicate serial safely disambiguated to ${name3}`);
  assert(name4 === 'D.No_5524_SPECIAL_A.jpg', `Illegal characters sanitized to ${name4}`);

  // Test extraction of disambiguated duplicate files
  const dupZipBlob = await createZipBlob([
    { name: name1, data: Buffer.from('CONTENT_1') },
    { name: name2, data: Buffer.from('CONTENT_2') },
    { name: name4, data: Buffer.from('CONTENT_3') },
  ]);
  const dupZipPath = path.join(scratchDir, 'test_dup.zip');
  fs.writeFileSync(dupZipPath, Buffer.from(await dupZipBlob.arrayBuffer()));

  const dupExtractDir = path.join(scratchDir, 'dup_extracted');
  execSync(`unzip -o "${dupZipPath}" -d "${dupExtractDir}"`);

  const f1 = fs.readFileSync(path.join(dupExtractDir, name1), 'utf8');
  const f2 = fs.readFileSync(path.join(dupExtractDir, name2), 'utf8');
  const f4 = fs.readFileSync(path.join(dupExtractDir, name4), 'utf8');

  assert(f1 === 'CONTENT_1', 'Original serial extracted without being overwritten');
  assert(f2 === 'CONTENT_2', 'Duplicate serial extracted to distinct file without overwriting');
  assert(f4 === 'CONTENT_3', 'Sanitized filename extracted safely');

  // Clean up scratch files
  fs.rmSync(scratchDir, { recursive: true, force: true });
  console.log('✓ Cleaned temporary test files.');

  // ----------------------------------------------------
  // SUMMARY
  // ----------------------------------------------------
  console.log('\n====================================================');
  console.log(`VERIFICATION COMPLETE: ${passed}/${total} tests passed.`);
  console.log('====================================================');
}

runZipAndDateVerification().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
