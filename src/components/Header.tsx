import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { Settings, Trash2, X, Check, LogOut, User, HardDrive, ShieldCheck } from 'lucide-react';
import { clearAllLocalData } from '../storage';
import {
  clearLocalCachedCatalogues,
  getLocalStorageEstimate,
  requestPersistentStorage,
} from '../storage/catalogueCache';

interface HeaderProps {
  userEmail?: string | null;
  onDataCleared?: () => void;
  onProfileChanged?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ userEmail, onDataCleared }) => {
  const [showSettings, setShowSettings] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearedNotice, setClearedNotice] = useState(false);
  const [confirmStep, setConfirmStep] = useState(0);

  // Storage estimation state
  const [storageStats, setStorageStats] = useState<{
    formattedUsage: string;
    formattedQuota: string;
    percentUsed: number;
    isPersistent: boolean;
  } | null>(null);
  const [clearingImages, setClearingImages] = useState(false);
  const [clearedImagesNotice, setClearedImagesNotice] = useState(false);

  const loadStorageStats = async () => {
    const stats = await getLocalStorageEstimate();
    setStorageStats(stats);
  };

  useEffect(() => {
    if (showSettings) {
      loadStorageStats();
    }
  }, [showSettings]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  const handleClearGeneratedImages = async () => {
    setClearingImages(true);
    try {
      await clearLocalCachedCatalogues();
      setClearedImagesNotice(true);
      await loadStorageStats();
      if (onDataCleared) onDataCleared();
      setTimeout(() => setClearedImagesNotice(false), 2000);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to clear generated images');
    } finally {
      setClearingImages(false);
    }
  };

  const handleRequestPersistence = async () => {
    await requestPersistentStorage();
    await loadStorageStats();
  };

  const handleFinalClear = async () => {
    setClearing(true);
    try {
      await clearAllLocalData();
      setClearedNotice(true);
      setConfirmStep(0);
      if (onDataCleared) onDataCleared();
      setTimeout(() => {
        setClearedNotice(false);
        setShowSettings(false);
      }, 1500);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to clear data');
    } finally {
      setClearing(false);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-neutral-900/95 backdrop-blur-md border-b border-neutral-800 px-3.5 py-2.5 flex items-center justify-between">
        <div className="flex flex-col min-w-0">
          <h1 className="text-sm font-bold text-white tracking-tight truncate">
            Saree Catalogue
          </h1>
          {userEmail && (
            <span className="text-[11px] text-neutral-400 truncate max-w-[220px]">
              {userEmail}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              setConfirmStep(0);
              setShowSettings(true);
            }}
            title="Settings"
            aria-label="Settings"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-neutral-800 hover:bg-neutral-700 active:scale-95 text-neutral-300 transition-all"
          >
            <Settings className="w-4 h-4 text-neutral-300" />
          </button>
        </div>
      </header>

      {/* Settings Modal */}
      {showSettings && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-[430px] bg-neutral-900 border border-neutral-800 rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h2 className="text-base font-bold text-white">
                Account & Settings
              </h2>
              <button
                onClick={() => setShowSettings(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-neutral-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Current Active Authenticated User */}
            <div className="p-3 bg-neutral-950 rounded-2xl border border-neutral-800 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center flex-shrink-0">
                    <User className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">
                      Logged in as
                    </p>
                    <p className="text-xs font-semibold text-white truncate">
                      {userEmail}
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleLogout}
                  className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-medium flex items-center gap-1.5 active:scale-95 transition-all ml-2"
                >
                  <LogOut className="w-3.5 h-3.5 text-neutral-400" />
                  <span>Logout</span>
                </button>
              </div>
            </div>

            {/* Device Storage & Cache Management */}
            <div className="p-3.5 bg-neutral-950/80 rounded-2xl border border-neutral-800/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-indigo-400" />
                  <span className="text-xs font-semibold text-neutral-200">
                    Device Storage
                  </span>
                </div>
                {storageStats && (
                  <span className="text-[10px] text-neutral-400">
                    {storageStats.formattedUsage} used
                  </span>
                )}
              </div>

              {storageStats && (
                <div className="space-y-1 text-[11px] text-neutral-400">
                  <div className="flex justify-between items-center text-[10px]">
                    <span>Quota: ~{storageStats.formattedQuota}</span>
                    <span className="flex items-center gap-1 text-neutral-300">
                      <ShieldCheck className="w-3 h-3 text-emerald-400" />
                      {storageStats.isPersistent ? 'Persistent' : 'Standard'}
                    </span>
                  </div>
                  {!storageStats.isPersistent && (
                    <button
                      type="button"
                      onClick={handleRequestPersistence}
                      className="text-[10px] text-indigo-400 hover:text-indigo-300 underline"
                    >
                      Request Persistent Storage
                    </button>
                  )}
                </div>
              )}

              {clearedImagesNotice ? (
                <div className="p-2.5 bg-emerald-950/60 border border-emerald-600/50 rounded-xl text-emerald-300 text-xs flex items-center justify-center gap-2 font-medium">
                  <Check className="w-4 h-4" />
                  Generated catalogue images cleared!
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleClearGeneratedImages}
                  disabled={clearingImages}
                  className="w-full min-h-[38px] rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-medium flex items-center justify-center gap-1.5 transition-all"
                >
                  <Trash2 className="w-3.5 h-3.5 text-neutral-400" />
                  <span>{clearingImages ? 'Clearing...' : 'Clear Generated Images'}</span>
                </button>
              )}
            </div>

            {/* Clear Data with Double Confirmation */}
            <div className="p-3.5 bg-neutral-950/80 rounded-2xl border border-neutral-800/80 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-200">
                  Reset Private Stock Data
                </span>
                <span className="text-[10px] text-neutral-500">Double-confirmed</span>
              </div>
              <p className="text-[11px] text-neutral-400 leading-relaxed">
                Deletes only your private stock sheets, extracted rows, and catalogues. Shared saree library photos remain preserved for all users.
              </p>

              {clearedNotice ? (
                <div className="p-3 bg-emerald-950/60 border border-emerald-600/50 rounded-xl text-emerald-300 text-xs flex items-center justify-center gap-2 font-medium">
                  <Check className="w-4 h-4" />
                  Stock data was reset.
                </div>
              ) : confirmStep === 0 ? (
                <button
                  type="button"
                  onClick={() => setConfirmStep(1)}
                  className="w-full min-h-[44px] rounded-xl bg-red-600/15 hover:bg-red-600/25 border border-red-500/30 text-red-300 font-medium text-xs flex items-center justify-center gap-1.5 transition-all"
                >
                  <Trash2 className="w-4 h-4 text-red-400" />
                  <span>Clear All My Stock Data</span>
                </button>
              ) : (
                <div className="p-3 bg-red-950/40 border border-red-500/40 rounded-xl space-y-2">
                  <p className="text-xs text-red-200 font-semibold text-center">
                    Are you sure?
                  </p>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setConfirmStep(0)}
                      className="flex-1 min-h-[40px] rounded-xl bg-neutral-800 text-neutral-300 text-xs font-medium"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleFinalClear}
                      disabled={clearing}
                      className="flex-1 min-h-[40px] rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-all disabled:opacity-50"
                    >
                      {clearing ? 'Deleting...' : 'Yes, Delete'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => setShowSettings(false)}
              className="w-full min-h-[44px] rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-sm font-medium transition-all"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};
