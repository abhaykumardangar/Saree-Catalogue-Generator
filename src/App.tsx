import { useState, useEffect } from 'react';
import { supabase } from './lib/supabase';
import { isDevAuthBypassEnabled, getActiveDevProfile } from './lib/devAuth';
import { Session } from '@supabase/supabase-js';
import { TabType } from './types/database';
import { Login } from './components/Login';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { LibraryTab } from './components/LibraryTab';
import { StockSheetPlaceholder, CataloguesPlaceholder } from './components/TabViews';
import { Loader2 } from 'lucide-react';

export function App() {
  const isDevBypass = isDevAuthBypassEnabled();

  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(!isDevBypass);
  const [currentTab, setCurrentTab] = useState<TabType>('library');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    // If dev bypass is active, do not call Supabase auth APIs repeatedly
    if (isDevBypass) {
      setLoading(false);
      return;
    }

    // Normal production / authenticated flow
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [isDevBypass]);

  const handleProfileOrDataChanged = () => {
    // Incrementing refreshKey forces re-mounting of active tab with fresh user data
    setRefreshKey((k) => k + 1);
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-screen text-center p-6">
        <Loader2 className="w-8 h-8 text-indigo-500 animate-spin mb-3" />
        <p className="text-xs text-neutral-400">Verifying session...</p>
      </div>
    );
  }

  // In normal mode, require authentication
  if (!isDevBypass && !session) {
    return <Login />;
  }

  const activeEmail = isDevBypass ? getActiveDevProfile().email : session?.user?.email;

  return (
    <div key={refreshKey} className="flex-1 flex flex-col min-h-screen pb-20">
      <Header
        userEmail={activeEmail}
        onDataCleared={handleProfileOrDataChanged}
        onProfileChanged={handleProfileOrDataChanged}
      />

      <main className="flex-1 flex flex-col">
        {currentTab === 'library' && <LibraryTab />}
        {currentTab === 'stocksheet' && <StockSheetPlaceholder />}
        {currentTab === 'catalogues' && <CataloguesPlaceholder />}
      </main>

      <BottomNav currentTab={currentTab} onTabChange={setCurrentTab} />
    </div>
  );
}

export default App;
