import { useState, useEffect } from 'react';
import { supabase } from './lib/supabase';
import { Session } from '@supabase/supabase-js';
import { TabType } from './types/database';
import { Login } from './components/Login';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { LibraryTab } from './components/LibraryTab';
import { StockSheetPlaceholder, CataloguesPlaceholder } from './components/TabViews';
import { Loader2 } from 'lucide-react';

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentTab, setCurrentTab] = useState<TabType>('library');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    // 1. Fetch initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });

    // 2. Subscribe to auth state updates (login, logout, token refresh)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const handleDataCleared = () => {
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

  // If unauthenticated, show clean email + password login
  if (!session) {
    return <Login />;
  }

  return (
    <div key={refreshKey} className="flex-1 flex flex-col min-h-screen pb-20">
      <Header userEmail={session.user?.email} onDataCleared={handleDataCleared} />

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
