import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertTriangle,
  CloudUpload,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  LogOut,
  Plus,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { AppData, ShopSettings } from '../types';
import {
  createShopSpreadsheet,
  DriveSpreadsheetFile,
  getGoogleAccessToken,
  getGoogleCurrentUser,
  getSpreadsheetMeta,
  GoogleAuthExpiredError,
  googleSignIn,
  googleSignOut,
  initGoogleAuth,
  listSpreadsheets,
  readSheetPreview,
  SheetPreviewData,
  SpreadsheetMeta,
  syncAppDataToSpreadsheet,
} from '../utils/googleWorkspace';
import { downloadCSV, formatDateTime, todayISO } from '../utils/storage';
import { buildCategoryMap, getProductCategoryDisplay } from '../utils/categories';

interface BackupViewProps {
  data: AppData;
  ownerUnlocked: boolean;
  onUpdateSettings: (patch: Partial<ShopSettings>, auditNote?: string) => void;
  onExportJSON: () => void;
  onTriggerRestoreJSON: () => void;
  onLogBackup: (
    type: 'CSV Export' | 'Google Sheets Sync',
    detail: string,
    status: 'Success' | 'Failed'
  ) => void;
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

export const BackupView: React.FC<BackupViewProps> = ({
  data,
  ownerUnlocked,
  onUpdateSettings,
  onExportJSON,
  onTriggerRestoreJSON,
  onLogBackup,
  onToast,
}) => {
  // Google Workspace OAuth & Sheets state (access token lives strictly in memory)
  const [googleUser, setGoogleUser] = useState<User | null>(() => getGoogleCurrentUser());
  const [googleToken, setGoogleToken] = useState<string | null>(() => getGoogleAccessToken());
  const [signingIn, setSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [filesLoading, setFilesLoading] = useState(false);
  const [spreadsheets, setSpreadsheets] = useState<DriveSpreadsheetFile[]>([]);
  const [selectedSheetId, setSelectedSheetId] = useState<string>(
    data.settings.googleSpreadsheetId || ''
  );
  const [sheetMeta, setSheetMeta] = useState<SpreadsheetMeta | null>(null);
  const [selectedTab, setSelectedTab] = useState<string>('');
  const [preview, setPreview] = useState<SheetPreviewData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [newSheetTitle, setNewSheetTitle] = useState(
    `${data.settings.shopName || 'ElectroFix Pro'} Backup`
  );
  const [creatingSheet, setCreatingSheet] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [confirmSyncOpen, setConfirmSyncOpen] = useState(false);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (u, token) => {
        setGoogleUser(u);
        setGoogleToken(token);
        setAuthNotice(null);
      },
      () => {
        setGoogleUser(null);
        setGoogleToken(null);
        setSpreadsheets([]);
        setSheetMeta(null);
        setPreview(null);
      }
    );
    return unsubscribe;
  }, []);

  const handleAuthFailure = (err: unknown) => {
    if (err instanceof GoogleAuthExpiredError) {
      setGoogleToken(null);
      setGoogleUser(null);
      setAuthNotice(err.message);
      onToast(err.message, 'error');
      return true;
    }
    return false;
  };

  const loadDriveSpreadsheets = async (token: string, preferredId?: string) => {
    setFilesLoading(true);
    try {
      const files = await listSpreadsheets(token);
      setSpreadsheets(files);
      const targetId =
        preferredId ||
        selectedSheetId ||
        data.settings.googleSpreadsheetId ||
        files[0]?.id ||
        '';
      if (targetId && files.some((f) => f.id === targetId)) {
        setSelectedSheetId(targetId);
        await loadSpreadsheetDetails(token, targetId);
      } else if (files.length === 0) {
        setSelectedSheetId('');
        setSheetMeta(null);
        setPreview(null);
      }
    } catch (err) {
      if (!handleAuthFailure(err)) {
        const msg = err instanceof Error ? err.message : 'Could not load Google Spreadsheets.';
        setAuthNotice(msg);
        onToast(msg, 'error');
      }
    } finally {
      setFilesLoading(false);
    }
  };

  const loadSpreadsheetDetails = async (token: string, spreadsheetId: string) => {
    if (!spreadsheetId) {
      setSheetMeta(null);
      setPreview(null);
      return;
    }
    setPreviewLoading(true);
    try {
      const meta = await getSpreadsheetMeta(token, spreadsheetId);
      setSheetMeta(meta);
      const firstTab = meta.sheetTitles[0] || '';
      setSelectedTab(firstTab);
      if (firstTab) {
        const p = await readSheetPreview(token, spreadsheetId, firstTab, 12);
        setPreview(p);
      } else {
        setPreview(null);
      }
      if (
        ownerUnlocked &&
        (data.settings.googleSpreadsheetId !== meta.spreadsheetId ||
          data.settings.googleSpreadsheetName !== meta.title)
      ) {
        onUpdateSettings({
          googleSpreadsheetId: meta.spreadsheetId,
          googleSpreadsheetName: meta.title,
        });
      }
    } catch (err) {
      if (!handleAuthFailure(err)) {
        const msg = err instanceof Error ? err.message : 'Unable to load spreadsheet tabs.';
        onToast(msg, 'error');
      }
    } finally {
      setPreviewLoading(false);
    }
  };

  useEffect(() => {
    if (googleToken) {
      void loadDriveSpreadsheets(googleToken);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [googleToken]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setGoogleUser(result.user);
      setGoogleToken(result.accessToken);
      if (ownerUnlocked && result.user.email) {
        onUpdateSettings({ googleAccountEmail: result.user.email });
      }
      onToast(`Connected to Google as ${result.user.email || result.user.displayName || 'Google User'}.`);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Google sign-in was cancelled or blocked. Allow pop-ups and try again.';
      setAuthNotice(msg);
      onToast('Google sign-in failed or was cancelled.', 'error');
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await googleSignOut();
    setGoogleUser(null);
    setGoogleToken(null);
    setSpreadsheets([]);
    setSheetMeta(null);
    setPreview(null);
    onToast('Signed out of Google.');
  };

  const handleSelectSpreadsheet = async (id: string) => {
    setSelectedSheetId(id);
    if (!googleToken || !id) return;
    await loadSpreadsheetDetails(googleToken, id);
  };

  const handleSelectTab = async (tabTitle: string) => {
    setSelectedTab(tabTitle);
    if (!googleToken || !selectedSheetId || !tabTitle) return;
    setPreviewLoading(true);
    try {
      const p = await readSheetPreview(googleToken, selectedSheetId, tabTitle, 12);
      setPreview(p);
    } catch (err) {
      if (!handleAuthFailure(err)) {
        onToast('Could not read sheet tab rows.', 'error');
      }
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCreateSpreadsheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleToken) return;
    setCreatingSheet(true);
    try {
      const created = await createShopSpreadsheet(googleToken, newSheetTitle);
      setSelectedSheetId(created.spreadsheetId);
      setSheetMeta(created);
      if (ownerUnlocked) {
        onUpdateSettings(
          {
            googleSpreadsheetId: created.spreadsheetId,
            googleSpreadsheetName: created.title,
          },
          `Created Google Sheet "${created.title}"`
        );
      }
      await loadDriveSpreadsheets(googleToken, created.spreadsheetId);
      onToast(`Created Google Sheet "${created.title}".`);
    } catch (err) {
      if (!handleAuthFailure(err)) {
        const msg = err instanceof Error ? err.message : 'Failed to create Google Sheet.';
        onToast(msg, 'error');
      }
    } finally {
      setCreatingSheet(false);
    }
  };

  const syncTabNames = ownerUnlocked
    ? ['Repairs', 'Inventory', 'Sales', 'Cashbook', 'Restocks', 'Staff']
    : ['Repairs', 'Inventory', 'Sales', 'Cashbook'];

  const handleConfirmSync = async () => {
    setConfirmSyncOpen(false);
    if (!googleToken || !selectedSheetId) return;
    setSyncing(true);
    try {
      const updatedMeta = await syncAppDataToSpreadsheet(
        googleToken,
        selectedSheetId,
        data,
        ownerUnlocked
      );
      setSheetMeta(updatedMeta);
      const activeTab = selectedTab && updatedMeta.sheetTitles.includes(selectedTab)
        ? selectedTab
        : updatedMeta.sheetTitles[0] || '';
      setSelectedTab(activeTab);
      if (activeTab) {
        const p = await readSheetPreview(googleToken, selectedSheetId, activeTab, 12);
        setPreview(p);
      }
      const ts = new Date().toISOString();
      if (ownerUnlocked) {
        onUpdateSettings({
          googleAccountEmail: googleUser?.email || data.settings.googleAccountEmail,
          googleSpreadsheetId: updatedMeta.spreadsheetId,
          googleSpreadsheetName: updatedMeta.title,
          lastSyncedAt: ts,
        });
      }
      onLogBackup(
        'Google Sheets Sync',
        `Synced to "${updatedMeta.title}" (${data.repairs.length} repairs, ${data.products.length} items, ${data.sales.length} sales)`,
        'Success'
      );
      onToast(`Synced shop data to "${updatedMeta.title}".`);
    } catch (err) {
      if (!handleAuthFailure(err)) {
        const msg = err instanceof Error ? err.message : 'Failed to sync to Google Sheets.';
        onLogBackup('Google Sheets Sync', msg, 'Failed');
        onToast(msg, 'error');
      }
    } finally {
      setSyncing(false);
    }
  };

  const exportModuleCSV = (moduleName: string) => {
    const stamp = todayISO();
    if (moduleName === 'repairs') {
      downloadCSV(
        `electrofix_repairs_${stamp}.csv`,
        ['Ticket', 'Date', 'Customer', 'Phone', 'Device', 'IMEI', 'Issue', 'Status', 'Labor', 'Deposit'],
        data.repairs.map((r) => [
          r.ticketNo,
          r.createdAt.slice(0, 10),
          r.customerName,
          r.customerPhone,
          r.deviceModel,
          r.imeiSerial,
          r.issue,
          r.status,
          r.laborCharge,
          r.deposit,
        ])
      );
      onLogBackup('CSV Export', `Repairs CSV exported (${data.repairs.length} rows)`, 'Success');
    } else if (moduleName === 'inventory') {
      const categoryObjMap = buildCategoryMap(data.categories);
      downloadCSV(
        `electrofix_inventory_${stamp}.csv`,
        ownerUnlocked
          ? ['SKU', 'Name', 'Category', 'Subcategory', 'Type', 'Stock', 'CP', 'SP', 'Supplier', 'Arrived']
          : ['SKU', 'Name', 'Category', 'Subcategory', 'Type', 'Stock', 'SP', 'Arrived'],
        data.products.map((p) => {
          const { rootName: catName, subPath: subName } = getProductCategoryDisplay(p, categoryObjMap);
          return ownerUnlocked
            ? [p.sku, p.name, catName, subName, p.type, p.stock, p.costPrice, p.sellPrice, p.supplier, p.arrivalDate]
            : [p.sku, p.name, catName, subName, p.type, p.stock, p.sellPrice, p.arrivalDate];
        })
      );
      onLogBackup('CSV Export', `Inventory CSV exported (${data.products.length} rows)`, 'Success');
    } else if (moduleName === 'sales') {
      downloadCSV(
        `electrofix_sales_${stamp}.csv`,
        ['Invoice', 'Date', 'Customer', 'Description', 'Method', 'Total', 'Paid', 'Due', 'Voided'],
        data.sales.map((s) => [
          s.invoiceNo,
          s.date,
          s.customerName,
          s.description || '',
          s.paymentMethod,
          s.total,
          s.paidAmount,
          s.dueAmount,
          s.voided ? 'Yes' : 'No',
        ])
      );
      onLogBackup('CSV Export', `Sales CSV exported (${data.sales.length} rows)`, 'Success');
    } else if (moduleName === 'cashbook') {
      const cashRows = ownerUnlocked ? data.cashbook : data.cashbook.filter((c) => c.type === 'Income');
      downloadCSV(
        `electrofix_cashbook_${stamp}.csv`,
        ['Date', 'Type', 'Category', 'Description', 'Method', 'Amount'],
        cashRows.map((c) => [c.date, c.type, c.category, c.description, c.method, c.amount])
      );
      onLogBackup('CSV Export', `Cashbook CSV exported (${cashRows.length} rows)`, 'Success');
    } else if (moduleName === 'staff') {
      downloadCSV(
        `electrofix_staff_${stamp}.csv`,
        ownerUnlocked ? ['Name', 'Phone', 'Base Salary', 'Advances', 'Paid'] : ['Name', 'Phone'],
        data.staff.map((s) =>
          ownerUnlocked ? [s.name, s.phone, s.baseSalary, s.advances, s.paidAmount] : [s.name, s.phone]
        )
      );
      onLogBackup('CSV Export', `Staff CSV exported (${data.staff.length} rows)`, 'Success');
    }
    onToast(`Downloaded ${moduleName} CSV.`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Accounts & Backup</h1>
        <p className="text-sm text-slate-500 mt-1">
          Google Sheets cloud sync, ready-to-import CSV exports, and local JSON snapshots
        </p>
      </div>

      {/* Live Google Sheets & Google Drive Integration */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Google Sheets Live Sync
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 max-w-2xl">
                Connect your Google Account to browse spreadsheets in Google Drive, create a new shop workbook, sync live records, and inspect sheet tabs directly.
                {data.settings.lastSyncedAt && (
                  <span className="ml-1.5 text-emerald-700 font-medium">
                    Last sync: {formatDateTime(data.settings.lastSyncedAt)}
                  </span>
                )}
              </p>
            </div>
          </div>

          {googleToken && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
                {googleUser?.email || googleUser?.displayName || 'Google Connected'}
              </div>
              <button
                type="button"
                onClick={handleGoogleSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Disconnect Google
              </button>
            </div>
          )}
        </div>

        {authNotice && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-3">
            <span>{authNotice}</span>
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="px-2.5 py-1 text-xs font-semibold text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100 shrink-0"
            >
              Reconnect
            </button>
          </div>
        )}

        {!googleToken ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-1.5 max-w-xl">
              <div className="text-sm font-semibold text-slate-900">
                Connect your Google Account to use Google Sheets
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Signing in grants permission to list your Google Drive spreadsheets, create a shop backup workbook, sync shop tabs, and preview sheet contents. Access tokens remain strictly in browser memory for your current session.
              </p>
            </div>
            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleSignIn}
              className="inline-flex items-center justify-center gap-3 px-4 h-10 bg-white hover:bg-slate-50 active:bg-slate-100 text-[#1f1f1f] border border-[#747775] rounded-full text-sm font-medium shadow-xs disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="w-5 h-5 block shrink-0"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
                <path fill="none" d="M0 0h48v48H0z" />
              </svg>
              <span>{signingIn ? 'Connecting...' : 'Sign in with Google'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-5 pt-1">
            {/* Existing Sheet Picker + Create New Sheet */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 space-y-2">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="drive-sheet-select"
                    className="text-xs font-medium text-slate-700"
                  >
                    Target Google Spreadsheet
                  </label>
                  <button
                    type="button"
                    disabled={filesLoading}
                    onClick={() => googleToken && loadDriveSpreadsheets(googleToken, selectedSheetId)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${filesLoading ? 'animate-spin' : ''}`} />
                    Refresh list
                  </button>
                </div>

                {filesLoading && spreadsheets.length === 0 ? (
                  <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
                ) : spreadsheets.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-2">
                    <FolderOpen className="w-4 h-4 text-slate-400 shrink-0" />
                    No spreadsheets found in your Drive yet. Create one on the right.
                  </div>
                ) : (
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <select
                      id="drive-sheet-select"
                      value={selectedSheetId}
                      onChange={(e) => handleSelectSpreadsheet(e.target.value)}
                      className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Select a spreadsheet...</option>
                      {spreadsheets.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!selectedSheetId || syncing}
                      onClick={() => setConfirmSyncOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                    >
                      <CloudUpload className="w-4 h-4" />
                      {syncing ? 'Syncing...' : 'Sync Data to Sheet'}
                    </button>
                    {sheetMeta?.spreadsheetUrl && (
                      <a
                        href={sheetMeta.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                      >
                        Open
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                )}
              </div>

              <form onSubmit={handleCreateSpreadsheet} className="lg:col-span-5 space-y-2">
                <label
                  htmlFor="new-google-sheet-title"
                  className="block text-xs font-medium text-slate-700"
                >
                  Or Create New Spreadsheet
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="new-google-sheet-title"
                    type="text"
                    value={newSheetTitle}
                    onChange={(e) => setNewSheetTitle(e.target.value)}
                    placeholder="ElectroFix Pro Backup"
                    className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={creatingSheet}
                    className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {creatingSheet ? 'Creating...' : 'Create'}
                  </button>
                </div>
              </form>
            </div>

            {/* Live Spreadsheet Tab Preview */}
            {sheetMeta && (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {sheetMeta.title}
                    </span>
                    <span className="text-xs text-slate-400">·</span>
                    <span className="text-xs text-slate-500">Live Sheet Preview</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {sheetMeta.sheetTitles.map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => handleSelectTab(tab)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                          selectedTab === tab
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                </div>

                {previewLoading ? (
                  <div className="p-6 space-y-2">
                    <div className="h-4 bg-slate-100 rounded animate-pulse w-2/3" />
                    <div className="h-4 bg-slate-100 rounded animate-pulse w-full" />
                    <div className="h-4 bg-slate-100 rounded animate-pulse w-5/6" />
                  </div>
                ) : !preview || preview.rows.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Tab "{selectedTab}" is currently empty. Click "Sync Data to Sheet" above to populate it.
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-72">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-slate-600">
                          {preview.rows[0].map((col, idx) => (
                            <th key={idx} className="px-3.5 py-2 font-semibold whitespace-nowrap">
                              {col || `Col ${idx + 1}`}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {preview.rows.slice(1).map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-slate-50/70">
                            {preview.rows[0].map((_, cIdx) => (
                              <td
                                key={cIdx}
                                className="px-3.5 py-2 text-slate-700 whitespace-nowrap max-w-[220px] truncate"
                              >
                                {row[cIdx] ?? ''}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Ready-to-import CSV downloads */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
          <span className="text-xs font-medium text-slate-500 mr-1">Ready-to-import CSVs:</span>
          {(ownerUnlocked
            ? (['repairs', 'inventory', 'sales', 'cashbook', 'staff'] as const)
            : (['repairs', 'inventory', 'sales', 'cashbook'] as const)
          ).map((mod) => (
            <button
              key={mod}
              type="button"
              onClick={() => exportModuleCSV(mod)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md capitalize"
            >
              <Download className="w-3 h-3 text-slate-400" />
              {mod}
            </button>
          ))}
        </div>
      </div>

      {/* Local JSON Backup & Backup History Log (Admin / Owner Only) */}
      {ownerUnlocked && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Local JSON Backup</h2>
              <p className="text-xs text-slate-500 mt-1">
                Data persists in browser localStorage. Back up regularly before clearing browser data.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onExportJSON}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Backup JSON
              </button>
              <button
                type="button"
                onClick={onTriggerRestoreJSON}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                <Upload className="w-3.5 h-3.5" />
                Restore JSON
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Backup History Log (Admin Only)
              </h2>
            </div>
            {data.backupLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No backups recorded yet.</div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {[...data.backupLogs]
                  .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
                  .map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs">
                      <div>
                        <span className="font-medium text-slate-900">{b.type}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="text-slate-600">{b.detail}</span>
                      </div>
                      <div className="text-right shrink-0 whitespace-nowrap">
                        <span
                          className={`font-medium mr-2 ${
                            b.status === 'Success' ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {b.status}
                        </span>
                        <span className="font-mono text-slate-400">{formatDateTime(b.timestamp)}</span>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Modal Before Overwriting Google Sheets */}
      {confirmSyncOpen && sheetMeta && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h2 className="text-base font-semibold text-slate-900">
                  Update Google Spreadsheet?
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setConfirmSyncOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3 text-xs text-slate-600 leading-relaxed">
              <p>
                This will overwrite the contents of the following{' '}
                <strong className="text-slate-900">{syncTabNames.length} tabs</strong> in{' '}
                <strong className="text-slate-900">"{sheetMeta.title}"</strong> with your current
                ElectroFix Pro data:
              </p>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono text-[11px] text-slate-800">
                {syncTabNames.join(' · ')}
              </div>
              <p className="text-slate-500">
                Existing rows in those tabs will be cleared and replaced. Other tabs in the workbook will not be modified.
              </p>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmSyncOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSync}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                Confirm &amp; Sync Sheet
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
