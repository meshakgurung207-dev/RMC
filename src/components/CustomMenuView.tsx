import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  Pencil,
  Trash2,
} from 'lucide-react';
import { CustomMenu } from '../types';
import { formatDateTime } from '../utils/storage';
import { MENU_ICONS } from './CustomMenuModal';

interface CustomMenuViewProps {
  menu: CustomMenu;
  ownerUnlocked: boolean;
  onEditMenu: (menu: CustomMenu) => void;
  onDeleteMenu: (menuId: string) => void;
  onNavigateView?: (viewId: any) => void;
}

export const CustomMenuView: React.FC<CustomMenuViewProps> = ({
  menu,
  ownerUnlocked,
  onEditMenu,
  onDeleteMenu,
  onNavigateView,
}) => {
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const IconComp = MENU_ICONS[menu.iconName || 'FileText'] || FileText;

  const handleCopyContent = async () => {
    if (!menu.content) return;
    try {
      await navigator.clipboard.writeText(menu.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
            <IconComp className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-slate-900 truncate">
                {menu.label}
              </h1>
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold tracking-wider uppercase bg-slate-100 text-slate-600">
                {menu.visibleTo === 'owner_only' ? 'Owner Only' : 'All Staff'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Custom menu created by Owner · Updated {formatDateTime(menu.updatedAt || menu.createdAt)}
            </p>
          </div>
        </div>

        {ownerUnlocked && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEditMenu(menu)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit Menu
            </button>
            {confirmDelete ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onDeleteMenu(menu.id)}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1.5 text-xs text-slate-600 bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 border border-transparent rounded-lg transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Content Card */}
      {menu.type === 'custom_page' && (
        <div className="bg-white border border-slate-200 rounded-xl p-7 space-y-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">
              Page Content
            </span>
            {menu.content && (
              <button
                type="button"
                onClick={handleCopyContent}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 rounded-md transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied to Clipboard' : 'Copy Text'}
              </button>
            )}
          </div>

          {menu.content ? (
            <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed font-sans space-y-2">
              {menu.content}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500">
              This page has no content yet. Click "Edit Menu" above to add instructions or notes.
            </div>
          )}
        </div>
      )}

      {menu.type === 'external_link' && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
            <ExternalLink className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h2 className="text-base font-semibold text-slate-900">External Web Resource</h2>
            <p className="text-xs text-slate-500 font-mono break-all">{menu.url || 'No URL configured'}</p>
          </div>
          {menu.url && (
            <div>
              <a
                href={menu.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shadow-xs transition-colors"
              >
                Open {menu.label}
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          )}
        </div>
      )}

      {menu.type === 'quick_link' && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <div className="max-w-md mx-auto space-y-1">
            <h2 className="text-base font-semibold text-slate-900">Module Shortcut</h2>
            <p className="text-xs text-slate-500">
              Shortcut to {menu.targetView}
              {menu.targetFilter ? ` (filter: "${menu.targetFilter}")` : ''}
            </p>
          </div>
          {menu.targetView && onNavigateView && (
            <button
              type="button"
              onClick={() => onNavigateView(menu.targetView)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
            >
              Jump to {menu.targetView}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
