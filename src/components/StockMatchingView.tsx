import React, { useState, useEffect, useMemo } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Search,
  Plus,
  RefreshCw,
  Image as ImageIcon,
  Upload,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Sparkles
} from 'lucide-react';
import { StoredImage, ExtractedRowItem, listImages } from '../storage';
import { matchStockRowsWithImages } from '../utils/matchingUtils';
import { AddMissingPhotoModal } from './AddMissingPhotoModal';
import { ImageDetailModal } from './ImageDetailModal';

interface StockMatchingViewProps {
  stockRows: ExtractedRowItem[];
  onReplaceSheet: () => void;
  onStockUpdated?: () => void;
}

type FilterMode = 'all' | 'matched' | 'missing';

export const StockMatchingView: React.FC<StockMatchingViewProps> = ({
  stockRows,
  onReplaceSheet,
}) => {
  const [sharedImages, setSharedImages] = useState<StoredImage[]>([]);
  const [loadingImages, setLoadingImages] = useState(true);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedSerials, setExpandedSerials] = useState<Set<string>>(new Set());

  // Modal states
  const [addPhotoTarget, setAddPhotoTarget] = useState<{
    serial: string;
    colour: string;
    designName?: string | null;
  } | null>(null);

  const [selectedImageForDetail, setSelectedImageForDetail] = useState<StoredImage | null>(null);

  // Load shared images from the global shared library
  const loadSharedImages = async () => {
    setLoadingImages(true);
    try {
      const images = await listImages();
      setSharedImages(images);
    } catch (err) {
      console.error('Failed to load shared images for matching:', err);
    } finally {
      setLoadingImages(false);
    }
  };

  useEffect(() => {
    loadSharedImages();
  }, []);

  // Compute matching results across stock rows and shared images
  const matchingSummary = useMemo(() => {
    return matchStockRowsWithImages(stockRows, sharedImages);
  }, [stockRows, sharedImages]);

  // All serial dropdowns start closed by default (empty set)
  // Only the serial groups explicitly clicked by the user will open.
  const toggleSerialExpand = (serial: string) => {
    setExpandedSerials((prev) => {
      const next = new Set(prev);
      if (next.has(serial)) next.delete(serial);
      else next.add(serial);
      return next;
    });
  };

  const handleExpandAll = () => {
    setExpandedSerials(new Set(matchingSummary.groups.map((g) => g.serial)));
  };

  const handleCollapseAll = () => {
    setExpandedSerials(new Set());
  };

  // Filter groups according to search and filter tab
  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return matchingSummary.groups
      .map((group) => {
        // Filter items within group
        const matchingItems = group.items.filter((item) => {
          // 1. Text Search Filter
          const matchesQuery =
            !q ||
            item.serial.toLowerCase().includes(q) ||
            item.colour.toLowerCase().includes(q) ||
            (item.design && item.design.toLowerCase().includes(q));

          if (!matchesQuery) return false;

          // 2. Status Filter
          if (filterMode === 'matched') return item.isMatched;
          if (filterMode === 'missing') return !item.isMatched;
          return true;
        });

        return {
          ...group,
          items: matchingItems,
        };
      })
      .filter((group) => group.items.length > 0);
  }, [matchingSummary.groups, filterMode, searchQuery]);

  const matchPercentage = matchingSummary.totalRows > 0
    ? Math.round((matchingSummary.matchedRowsCount / matchingSummary.totalRows) * 100)
    : 0;

  return (
    <div className="flex-1 flex flex-col space-y-3.5 pb-20">
      {/* Top Header Card */}
      <div className="p-3.5 bg-neutral-900/95 rounded-2xl border border-neutral-800 space-y-3 shadow-lg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <h2 className="text-sm font-bold text-white tracking-tight">Active Stock & Matching</h2>
          </div>
          <button
            onClick={onReplaceSheet}
            className="py-1 px-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 active:scale-95 text-indigo-400 text-[11px] font-semibold flex items-center gap-1 border border-neutral-700/80 transition-all"
          >
            <Upload className="w-3 h-3" />
            <span>Replace Sheet</span>
          </button>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-4 gap-1.5 text-center">
          <div className="p-2 rounded-xl bg-neutral-950/80 border border-neutral-800/80">
            <p className="text-[9px] text-neutral-400 uppercase font-semibold">Total Items</p>
            <p className="text-sm font-bold text-white mt-0.5">{matchingSummary.totalRows}</p>
          </div>
          <div className="p-2 rounded-xl bg-neutral-950/80 border border-neutral-800/80">
            <p className="text-[9px] text-neutral-400 uppercase font-semibold">Total Pcs</p>
            <p className="text-sm font-bold text-indigo-300 mt-0.5">{matchingSummary.totalPieces}</p>
          </div>
          <div className="p-2 rounded-xl bg-emerald-950/20 border border-emerald-500/30">
            <p className="text-[9px] text-emerald-400 uppercase font-semibold">Matched</p>
            <p className="text-sm font-bold text-emerald-400 mt-0.5">{matchingSummary.matchedRowsCount}</p>
          </div>
          <div className={`p-2 rounded-xl border ${
            matchingSummary.missingRowsCount > 0 ? 'bg-amber-950/20 border-amber-500/30' : 'bg-neutral-950/80 border-neutral-800/80'
          }`}>
            <p className="text-[9px] text-amber-400 uppercase font-semibold">Missing</p>
            <p className={`text-sm font-bold ${matchingSummary.missingRowsCount > 0 ? 'text-amber-400' : 'text-neutral-400'} mt-0.5`}>
              {matchingSummary.missingRowsCount}
            </p>
          </div>
        </div>

        {/* Matching Progress Bar */}
        <div className="space-y-1 pt-0.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-neutral-400">Library Coverage</span>
            <span className="font-bold text-white">{matchPercentage}% Ready</span>
          </div>
          <div className="w-full bg-neutral-950 rounded-full h-2 overflow-hidden border border-neutral-800">
            <div
              className="bg-gradient-to-r from-indigo-500 to-emerald-500 h-2 rounded-full transition-all duration-500"
              style={{ width: `${matchPercentage}%` }}
            />
          </div>
        </div>

        {/* Quick action to proceed to Catalogues */}
        <button
          type="button"
          onClick={() => {
            if (typeof window !== 'undefined') {
              window.location.hash = '#/catalogues';
            }
          }}
          className="w-full py-2.5 px-3 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition-all"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            <span>Continue to Catalogue Generation</span>
          </div>
          <ChevronRight className="w-4 h-4 text-indigo-400" />
        </button>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="space-y-2">
        {/* Filter Pills */}
        <div className="p-1 rounded-xl bg-neutral-900 border border-neutral-800 grid grid-cols-3 gap-1 text-xs">
          <button
            onClick={() => setFilterMode('all')}
            className={`py-1.5 px-2 rounded-lg font-semibold transition-all text-center ${
              filterMode === 'all'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            All ({matchingSummary.totalRows})
          </button>
          <button
            onClick={() => setFilterMode('matched')}
            className={`py-1.5 px-2 rounded-lg font-semibold transition-all text-center flex items-center justify-center gap-1 ${
              filterMode === 'matched'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-neutral-400 hover:text-emerald-300'
            }`}
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>Matched ({matchingSummary.matchedRowsCount})</span>
          </button>
          <button
            onClick={() => setFilterMode('missing')}
            className={`py-1.5 px-2 rounded-lg font-semibold transition-all text-center flex items-center justify-center gap-1 ${
              filterMode === 'missing'
                ? 'bg-amber-600 text-white shadow'
                : 'text-neutral-400 hover:text-amber-300'
            }`}
          >
            <AlertTriangle className="w-3 h-3" />
            <span>Missing ({matchingSummary.missingRowsCount})</span>
          </button>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search serial, colour or design..."
            className="w-full h-9 pl-8 pr-3 rounded-xl bg-neutral-900 border border-neutral-800 text-white placeholder-neutral-500 text-xs focus:outline-none focus:border-indigo-500"
          />
        </div>

        {/* Serial Count & Accordion Controls */}
        <div className="flex items-center justify-between px-1 pt-1 text-[11px] text-neutral-400">
          <span>
            {filteredGroups.length} Serials {expandedSerials.size > 0 ? `(${expandedSerials.size} open)` : '(all closed)'}
          </span>
          <div className="flex items-center gap-2.5">
            {expandedSerials.size > 0 ? (
              <button
                type="button"
                onClick={handleCollapseAll}
                className="text-neutral-400 hover:text-white transition-colors"
              >
                Collapse All
              </button>
            ) : (
              <button
                type="button"
                onClick={handleExpandAll}
                className="text-indigo-400 hover:text-indigo-300 font-medium transition-colors"
              >
                Expand All
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Loading Shared Images */}
      {loadingImages && (
        <div className="p-4 text-center text-xs text-neutral-400 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
          <span>Synchronizing with Global Shared Library...</span>
        </div>
      )}

      {/* Grouped Serial Results List */}
      <div className="space-y-3">
        {filteredGroups.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-400 border border-neutral-800 rounded-2xl bg-neutral-900/40">
            {filterMode === 'missing'
              ? '🎉 All stock items have matching photos in the library!'
              : 'No stock items match your search filter.'}
          </div>
        ) : (
          filteredGroups.map((group) => {
            const isExpanded = expandedSerials.has(group.serial);

            return (
              <div
                key={group.serial}
                className="bg-neutral-900/90 rounded-2xl border border-neutral-800 overflow-hidden shadow-sm transition-all"
              >
                {/* Serial Header Accordion */}
                <button
                  type="button"
                  onClick={() => toggleSerialExpand(group.serial)}
                  className="w-full p-3 flex items-center justify-between text-left hover:bg-neutral-800/40 active:bg-neutral-800/70 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-sm font-bold text-indigo-300">
                      {group.serial}
                    </span>
                    {group.designName && (
                      <span className="text-[11px] text-neutral-400 truncate max-w-[140px]">
                        {group.designName}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    {/* Status Badge */}
                    {group.isFullyMatched ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-semibold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{group.items.length} Matched</span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[10px] font-semibold flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        <span>{group.missingCount} Missing</span>
                      </span>
                    )}

                    <span className="text-[11px] font-bold text-neutral-300 font-mono">
                      {group.totalPcs} pcs
                    </span>

                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4 text-neutral-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-neutral-500" />
                    )}
                  </div>
                </button>

                {/* Colour Items List */}
                {isExpanded && (
                  <div className="px-3 pb-3 space-y-2 border-t border-neutral-800/80 pt-2.5">
                    {group.items.map((item) => (
                      <div
                        key={item.id}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2.5 transition-all ${
                          item.isMatched
                            ? 'bg-neutral-950/70 border-neutral-800/80'
                            : 'bg-amber-950/15 border-amber-600/30'
                        }`}
                      >
                        {/* Left: Thumbnail & Colour Details */}
                        <div className="flex items-center gap-3 min-w-0">
                          {/* Thumbnail or Missing Placeholder */}
                          {item.isMatched && item.matchedImage ? (
                            <button
                              type="button"
                              onClick={() => setSelectedImageForDetail(item.matchedImage!)}
                              className="w-11 h-11 rounded-lg bg-black border border-neutral-700 overflow-hidden flex-shrink-0 relative group"
                              title="Click to view full photo"
                            >
                              <img
                                src={item.matchedImage.thumbnailUrl || item.matchedImage.imageUrl}
                                alt={`${item.serial} ${item.colour}`}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            </button>
                          ) : (
                            <div className="w-11 h-11 rounded-lg border border-dashed border-amber-600/50 bg-amber-950/30 flex items-center justify-center text-amber-400 flex-shrink-0">
                              <ImageIcon className="w-5 h-5 opacity-60" />
                            </div>
                          )}

                          {/* Colour & Design labels */}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-white truncate block">
                                {item.colour}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 mt-0.5 text-[10px] text-neutral-400">
                              {item.design && <span className="truncate">{item.design}</span>}
                              <span className="font-mono font-semibold text-neutral-300">
                                {item.pcs || 0} pcs
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Right: Matched Badge or Add Photo Action */}
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {item.isMatched ? (
                            <span className="px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Matched</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setAddPhotoTarget({
                                  serial: item.serial,
                                  colour: item.colour,
                                  designName: item.design,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-[11px] font-bold flex items-center gap-1 shadow-md shadow-indigo-600/30 transition-all"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add Photo</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Add Missing Photo Modal */}
      {addPhotoTarget && (
        <AddMissingPhotoModal
          serial={addPhotoTarget.serial}
          colour={addPhotoTarget.colour}
          designName={addPhotoTarget.designName}
          onClose={() => setAddPhotoTarget(null)}
          onSuccess={async () => {
            // Re-fetch global shared images to immediately reflect new match
            await loadSharedImages();
          }}
        />
      )}

      {/* Image Detail / Replacement Modal */}
      {selectedImageForDetail && (
        <ImageDetailModal
          image={selectedImageForDetail}
          onClose={() => setSelectedImageForDetail(null)}
          onUpdated={async () => {
            await loadSharedImages();
          }}
        />
      )}
    </div>
  );
};
