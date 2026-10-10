import React, { useState, useEffect, useRef } from 'react';
import { StoredImage, updateImage, deleteImage, listImages } from '../storage';
import { resizeImageBlob, normalizeKey } from '../utils/imageUtils';
import { X, Trash2, RefreshCw, Check, AlertTriangle, Loader2 } from 'lucide-react';

interface ImageDetailModalProps {
  image: StoredImage;
  onClose: () => void;
  onUpdated: () => void;
}

export const ImageDetailModal: React.FC<ImageDetailModalProps> = ({
  image,
  onClose,
  onUpdated,
}) => {
  const [serial, setSerial] = useState(image.serial);
  const [colour, setColour] = useState(image.colour);
  const [designName, setDesignName] = useState(image.design_name || '');
  const [fullImageUrl, setFullImageUrl] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const replaceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (image.imageUrl) {
      setFullImageUrl(image.imageUrl);
      return;
    }

    if (image.blob) {
      const url = URL.createObjectURL(image.blob);
      setFullImageUrl(url);
      return () => {
        URL.revokeObjectURL(url);
      };
    }
  }, [image.imageUrl, image.blob]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serial.trim() || !colour.trim()) {
      setErrorMsg('Serial and Colour cannot be empty.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    try {
      // Check if serial + colour matches another existing image in library
      const allImages = await listImages();
      const newKey = normalizeKey(serial, colour);
      const duplicate = allImages.find(
        (img) => img.id !== image.id && normalizeKey(img.serial, img.colour) === newKey
      );

      if (duplicate) {
        setErrorMsg(`Another photo already exists for Serial "${serial}" and Colour "${colour}".`);
        setSaving(false);
        return;
      }

      await updateImage(image.id, {
        serial: serial.trim(),
        colour: colour.trim(),
        design_name: designName.trim() || null,
      });

      onUpdated();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update image.');
      setSaving(false);
    }
  };

  const handleReplacePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const confirmReplace = window.confirm(
      `⚠️ Warning: This photo is part of the Global Shared Library.\n\nReplacing it will update the saree image for ALL users across the application.\n\nAre you sure you want to replace it?`
    );
    if (!confirmReplace) {
      if (replaceInputRef.current) replaceInputRef.current.value = '';
      return;
    }

    setReplacing(true);
    setErrorMsg(null);

    try {
      const fullBlob = await resizeImageBlob(file, 1600, 0.85);
      const thumbBlob = await resizeImageBlob(file, 300, 0.80);

      await updateImage(image.id, {
        blob: fullBlob,
        thumbnailBlob: thumbBlob,
      });

      onUpdated();
      setReplacing(false);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to replace image.');
      setReplacing(false);
    }
  };

  const handleDelete = async () => {
    const confirmDelete = window.confirm(
      `⚠️ Warning: This photo is part of the Global Shared Library.\n\nDeleting it will remove it for ALL users who use this serial (${image.serial}) and colour (${image.colour}).\n\nAre you sure you want to permanently delete this shared photo?`
    );
    if (!confirmDelete) return;

    setDeleting(true);
    try {
      await deleteImage(image.id);
      onUpdated();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete image.');
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex flex-col justify-end sm:justify-center items-center p-0 sm:p-4">
      <div className="w-full max-w-[430px] bg-neutral-900 border border-neutral-800 rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Modal Top Bar */}
        <div className="px-4 py-3 border-b border-neutral-800 flex items-center justify-between flex-shrink-0">
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white truncate">
                {image.serial} • {image.colour}
              </h3>
              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-medium">
                Shared
              </span>
            </div>
            {image.design_name && (
              <span className="text-[11px] text-neutral-400 truncate">{image.design_name}</span>
            )}
          </div>
          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-neutral-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-red-200 text-xs flex gap-2 items-center">
              <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Large Image Preview */}
          <div className="relative w-full aspect-[4/5] bg-black rounded-2xl overflow-hidden border border-neutral-800 flex items-center justify-center">
            {fullImageUrl ? (
              <img
                src={fullImageUrl}
                alt={`${image.serial} ${image.colour}`}
                className="w-full h-full object-contain"
              />
            ) : (
              <Loader2 className="w-8 h-8 text-indigo-400 animate-spin" />
            )}

            {/* Replace Photo Overlay Button */}
            <button
              type="button"
              onClick={() => replaceInputRef.current?.click()}
              disabled={replacing}
              className="absolute bottom-3 right-3 px-3 py-2 rounded-xl bg-neutral-900/90 hover:bg-neutral-800 text-white text-xs font-medium border border-neutral-700 shadow-lg flex items-center gap-1.5 active:scale-95 transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${replacing ? 'animate-spin' : ''}`} />
              <span>{replacing ? 'Replacing...' : 'Replace Photo'}</span>
            </button>
            <input
              ref={replaceInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleReplacePhoto}
            />
          </div>

          {/* Edit Form */}
          <form onSubmit={handleSave} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-semibold text-neutral-400 uppercase tracking-wider mb-1">
                  Serial No <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={serial}
                  onChange={(e) => setSerial(e.target.value)}
                  className="w-full h-12 px-3 rounded-xl bg-neutral-950 text-white text-sm border border-neutral-700 focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-neutral-400 uppercase tracking-wider mb-1">
                  Colour <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={colour}
                  onChange={(e) => setColour(e.target.value)}
                  className="w-full h-12 px-3 rounded-xl bg-neutral-950 text-white text-sm border border-neutral-700 focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-semibold text-neutral-400 uppercase tracking-wider mb-1">
                Design Name (Optional)
              </label>
              <input
                type="text"
                value={designName}
                onChange={(e) => setDesignName(e.target.value)}
                placeholder="e.g. SD JAI HO ORG"
                className="w-full h-12 px-3 rounded-xl bg-neutral-950 text-white text-sm border border-neutral-700 focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[48px] rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white font-medium text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30 transition-all mt-2"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </form>

          {/* Delete Button */}
          <div className="pt-2 border-t border-neutral-800">
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="w-full min-h-[44px] rounded-xl bg-red-600/15 hover:bg-red-600/25 border border-red-500/30 text-red-300 font-medium text-xs flex items-center justify-center gap-1.5 transition-all"
            >
              <Trash2 className="w-4 h-4 text-red-400" />
              <span>{deleting ? 'Deleting...' : 'Delete Photo from Library'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
