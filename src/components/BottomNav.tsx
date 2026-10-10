import React from 'react';
import { TabType } from '../types/database';
import { Image, FileSpreadsheet, BookOpen } from 'lucide-react';

interface BottomNavProps {
  currentTab: TabType;
  onTabChange: (tab: TabType) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ currentTab, onTabChange }) => {
  const tabs: { id: TabType; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'library', label: 'Library', icon: Image },
    { id: 'stocksheet', label: 'Stock Sheet', icon: FileSpreadsheet },
    { id: 'catalogues', label: 'Catalogues', icon: BookOpen },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 max-w-[430px] mx-auto bg-neutral-900/95 backdrop-blur-md border-t border-neutral-800 flex z-50 px-2 py-1 select-none">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = currentTab === tab.id;
        return (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={`flex-1 flex flex-col items-center justify-center py-2 min-h-[56px] rounded-xl transition-all ${
              isActive
                ? 'text-indigo-400 font-semibold'
                : 'text-neutral-400 hover:text-neutral-200 font-normal'
            }`}
          >
            <Icon className={`w-5 h-5 mb-1 ${isActive ? 'scale-110 text-indigo-400' : ''}`} />
            <span className="text-[11px] leading-tight tracking-wide">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
