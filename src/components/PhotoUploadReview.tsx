import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { StoredImage, addImage, updateImage } from '../storage';
import { parseFilename, resizeImageBlob, normalizeKey } from '../utils/imageUtils';
import { Loader2, Trash2, AlertTriangle, CheckCircle2, X } from 'lucide-react';

interface BatchItem {
  id: string; // temporary id
  file: File;
  serial: string;
  colour: string;
  designName: string;
  fullBlob: Blob | null;
  thumbBlob: Blob | null;
  thumbUrl: string | null;
  isDuplicateOfExisting: boolean;
  duplicateExistingId?: string;
  isOwnedByOtherUser?: boolean;
  isDuplicateInBatch: boolean;
  duplicateAction: 'replace' | 'skip';
}

interface PhotoUploadReviewProps {
  files: File[];
  existingImages: StoredImage[];
  onComplete: (savedCount: number) => void;
  onCancel: () => void;
}

export const PhotoUploadReview: React.FC<PhotoUploadReviewProps> = ({
  files,
  existingImages,
  onComplete,
  onCancel,
}) => {
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [items, setItems] = useState<BatchItem[]>([]);
  const [processing, setProcessing] = useState(true);
  const [processProgress, setProcessProgress] = useState({ current: 0, total: files.length });
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showConfirmCancel, setShowConfirmCancel] = useState(false);

  const thumbUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user?.id) {
        setCurrentUserId(data.user.id);
      }
    });
  }, []);

  // Sequential processing of chosen photos to prevent mobile memory spikes
  useEffect(() => {
    let isMounted = true;

    async function processFiles() {
      const processed: BatchItem[] = [];

      for (let i = 0; i < files.length; i++) {
        if (!isMounted) return;
        const file = files[i];
        setProcessProgress({ current: i + 1, total: files.length });

        // Guess serial & colour from filename
        const guessed = parseFilename(file.name);

        try {
          // Resize full image to max 1600px long edge
          const fullBlob = await resizeImageBlob(file, 1600, 0.85);
          // Resize thumbnail to max 300px long edge for fast library rendering
          const thumbBlob = await resizeImageBlob(file, 300, 0.80);
          const thumbUrl = URL.createObjectURL(thumbBlob);
          thumbUrlsRef.current.push(thumbUrl);

          processed.push({
            id: `temp_${Date.now()}_${i}_${Math.random()}`,
            file,
            serial: guessed.serial,
            colour: guessed.colour,
            designName: '',
            fullBlob,
            thumbBlob,
            thumbUrl,
            isDuplicateOfExisting: false,
            isDuplicateInBatch: false,
            duplicateAction: 'replace',
          });
        } catch (err) {
          console.error(`Failed to resize ${file.name}`, err);
        }
      }

      if (!isMounted) return;

      // Check duplicates
      const updated = checkDuplicates(processed, existingImages, currentUserId);
      setItems(updated);
      setProcessing(false);
    }

    processFiles();

    return () => {
      isMounted = false;
      // Revoke any created object URLs
      thumbUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [files, currentUserId]);

  function checkDuplicates(batch: BatchItem[], existing: StoredImage[], userId: string | null): BatchItem[] {
    const seenInBatch = new Map<string, number>();

    return batch.map((item, index) => {
      if (!item.serial || !item.colour) {
        return {
          ...item,
          isDuplicateOfExisting: false,
          isDuplicateInBatch: false,
        };
      }

      const key = normalizeKey(item.serial, item.colour);

      // Check against existing library
      const matchedExisting = existing.find(
        (img) => normalizeKey(img.serial, img.colour) === key
      );

      // Check against previous items in this batch
      const alreadyInBatch = seenInBatch.has(key);
      seenInBatch.set(key, index);

      const isOwnedByOther = Boolean(
        matchedExisting &&
        userId &&
        matchedExisting.ownerId &&
        matchedExisting.ownerId !== userId
      );

      return {
        ...item,
        isDuplicateOfExisting: Boolean(matchedExisting),
        duplicateExistingId: matchedExisting?.id,
        isOwnedByOtherUser: isOwnedByOther,
        isDuplicateInBatch: alreadyInBatch,
        duplicateAction: isOwnedByOther ? 'skip' : (item.duplicateAction || 'replace'),
      };
    });
  }

  const handleFieldChange = (id: string, field: 'serial' | 'colour' | 'designName', value: string) => {
    setItems((prev) => {
      const updated = prev.map((item) => (item.id === id ? { ...item, [field]: value } : item));
      return checkDuplicates(updated, existingImages, currentUserId);
    });
  };

  const handleDuplicateActionChange = (id: string, action: 'replace' | 'skip') => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, duplicateAction: action } : item))
    );
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => {
      const filtered = prev.filter((item) => item.id !== id);
      return checkDuplicates(filtered, existingImages, currentUserId);
    });
  };

  // Check if save is valid
  const nonSkippedItems = items.filter(
    (item) => !item.isOwnedByOtherUser &&
              !(item.isDuplicateOfExisting && item.duplicateAction === 'skip') &&
              !(item.isDuplicateInBatch && item.duplicateAction === 'skip')
  );

  const hasInvalidRows = nonSkippedItems.some(
    (item) => !item.serial.trim() || !item.colour.trim()
  );

  // Check for unresolved batch duplicates (two items set to save with the exact same serial + colour)
  const nonSkippedKeys = nonSkippedItems
    .filter((item) => item.serial.trim() && item.colour.trim())
    .map((item) => normalizeKey(item.serial, item.colour));
  const hasDuplicateBatchConflict = new Set(nonSkippedKeys).size !== nonSkippedKeys.length;

  const handleSaveAll = async () => {
    if (hasInvalidRows) {
      setErrorMsg('Please fill in serial number and colour for all photos.');
      return;
    }

    if (hasDuplicateBatchConflict) {
      setErrorMsg('Multiple photos in this batch have the same serial and colour. Please set one to Skip or change its colour.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    try {
      for (const item of nonSkippedItems) {
        if (!item.fullBlob) continue;

        if (item.isOwnedByOtherUser) {
          // Already in the shared library from another user: do not upload or overwrite, use existing photo
          continue;
        }

        if (item.isDuplicateOfExisting && item.duplicateExistingId) {
          // User chose to replace existing image in library
          await updateImage(item.duplicateExistingId, {
            serial: item.serial,
            colour: item.colour,
            design_name: item.designName || null,
            blob: item.fullBlob,
            thumbnailBlob: item.thumbBlob || undefined,
          });
        } else {
          // Add new image
          await addImage({
            serial: item.serial,
            colour: item.colour,
            design_name: item.designName || null,
            blob: item.fullBlob,
            thumbnailBlob: item.thumbBlob || undefined,
          });
        }
      }

      onComplete(nonSkippedItems.length);
    } catch (err: unknown) {
      console.error('[Photo Save Operation Failed]:', err);
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      const lower = msg.toLowerCase();

      if (lower.includes('duplicate') || lower.includes('unique') || msg.includes('23505')) {
        setErrorMsg('A photo with this serial and colour already exists in the library. Choose Replace or Skip.');
      } else if (lower.includes('network') || lower.includes('failed to fetch')) {
        setErrorMsg('Network connection error. Please check your internet connection and retry.');
      } else if (lower.includes('jwt') || lower.includes('expired') || lower.includes('logged in') || lower.includes('auth session missing')) {
        setErrorMsg('Your login session has expired. Please sign in again to continue saving.');
      } else if (lower.includes('row-level security') || lower.includes('violates') || lower.includes('42501') || lower.includes('accessdenied')) {
        setErrorMsg('Database/Storage permission error: Unable to save due to access policies. Ensure you are signed in with an active account.');
      } else if (lower.includes('storage upload failed')) {
        setErrorMsg(`Storage upload failed: ${msg}. Please retry in a moment.`);
      } else {
        setErrorMsg(`Save failed: ${msg}`);
      }
      setSaving(false);
    }
  };

  if (processing) {
    const percent = Math.round((processProgress.current / (processProgress.total || 1)) * 100);
    return (
      <div className="fixed inset-0 z-50 bg-neutral-950 flex flex-col items-center justify-center p-6 text-center">
        <Loader2 className="w-10 h-10 text-indigo-500 animate-spin mb-4" />
        <h2 className="text-lg font-bold text-white">Processing Photos</h2>
        <p className="text-xs text-neutral-400 mt-1">
          Resizing to max 1600px and guessing serial/colours...
        </p>
        <div className="w-full max-w-xs bg-neutral-800 rounded-full h-2.5 mt-5 overflow-hidden">
          <div
            className="bg-indigo-600 h-2.5 rounded-full transition-all duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
        <p className="text-xs text-neutral-400 mt-2">
          {processProgress.current} of {processProgress.total} ({percent}%)
        </p>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-0">
      <div className="w-full max-w-[430px] h-[100dvh] max-h-screen flex flex-col bg-neutral-950 overflow-hidden shadow-2xl relative border-x border-neutral-800/60">
        {/* Top Header */}
        <div className="bg-neutral-900 border-b border-neutral-800 px-4 py-3 flex items-center justify-between flex-shrink-0 z-10">
          <div>
            <h2 className="text-base font-bold text-white">Review Before Saving</h2>
            <p className="text-[11px] text-neutral-400">
              {items.length} photo{items.length !== 1 ? 's' : ''} selected
            </p>
          </div>
          <button
            onClick={() => (items.length > 0 ? setShowConfirmCancel(true) : onCancel())}
            disabled={saving}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-neutral-400 hover:text-white transition-colors"
            title="Close review"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="m-3 p-3 rounded-xl bg-red-950/70 border border-red-500/40 text-red-200 text-xs flex gap-2 items-center flex-shrink-0 z-10">
            <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Independently Scrollable Editable List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
          {items.map((item, index) => {
            const isInvalid = !item.serial.trim() || !item.colour.trim();
            const isSkipped =
              (item.isDuplicateOfExisting && item.duplicateAction === 'skip') ||
              (item.isDuplicateInBatch && item.duplicateAction === 'skip');

            return (
              <div
                key={item.id}
                className={`p-3 rounded-2xl border transition-all ${
                  isSkipped
                    ? 'bg-neutral-900/40 border-neutral-800 opacity-60'
                    : isInvalid
                    ? 'bg-neutral-900 border-amber-500/50'
                    : 'bg-neutral-900 border-neutral-800'
                }`}
              >
                <div className="flex gap-3">
                  {/* Thumbnail */}
                  <div className="w-18 h-18 rounded-xl bg-neutral-950 overflow-hidden flex-shrink-0 border border-neutral-800 relative">
                    {item.thumbUrl ? (
                      <img
                        src={item.thumbUrl}
                        alt={item.file.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[10px] text-neutral-600">
                        Photo
                      </div>
                    )}
                    <span className="absolute bottom-1 right-1 bg-black/70 text-[9px] px-1 rounded text-neutral-300">
                      #{index + 1}
                    </span>
                  </div>

                  {/* Editable Fields */}
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-400 mb-0.5">
                          Serial <span className="text-red-400">*</span>
                        </label>
                        <input
                          type="text"
                          value={item.serial}
                          onChange={(e) => handleFieldChange(item.id, 'serial', e.target.value)}
                          placeholder="e.g. 5524"
                          disabled={isSkipped}
                          className={`w-full h-11 px-3 rounded-xl bg-neutral-950 text-white text-xs border ${
                            !item.serial.trim()
                              ? 'border-amber-500 focus:border-amber-400'
                              : 'border-neutral-700 focus:border-indigo-500'
                          }`}
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-400 mb-0.5">
                          Colour <span className="text-red-400">*</span>
                        </label>
                        <input
                          type="text"
                          value={item.colour}
                          onChange={(e) => handleFieldChange(item.id, 'colour', e.target.value)}
                          placeholder="e.g. N BLUE"
                          disabled={isSkipped}
                          className={`w-full h-11 px-3 rounded-xl bg-neutral-950 text-white text-xs border ${
                            !item.colour.trim()
                              ? 'border-amber-500 focus:border-amber-400'
                              : 'border-neutral-700 focus:border-indigo-500'
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-medium uppercase tracking-wider text-neutral-400 mb-0.5">
                        Design Name (Optional)
                      </label>
                      <input
                        type="text"
                        value={item.designName}
                        onChange={(e) => handleFieldChange(item.id, 'designName', e.target.value)}
                        placeholder="e.g. SD JAI HO"
                        disabled={isSkipped}
                        className="w-full h-10 px-3 rounded-xl bg-neutral-950 text-white text-xs border border-neutral-700 focus:border-indigo-500"
                      />
                    </div>

                    {/* Duplicate warning & toggle */}
                    {item.isOwnedByOtherUser ? (
                      <div className="p-2.5 rounded-xl bg-blue-950/40 border border-blue-600/30 text-[11px] text-blue-300 flex flex-col gap-1.5 mt-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-blue-200">
                            Already in the shared library
                          </span>
                          <span className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-blue-600/30 text-blue-200 border border-blue-500/30">
                            Using Existing Photo
                          </span>
                        </div>
                        <p className="text-[10px] text-neutral-300">
                          This saree photo is already in the shared library from another user. The existing photo will be used automatically in your catalogues.
                        </p>
                      </div>
                    ) : (item.isDuplicateOfExisting || item.isDuplicateInBatch) ? (
                      <div className="p-2.5 rounded-xl bg-amber-950/40 border border-amber-600/30 text-[11px] text-amber-300 flex flex-col gap-1.5 mt-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-amber-200">
                            {item.isDuplicateOfExisting
                              ? 'Already exists in your uploads'
                              : 'Duplicate photo in this batch'}
                          </span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => handleDuplicateActionChange(item.id, 'replace')}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all ${
                                item.duplicateAction === 'replace'
                                  ? 'bg-amber-500 text-black shadow'
                                  : 'bg-neutral-800 text-neutral-400 hover:text-white'
                              }`}
                            >
                              Replace
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateActionChange(item.id, 'skip')}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all ${
                                item.duplicateAction === 'skip'
                                  ? 'bg-neutral-700 text-white shadow'
                                  : 'bg-neutral-800 text-neutral-400 hover:text-white'
                              }`}
                            >
                              Skip
                            </button>
                          </div>
                        </div>
                        <p className="text-[10px] text-neutral-400">
                          {item.duplicateAction === 'replace'
                            ? 'Replace will update your photo in the shared library.'
                            : 'Skip will keep your existing photo and cancel this upload.'}
                        </p>
                      </div>
                    ) : null}

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[10px] text-neutral-500 truncate max-w-[170px]" title={item.file.name}>
                        {item.file.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center text-red-400 hover:text-red-300"
                        title="Remove from batch"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Permanently Visible Sticky Bottom Action Area */}
        <div className="bg-neutral-900 border-t border-neutral-800 p-3 flex gap-2 flex-shrink-0 z-20 shadow-2xl">
          <button
            type="button"
            onClick={() => (items.length > 0 ? setShowConfirmCancel(true) : onCancel())}
            disabled={saving}
            className="flex-1 min-h-[48px] rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-medium text-sm transition-all"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleSaveAll}
            disabled={saving || hasInvalidRows || hasDuplicateBatchConflict || nonSkippedItems.length === 0}
            className="flex-[2] min-h-[48px] rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white font-bold text-sm transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving Images...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Save {nonSkippedItems.length === 1 ? '1 Image' : `${nonSkippedItems.length} Images`}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Discard Confirmation Modal */}
      {showConfirmCancel && (
        <div className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
            <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-bold text-white">Discard Selected Photos?</h3>
              <p className="text-xs text-neutral-300 mt-1 leading-relaxed">
                You have {items.length} photo{items.length !== 1 ? 's' : ''} in review. Closing will discard any metadata you entered.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowConfirmCancel(false)}
                className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-semibold transition-all"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowConfirmCancel(false);
                  onCancel();
                }}
                className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-all shadow-md shadow-rose-600/30"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
