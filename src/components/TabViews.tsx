import React from 'react';
import { Image, FileSpreadsheet, BookOpen } from 'lucide-react';

export const LibraryPlaceholder: React.FC = () => {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-indigo-400 mb-4 shadow-inner">
        <Image className="w-8 h-8" />
      </div>
      <h2 className="text-lg font-semibold text-white">Image Library</h2>
      <p className="text-xs text-neutral-400 mt-1 max-w-[280px]">
        Bulk upload saree photos, automatic serial & colour guessing from filenames, resize, and manage your image catalog.
      </p>
      <div className="mt-4 px-3 py-1.5 rounded-full bg-neutral-800 border border-neutral-700 text-[11px] text-neutral-400">
        Stage 2 Feature
      </div>
    </div>
  );
};

export const StockSheetPlaceholder: React.FC = () => {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-indigo-400 mb-4 shadow-inner">
        <FileSpreadsheet className="w-8 h-8" />
      </div>
      <h2 className="text-lg font-semibold text-white">Stock Sheet Upload</h2>
      <p className="text-xs text-neutral-400 mt-1 max-w-[280px]">
        Upload PDF or photo of printed stock sheets. Automatic extraction with Gemini Vision, review table, and matching.
      </p>
      <div className="mt-4 px-3 py-1.5 rounded-full bg-neutral-800 border border-neutral-700 text-[11px] text-neutral-400">
        Stage 3 & 4 Feature
      </div>
    </div>
  );
};

export const CataloguesPlaceholder: React.FC = () => {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-indigo-400 mb-4 shadow-inner">
        <BookOpen className="w-8 h-8" />
      </div>
      <h2 className="text-lg font-semibold text-white">Catalogues</h2>
      <p className="text-xs text-neutral-400 mt-1 max-w-[280px]">
        Generate composite catalogue cards per serial, preview full-screen, download individually or export as ZIP.
      </p>
      <div className="mt-4 px-3 py-1.5 rounded-full bg-neutral-800 border border-neutral-700 text-[11px] text-neutral-400">
        Stage 5 Feature
      </div>
    </div>
  );
};
