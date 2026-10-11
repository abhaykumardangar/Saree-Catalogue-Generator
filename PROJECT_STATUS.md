# Project Status: Saree Catalogue Generator

## 1. Folder Structure
- `src/components/`: Core UI tabs (`LibraryTab`, `StockSheetTab`, `CataloguesTab`), layout shell, and auth modal.
- `src/lib/`: Supabase client configuration and initialization (`supabase.ts`).
- `src/services/`: Google Gemini Vision OCR service for scanned sheets (`geminiOcr.ts`).
- `src/storage/`: Backend data access (`index.ts`), IndexedDB cache (`catalogueCache.ts`), and dev database helper (`devDb.ts`).
- `src/utils/`: Parsers (`excelParser.ts`, `pdfParser.ts`), matching engine (`matchingUtils.ts`), Canvas renderer (`catalogueRenderer.ts`), actions (`catalogueActions.ts`), streaming zip builder (`zipGenerator.ts`), and preloader (`photoPreloader.ts`).
- `supabase/functions/`: Serverless Edge Functions (`extract-stock-sheet` for production OCR).
- `public/`: PWA static assets, web app manifest (`manifest.json`), and service worker (`sw.js`).
- `scripts/`: Automated E2E verification suites and regression benchmarks.

## 2. Tech Stack & Dependency Versions
- **Core Framework**: React 18.3.1, React-DOM 18.3.1, TypeScript 5.7.3, Vite 6.1.0.
- **Backend & Auth**: `@supabase/supabase-js` 2.49.1 (PostgreSQL, Storage, Auth, Edge Functions).
- **Document Processing**: `xlsx` (SheetJS) 0.18.5, `pdfjs-dist` 3.11.174.
- **Client Storage**: `idb` 8.0.4 (IndexedDB wrapper).
- **Icons & Styling**: `lucide-react` 0.475.0, TailwindCSS 3.4.17, PostCSS 8.5.2, Autoprefixer 10.4.20.
- **Archive Engine**: Custom zero-dependency PKZip generator (`zipGenerator.ts`, MS-DOS timestamped, STORE mode).

## 3. Screen & Feature Verification
- **Authentication**: Email/password sign-in, sign-up, session persistence, password visibility toggle. *(VERIFIED in code)*
- **Saree Image Library**: Filename auto-parsing, client image/thumbnail compression, global shared access across all users, deletion. *(VERIFIED in code)*
- **Stock Sheet Import**: Excel (.xlsx/.xls/.csv) parsing, native PDF text stream parsing, scanned document Gemini Vision OCR, interactive column mapping, editable review table. *(VERIFIED in code)*
- **Inventory Matching**: Normalised serial + colour matching, colour distinction preservation (e.g. C GREEN vs B GREEN), partial match detection, missing photo flagging. *(VERIFIED in code)*
- **Catalogue Generation**: 1/2/3/4/multi-colour Canvas layouts, aspect-ratio containment, EXIF date injection, 15-item batching with event loop yields, rolling ETA calculation, retry on error. *(VERIFIED in code)*
- **Storage & Export**: IndexedDB local persistence, on-demand Supabase cloud backup, single JPEG download, Web Share API, bulk zero-network ZIP creation. *(VERIFIED in code)*
- **Missing / Incomplete / TODO**:
  - No batch deletion button for catalogues in the UI (only per-card delete or clear all stock data). *(VERIFIED in code)*
  - No client-side quota warning if device IndexedDB approaches browser limits. *(VERIFIED in code)*

## 4. End-to-End Data Flow
1. **Photo Upload**: User uploads photo -> client parses serial/colour -> resizes to 1600px main & 300px thumb -> uploads to `saree/shared/` -> inserts into `images`.
2. **Stock Import**: User uploads Excel/PDF/Photo -> parsed locally via SheetJS/pdf.js or server-side via Gemini Vision.
3. **Extraction & Review**: Tabular rows mapped by column headers -> stored in `extracted_rows` -> reviewed and edited in table.
4. **Matching**: App matches stock rows against shared image library using normalised keys (`serial:::colour`).
5. **Catalogue Generation**: Selected serials rendered on HTML5 Canvas in 15-item batches using preloaded photo cache.
6. **JPEG Export**: Canvas exported to 0.92 JPEG -> injected with EXIF DateTime/DateTimeOriginal -> saved to IndexedDB.
7. **Distribution**: Cards viewed in gallery -> downloaded as JPEGs, shared via Web Share, or bundled into a ZIP archive.
8. **Optional Backup**: User optionally taps "Save to Cloud" to sync generated JPEGs to Supabase Storage.

## 5. Supabase Architecture
- **Database Tables**:
  - `images`: `id` (uuid, PK), `owner_id` (uuid), `serial` (text), `colour` (text), `design_name` (text), `storage_path` (text), `created_at` (timestamptz).
  - `extracted_rows`: `id` (uuid, PK), `owner_id` (uuid), `serial` (text), `colour` (text), `design` (text), `pcs` (text), `created_at` (timestamptz).
  - `catalogues`: `id` (uuid, PK), `owner_id` (uuid), `serial` (text), `storage_path` (text), `created_at` (timestamptz).
  - `sheet_mappings`: `id` (uuid, PK), `owner_id` (uuid), `sheet_name` (text), `mapping` (jsonb), `created_at` (timestamptz).
- **Row-Level Security (RLS)**:
  - `images`: `SELECT` allowed for all authenticated users (Shared Library); `INSERT`/`UPDATE`/`DELETE` restricted to `auth.uid() = owner_id`.
  - `extracted_rows`, `catalogues`, `sheet_mappings`: All operations restricted to `auth.uid() = owner_id` (Private per user).
- **Storage Buckets & Paths**:
  - Bucket: `saree` (Authenticated access).
  - Path: `shared/images/<uuid>.jpg` & `shared/thumbs/<uuid>.jpg` (Shared library assets).
  - Path: `<userId>/catalogues/<serial>.jpg` (Optional user-saved catalogue cards).
- **Edge Functions**:
  - `extract-stock-sheet`: Deno serverless proxy forwarding base64 images to Gemini Flash OCR with server-side API key.

## 6. src/storage/index.ts Exported Functions
- `ensureSignedUrls(paths)`: Generates and caches 1-hour signed URLs for storage objects.
- `listImages(ownerId?)`: Fetches all shared library image records and signs URLs.
- `addImage(data, ownerId?)`: Uploads main image and thumbnail to shared storage and inserts database record.
- `deleteImage(id, storagePath)`: Removes image files from storage and deletes database record.
- `saveExtractedRows(rows, ownerId?)`: Replaces user's active private stock inventory in `extracted_rows`.
- `getExtractedRows(ownerId?)`: Retrieves user's private stock rows.
- `saveGeneratedCatalogues(catalogues)`: Uploads catalogue JPEGs to user storage path and upserts database records.
- `getGeneratedCatalogues(ownerId?)`: Fetches user's private cloud-saved catalogue records with signed URLs.
- `deleteGeneratedCatalogue(serial)`: Deletes user's catalogue image from storage and removes database row.
- `saveSheetMapping(sheetName, mapping)`: Persists column configuration for a sheet name.
- `getSheetMapping(sheetName)`: Retrieves saved column mapping configuration.
- `clearAllStockData()`: Clears user's extracted rows and cloud catalogues while preserving the shared library.
- `clearAllLocalData()`: Clears user's stock rows, cloud catalogues, and sheet mappings.

## 7. Gemini API Key Configuration
- **Production**: Stored exclusively as server-side secret `GEMINI_API_KEY` inside Supabase Edge Functions.
- **Local Development**: Configured via local `.env` variable `VITE_GEMINI_API_KEY`.
- **Security Audit**: CONFIRMED zero hardcoded API keys in frontend code; `geminiOcr.ts` blocks direct client calls in production.

## 8. Known Risks, Bugs & Performance Concerns
- **Memory on Low-End Mobile**: Packaging 500 catalogues (~150 MB binary) into a single ZIP in memory risks tab termination on 2 GB RAM mobile devices.
- **Supabase Egress Quota**: 2 GB/month limit on Supabase Free Tier could be exceeded if 15 users regularly download uncached library photos.
- **Local Storage Growth**: IndexedDB does not auto-prune old catalogues; generating 500 items weekly accumulates ~600 MB locally over a month.
- **Lack of Multi-Select Deletion**: UI only supports single-card deletion or clearing all user data.

## 9. Real Application Measurements
- **Library Assets in DB**: 2 representative saree images (`1861 MARUN`, `1861 CREAM`).
- **Average Original Photo Size**: 58 KB – 218 KB (~120 KB average).
- **Average Thumbnail Size**: ~20 KB.
- **Average Generated Catalogue Size**: ~308 KB ($1600 \times 1800$px JPEG at 0.92 quality; 236 KB to 374 KB range).
- **Sample Document Benchmarks**: VReport workbook: 542 unique items (15,029 pcs); Scanned PDF: 186 items (3,759 pcs).
- **Desktop Generation Speed**: 13.3 ms per card (~75 cards/sec); 100-card ZIP creation: 67.2 ms.

## 10. Environment Variable Names
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_GEMINI_API_KEY`
- `GEMINI_API_KEY`
