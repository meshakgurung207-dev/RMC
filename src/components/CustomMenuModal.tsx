import React, { useState } from 'react';
import {
  Bookmark,
  CheckSquare,
  ExternalLink,
  FileText,
  Folder,
  Globe,
  HelpCircle,
  Pencil,
  Phone,
  Plus,
  Shield,
  ShoppingCart,
  Sparkles,
  Tag,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { CustomMenu, CustomMenuType, ViewId } from '../types';
import { genId, nowTimestamp } from '../utils/storage';

export const MENU_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  FileText,
  Bookmark,
  ExternalLink,
  CheckSquare,
  Phone,
  Wrench,
  Shield,
  ShoppingCart,
  Tag,
  Globe,
  Sparkles,
  HelpCircle,
  Folder,
};

interface CustomMenuModalProps {
  open: boolean;
  onClose: () => void;
  editingMenu?: CustomMenu | null;
  allMenus: CustomMenu[];
  onSaveMenu: (menu: CustomMenu, isNew: boolean) => void;
  onDeleteMenu: (menuId: string) => void;
}

export const CustomMenuModal: React.FC<CustomMenuModalProps> = ({
  open,
  onClose,
  editingMenu,
  allMenus,
  onSaveMenu,
  onDeleteMenu,
}) => {
  const [activeTab, setActiveTab] = useState<'create_edit' | 'manage'>('create_edit');
  const [currentEdit, setCurrentEdit] = useState<CustomMenu | null>(editingMenu ?? null);

  const [label, setLabel] = useState(editingMenu?.label || '');
  const [type, setType] = useState<CustomMenuType>(editingMenu?.type || 'custom_page');
  const [iconName, setIconName] = useState<string>(editingMenu?.iconName || 'FileText');
  const [content, setContent] = useState(editingMenu?.content || '');
  const [url, setUrl] = useState(editingMenu?.url || '');
  const [targetView, setTargetView] = useState<ViewId>(editingMenu?.targetView || 'repairs');
  const [targetFilter, setTargetFilter] = useState(editingMenu?.targetFilter || '');
  const [visibleTo, setVisibleTo] = useState<'all' | 'owner_only'>(
    editingMenu?.visibleTo || 'all'
  );
  const [deletingId, setDeletingId] = useState<string | null>(null);

  React.useEffect(() => {
    if (editingMenu) {
      setCurrentEdit(editingMenu);
      setLabel(editingMenu.label);
      setType(editingMenu.type);
      setIconName(editingMenu.iconName || 'FileText');
      setContent(editingMenu.content || '');
      setUrl(editingMenu.url || '');
      setTargetView(editingMenu.targetView || 'repairs');
      setTargetFilter(editingMenu.targetFilter || '');
      setVisibleTo(editingMenu.visibleTo);
      setActiveTab('create_edit');
    } else {
      setCurrentEdit(null);
      setLabel('');
      setType('custom_page');
      setIconName('FileText');
      setContent('');
      setUrl('');
      setTargetView('repairs');
      setTargetFilter('');
      setVisibleTo('all');
    }
  }, [editingMenu, open]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;

    const payload: CustomMenu = {
      id: currentEdit?.id || genId('menu'),
      label: label.trim(),
      type,
      iconName,
      content: type === 'custom_page' ? content.trim() : undefined,
      url: type === 'external_link' ? url.trim() : undefined,
      targetView: type === 'quick_link' ? targetView : undefined,
      targetFilter: type === 'quick_link' ? targetFilter.trim() : undefined,
      visibleTo,
      createdAt: currentEdit?.createdAt || nowTimestamp(),
      updatedAt: nowTimestamp(),
    };

    onSaveMenu(payload, !currentEdit);
    onClose();
  };

  const handleStartEditFromManage = (menu: CustomMenu) => {
    setCurrentEdit(menu);
    setLabel(menu.label);
    setType(menu.type);
    setIconName(menu.iconName || 'FileText');
    setContent(menu.content || '');
    setUrl(menu.url || '');
    setTargetView(menu.targetView || 'repairs');
    setTargetFilter(menu.targetFilter || '');
    setVisibleTo(menu.visibleTo);
    setActiveTab('create_edit');
  };

  const handleResetForNew = () => {
    setCurrentEdit(null);
    setLabel('');
    setType('custom_page');
    setIconName('FileText');
    setContent('');
    setUrl('');
    setTargetView('repairs');
    setTargetFilter('');
    setVisibleTo('all');
    setActiveTab('create_edit');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg max-h-[90vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {currentEdit ? 'Edit Navigation Menu' : 'Add Custom Navigation Menu'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Add custom pages, web links, or shortcuts displayed horizontally across the top
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs: Create/Edit vs Manage All */}
        <div className="px-6 pt-3 pb-1 border-b border-slate-100 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('create_edit')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              activeTab === 'create_edit'
                ? 'bg-blue-50 text-blue-800'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {currentEdit ? 'Edit Menu Item' : 'New Menu'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('manage')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              activeTab === 'manage'
                ? 'bg-blue-50 text-blue-800'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Custom Menus ({allMenus.length})
          </button>
        </div>

        {/* Tab 1: Create or Edit */}
        {activeTab === 'create_edit' && (
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Menu Label *
                </label>
                <input
                  type="text"
                  required
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g., Warranty & Policy, Price Guide, WhatsApp Support"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Menu Type
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as CustomMenuType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="custom_page">Custom Page / Guidelines / Notes</option>
                  <option value="external_link">External Web Link</option>
                  <option value="quick_link">Quick View Shortcut</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Visibility
                </label>
                <select
                  value={visibleTo}
                  onChange={(e) => setVisibleTo(e.target.value as 'all' | 'owner_only')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all">Visible to All Staff &amp; Owner</option>
                  <option value="owner_only">Owner / Admin Only</option>
                </select>
              </div>

              {/* Icon selection */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Select Icon
                </label>
                <div className="grid grid-cols-6 sm:grid-cols-12 gap-2">
                  {Object.entries(MENU_ICONS).map(([key, IconComp]) => {
                    const isSelected = iconName === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setIconName(key)}
                        title={key}
                        className={`p-2 rounded-lg border flex items-center justify-center transition-colors ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <IconComp className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Type specific inputs */}
              {type === 'custom_page' && (
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700">
                      Page Content / Policy Notes / Instructions
                    </label>
                    <span className="text-[11px] text-slate-400">Plain text or bullet points</span>
                  </div>
                  <textarea
                    rows={7}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Write instructions, shop terms, repair intake policy, rate cards, or technician guidelines..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-sans focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                  />
                </div>
              )}

              {type === 'external_link' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    External URL *
                  </label>
                  <input
                    type="url"
                    required
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://web.whatsapp.com or https://supplier-portal.com"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Clicking this menu opens the web link in a new browser tab.
                  </p>
                </div>
              )}

              {type === 'quick_link' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Target Module
                    </label>
                    <select
                      value={targetView}
                      onChange={(e) => setTargetView(e.target.value as ViewId)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="dashboard">Live Dashboard</option>
                      <option value="repairs">Repair Tickets</option>
                      <option value="inventory">Inventory &amp; Stock</option>
                      <option value="pos">POS &amp; Live Sales</option>
                      <option value="cashbook">Cashbook</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Preset Filter / Search (Optional)
                    </label>
                    <input
                      type="text"
                      value={targetFilter}
                      onChange={(e) => setTargetFilter(e.target.value)}
                      placeholder="e.g., iPhone, Ready for Pickup"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                {currentEdit ? 'Save Changes' : 'Add to Navigation'}
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: Manage All Custom Menus */}
        {activeTab === 'manage' && (
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">
                Custom menu items created by owner:
              </span>
              <button
                type="button"
                onClick={handleResetForNew}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md"
              >
                <Plus className="w-3.5 h-3.5" />
                Add New
              </button>
            </div>

            {allMenus.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                No custom menus created yet. Click "Add New" to add your first menu item.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden bg-white">
                {allMenus.map((m) => {
                  const IconComp = MENU_ICONS[m.iconName || 'FileText'] || FileText;
                  const isDeleting = deletingId === m.id;

                  return (
                    <div key={m.id} className="p-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                          <IconComp className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {m.label}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                            <span className="capitalize">
                              {m.type === 'custom_page'
                                ? 'Page'
                                : m.type === 'external_link'
                                  ? 'Web Link'
                                  : 'Shortcut'}
                            </span>
                            <span>·</span>
                            <span>{m.visibleTo === 'owner_only' ? 'Owner Only' : 'All Staff'}</span>
                          </div>
                        </div>
                      </div>

                      {isDeleting ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteMenu(m.id);
                              setDeletingId(null);
                            }}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 rounded-md"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingId(null)}
                            className="px-2 py-1 text-xs text-slate-600 bg-slate-100 rounded-md"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEditFromManage(m)}
                            className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-md"
                            title="Edit Menu"
                            aria-label={`Edit ${m.label}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingId(m.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-md"
                            title="Remove Menu"
                            aria-label={`Remove ${m.label}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
