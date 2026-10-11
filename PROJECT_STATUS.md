# Project Status: Saree Catalogue Generator

## 1. Folder Structure
- `src/components/`: Core UI tabs (`LibraryTab`, `StockSheetTab`, `CataloguesTab`), layout shell, and auth modal.
- `src/lib/`: Supabase client configuration and initialization (`supabase.ts`).
- `src/services/`: OCR service delegating exclusively to server Edge Function (`geminiOcr.ts`).
- `src/storage/`: Backend data access (`index.ts`), IndexedDB catalogue cache (`catalogueCache.ts`), and device photo cache (`photoCache.ts`).
- `src/utils/`: Parsers (`excelParser.ts`, `pdfParser.ts`), matching engine (`matchingUtils.ts`), Canvas renderer (`catalogueRenderer.ts`), actions (`catalogueActions.ts`), streaming zip builder (`zipGenerator.ts`), and preloader (`photoPreloader.ts`).
- `supabase/functions/`: Serverless Edge Functions (`extract-stock-sheet` with JWT auth, rate limiting, and 10 MB limit).
- `supabase/migrations/`: Database & storage policy migrations (`20261011_harden_rls_and_storage_policies.sql`).
- `public/`: PWA static assets, web app manifest (`manifest.json`), and service worker (`sw.js`).
- `scripts/`: Automated E2E verification suites, regression benchmarks, and two-user security tests.

## 2. Tech Stack & Dependency Versions
- **Core Framework**: React 18.3.1, React-DOM 18.3.1, TypeScript 5.7.3, Vite 6.1.0.
- **Backend & Auth**: `@supabase/supabase-js` 2.49.1 (PostgreSQL, Storage, Auth, Edge Functions).
- **Document Processing**: `xlsx` (SheetJS) 0.18.5, `pdfjs-dist` 3.11.174.
- **Client Storage**: `idb` 8.0.4 (IndexedDB wrapper), Cache API.
- **Icons & Styling**: `lucide-react` 0.475.0, TailwindCSS 3.4.17, PostCSS 8.5.2, Autoprefixer 10.4.20.
- **Archive Engine**: Custom zero-dependency PKZip generator (`zipGenerator.ts`, MS-DOS timestamped, STORE mode).

## 3. Screen & Feature Verification
- **Authentication**: Email/password sign-in, sign-up, session persistence, password visibility toggle. *(VERIFIED in code)*
- **Saree Image Library**: Filename auto-parsing, client image/thumbnail compression, global shared access across all users, uploader-only edit/delete protection. *(VERIFIED in code)*
- **Duplicate Handling**: If a user uploads a serial + colour already uploaded by another user, clear message ("Already in the shared library") allows using the existing photo without re-uploading or failing. *(VERIFIED in code)*
- **Stock Sheet Import**: Excel (.xlsx/.xls/.csv) parsing, native PDF text stream parsing, scanned document Gemini Vision OCR via secure Edge Function, interactive column mapping, editable review table. *(VERIFIED in code)*
- **Inventory Matching**: Normalised serial + colour matching, colour distinction preservation (e.g. C GREEN vs B GREEN), partial match detection, missing photo flagging. *(VERIFIED in code)*
- **Catalogue Generation**: 1/2/3/4/multi-colour Canvas layouts, aspect-ratio containment, EXIF date injection, 15-item batching with event loop yields, decode concurrency capped at 4, memory cleanup after each card. *(VERIFIED in code)*
- **Storage & Export**: Device photo caching by storage path (Cache API + IDB, 150 MB cap, LRU eviction), split ZIP downloads (max 50 cards per part, memory released between parts), Web Share API. *(VERIFIED in code)*
- **Cache Management**: 14-day automatic retention pruning (current active sheet protected), Settings button to "Clear generated images", storage quota display (`navigator.storage.estimate`), and persistent storage request (`navigator.storage.persist`). *(VERIFIED in code)*

## 4. End-to-End Data Flow
1. **Photo Upload**: User uploads photo -> client parses serial/colour -> resizes to 1600px main & 300px thumb -> uploads to `saree/shared/` -> inserts into `images`.
2. **Stock Import**: User uploads Excel/PDF/Photo -> parsed locally via SheetJS/pdf.js or server-side via Edge Function with Gemini Vision.
3. **Extraction & Review**: Tabular rows mapped by column headers -> stored in `extracted_rows` -> reviewed and edited in table.
4. **Matching**: App matches stock rows against shared image library using normalised keys (`serial:::colour`).
5. **Catalogue Generation**: Selected serials rendered on Canvas in 15-item batches; photos loaded from device cache by storage path.
6. **JPEG Export**: Canvas exported to 0.92 JPEG -> injected with EXIF DateTime/DateTimeOriginal -> saved to IndexedDB.
7. **Distribution**: Cards viewed in gallery -> downloaded as JPEGs, shared via Web Share, or downloaded as split ZIP archives (max 50 items/part).
8. **Optional Backup**: User optionally taps "Save to Cloud" to sync generated JPEGs to Supabase Storage.

## 5. Supabase Architecture
- **Database Tables**:
  - `images`: `id` (uuid, PK), `owner_id` (uuid), `serial` (text), `colour` (text), `design_name` (text), `storage_path` (text), `created_at` (timestamptz).
  - `extracted_rows`: `id` (uuid, PK), `owner_id` (uuid), `serial` (text), `colour` (text), `design` (text), `pcs` (text), `created_at` (timestamptz).
  - `catalogues`: `id` (uuid, PK), `owner_id` (uuid), `serial` (text), `storage_path` (text), `created_at` (timestamptz).
  - `sheet_mappings`: `id` (uuid, PK), `owner_id` (uuid), `sheet_name` (text), `mapping` (jsonb), `created_at` (timestamptz).
- **Row-Level Security (RLS)**:
  - `images`: `SELECT` allowed for all authenticated users (Shared Library); `INSERT`, `UPDATE`, `DELETE` restricted to `auth.uid() = owner_id` (uploader only).
  - `extracted_rows`, `catalogues`, `sheet_mappings`: All operations restricted to `auth.uid() = owner_id` (strictly private per user).
- **Storage Buckets & Paths**:
  - Bucket: `saree` (Authenticated access).
  - Path: `shared/images/<uuid>.jpg` & `shared/thumbs/<uuid>.jpg` (Shared library photos and thumbnails; delete/update restricted to original uploader).
  - Path: `<userId>/catalogues/<serial>.jpg` (Private user-saved catalogue cards).
- **Edge Functions**:
  - `extract-stock-sheet`: Hardened Deno serverless proxy verifying caller JWT, rejecting payloads > 10 MB, enforcing 15 req/min rate limit per user, using server secret `GEMINI_API_KEY`.

## 6. src/storage/index.ts Exported Functions
- `ensureSignedUrls(paths)`: Generates and caches 1-hour signed URLs for storage objects.
- `listImages(ownerId?)`: Fetches all shared library image records and signs URLs.
- `addImage(data, ownerId?)`: Uploads photo to shared storage and inserts database record with duplicate check.
- `updateImage(id, updates)`: Updates metadata or replaces photo for owned image.
- `deleteImage(id)`: Removes image files from storage and deletes database record.
- `saveExtractedRows(rows)`: Replaces user's active private stock inventory in `extracted_rows`.
- `getExtractedRows()`: Retrieves user's private stock rows.
- `saveGeneratedCatalogues(catalogues)`: Uploads catalogue JPEGs to user storage path and upserts database records.
- `getGeneratedCatalogues()`: Fetches user's private cloud-saved catalogue records with signed URLs.
- `deleteGeneratedCatalogue(serial)`: Deletes user's catalogue image from storage and removes database row.
- `saveSheetMapping(sheetName, mapping)`: Persists column configuration for a sheet name.
- `getSheetMapping(sheetName)`: Retrieves saved column mapping configuration.
- `cleanupStorageTempFiles(userId?)`: Cleans up abandoned temp files from storage.
- `clearAllStockData()`: Clears user's extracted rows, temp files, cloud catalogues, and IndexedDB catalogue cache while preserving shared photo library.
- `clearAllLocalData()`: Clears user's stock rows, temp files, cloud catalogues, sheet mappings, and IndexedDB catalogue cache.

## 7. Gemini API Key Configuration
- **Server-Side Secret**: Stored exclusively as server secret `GEMINI_API_KEY` in Supabase Edge Functions (`extract-stock-sheet`).
- **Frontend Code**: Completely removed `VITE_GEMINI_API_KEY` from client code, `.env.example`, and `.env`.
- **Security Audit**: Verified zero API keys or service role keys in browser bundles or git history. Direct client calls to Google Generative Language API removed.

## 8. Supabase Plan Limits & Quota Specifications
- **Supabase Free Plan**:
  - File Storage: 1 GB
  - Egress Bandwidth: 5 GB/month
  - Database Storage: 500 MB
  - Inactivity: Pauses after 1 week of inactivity
- **Supabase Pro Plan**:
  - File Storage: 100 GB
  - Egress Bandwidth: 250 GB/month
  - Database Storage: 8 GB
  - Inactivity: No pausing

## 9. Real Application Measurements
- **Library Assets in DB**: 2 representative saree images (`1861 MARUN`, `1861 CREAM`).
- **Average Original Photo Size**: 58 KB – 218 KB (~120 KB average).
- **Average Thumbnail Size**: ~20 KB.
- **Average Generated Catalogue Size**: ~308 KB ($1600 \times 1800$px JPEG at 0.92 quality; 236 KB to 374 KB range).
- **Sample Document Benchmarks**: VReport workbook: 542 unique items (15,029 pcs); Scanned PDF: 186 items (3,759 pcs).
- **Desktop Generation Speed**: 13.3 ms per card (~75 cards/sec); 100-card ZIP creation: 67.2 ms.

## 10. Environment Variable Names
- `VITE_SUPABASE_URL` (Publishable client URL)
- `VITE_SUPABASE_ANON_KEY` (Publishable client anon key)
- `GEMINI_API_KEY` (Server-side Edge Function secret ONLY)
