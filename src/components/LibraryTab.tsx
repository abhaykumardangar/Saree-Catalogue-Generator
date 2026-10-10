import React, { useState, useEffect, useRef, useMemo } from 'react';
import { StoredImage, listImages } from '../storage';
import { PhotoUploadReview } from './PhotoUploadReview';
import { ImageDetailModal } from './ImageDetailModal';
import { Plus, Search, Image as ImageIcon, Loader2, CheckCircle2 } from 'lucide-react';

export const LibraryTab: React.FC = () => {
  const [images, setImages] = useState<StoredImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedImage, setSelectedImage] = useState<StoredImage | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [thumbnailsMap, setThumbnailsMap] = useState<Map<string, string>>(new Map());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Load images from storage layer
  const loadImages = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await listImages();
      setImages(data);
    } catch (err: unknown) {
      console.error('Failed to load images:', err);
      setLoadError(err instanceof Error ? err.message : 'Failed to load photos');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadImages();
  }, []);

  // Manage thumbnail URLs cleanly (signed Supabase URLs or object URLs)
  useEffect(() => {
    const newMap = new Map<string, string>();

    images.forEach((img) => {
      const url = img.thumbnailUrl || img.imageUrl;
      if (url) {
        newMap.set(img.id, url);
      } else if (img.thumbnailBlob || img.blob) {
        const blobToUse = (img.thumbnailBlob || img.blob)!;
        newMap.set(img.id, URL.createObjectURL(blobToUse));
      }
    });

    setThumbnailsMap(newMap);

    return () => {
      // Only revoke blob: URLs created locally
      newMap.forEach((url) => {
        if (url.startsWith('blob:')) {
          URL.revokeObjectURL(url);
        }
      });
    };
  }, [images]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const filesArray = Array.from(e.target.files);
    setPendingFiles(filesArray);
    // Reset file input so same files can be re-selected if needed
    e.target.value = '';
  };

  // Filter images by search query (serial or colour)
  const filteredImages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return images;
    return images.filter(
      (img) =>
        img.serial.toLowerCase().includes(q) ||
        img.colour.toLowerCase().includes(q) ||
        (img.design_name && img.design_name.toLowerCase().includes(q))
    );
  }, [images, searchQuery]);

  // Group images by serial
  const groupedBySerial = useMemo(() => {
    const groups = new Map<string, StoredImage[]>();

    filteredImages.forEach((img) => {
      const serialKey = img.serial;
      const existing = groups.get(serialKey) || [];
      existing.push(img);
      groups.set(serialKey, existing);
    });

    // Sort serial keys (numeric sort if digits, otherwise alphabetical)
    const sortedKeys = Array.from(groups.keys()).sort((a, b) => {
      const numA = parseInt(a, 10);
      const numB = parseInt(b, 10);
      if (!isNaN(numA) && !isNaN(numB)) {
        return numA - numB;
      }
      return a.localeCompare(b);
    });

    return sortedKeys.map((key) => ({
      serial: key,
      images: groups.get(key)!,
    }));
  }, [filteredImages]);

  // Unique serial count across entire library
  const totalSerials = useMemo(() => {
    return new Set(images.map((img) => img.serial.trim().toLowerCase())).size;
  }, [images]);

  return (
    <div className="flex-1 flex flex-col p-4 space-y-4">
      {/* Top Action Bar & Counts */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-white tracking-tight">Photo Library</h2>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-medium">
              Global Shared
            </span>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            {images.length} Shared Photo{images.length !== 1 ? 's' : ''} across {totalSerials} Serial{totalSerials !== 1 ? 's' : ''}
          </p>
        </div>

        {/* Hidden File Input & "Add Photos" Button */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={handleFileSelect}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[46px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white font-medium text-xs flex items-center gap-1.5 shadow-md shadow-indigo-600/30 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Add Photos</span>
        </button>
      </div>

      {/* Search Input */}
      {images.length > 0 && (
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search serial, colour or design..."
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-neutral-900 border border-neutral-800 text-white text-xs placeholder-neutral-500 focus:outline-none focus:border-indigo-500"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 hover:text-white"
            >
              Clear
            </button>
          )}
        </div>
      )}

      {/* Success Confirmation Alert */}
      {successNotice && (
        <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-xl text-emerald-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>{successNotice}</span>
          </div>
          <button
            onClick={() => setSuccessNotice(null)}
            className="text-emerald-400 hover:text-white text-xs px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Error Alert */}
      {loadError && (
        <div className="p-3 bg-red-950/60 border border-red-500/40 rounded-xl text-red-200 text-xs flex items-center justify-between">
          <span>{loadError}</span>
          <button
            onClick={loadImages}
            className="px-2.5 py-1 rounded bg-neutral-800 text-white font-medium hover:bg-neutral-700 ml-2 flex-shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Content Area */}
      {loading ? (
        <div className="flex-1 flex flex-col items-center justify-center py-20 text-neutral-400">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-400 mb-2" />
          <p className="text-xs">Loading photo library...</p>
        </div>
      ) : images.length === 0 ? (
        /* Empty State */
        <div className="flex-1 flex flex-col items-center justify-center py-16 px-4 text-center">
          <div className="w-16 h-16 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-neutral-500 mb-4 shadow-inner">
            <ImageIcon className="w-8 h-8 text-neutral-400" />
          </div>
          <h3 className="text-base font-semibold text-white">Your library is empty</h3>
          <p className="text-xs text-neutral-400 mt-1 max-w-[270px]">
            Tap "Add Photos" to choose saree photos from your phone. Serials and colours will be automatically parsed from filenames.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-5 min-h-[44px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center gap-1.5 shadow-lg shadow-indigo-600/30"
          >
            <Plus className="w-4 h-4" />
            <span>Select Photos</span>
          </button>
        </div>
      ) : filteredImages.length === 0 ? (
        /* Search Not Found State */
        <div className="py-12 text-center text-neutral-400">
          <p className="text-sm font-medium text-neutral-300">No matching photos found</p>
          <p className="text-xs mt-1">Try another serial number or colour name.</p>
        </div>
      ) : (
        /* Grouped List by Serial */
        <div className="space-y-4 pb-4">
          {groupedBySerial.map((group) => {
            // Find optional design name if any in this serial group
            const designName = group.images.find((img) => img.design_name)?.design_name;

            return (
              <div
                key={group.serial}
                className="bg-neutral-900/70 border border-neutral-800 rounded-2xl p-3.5 space-y-2.5"
              >
                {/* Serial Header */}
                <div className="flex items-center justify-between border-b border-neutral-800/80 pb-2">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">
                      D.No:
                    </span>
                    <h3 className="text-sm font-bold text-white tracking-wide truncate">
                      {group.serial}
                    </h3>
                    {designName && (
                      <span className="text-[11px] text-indigo-400 truncate max-w-[150px]">
                        • {designName}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-neutral-800 text-neutral-300 font-medium">
                    {group.images.length} colour{group.images.length !== 1 ? 's' : ''}
                  </span>
                </div>

                {/* Colour Thumbnails Grid */}
                <div className="grid grid-cols-3 gap-2.5">
                  {group.images.map((img) => {
                    const thumbUrl = thumbnailsMap.get(img.id);

                    return (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setSelectedImage(img)}
                        className="group flex flex-col bg-neutral-950 rounded-xl overflow-hidden border border-neutral-800 hover:border-indigo-500/50 active:scale-95 transition-all text-left"
                      >
                        {/* Thumbnail photo */}
                        <div className="aspect-square w-full bg-black flex items-center justify-center overflow-hidden">
                          {thumbUrl ? (
                            <img
                              src={thumbUrl}
                              alt={`${img.serial} ${img.colour}`}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                              loading="lazy"
                            />
                          ) : (
                            <div className="text-[10px] text-neutral-600">Loading...</div>
                          )}
                        </div>

                        {/* Colour label badge */}
                        <div className="p-1.5 bg-neutral-900 border-t border-neutral-800/60">
                          <p className="text-[11px] font-medium text-white truncate text-center leading-tight">
                            {img.colour}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload Review Modal */}
      {pendingFiles && pendingFiles.length > 0 && (
        <PhotoUploadReview
          files={pendingFiles}
          existingImages={images}
          onComplete={(savedCount) => {
            setPendingFiles(null);
            setSuccessNotice(`Successfully saved ${savedCount} photo${savedCount !== 1 ? 's' : ''} to Shared Library!`);
            loadImages();
          }}
          onCancel={() => setPendingFiles(null)}
        />
      )}

      {/* Image Detail & Edit Modal */}
      {selectedImage && (
        <ImageDetailModal
          image={selectedImage}
          onClose={() => setSelectedImage(null)}
          onUpdated={loadImages}
        />
      )}
    </div>
  );
};
