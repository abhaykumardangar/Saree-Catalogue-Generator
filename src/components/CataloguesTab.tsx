import React, { useState, useEffect, useMemo } from 'react';
import {
  BookOpen,
  Sparkles,
  Download,
  Share2,
  Maximize2,
  Trash2,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Search,
  ArrowLeft,
  Archive,
  Eye,
  X,
  Info
} from 'lucide-react';
import {
  GeneratedCatalogue,
  getGeneratedCatalogues,
  saveGeneratedCatalogues,
  deleteGeneratedCatalogue,
  getExtractedRows,
  listImages,
  StoredImage,
  ExtractedRowItem
} from '../storage';
import { matchStockRowsWithImages, SerialMatchGroup } from '../utils/matchingUtils';
import {
  computeCatalogueLayout,
  generateCatalogueJpegBlob,
  MatchedColourPhoto
} from '../utils/catalogueRenderer';
import {
  downloadSingleCatalogue,
  downloadAllCataloguesAsZip,
  shareCatalogueImage
} from '../utils/catalogueActions';

type ViewMode = 'gallery' | 'review';

export const CataloguesTab: React.FC = () => {
  const [catalogues, setCatalogues] = useState<GeneratedCatalogue[]>([]);
  const [stockRows, setStockRows] = useState<ExtractedRowItem[]>([]);
  const [sharedImages, setSharedImages] = useState<StoredImage[]>([]);

  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('gallery');
  const [searchQuery, setSearchQuery] = useState('');

  // Generation flow state
  const [isGenerating, setIsGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState<{ current: number; total: number; serial: string } | null>(null);
  const [includePartial, setIncludePartial] = useState(false);
  const [selectedSerials, setSelectedSerials] = useState<Set<string>>(new Set());

  // Modal / Preview state
  const [previewCatalogue, setPreviewCatalogue] = useState<GeneratedCatalogue | null>(null);
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState<{ current: number; total: number } | null>(null);

  // Notices
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  // Load data on mount
  useEffect(() => {
    loadAllData();
  }, []);

  const loadAllData = async () => {
    setLoading(true);
    try {
      const [cats, rows, imgs] = await Promise.all([
        getGeneratedCatalogues(),
        getExtractedRows(),
        listImages(),
      ]);
      setCatalogues(cats);
      setStockRows(rows);
      setSharedImages(imgs);
    } catch (err) {
      console.error('Failed to load catalogue data:', err);
      setErrorNotice('Failed to load catalogue records from storage.');
    } finally {
      setLoading(false);
    }
  };

  // Compute Stage 4 matching groups across active stock and shared library
  const matchingSummary = useMemo(() => {
    return matchStockRowsWithImages(stockRows, sharedImages);
  }, [stockRows, sharedImages]);

  // Analyze serial groups for catalogue eligibility
  const generationEligibility = useMemo(() => {
    const fullMatched: SerialMatchGroup[] = [];
    const partialMatched: SerialMatchGroup[] = [];
    const unMatched: SerialMatchGroup[] = [];

    for (const group of matchingSummary.groups) {
      if (group.isFullyMatched && group.items.length > 0) {
        fullMatched.push(group);
      } else if (group.matchedCount > 0) {
        partialMatched.push(group);
      } else {
        unMatched.push(group);
      }
    }

    return {
      fullMatched,
      partialMatched,
      unMatched,
      totalEligible: fullMatched.length + (includePartial ? partialMatched.length : 0),
    };
  }, [matchingSummary.groups, includePartial]);

  // By default, select all fully matched serials (and partial if toggle enabled)
  useEffect(() => {
    const allEligible = new Set<string>();
    generationEligibility.fullMatched.forEach((g) => allEligible.add(g.serial));
    if (includePartial) {
      generationEligibility.partialMatched.forEach((g) => allEligible.add(g.serial));
    }
    setSelectedSerials(allEligible);
  }, [generationEligibility.fullMatched.length, generationEligibility.partialMatched.length, includePartial]);

  // Handle generation execution
  const handleStartGeneration = async () => {
    if (isGenerating) return; // Prevent duplicate taps
    const serialsToProcess = Array.from(selectedSerials);
    if (serialsToProcess.length === 0) {
      setErrorNotice('Please select at least one serial number to generate.');
      return;
    }

    setIsGenerating(true);
    setErrorNotice(null);
    setSuccessNotice(null);

    const generatedItems: { serial: string; blob: Blob }[] = [];

    try {
      for (let i = 0; i < serialsToProcess.length; i++) {
        const serial = serialsToProcess[i];
        setGenProgress({ current: i + 1, total: serialsToProcess.length, serial });

        const group = matchingSummary.groups.find((g) => g.serial === serial);
        if (!group) continue;

        // Collect matched colour items only
        const matchedItems = group.items.filter((item) => item.isMatched && item.matchedImage);
        if (matchedItems.length === 0) continue;

        const matchedPhotos: MatchedColourPhoto[] = matchedItems.map((item) => ({
          colour: item.colour,
          imageUrl: item.matchedImage!.imageUrl || item.matchedImage!.thumbnailUrl || '',
          designName: item.design || item.matchedImage!.design_name,
        }));

        // Render catalogue card onto Canvas & export JPEG
        const jpegBlob = await generateCatalogueJpegBlob(
          serial,
          group.designName,
          matchedPhotos
        );

        generatedItems.push({ serial, blob: jpegBlob });
      }

      // Save to Supabase storage & database (upserts/replaces previous records for each serial)
      if (generatedItems.length > 0) {
        await saveGeneratedCatalogues(generatedItems);
      }

      // Reload updated catalogue records
      const updatedCats = await getGeneratedCatalogues();
      setCatalogues(updatedCats);

      setSuccessNotice(`Successfully generated ${generatedItems.length} catalogue cards!`);
      setViewMode('gallery');
    } catch (err) {
      console.error('Catalogue generation error:', err);
      setErrorNotice(err instanceof Error ? err.message : 'Catalogue generation encountered an error.');
    } finally {
      setIsGenerating(false);
      setGenProgress(null);
    }
  };

  // Delete catalogue
  const handleDelete = async (serial: string) => {
    try {
      await deleteGeneratedCatalogue(serial);
      setCatalogues((prev) => prev.filter((c) => c.serial !== serial));
      if (previewCatalogue?.serial === serial) {
        setPreviewCatalogue(null);
      }
    } catch (err) {
      console.error('Failed to delete catalogue:', err);
      setErrorNotice('Failed to delete catalogue.');
    }
  };

  // ZIP download handler
  const handleDownloadAllZip = async () => {
    if (isDownloadingZip || catalogues.length === 0) return;
    setIsDownloadingZip(true);
    setZipProgress({ current: 0, total: catalogues.length });

    try {
      await downloadAllCataloguesAsZip(catalogues, (current, total) => {
        setZipProgress({ current, total });
      });
      setSuccessNotice(`ZIP archive downloaded successfully with ${catalogues.length} catalogues!`);
    } catch (err) {
      console.error('ZIP download failed:', err);
      setErrorNotice(err instanceof Error ? err.message : 'Failed to create ZIP archive.');
    } finally {
      setIsDownloadingZip(false);
      setZipProgress(null);
    }
  };

  // Filter catalogues by search query
  const filteredCatalogues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return catalogues;
    return catalogues.filter((c) => c.serial.toLowerCase().includes(q));
  }, [catalogues, searchQuery]);

  return (
    <div className="flex-1 flex flex-col p-4 max-w-lg mx-auto w-full pb-24">
      {/* Notifications */}
      {successNotice && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{successNotice}</span>
          </div>
          <button onClick={() => setSuccessNotice(null)} className="text-emerald-400 hover:text-white text-xs">
            ✕
          </button>
        </div>
      )}

      {errorNotice && (
        <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>{errorNotice}</span>
          </div>
          <button onClick={() => setErrorNotice(null)} className="text-rose-400 hover:text-white text-xs">
            ✕
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW MODE 1: GALLERY & COMPOSITE CATALOGUES DASHBOARD                     */}
      {/* ========================================================================= */}
      {viewMode === 'gallery' && (
        <div className="flex-1 flex flex-col space-y-4">
          {/* Header Bar */}
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">Catalogues</h2>
              <p className="text-[11px] text-neutral-400">
                {catalogues.length} composite cards generated
              </p>
            </div>

            <div className="flex items-center gap-2">
              {catalogues.length > 0 && (
                <button
                  onClick={handleDownloadAllZip}
                  disabled={isDownloadingZip}
                  className="py-2 px-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-indigo-300 text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50"
                  title="Download all catalogues as ZIP"
                >
                  {isDownloadingZip ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Archive className="w-3.5 h-3.5 text-indigo-400" />
                  )}
                  <span>ZIP ({catalogues.length})</span>
                </button>
              )}

              <button
                onClick={() => setViewMode('review')}
                className="py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-indigo-600/30 transition-all"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Generate</span>
              </button>
            </div>
          </div>

          {/* ZIP Download progress indicator */}
          {isDownloadingZip && zipProgress && (
            <div className="p-3 rounded-xl bg-indigo-600/10 border border-indigo-500/20 text-xs text-indigo-300 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
                <span>
                  Preparing ZIP: {zipProgress.current} of {zipProgress.total} cards...
                </span>
              </div>
              <span className="font-mono font-bold text-[11px]">
                {Math.round((zipProgress.current / zipProgress.total) * 100)}%
              </span>
            </div>
          )}

          {/* Search bar when catalogues exist */}
          {catalogues.length > 0 && (
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-neutral-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search serial number (e.g. 5524)..."
                className="w-full h-9 pl-9 pr-3 rounded-xl bg-neutral-900 border border-neutral-800 text-white placeholder-neutral-500 text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
          )}

          {/* Loading state */}
          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-neutral-400 text-xs">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-400 mb-2" />
              <span>Loading catalogues...</span>
            </div>
          ) : catalogues.length === 0 ? (
            /* Empty state */
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center border-2 border-dashed border-neutral-800 rounded-3xl bg-neutral-900/40 my-4 space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-indigo-600/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
                <BookOpen className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-white">No catalogues generated yet</h3>
                <p className="text-xs text-neutral-400 max-w-[270px] leading-relaxed">
                  Generate composite catalogue cards from your matched saree stock photos.
                </p>
              </div>

              {stockRows.length === 0 ? (
                <p className="text-[11px] text-amber-400 max-w-[240px]">
                  Please upload a stock sheet and match photos first.
                </p>
              ) : (
                <button
                  onClick={() => setViewMode('review')}
                  className="py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-2 active:scale-95 transition-all shadow-lg shadow-indigo-600/30"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Start Catalogue Generation</span>
                </button>
              )}
            </div>
          ) : (
            /* Grid of Catalogues */
            <div className="grid grid-cols-2 gap-3 max-h-[560px] overflow-y-auto pr-0.5">
              {filteredCatalogues.map((cat) => (
                <div
                  key={cat.id}
                  className="bg-neutral-900/90 rounded-2xl border border-neutral-800 overflow-hidden flex flex-col hover:border-neutral-700 transition-all shadow-md group"
                >
                  {/* Thumbnail / Image preview */}
                  <div
                    onClick={() => setPreviewCatalogue(cat)}
                    className="aspect-[8/9] bg-white cursor-pointer relative overflow-hidden flex items-center justify-center group-hover:opacity-95 transition-opacity"
                  >
                    {cat.imageUrl ? (
                      <img
                        src={cat.imageUrl}
                        alt={`D.No:- ${cat.serial}`}
                        className="w-full h-full object-contain"
                        loading="lazy"
                      />
                    ) : (
                      <div className="text-neutral-400 text-xs font-mono">No Image</div>
                    )}

                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                      <div className="p-2 rounded-xl bg-black/70 text-white text-xs flex items-center gap-1 font-semibold">
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Preview</span>
                      </div>
                    </div>
                  </div>

                  {/* Card footer details & actions */}
                  <div className="p-2.5 flex flex-col space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-white text-xs tracking-tight">
                        D.No:- {cat.serial}
                      </span>
                      <span className="text-[9px] text-neutral-500 font-medium">
                        {new Date(cat.created_at).toLocaleDateString()}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1 pt-1 border-t border-neutral-800/80">
                      <button
                        onClick={() => setPreviewCatalogue(cat)}
                        className="py-1 px-1 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-neutral-300 text-[10px] font-semibold flex items-center justify-center gap-1 transition-all"
                        title="View Full-Screen"
                      >
                        <Eye className="w-3 h-3 text-indigo-400" />
                        <span>View</span>
                      </button>

                      <button
                        onClick={() => cat.imageUrl && downloadSingleCatalogue(cat.imageUrl, cat.serial, cat.storage_path)}
                        className="py-1 px-1 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-neutral-300 text-[10px] font-semibold flex items-center justify-center gap-1 transition-all"
                        title="Download JPEG"
                      >
                        <Download className="w-3 h-3 text-emerald-400" />
                        <span>Save</span>
                      </button>

                      <button
                        onClick={() => cat.imageUrl && shareCatalogueImage(cat.imageUrl, cat.serial, cat.storage_path)}
                        className="py-1 px-1 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-neutral-300 text-[10px] font-semibold flex items-center justify-center gap-1 transition-all"
                        title="Share Image"
                      >
                        <Share2 className="w-3 h-3 text-sky-400" />
                        <span>Share</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* VIEW MODE 2: PRE-GENERATION REVIEW & CONFIRMATION SCREEN                  */}
      {/* ========================================================================= */}
      {viewMode === 'review' && (
        <div className="flex-1 flex flex-col space-y-4">
          {/* Header */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => setViewMode('gallery')}
              disabled={isGenerating}
              className="flex items-center gap-1.5 text-xs font-semibold text-neutral-400 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Catalogues</span>
            </button>

            <span className="text-[11px] font-bold text-indigo-400 px-2 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20">
              Pre-Generation Review
            </span>
          </div>

          {/* Progress Banner while generating */}
          {isGenerating && genProgress && (
            <div className="p-4 rounded-2xl bg-indigo-950/60 border border-indigo-500/40 text-center space-y-2">
              <div className="flex items-center justify-center gap-2 text-white font-bold text-sm">
                <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
                <span>
                  Generating {genProgress.current} of {genProgress.total} (D.No:- {genProgress.serial})
                </span>
              </div>
              <div className="w-full bg-neutral-800 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-indigo-500 h-full transition-all duration-300"
                  style={{ width: `${(genProgress.current / genProgress.total) * 100}%` }}
                />
              </div>
              <p className="text-[10px] text-neutral-400">
                Rendering original photos on Canvas (max 2000px) & saving to Supabase...
              </p>
            </div>
          )}

          {/* Eligibility Breakdown Summary */}
          <div className="grid grid-cols-3 gap-2">
            <div className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-center">
              <p className="text-[9px] text-emerald-400 font-semibold uppercase">100% Complete</p>
              <p className="text-sm font-bold text-white mt-0.5">
                {generationEligibility.fullMatched.length} serials
              </p>
            </div>

            <div className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-center">
              <p className="text-[9px] text-amber-400 font-semibold uppercase">Partial Match</p>
              <p className="text-sm font-bold text-white mt-0.5">
                {generationEligibility.partialMatched.length} serials
              </p>
            </div>

            <div className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-center">
              <p className="text-[9px] text-rose-400 font-semibold uppercase">Missing All</p>
              <p className="text-sm font-bold text-white mt-0.5">
                {generationEligibility.unMatched.length} serials
              </p>
            </div>
          </div>

          {/* Partially matched toggle card */}
          {generationEligibility.partialMatched.length > 0 && (
            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-bold text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                  <span>Incomplete Image Matches ({generationEligibility.partialMatched.length})</span>
                </div>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includePartial}
                    onChange={(e) => setIncludePartial(e.target.checked)}
                    disabled={isGenerating}
                    className="w-4 h-4 rounded text-indigo-600 bg-neutral-900 border-neutral-700"
                  />
                  <span className="text-[11px] font-semibold text-white">Include partial</span>
                </label>
              </div>
              <p className="text-[11px] text-neutral-300 leading-relaxed">
                Some serials have only part of their colours matched. If included, cards will generate using
                only the matched photos.
              </p>
            </div>
          )}

          {/* Serial List to Generate */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-neutral-300">
                Serials Selected ({selectedSerials.size})
              </span>
              <button
                onClick={() => {
                  if (selectedSerials.size > 0) setSelectedSerials(new Set());
                  else {
                    const all = new Set<string>();
                    generationEligibility.fullMatched.forEach((g) => all.add(g.serial));
                    if (includePartial) {
                      generationEligibility.partialMatched.forEach((g) => all.add(g.serial));
                    }
                    setSelectedSerials(all);
                  }
                }}
                className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium"
              >
                {selectedSerials.size > 0 ? 'Deselect All' : 'Select All'}
              </button>
            </div>

            <div className="space-y-2 max-h-[360px] overflow-y-auto pr-0.5">
              {matchingSummary.groups
                .filter((g) => g.matchedCount > 0)
                .map((group) => {
                  const isSelected = selectedSerials.has(group.serial);
                  const isPartial = group.matchedCount < group.items.length;
                  const isOverFour = group.matchedCount > 4;

                  const layoutInfo = computeCatalogueLayout(
                    group.matchedCount,
                    group.items.filter((i) => i.isMatched)
                  );

                  const missingItems = group.items.filter((i) => !i.isMatched);

                  return (
                    <div
                      key={group.serial}
                      onClick={() => {
                        if (isGenerating) return;
                        setSelectedSerials((prev) => {
                          const next = new Set(prev);
                          if (next.has(group.serial)) next.delete(group.serial);
                          else next.add(group.serial);
                          return next;
                        });
                      }}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-neutral-900 border-indigo-500/60 shadow-md'
                          : 'bg-neutral-950/60 border-neutral-800 opacity-60'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            readOnly
                            className="w-4 h-4 rounded text-indigo-600 bg-neutral-900 border-neutral-700 pointer-events-none"
                          />
                          <span className="font-mono font-bold text-white text-xs">
                            D.No:- {group.serial}
                          </span>
                          {group.designName && (
                            <span className="text-[10px] text-neutral-400 font-medium">
                              • {group.designName}
                            </span>
                          )}
                        </div>

                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                            isPartial
                              ? 'bg-amber-500/10 text-amber-300 border border-amber-500/20'
                              : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                          }`}
                        >
                          {group.matchedCount} of {group.items.length} Matched
                        </span>
                      </div>

                      {/* Layout info pill */}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] px-2 py-0.5 rounded-lg bg-neutral-800 text-neutral-300 font-medium">
                          Layout: {layoutInfo.description}
                        </span>

                        {isOverFour && (
                          <span className="text-[10px] px-2 py-0.5 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 flex items-center gap-1">
                            <Info className="w-3 h-3" />
                            <span>{group.matchedCount} colours full-grid</span>
                          </span>
                        )}
                      </div>

                      {/* Missing colours warning if partial */}
                      {isPartial && missingItems.length > 0 && (
                        <div className="mt-2 text-[10px] text-amber-300/90 flex items-start gap-1">
                          <AlertTriangle className="w-3 h-3 flex-shrink-0 mt-0.5 text-amber-400" />
                          <span>
                            Missing images for:{' '}
                            <strong className="text-white">
                              {missingItems.map((m) => m.colour).join(', ')}
                            </strong>
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Bottom Generation CTA */}
          <div className="pt-2">
            <button
              onClick={handleStartGeneration}
              disabled={isGenerating || selectedSerials.size === 0}
              className="w-full py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50"
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Generating Catalogues...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Generate {selectedSerials.size} Catalogues</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* FULL-SCREEN / ZOOM PREVIEW MODAL                                          */}
      {/* ========================================================================= */}
      {previewCatalogue && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col p-4">
          <div className="flex items-center justify-between pb-3 max-w-lg mx-auto w-full">
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-white text-sm">
                D.No:- {previewCatalogue.serial}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  previewCatalogue.imageUrl &&
                  downloadSingleCatalogue(
                    previewCatalogue.imageUrl,
                    previewCatalogue.serial,
                    previewCatalogue.storage_path
                  )
                }
                className="p-2 rounded-xl bg-neutral-900 text-emerald-400 hover:bg-neutral-800 transition-all"
                title="Download"
              >
                <Download className="w-4 h-4" />
              </button>

              <button
                onClick={() =>
                  previewCatalogue.imageUrl &&
                  shareCatalogueImage(
                    previewCatalogue.imageUrl,
                    previewCatalogue.serial,
                    previewCatalogue.storage_path
                  )
                }
                className="p-2 rounded-xl bg-neutral-900 text-sky-400 hover:bg-neutral-800 transition-all"
                title="Share"
              >
                <Share2 className="w-4 h-4" />
              </button>

              <button
                onClick={() => handleDelete(previewCatalogue.serial)}
                className="p-2 rounded-xl bg-neutral-900 text-rose-400 hover:bg-neutral-800 transition-all"
                title="Delete Catalogue"
              >
                <Trash2 className="w-4 h-4" />
              </button>

              <button
                onClick={() => setPreviewCatalogue(null)}
                className="p-2 rounded-xl bg-neutral-800 text-white hover:bg-neutral-700 transition-all"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center overflow-auto max-w-lg mx-auto w-full">
            {previewCatalogue.imageUrl ? (
              <img
                src={previewCatalogue.imageUrl}
                alt={`D.No:- ${previewCatalogue.serial}`}
                className="max-h-[82vh] max-w-full object-contain rounded-2xl shadow-2xl bg-white"
              />
            ) : (
              <p className="text-neutral-400 text-xs">Image unavailable</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
