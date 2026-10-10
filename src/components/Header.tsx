import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { isDevAuthBypassEnabled, getActiveDevProfile, setActiveDevProfile, DEV_PROFILES, DevProfile } from '../lib/devAuth';
import { Settings, Trash2, X, Check, LogOut, User, Users, ChevronDown, Wrench } from 'lucide-react';
import { clearAllLocalData } from '../storage';

interface HeaderProps {
  userEmail?: string | null;
  onDataCleared?: () => void;
  onProfileChanged?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ userEmail, onDataCleared, onProfileChanged }) => {
  const isDevBypass = isDevAuthBypassEnabled();
  const [activeProfile, setActiveProfile] = useState<DevProfile>(getActiveDevProfile());
  const [showProfileSelector, setShowProfileSelector] = useState(false);

  const [showSettings, setShowSettings] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearedNotice, setClearedNotice] = useState(false);
  const [confirmStep, setConfirmStep] = useState(0);

  useEffect(() => {
    if (isDevBypass) {
      const handleProfileChange = (e: Event) => {
        const detail = (e as CustomEvent).detail as DevProfile;
        setActiveProfile(detail);
      };
      window.addEventListener('dev_profile_changed', handleProfileChange);
      return () => window.removeEventListener('dev_profile_changed', handleProfileChange);
    }
  }, [isDevBypass]);

  const handleSelectDevProfile = (profileId: string) => {
    const updated = setActiveDevProfile(profileId);
    setActiveProfile(updated);
    setShowProfileSelector(false);
    if (onProfileChanged) {
      onProfileChanged();
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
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
          <div className="flex items-center gap-1.5">
            <h1 className="text-sm font-bold text-white tracking-tight truncate">
              Saree Catalogue
            </h1>
            {isDevBypass && (
              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40 flex items-center gap-1">
                <Wrench className="w-2.5 h-2.5" />
                DEV BYPASS
              </span>
            )}
          </div>

          {/* Profile label / selector trigger */}
          {isDevBypass ? (
            <button
              onClick={() => setShowProfileSelector(!showProfileSelector)}
              className="text-[11px] text-indigo-400 font-medium hover:text-indigo-300 flex items-center gap-1 mt-0.5"
            >
              <Users className="w-3 h-3 text-indigo-400" />
              <span>{activeProfile.name}</span>
              <ChevronDown className="w-3 h-3" />
            </button>
          ) : (
            userEmail && (
              <span className="text-[11px] text-neutral-400 truncate max-w-[200px]">
                {userEmail}
              </span>
            )
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Quick Profile Dropdown in Header */}
          {isDevBypass && (
            <div className="relative">
              <button
                onClick={() => setShowProfileSelector(!showProfileSelector)}
                className="px-2.5 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-medium flex items-center gap-1 border border-neutral-700"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                <span>{activeProfile.name.replace('Developer ', 'Dev ')}</span>
              </button>

              {showProfileSelector && (
                <div className="absolute right-0 top-11 w-48 bg-neutral-900 border border-neutral-700 rounded-2xl p-1.5 shadow-2xl z-50 space-y-1 animate-in fade-in">
                  <p className="text-[10px] uppercase font-bold text-neutral-400 px-2 py-1">
                    Switch Test User
                  </p>
                  {DEV_PROFILES.map((p) => {
                    const isSelected = p.id === activeProfile.id;
                    return (
                      <button
                        key={p.id}
                        onClick={() => handleSelectDevProfile(p.id)}
                        className={`w-full text-left px-2.5 py-2 rounded-xl text-xs flex items-center justify-between transition-all ${
                          isSelected
                            ? 'bg-indigo-600 text-white font-semibold'
                            : 'text-neutral-300 hover:bg-neutral-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="leading-tight">{p.name}</p>
                          <p className="text-[10px] opacity-70 truncate">{p.email}</p>
                        </div>
                        {isSelected && <Check className="w-3.5 h-3.5 flex-shrink-0 ml-1" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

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
                {isDevBypass ? 'Development Mode Settings' : 'Account & Settings'}
              </h2>
              <button
                onClick={() => setShowSettings(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-neutral-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Current Active Profile / User */}
            <div className="p-3 bg-neutral-950 rounded-2xl border border-neutral-800 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center flex-shrink-0">
                    <User className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">
                      {isDevBypass ? 'Active Dev Profile' : 'Logged in as'}
                    </p>
                    <p className="text-xs font-semibold text-white truncate">
                      {isDevBypass ? activeProfile.name : userEmail}
                    </p>
                    {isDevBypass && (
                      <p className="text-[10px] text-neutral-400 truncate">
                        ID: <code className="text-indigo-300">{activeProfile.id}</code> ({activeProfile.email})
                      </p>
                    )}
                  </div>
                </div>

                {!isDevBypass && (
                  <button
                    onClick={handleLogout}
                    className="px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-medium flex items-center gap-1.5 active:scale-95 transition-all ml-2"
                  >
                    <LogOut className="w-3.5 h-3.5 text-neutral-400" />
                    <span>Logout</span>
                  </button>
                )}
              </div>

              {/* Dev Profile Switcher inside Settings */}
              {isDevBypass && (
                <div className="pt-2 border-t border-neutral-800/80">
                  <p className="text-[10px] text-neutral-400 font-semibold mb-1.5 uppercase tracking-wider">
                    Switch Active Test Profile:
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {DEV_PROFILES.map((p) => {
                      const isSel = p.id === activeProfile.id;
                      return (
                        <button
                          key={p.id}
                          onClick={() => handleSelectDevProfile(p.id)}
                          className={`py-2 px-1 rounded-xl text-[11px] font-medium text-center transition-all ${
                            isSel
                              ? 'bg-indigo-600 text-white font-bold shadow'
                              : 'bg-neutral-900 border border-neutral-800 text-neutral-300 hover:bg-neutral-800'
                          }`}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Clear Data with Double Confirmation */}
            <div className="p-3.5 bg-neutral-950/80 rounded-2xl border border-neutral-800/80 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-200">
                  Reset Active Profile Data
                </span>
                <span className="text-[10px] text-neutral-500">Double-confirmed</span>
              </div>
              <p className="text-[11px] text-neutral-400 leading-relaxed">
                {isDevBypass
                  ? `Deletes only ${activeProfile.name}'s images, stock data, and catalogues.`
                  : 'Deletes only your personal images and stock data from Supabase.'}
              </p>

              {clearedNotice ? (
                <div className="p-3 bg-emerald-950/60 border border-emerald-600/50 rounded-xl text-emerald-300 text-xs flex items-center justify-center gap-2 font-medium">
                  <Check className="w-4 h-4" />
                  Profile data was reset.
                </div>
              ) : confirmStep === 0 ? (
                <button
                  type="button"
                  onClick={() => setConfirmStep(1)}
                  className="w-full min-h-[44px] rounded-xl bg-red-600/15 hover:bg-red-600/25 border border-red-500/30 text-red-300 font-medium text-xs flex items-center justify-center gap-1.5 transition-all"
                >
                  <Trash2 className="w-4 h-4 text-red-400" />
                  <span>Clear {isDevBypass ? `${activeProfile.name}'s Data` : 'All My Data'}</span>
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
