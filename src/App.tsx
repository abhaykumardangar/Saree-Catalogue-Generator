import { useState, useEffect } from 'react';
import { supabase } from './lib/supabase';
import { Session } from '@supabase/supabase-js';
import { TabType } from './types/database';
import { Login } from './components/Login';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { LibraryTab } from './components/LibraryTab';
import { StockSheetTab } from './components/StockSheetTab';
import { CataloguesTab } from './components/CataloguesTab';
import { Loader2, Database, AlertCircle, RefreshCw, Copy, Check } from 'lucide-react';
import { requestPersistentStorage } from './storage/catalogueCache';

export const DEFAULT_AUTH_EMAIL = 'admin@saree.com';
export const DEFAULT_AUTH_PASSWORD = 'password123';

const VALID_TABS: TabType[] = ['library', 'stocksheet', 'catalogues'];

function getInitialTab(): TabType {
  if (typeof window !== 'undefined') {
    // 1. Check URL hash (e.g. #/stocksheet or #stocksheet)
    const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase() as TabType;
    if (VALID_TABS.includes(hash)) {
      return hash;
    }

    // 2. Check localStorage
    try {
      const saved = localStorage.getItem('saree_active_tab') as TabType;
      if (VALID_TABS.includes(saved)) {
        return saved;
      }
    } catch (e) {
      // Ignore
    }
  }
  return 'library';
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showManualLogin, setShowManualLogin] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [currentTab, setCurrentTab] = useState<TabType>(getInitialTab);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleTabChange = (tab: TabType) => {
    setCurrentTab(tab);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('saree_active_tab', tab);
        window.history.replaceState(null, '', `#/${tab}`);
      } catch (e) {
        // Ignore
      }
    }
  };

  useEffect(() => {
    requestPersistentStorage();
    const handleHashChange = () => {
      const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase() as TabType;
      if (VALID_TABS.includes(hash)) {
        setCurrentTab(hash);
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('saree_active_tab', currentTab);
        if (!window.location.hash || window.location.hash === '#' || window.location.hash === '#/') {
          window.history.replaceState(null, '', `#/${currentTab}`);
        }
      } catch (e) {
        // Ignore
      }
    }
  }, [currentTab]);

  const attemptConnect = async () => {
    setLoading(true);
    setAuthError(null);

    try {
      // 1. Check if we already have an active Supabase session
      const { data: { session: existingSession } } = await supabase.auth.getSession();
      if (existingSession) {
        setSession(existingSession);
        setLoading(false);
        return;
      }

      // 2. Silent background auto-login strictly restricted to local development mode
      if (import.meta.env.DEV && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: DEFAULT_AUTH_EMAIL,
          password: DEFAULT_AUTH_PASSWORD,
        });

        if (error) {
          if (error.message.toLowerCase().includes('email not confirmed')) {
            setAuthError('EmailNotConfirmed');
          } else {
            setAuthError(error.message);
          }
        } else if (data.session) {
          setSession(data.session);
        }
      } else {
        // Production requires explicit authentication via Supabase Auth
        setShowManualLogin(true);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Purge any legacy developer mode keys from localStorage
    try {
      localStorage.removeItem('active_dev_profile_id');
      localStorage.removeItem('saree_extracted_rows_dev');
    } catch {
      // Ignore
    }

    attemptConnect();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      if (newSession) {
        setAuthError(null);
        setLoading(false);
        setShowManualLogin(false);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const handleProfileOrDataChanged = () => {
    setRefreshKey((k) => k + 1);
  };

  const sqlConfirmationSnippet = `UPDATE auth.users SET email_confirmed_at = now() WHERE email = '${DEFAULT_AUTH_EMAIL}';`;

  const copySql = () => {
    navigator.clipboard.writeText(sqlConfirmationSnippet);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-screen text-center p-6 bg-neutral-950 text-white">
        <Loader2 className="w-8 h-8 text-indigo-500 animate-spin mb-3" />
        <p className="text-sm font-medium text-neutral-200">Connecting to Supabase Database...</p>
        <p className="text-xs text-neutral-500 mt-1">Preparing live storage</p>
      </div>
    );
  }

  // If user is not authenticated and manual login screen is requested
  if (!session && showManualLogin) {
    return (
      <div className="flex-1 flex flex-col min-h-screen bg-neutral-950 text-white">
        {import.meta.env.DEV && import.meta.env.VITE_DEV_AUTH_BYPASS === 'true' && (
          <div className="p-4 border-b border-neutral-800 flex justify-between items-center">
            <span className="text-xs font-semibold text-neutral-400">Authentication</span>
            <button
              onClick={() => setShowManualLogin(false)}
              className="text-xs text-indigo-400 hover:underline"
            >
              Back to Auto-Connect
            </button>
          </div>
        )}
        <Login
          onLoginSuccess={() => {
            setShowManualLogin(false);
            setLoading(true);
            attemptConnect();
          }}
        />
      </div>
    );
  }

  // If silent login requires email confirmation in user's Supabase project
  if (!session && authError === 'EmailNotConfirmed') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-screen p-5 bg-neutral-950 text-white max-w-md mx-auto">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4">
          <Database className="w-7 h-7" />
        </div>

        <h2 className="text-lg font-bold text-white text-center mb-1">
          Connect to Actual Database
        </h2>
        <p className="text-xs text-neutral-400 text-center mb-5 leading-relaxed">
          To store all uploaded saree photos and stock sheets directly in your actual Supabase database without asking you to log in, run this 1-line command in your <strong className="text-neutral-200">Supabase SQL Editor</strong>:
        </p>

        {/* Copyable SQL snippet */}
        <div className="w-full bg-neutral-900 border border-neutral-800 rounded-xl p-3 mb-4 text-left relative">
          <p className="text-[10px] text-neutral-400 uppercase tracking-wider font-semibold mb-1">
            Supabase SQL Editor Command
          </p>
          <code className="text-xs font-mono text-emerald-400 break-all select-all block mb-2">
            {sqlConfirmationSnippet}
          </code>
          <button
            onClick={copySql}
            className="w-full py-1.5 px-3 rounded-lg bg-neutral-800 hover:bg-neutral-700 active:scale-[0.98] text-xs font-medium text-neutral-200 flex items-center justify-center gap-1.5 transition-colors border border-neutral-700"
          >
            {copiedSql ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">Copied to Clipboard!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-neutral-400" />
                <span>Copy SQL Command</span>
              </>
            )}
          </button>
        </div>

        <button
          onClick={attemptConnect}
          className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white font-medium text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30 transition-all mb-2.5"
        >
          <RefreshCw className="w-4 h-4" />
          <span>I Ran the Query - Connect Now</span>
        </button>

        <button
          onClick={() => setShowManualLogin(true)}
          className="text-xs text-neutral-400 hover:text-neutral-200 underline"
        >
          Or sign in with existing Supabase user credentials
        </button>
      </div>
    );
  }

  // If another auth error occurred and no session
  if (!session) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-screen p-5 bg-neutral-950 text-white max-w-md mx-auto">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 mb-4">
          <AlertCircle className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-bold text-white text-center mb-1">
          Database Connection
        </h2>
        <p className="text-xs text-rose-300 text-center mb-5">
          {authError || 'Could not establish connection to Supabase.'}
        </p>

        <button
          onClick={attemptConnect}
          className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white font-medium text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/30 transition-all mb-3"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Retry Connection</span>
        </button>

        <button
          onClick={() => setShowManualLogin(true)}
          className="text-xs text-neutral-400 hover:text-neutral-200 underline"
        >
          Log in with your own credentials
        </button>
      </div>
    );
  }

  // Active Supabase session established - renders the main application!
  const activeEmail = session?.user?.email || 'admin@saree.com';

  return (
    <div key={refreshKey} className="flex-1 flex flex-col min-h-screen pb-20 bg-neutral-950">
      <Header
        userEmail={activeEmail}
        onDataCleared={handleProfileOrDataChanged}
        onProfileChanged={handleProfileOrDataChanged}
      />

      <main className="flex-1 flex flex-col">
        {currentTab === 'library' && <LibraryTab />}
        {currentTab === 'stocksheet' && <StockSheetTab />}
        {currentTab === 'catalogues' && <CataloguesTab />}
      </main>

      <BottomNav currentTab={currentTab} onTabChange={handleTabChange} />
    </div>
  );
}

export default App;
