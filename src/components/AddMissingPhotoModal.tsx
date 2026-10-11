import React, { useState, useRef } from 'react';
import { X, Upload, Camera, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { addImage } from '../storage';
import { resizeImageBlob } from '../utils/imageUtils';

interface AddMissingPhotoModalProps {
  serial: string;
  colour: string;
  designName?: string | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const AddMissingPhotoModal: React.FC<AddMissingPhotoModalProps> = ({
  serial,
  colour,
  designName,
  onClose,
  onSuccess,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [design, setDesign] = useState<string>(designName || '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (JPG or PNG).');
      return;
    }

    setSelectedFile(file);
    setErrorMsg(null);

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg('Please select or capture a saree photo.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    try {
      // Resize to max 1600px long edge for main image, 300px for thumbnail
      const fullBlob = await resizeImageBlob(selectedFile, 1600, 0.85);
      const thumbBlob = await resizeImageBlob(selectedFile, 300, 0.80);

      // Add to global shared library
      await addImage({
        serial: serial.trim(),
        colour: colour.trim(),
        design_name: design.trim() || null,
        blob: fullBlob,
        thumbnailBlob: thumbBlob,
      });

      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }

      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save photo.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200">
      <div className="bg-neutral-900 border border-neutral-800 rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-neutral-800">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white">Add Missing Photo</h3>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-medium">
                Global Shared
              </span>
            </div>
            <p className="text-[11px] text-neutral-400 mt-0.5">
              Photo will be added to the shared library for this stock item
            </p>
          </div>
          <button
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center text-neutral-400 hover:text-white rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error banner */}
        {errorMsg && (
          <div className={`p-3 rounded-xl text-xs flex flex-col gap-2 ${
            errorMsg.includes('already in the shared library')
              ? 'bg-blue-500/10 border border-blue-500/30 text-blue-300'
              : 'bg-rose-500/10 border border-rose-500/30 text-rose-400'
          }`}>
            <div className="flex items-center gap-2">
              <AlertTriangle className={`w-4 h-4 flex-shrink-0 ${
                errorMsg.includes('already in the shared library') ? 'text-blue-400' : 'text-rose-400'
              }`} />
              <span>{errorMsg}</span>
            </div>
            {errorMsg.includes('already in the shared library') && (
              <button
                type="button"
                onClick={() => {
                  onSuccess();
                  onClose();
                }}
                className="self-end px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[11px] transition-colors"
              >
                Use Existing Photo
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-3.5">
          {/* Metadata Display (Serial & Colour fixed to match exact stock requirement) */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-xl bg-neutral-950 border border-neutral-800">
              <label className="text-[9px] uppercase tracking-wider text-neutral-500 font-bold block mb-0.5">
                Serial Number
              </label>
              <div className="font-mono text-xs font-bold text-indigo-300">
                {serial}
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-neutral-950 border border-neutral-800">
              <label className="text-[9px] uppercase tracking-wider text-neutral-500 font-bold block mb-0.5">
                Exact Colour
              </label>
              <div className="text-xs font-bold text-white truncate">
                {colour}
              </div>
            </div>
          </div>

          {/* Optional Design Name */}
          <div>
            <label className="block text-[10px] uppercase tracking-wider font-semibold text-neutral-400 mb-1">
              Design Name (Optional)
            </label>
            <input
              type="text"
              value={design}
              onChange={(e) => setDesign(e.target.value)}
              placeholder="e.g. SURYA, SD JAI HO"
              className="w-full h-10 px-3 rounded-xl bg-neutral-950 border border-neutral-700 text-white text-xs focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Photo Selector / Preview Area */}
          <div>
            <label className="block text-[10px] uppercase tracking-wider font-semibold text-neutral-400 mb-1">
              Saree Photograph <span className="text-rose-400">*</span>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
            />

            {previewUrl ? (
              <div className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-black border border-neutral-700 flex items-center justify-center">
                <img
                  src={previewUrl}
                  alt={`${serial} ${colour}`}
                  className="w-full h-full object-contain"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute bottom-2.5 right-2.5 px-3 py-1.5 rounded-xl bg-neutral-900/90 hover:bg-neutral-800 border border-neutral-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Change Photo</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full aspect-[4/3] rounded-2xl border-2 border-dashed border-neutral-700 hover:border-indigo-500/60 bg-neutral-950/60 flex flex-col items-center justify-center p-4 text-center transition-all group"
              >
                <div className="w-12 h-12 rounded-2xl bg-indigo-600/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                  <Camera className="w-6 h-6" />
                </div>
                <span className="text-xs font-bold text-white">Choose or Snap Photo</span>
                <span className="text-[10px] text-neutral-400 mt-0.5">
                  Tap to browse gallery or capture camera
                </span>
              </button>
            )}
          </div>

          {/* Action buttons */}
          <div className="grid grid-cols-2 gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="py-2.5 px-3 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-semibold transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !selectedFile}
              className="py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-md shadow-indigo-600/30 transition-all disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Add to Library</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
