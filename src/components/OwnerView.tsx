import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CloudUpload,
  Download,
  FolderCog,
  ImagePlus,
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import {
  AppData,
  PaymentMethod,
  Product,
  RestockLog,
  ShopSettings,
  Supplier,
  SupplierPaymentMethod,
  ViewId,
} from '../types';
import {
  daysAgoISO,
  downloadCSV,
  formatDateTime,
  formatNPR,
  formatShortDate,
  getRestockDue,
  getRestockPaid,
  todayISO,
} from '../utils/storage';
import { DeleteRestockModal, RestockBatchItemInput, RestockLogModal } from './RestockLogModal';
import {
  DeleteSupplierModal,
  PaySupplierDueModal,
  SupplierModal,
} from './SupplierModal';

interface OwnerViewProps {
  data: AppData;
  onNavigate: (view: ViewId | string) => void;
  onAddRestockLog: (
    itemsOrLog: RestockBatchItemInput[] | RestockLog,
    batchOrMethod:
      | SupplierPaymentMethod
      | {
          supplier: string;
          arrivalDate: string;
          notes: string;
          logExpense: boolean;
          paymentMethod: SupplierPaymentMethod;
          paidNow: number;
          paidNowMethod: PaymentMethod;
        },
    addToInventory?: boolean
  ) => void;
  onEditRestockLog: (
    log: RestockLog,
    paymentMethod: SupplierPaymentMethod,
    addToInventory?: boolean
  ) => void;
  onDeleteRestockLog: (logId: string) => void;
  onPaySupplierDue: (
    logId: string,
    amount: number,
    method: PaymentMethod,
    date: string
  ) => void;
  onSaveSupplier: (supplier: Supplier, isNew: boolean, oldName?: string) => void;
  onDeleteSupplier: (supplierId: string) => void;
  onUpdateSettings: (patch: Partial<ShopSettings>, auditNote?: string) => void;
  onChangeOwnerPin: (
    currentPin: string,
    newPin: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onSaveRoleCredentials: (
    roleId: string,
    username: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onOpenCategories?: () => void;
  onOpenCustomMenus?: () => void;
  onRecordExport?: (detail: string) => void;
  onToast: (message: string, kind?: 'success' | 'error') => void;
}

type OwnerTab = 'overview' | 'suppliers' | 'security';

function resizeImageToDataUrl(
  file: File,
  maxWidth: number,
  maxHeight: number,
  squareCrop = false
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        if (squareCrop) {
          const size = Math.min(img.width, img.height);
          const sx = (img.width - size) / 2;
          const sy = (img.height - size) / 2;
          const target = Math.min(maxWidth, size);
          canvas.width = target;
          canvas.height = target;
          ctx.drawImage(img, sx, sy, size, size, 0, 0, target, target);
        } else {
          let w = img.width;
          let h = img.height;
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }
          if (h > maxHeight) {
            w = Math.round((w * maxHeight) / h);
            h = maxHeight;
          }
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(img, 0, 0, w, h);
        }
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const OwnerView: React.FC<OwnerViewProps> = ({
  data,
  onNavigate,
  onAddRestockLog,
  onEditRestockLog,
  onDeleteRestockLog,
  onPaySupplierDue,
  onSaveSupplier,
  onDeleteSupplier,
  onUpdateSettings,
  onChangeOwnerPin,
  onSaveRoleCredentials,
  onOpenCategories,
  onOpenCustomMenus,
  onRecordExport,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<OwnerTab>('overview');
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [profitExportMonth, setProfitExportMonth] = useState<string>('ALL');

  // Suppliers & restock state
  const [supplierFilter, setSupplierFilter] = useState<string>('All');
  const [restockModalOpen, setRestockModalOpen] = useState(false);
  const [restockDefaultProduct, setRestockDefaultProduct] = useState<Product | null>(null);
  const [editingRestockLog, setEditingRestockLog] = useState<RestockLog | null>(null);
  const [deletingRestockLog, setDeletingRestockLog] = useState<RestockLog | null>(null);
  const [payingDueLog, setPayingDueLog] = useState<RestockLog | null>(null);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [deletingSupplier, setDeletingSupplier] = useState<Supplier | null>(null);

  // Shop Profile editing & photo uploads
  const [shopName, setShopName] = useState(data.settings.shopName);
  const [address, setAddress] = useState(data.settings.address);
  const [phone, setPhone] = useState(data.settings.phone);
  const profileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setShopName(data.settings.shopName);
    setAddress(data.settings.address);
    setPhone(data.settings.phone);
  }, [data.settings.shopName, data.settings.address, data.settings.phone]);

  // PIN change
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinError, setPinError] = useState('');

  // Role login credential editor (all roles)
  const [editingRoleCredId, setEditingRoleCredId] = useState<string | null>(null);
  const [roleUsernameInput, setRoleUsernameInput] = useState('');
  const [rolePasswordInput, setRolePasswordInput] = useState('');
  const [roleCredError, setRoleCredError] = useState('');
  const [savingRoleCred, setSavingRoleCred] = useState(false);

  const financials = useMemo(() => {
    const totalIncome = data.cashbook
      .filter((c) => c.type === 'Income')
      .reduce((s, c) => s + c.amount, 0);
    const totalExpense = data.cashbook
      .filter((c) => c.type === 'Expense')
      .reduce((s, c) => s + c.amount, 0);
    const netProfit = totalIncome - totalExpense;
    const stockCostValue = data.products.reduce(
      (s, p) => s + p.stock * p.costPrice,
      0
    );
    const supplierDue = data.restockLogs.reduce(
      (s, l) => s + getRestockDue(l),
      0
    );
    return {
      totalIncome,
      totalExpense,
      netProfit,
      stockCostValue,
      supplierDue,
    };
  }, [data.cashbook, data.products, data.restockLogs]);

  const monthlyProfitRows = useMemo(() => {
    const map = new Map<
      string,
      {
        month: string;
        monthLabel: string;
        posSalesIncome: number;
        dueCollectionIncome: number;
        otherIncome: number;
        totalIncome: number;
        restockExpense: number;
        salaryExpense: number;
        otherExpense: number;
        totalExpense: number;
        txCount: number;
      }
    >();
    for (const c of data.cashbook) {
      const month = (c.date || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(month)) continue;
      let row = map.get(month);
      if (!row) {
        const d = new Date(`${month}-01T00:00:00`);
        const monthLabel = Number.isNaN(d.getTime())
          ? month
          : d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        row = {
          month,
          monthLabel,
          posSalesIncome: 0,
          dueCollectionIncome: 0,
          otherIncome: 0,
          totalIncome: 0,
          restockExpense: 0,
          salaryExpense: 0,
          otherExpense: 0,
          totalExpense: 0,
          txCount: 0,
        };
        map.set(month, row);
      }
      row.txCount += 1;
      if (c.type === 'Income') {
        row.totalIncome += c.amount;
        if (c.refType === 'sale' || c.category === 'POS Sale') {
          row.posSalesIncome += c.amount;
        } else if (c.refType === 'due_collection' || c.category === 'Due Collection') {
          row.dueCollectionIncome += c.amount;
        } else {
          row.otherIncome += c.amount;
        }
      } else {
        row.totalExpense += c.amount;
        if (
          c.refType === 'restock' ||
          c.refType === 'supplier_payment' ||
          c.category === 'Stock Restock' ||
          c.category === 'Supplier Payment'
        ) {
          row.restockExpense += c.amount;
        } else if (
          c.refType === 'salary_advance' ||
          c.refType === 'salary_payment' ||
          c.category === 'Staff Advance' ||
          c.category === 'Salary Payment'
        ) {
          row.salaryExpense += c.amount;
        } else {
          row.otherExpense += c.amount;
        }
      }
    }
    return Array.from(map.values())
      .map((r) => {
        const netProfit = r.totalIncome - r.totalExpense;
        const marginPct = r.totalIncome > 0 ? (netProfit / r.totalIncome) * 100 : 0;
        return { ...r, netProfit, marginPct };
      })
      .sort((a, b) => b.month.localeCompare(a.month));
  }, [data.cashbook]);

  const handleExportMonthlyProfitCSV = () => {
    const selected =
      profitExportMonth === 'ALL'
        ? monthlyProfitRows
        : monthlyProfitRows.filter((r) => r.month === profitExportMonth);
    if (selected.length === 0) {
      onToast('No monthly Cashbook records to export.', 'error');
      return;
    }
    const headers = [
      'Month',
      'Month Label',
      'POS Sales Income (NPR)',
      'Due Collection Income (NPR)',
      'Other Income (NPR)',
      'Total Income (NPR)',
      'Restock & Supplier Expense (NPR)',
      'Staff Salary & Advance Expense (NPR)',
      'Other Expense (NPR)',
      'Total Expense (NPR)',
      'Net Profit (NPR)',
      'Profit Margin (%)',
      'Transactions',
    ];
    const rows: (string | number)[][] = selected.map((r) => [
      r.month,
      r.monthLabel,
      r.posSalesIncome,
      r.dueCollectionIncome,
      r.otherIncome,
      r.totalIncome,
      r.restockExpense,
      r.salaryExpense,
      r.otherExpense,
      r.totalExpense,
      r.netProfit,
      r.marginPct.toFixed(1),
      r.txCount,
    ]);
    if (selected.length > 1) {
      const totals = selected.reduce(
        (acc, r) => ({
          posSalesIncome: acc.posSalesIncome + r.posSalesIncome,
          dueCollectionIncome: acc.dueCollectionIncome + r.dueCollectionIncome,
          otherIncome: acc.otherIncome + r.otherIncome,
          totalIncome: acc.totalIncome + r.totalIncome,
          restockExpense: acc.restockExpense + r.restockExpense,
          salaryExpense: acc.salaryExpense + r.salaryExpense,
          otherExpense: acc.otherExpense + r.otherExpense,
          totalExpense: acc.totalExpense + r.totalExpense,
          netProfit: acc.netProfit + r.netProfit,
          txCount: acc.txCount + r.txCount,
        }),
        {
          posSalesIncome: 0,
          dueCollectionIncome: 0,
          otherIncome: 0,
          totalIncome: 0,
          restockExpense: 0,
          salaryExpense: 0,
          otherExpense: 0,
          totalExpense: 0,
          netProfit: 0,
          txCount: 0,
        }
      );
      const totalMargin =
        totals.totalIncome > 0
          ? ((totals.netProfit / totals.totalIncome) * 100).toFixed(1)
          : '0.0';
      rows.push([
        'TOTAL',
        `All Selected (${selected.length} mos)`,
        totals.posSalesIncome,
        totals.dueCollectionIncome,
        totals.otherIncome,
        totals.totalIncome,
        totals.restockExpense,
        totals.salaryExpense,
        totals.otherExpense,
        totals.totalExpense,
        totals.netProfit,
        totalMargin,
        totals.txCount,
      ]);
    }
    const suffix = profitExportMonth === 'ALL' ? 'all' : profitExportMonth;
    downloadCSV(
      `electrofix_monthly_net_profit_${suffix}_${todayISO()}.csv`,
      headers,
      rows
    );
    const detail = `Monthly Net Profit CSV exported (${profitExportMonth === 'ALL' ? `${selected.length} months` : profitExportMonth})`;
    onRecordExport?.(detail);
    onToast('Monthly net profit CSV downloaded.');
  };

  const chartDays = useMemo(() => {
    const arr = [];
    for (let i = 6; i >= 0; i--) {
      const iso = daysAgoISO(i);
      const d = new Date(`${iso}T00:00:00`);
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      const shortDate = d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
      const income = data.cashbook
        .filter((c) => c.date === iso && c.type === 'Income')
        .reduce((s, c) => s + c.amount, 0);
      const expense = data.cashbook
        .filter((c) => c.date === iso && c.type === 'Expense')
        .reduce((s, c) => s + c.amount, 0);
      arr.push({ iso, label, shortDate, income, expense });
    }
    return arr;
  }, [data.cashbook]);

  const maxVal = Math.max(
    1000,
    ...chartDays.map((d) => Math.max(d.income, d.expense))
  );
  const yMax = Math.ceil(maxVal / 5000) * 5000 || 5000;
  const activeHover =
    chartDays.find((d) => d.iso === hoveredDay) ?? chartDays[chartDays.length - 1];

  const supplierSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        record?: Supplier;
        logCount: number;
        units: number;
        spend: number;
        due: number;
        lastDate: string;
      }
    >();
    for (const sup of data.suppliers || []) {
      const name = sup.name.trim();
      if (name) {
        map.set(name, {
          name,
          record: sup,
          logCount: 0,
          units: 0,
          spend: 0,
          due: 0,
          lastDate: '',
        });
      }
    }
    for (const p of data.products) {
      const name = p.supplier.trim();
      if (name && !map.has(name)) {
        map.set(name, {
          name,
          logCount: 0,
          units: 0,
          spend: 0,
          due: 0,
          lastDate: '',
        });
      }
    }
    for (const log of data.restockLogs) {
      const name = log.supplier.trim() || 'Supplier';
      const cur = map.get(name) ?? {
        name,
        logCount: 0,
        units: 0,
        spend: 0,
        due: 0,
        lastDate: '',
      };
      cur.logCount += 1;
      cur.units += log.quantityAdded;
      cur.spend += log.totalCost;
      cur.due += getRestockDue(log);
      if (!cur.lastDate || log.arrivalDate > cur.lastDate)
        cur.lastDate = log.arrivalDate;
      map.set(name, cur);
    }
    return Array.from(map.values()).sort(
      (a, b) => b.due - a.due || b.spend - a.spend || a.name.localeCompare(b.name)
    );
  }, [data.suppliers, data.products, data.restockLogs]);

  const filteredRestockLogs = useMemo(
    () =>
      [...data.restockLogs]
        .filter((l) =>
          supplierFilter === 'All'
            ? true
            : (l.supplier.trim() || 'Supplier') === supplierFilter
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.restockLogs, supplierFilter]
  );

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopName.trim()) return;
    onUpdateSettings(
      {
        shopName: shopName.trim(),
        phone: phone.trim(),
        address: address.trim(),
      },
      `Shop profile updated (${shopName.trim()})`
    );
    onToast('Shop profile updated.');
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    if (newPin.trim().length < 4) {
      setPinError('New PIN must be at least 4 characters.');
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setPinError('New PIN confirmation does not match.');
      return;
    }
    const result = await onChangeOwnerPin(currentPin, newPin.trim());
    if (!result.ok) {
      setPinError(result.error || 'Could not update Owner PIN.');
      return;
    }
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setPinError('');
    onToast('Owner login password (PIN) updated.');
  };

  const handleUploadPhoto = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'profile' | 'cover'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast('Please select a valid image file.', 'error');
      return;
    }
    try {
      const dataUrl =
        kind === 'profile'
          ? await resizeImageToDataUrl(file, 360, 360, true)
          : await resizeImageToDataUrl(file, 1280, 460, false);
      onUpdateSettings(
        kind === 'profile' ? { profilePhoto: dataUrl } : { coverPhoto: dataUrl },
        kind === 'profile' ? 'Profile photo updated' : 'Cover photo updated'
      );
      onToast(
        kind === 'profile' ? 'Profile photo updated.' : 'Cover photo updated.'
      );
    } catch {
      onToast('Could not process the selected image.', 'error');
    }
  };

  const handleRemovePhoto = (kind: 'profile' | 'cover') => {
    onUpdateSettings(
      kind === 'profile' ? { profilePhoto: undefined } : { coverPhoto: undefined },
      kind === 'profile' ? 'Profile photo removed' : 'Cover photo removed'
    );
    onToast(kind === 'profile' ? 'Profile photo removed.' : 'Cover photo removed.');
  };

  const shopInitials = (data.settings.shopName || 'Owner')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="space-y-6">
      {/* Hidden File Inputs for Profile & Cover Photos */}
      <input
        ref={profileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleUploadPhoto(e, 'profile')}
      />
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleUploadPhoto(e, 'cover')}
      />

      {/* Owner Cover & Profile Photo Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="relative h-36 sm:h-48 bg-gradient-to-r from-slate-800 via-slate-700 to-blue-900">
          {data.settings.coverPhoto && (
            <img
              src={data.settings.coverPhoto}
              alt="Shop cover"
              className="w-full h-full object-cover"
            />
          )}
          <div className="absolute top-3 right-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white/90 hover:bg-white rounded-lg shadow-sm backdrop-blur-xs transition-colors"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              {data.settings.coverPhoto ? 'Change Cover' : 'Add Cover'}
            </button>
            {data.settings.coverPhoto && (
              <button
                type="button"
                onClick={() => handleRemovePhoto('cover')}
                title="Remove Cover Photo"
                aria-label="Remove cover photo"
                className="p-1.5 text-red-700 bg-white/90 hover:bg-white rounded-lg shadow-sm backdrop-blur-xs transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="px-5 sm:px-6 pb-5 pt-0 flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-end gap-4 min-w-0">
            <div className="relative -mt-12 sm:-mt-14 shrink-0">
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl border-4 border-white bg-slate-900 shadow-md overflow-hidden flex items-center justify-center">
                {data.settings.profilePhoto ? (
                  <img
                    src={data.settings.profilePhoto}
                    alt="Owner profile"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-2xl font-bold text-white tracking-tight">
                    {shopInitials || 'OW'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => profileInputRef.current?.click()}
                title="Change Profile Photo"
                aria-label="Change profile photo"
                className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-white border border-slate-200 shadow-sm flex items-center justify-center text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>

            <div className="pt-3 min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
                {data.settings.shopName || 'Owner'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">
                {[data.settings.address, data.settings.phone]
                  .filter(Boolean)
                  .join(' · ') || 'Owner Hub · Financials, suppliers, profile & security'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            {onOpenCategories && (
              <button
                type="button"
                onClick={onOpenCategories}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <FolderCog className="w-3.5 h-3.5" />
                Categories
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5" />
              Staff &amp; Salary
            </button>
            <button
              type="button"
              onClick={() => onNavigate('backup')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              Accounts &amp; Backup
            </button>
          </div>
        </div>
      </div>

      {/* Owner Sub-Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit max-w-full overflow-x-auto">
        {([
          ['overview', 'Overview'],
          [
            'suppliers',
            `Suppliers & Arrivals${financials.supplierDue > 0 ? ` (Due)` : ''}`,
          ],
          ['security', 'Profile & Security'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeTab === key
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Owner KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">
                Net Profit (All Cashbook)
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {formatNPR(financials.netProfit)}
              </div>
              <div className="mt-1.5 text-xs text-slate-500">
                In {formatNPR(financials.totalIncome)} · Out{' '}
                {formatNPR(financials.totalExpense)}
              </div>
            </div>

            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">
                Total Cash Inflow
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
                {formatNPR(financials.totalIncome)}
              </div>
              <div className="mt-1.5 text-xs text-slate-500">
                Sales &amp; Udhar due collections
              </div>
            </div>

            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">
                Stock Cost Value (CP)
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {formatNPR(financials.stockCostValue)}
              </div>
              <div className="mt-1.5 text-xs text-slate-500">
                Across {data.products.length} inventory items
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('suppliers')}
              className="p-5 text-left hover:bg-slate-50 transition-colors"
            >
              <div className="text-xs font-medium text-slate-500">
                Supplier Due Payable
              </div>
              <div
                className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
                  financials.supplierDue > 0 ? 'text-red-600' : 'text-slate-900'
                }`}
              >
                {formatNPR(financials.supplierDue)}
              </div>
              <div className="mt-1.5 text-xs text-blue-700 font-medium inline-flex items-center gap-1">
                Manage suppliers &amp; dues
                <ArrowRight className="w-3 h-3" />
              </div>
            </button>
          </div>

          {/* 7-Day Income vs Expense Chart */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  7-Day Income vs. Expense
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Daily cashbook inflows and outflows in NPR
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-5 text-xs">
                <div className="flex items-center gap-2 text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                  <span>Income</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {formatNPR(activeHover.income)}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-slate-700">
                  <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" />
                  <span>Expense</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">
                    {formatNPR(activeHover.expense)}
                  </span>
                </div>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600 font-medium">
                  {activeHover.shortDate}
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox="0 0 700 220"
                className="w-full min-w-[540px] h-auto"
                role="img"
                aria-label="7-Day Income vs Expense Chart"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                  const y = 180 - t * 155;
                  const val = Math.round(yMax * t);
                  return (
                    <g key={t}>
                      <line
                        x1={66}
                        y1={y}
                        x2={686}
                        y2={y}
                        stroke="#e2e8f0"
                        strokeDasharray={t === 0 ? undefined : '3 3'}
                        strokeWidth={1}
                      />
                      <text
                        x={58}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-400 text-[10px]"
                        style={{ fontFamily: 'var(--font-mono)' }}
                      >
                        {val === 0
                          ? '0'
                          : `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k`}
                      </text>
                    </g>
                  );
                })}

                {chartDays.map((day, idx) => {
                  const slotWidth = 610 / 7;
                  const cx = 74 + idx * slotWidth + slotWidth / 2;
                  const barW = 20;
                  const incH = Math.max(
                    day.income > 0 ? 3 : 0,
                    (day.income / yMax) * 155
                  );
                  const expH = Math.max(
                    day.expense > 0 ? 3 : 0,
                    (day.expense / yMax) * 155
                  );
                  const isSelected = activeHover.iso === day.iso;

                  return (
                    <g
                      key={day.iso}
                      onMouseEnter={() => setHoveredDay(day.iso)}
                      onClick={() => setHoveredDay(day.iso)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={cx - slotWidth / 2 + 4}
                        y={16}
                        width={slotWidth - 8}
                        height={190}
                        rx={6}
                        fill={isSelected ? '#f1f5f9' : 'transparent'}
                      />
                      <rect
                        x={cx - barW - 2}
                        y={180 - incH}
                        width={barW}
                        height={incH}
                        rx={3}
                        fill={isSelected ? '#1d4ed8' : '#2563eb'}
                        opacity={isSelected ? 1 : 0.88}
                      />
                      <rect
                        x={cx + 2}
                        y={180 - expH}
                        width={barW}
                        height={expH}
                        rx={3}
                        fill={isSelected ? '#64748b' : '#cbd5e1'}
                      />
                      <text
                        x={cx}
                        y={199}
                        textAnchor="middle"
                        className={`text-[11px] ${
                          isSelected
                            ? 'fill-slate-900 font-semibold'
                            : 'fill-slate-500'
                        }`}
                      >
                        {day.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Monthly Net Profit Breakdown & CSV Export */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Monthly Net Profit Breakdown
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Cashbook inflows, expense categories, net profit &amp; margin by month
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {monthlyProfitRows.length > 0 && (
                  <select
                    value={profitExportMonth}
                    onChange={(e) => setProfitExportMonth(e.target.value)}
                    aria-label="Filter month for net profit CSV export"
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
                  >
                    <option value="ALL">All Months ({monthlyProfitRows.length})</option>
                    {monthlyProfitRows.map((r) => (
                      <option key={r.month} value={r.month}>
                        {r.monthLabel} ({r.month})
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  disabled={monthlyProfitRows.length === 0}
                  onClick={handleExportMonthlyProfitCSV}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Profit CSV
                </button>
              </div>
            </div>

            {monthlyProfitRows.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No Cashbook entries recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-slate-500">
                      <th className="px-5 py-2.5 font-medium">Month</th>
                      <th className="px-4 py-2.5 font-medium text-right">Total Income</th>
                      <th className="px-4 py-2.5 font-medium text-right">Restock / Supplier</th>
                      <th className="px-4 py-2.5 font-medium text-right">Salary / Advance</th>
                      <th className="px-4 py-2.5 font-medium text-right">Other Exp.</th>
                      <th className="px-4 py-2.5 font-medium text-right">Total Expense</th>
                      <th className="px-4 py-2.5 font-medium text-right">Net Profit</th>
                      <th className="px-5 py-2.5 font-medium text-right">Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyProfitRows.map((r) => (
                      <tr key={r.month} className="hover:bg-slate-50/70">
                        <td className="px-5 py-2.5 whitespace-nowrap">
                          <span className="font-semibold text-slate-900">{r.monthLabel}</span>
                          <span className="ml-1.5 font-mono text-[11px] text-slate-400">
                            {r.month}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700 font-medium whitespace-nowrap">
                          {formatNPR(r.totalIncome)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatNPR(r.restockExpense)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatNPR(r.salaryExpense)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatNPR(r.otherExpense)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {formatNPR(r.totalExpense)}
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            r.netProfit >= 0 ? 'text-slate-900' : 'text-red-600'
                          }`}
                        >
                          {formatNPR(r.netProfit)}
                        </td>
                        <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {r.marginPct.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent Audit Trail Preview */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Recent Audit Activity
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1"
              >
                View all
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {[...data.auditLogs]
                .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
                .slice(0, 6)
                .map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-medium text-slate-900">
                        {log.action}
                      </span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="text-slate-600">{log.detail}</span>
                    </div>
                    <span className="font-mono text-slate-400 whitespace-nowrap">
                      {formatDateTime(log.timestamp)}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Suppliers & Arrivals */}
      {activeTab === 'suppliers' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-2">
              <Truck className="w-4 h-4 text-slate-500" />
              <h2 className="text-sm font-semibold text-slate-900">
                Suppliers &amp; Restock Logs
              </h2>
              <span className="text-xs text-slate-500">
                · {supplierSummaries.length} suppliers · {data.restockLogs.length} logs
                {financials.supplierDue > 0 && (
                  <span className="text-red-600 font-semibold font-mono">
                    {' '}· Due {formatNPR(financials.supplierDue)}
                  </span>
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingSupplier(null);
                  setSupplierModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Supplier
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingRestockLog(null);
                  setRestockDefaultProduct(null);
                  setRestockModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Products Arrived
              </button>
            </div>
          </div>

          {supplierSummaries.length > 0 && (
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/50">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <span className="text-xs font-medium text-slate-500">
                  Suppliers (click to filter logs)
                </span>
                {supplierFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setSupplierFilter('All')}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    Show all suppliers
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {supplierSummaries.map((sup) => {
                  const active = supplierFilter === sup.name;
                  return (
                    <div
                      key={sup.name}
                      className={`p-3 rounded-lg border transition-colors ${
                        active
                          ? 'bg-blue-50/80 border-blue-400'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSupplierFilter(active ? 'All' : sup.name)
                          }
                          className="text-left min-w-0 flex-1"
                        >
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {sup.name}
                          </div>
                          {sup.record?.phone && (
                            <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                              {sup.record.phone}
                            </div>
                          )}
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            title="Edit Supplier"
                            aria-label={`Edit supplier ${sup.name}`}
                            onClick={() => {
                              setEditingSupplier(
                                sup.record ?? {
                                  id: `tmp_${sup.name}`,
                                  name: sup.name,
                                  createdAt: new Date().toISOString(),
                                }
                              );
                              setSupplierModalOpen(true);
                            }}
                            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          {sup.record && (
                            <button
                              type="button"
                              title="Remove Supplier"
                              aria-label={`Remove supplier ${sup.name}`}
                              onClick={() => setDeletingSupplier(sup.record!)}
                              className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSupplierFilter(active ? 'All' : sup.name)
                        }
                        className="mt-1.5 block w-full text-left"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            {formatNPR(sup.spend)}
                          </span>
                          {sup.due > 0 && (
                            <span className="font-mono text-[11px] font-semibold text-red-600 tabular-nums">
                              Due {formatNPR(sup.due)}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                          {sup.logCount} {sup.logCount === 1 ? 'log' : 'logs'} · +
                          {sup.units} units
                          {sup.lastDate ? ` · ${formatShortDate(sup.lastDate)}` : ''}
                        </div>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {filteredRestockLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {supplierFilter === 'All'
                ? 'No supplier arrivals recorded yet. Click "Add Products Arrived" to add one or multiple items.'
                : `No arrival logs found for ${supplierFilter}.`}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-slate-500">
                    <th className="px-5 py-2.5 font-medium">Date Arrived</th>
                    <th className="px-4 py-2.5 font-medium">Item</th>
                    <th className="px-4 py-2.5 font-medium">Supplier</th>
                    <th className="px-4 py-2.5 font-medium">Payment</th>
                    <th className="px-4 py-2.5 font-medium text-right">Qty Added</th>
                    <th className="px-4 py-2.5 font-medium text-right">Unit Cost</th>
                    <th className="px-4 py-2.5 font-medium text-right">Total Cost</th>
                    <th className="px-5 py-2.5 font-medium text-right w-32">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRestockLogs.map((log) => {
                    const due = getRestockDue(log);
                    const paid = getRestockPaid(log);
                    return (
                      <tr
                        key={log.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="px-5 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {formatShortDate(log.arrivalDate)}
                          {log.editedAt && (
                            <span className="ml-1.5 font-sans text-[11px] text-slate-400">
                              · Edited
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900">
                            {log.productName}
                          </div>
                          {log.notes && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {log.notes}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">
                          {log.supplier}
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {due > 0 ? (
                            <div>
                              <span className="font-medium text-red-700 font-mono">
                                Due {formatNPR(due)}
                              </span>
                              {paid > 0 && (
                                <div className="text-[11px] text-slate-500 font-mono">
                                  Paid {formatNPR(paid)}
                                </div>
                              )}
                            </div>
                          ) : log.paymentMethod === 'Due' ? (
                            <span className="text-emerald-700 font-medium">
                              Settled
                              {log.settledMethod ? ` (${log.settledMethod})` : ''}
                            </span>
                          ) : (
                            <span className="text-slate-600">
                              {log.paymentMethod || 'Cash'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700 font-medium whitespace-nowrap">
                          +{log.quantityAdded}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatNPR(log.unitCost)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatNPR(log.totalCost)}
                        </td>
                        <td className="px-5 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {due > 0 && (
                              <button
                                type="button"
                                onClick={() => setPayingDueLog(log)}
                                className="px-2 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors"
                              >
                                Pay Due
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRestockLog(log);
                                setRestockDefaultProduct(null);
                                setRestockModalOpen(true);
                              }}
                              title="Edit Supplier Log"
                              className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
                              aria-label={`Edit supplier log for ${log.productName}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingRestockLog(log)}
                              title="Remove Supplier Log"
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-md transition-colors"
                              aria-label={`Remove supplier log for ${log.productName}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Profile & Security */}
      {activeTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            <form
              onSubmit={handleSaveProfile}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Shop Profile (Receipts &amp; Invoices)
              </h2>

              {/* Profile & Cover Photo Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-xl bg-slate-900 overflow-hidden flex items-center justify-center shrink-0 border border-slate-200">
                    {data.settings.profilePhoto ? (
                      <img
                        src={data.settings.profilePhoto}
                        alt="Profile preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-sm font-bold text-white">
                        {shopInitials || 'OW'}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-800">Profile Photo</div>
                    <div className="flex items-center gap-2 mt-1">
                      <button
                        type="button"
                        onClick={() => profileInputRef.current?.click()}
                        className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
                      >
                        {data.settings.profilePhoto ? 'Change' : 'Upload'}
                      </button>
                      {data.settings.profilePhoto && (
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto('profile')}
                          className="text-[11px] font-medium text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-20 h-14 rounded-lg bg-gradient-to-r from-slate-800 to-blue-900 overflow-hidden shrink-0 border border-slate-200">
                    {data.settings.coverPhoto && (
                      <img
                        src={data.settings.coverPhoto}
                        alt="Cover preview"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-800">Cover Photo</div>
                    <div className="flex items-center gap-2 mt-1">
                      <button
                        type="button"
                        onClick={() => coverInputRef.current?.click()}
                        className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md"
                      >
                        {data.settings.coverPhoto ? 'Change' : 'Upload'}
                      </button>
                      {data.settings.coverPhoto && (
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto('cover')}
                          className="text-[11px] font-medium text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Shop Name
                  </label>
                  <input
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Contact Phone
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Address
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  Save Profile
                </button>
              </div>
            </form>

            {/* Full Audit Trail */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-slate-500" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Owner Audit Trail
                </h2>
              </div>
              <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {[...data.auditLogs]
                  .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
                  .map((log) => (
                    <div key={log.id} className="px-5 py-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900">
                          {log.action}
                        </span>
                        <span className="font-mono text-slate-400 whitespace-nowrap">
                          {formatDateTime(log.timestamp)}
                        </span>
                      </div>
                      <div className="text-slate-600 mt-0.5">{log.detail}</div>
                    </div>
                  ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-blue-700" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Owner Login Password (PIN)
                  </h2>
                </div>
                <p className="text-xs text-slate-500">
                  Used with username <span className="font-mono text-slate-700">admin</span> or{' '}
                  <span className="font-mono text-slate-700">owner</span>. Stored as a salted hash.
                </p>
              </div>
              <form onSubmit={handleChangePin} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Current PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    required
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      New PIN
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Confirm PIN
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                {pinError && (
                  <p className="text-xs text-red-600 font-medium">{pinError}</p>
                )}
                <button
                  type="submit"
                  className="w-full py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                >
                  Update Owner PIN
                </button>
              </form>
            </div>

            {/* Role Login Accounts (Assign Role ID & Password) */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Role Login Accounts (Assign Role ID &amp; Password)
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Assign a unique Role ID (login username) and password for each role to log in
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('staff')}
                  className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                >
                  Manage Roles
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {data.roles.map((r) => {
                  const isOwnerRole = Boolean(r.isSystem || r.id === 'role_owner');
                  const isEditing = editingRoleCredId === r.id;
                  const configuredUser = isOwnerRole
                    ? r.username
                      ? `admin / owner / ${r.username}`
                      : 'admin / owner'
                    : r.username;

                  return (
                    <div key={r.id} className="px-5 py-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {r.name}
                            {isOwnerRole && (
                              <span className="ml-2 text-[10px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                                Owner Role
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {configuredUser ? (
                              <>
                                Role ID:{' '}
                                <span className="font-mono font-medium text-slate-800">@{configuredUser}</span>
                                {r.passwordHash ? (
                                  <span className="ml-2 text-emerald-700 font-medium">
                                    · Password set &amp; encrypted
                                  </span>
                                ) : isOwnerRole ? (
                                  <span className="ml-2 text-emerald-700 font-medium">
                                    · Uses Owner PIN / Password
                                  </span>
                                ) : (
                                  <span className="ml-2 text-amber-700 font-medium">
                                    · No password set
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-amber-700 font-medium">No Role ID / Login assigned</span>
                            )}
                          </div>
                        </div>
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRoleCredId(r.id);
                              setRoleUsernameInput(r.username || '');
                              setRolePasswordInput('');
                              setRoleCredError('');
                            }}
                            className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                          >
                            {isOwnerRole
                              ? 'Assign Extra Alias / Pass'
                              : configuredUser
                                ? 'Edit Role ID & Password'
                                : 'Assign Role ID & Pass'}
                          </button>
                        )}
                      </div>

                      {isEditing && (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            setRoleCredError('');
                            setSavingRoleCred(true);
                            try {
                              const res = await onSaveRoleCredentials(
                                r.id,
                                roleUsernameInput,
                                rolePasswordInput
                              );
                              if (!res.ok) {
                                setRoleCredError(res.error || 'Could not save role credentials.');
                              } else {
                                setEditingRoleCredId(null);
                                setRoleUsernameInput('');
                                setRolePasswordInput('');
                              }
                            } finally {
                              setSavingRoleCred(false);
                            }
                          }}
                          className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5"
                        >
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              {isOwnerRole
                                ? 'Optional Extra Owner Role ID / Username (admin & owner always work)'
                                : 'Role ID / Username *'}
                            </label>
                            <input
                              type="text"
                              value={roleUsernameInput}
                              onChange={(e) => setRoleUsernameInput(e.target.value)}
                              placeholder={isOwnerRole ? 'e.g., boss (leave blank for default)' : 'e.g., technician1, pos_user'}
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-700 mb-1">
                              {isOwnerRole
                                ? 'New Owner Password / PIN (leave blank to keep current)'
                                : r.passwordHash
                                  ? 'New Password (leave blank to keep current, or clear username to disable)'
                                  : 'Password * (min 4 characters)'}
                            </label>
                            <input
                              type="password"
                              value={rolePasswordInput}
                              onChange={(e) => setRolePasswordInput(e.target.value)}
                              placeholder="Enter password"
                              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-md bg-white"
                            />
                          </div>
                          {roleCredError && (
                            <p className="text-[11px] text-red-600 font-medium">{roleCredError}</p>
                          )}
                          <div className="flex items-center justify-end gap-2">
                            {!isOwnerRole && r.username && (
                              <button
                                type="button"
                                disabled={savingRoleCred}
                                onClick={async () => {
                                  setSavingRoleCred(true);
                                  try {
                                    const res = await onSaveRoleCredentials(r.id, '', '');
                                    if (res.ok) {
                                      setEditingRoleCredId(null);
                                    } else {
                                      setRoleCredError(res.error || 'Could not clear login.');
                                    }
                                  } finally {
                                    setSavingRoleCred(false);
                                  }
                                }}
                                className="mr-auto text-[11px] font-medium text-red-600 hover:underline"
                              >
                                Remove Login
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRoleCredId(null);
                                setRoleCredError('');
                              }}
                              className="px-2.5 py-1 text-xs text-slate-600 bg-white border border-slate-300 rounded-md"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={savingRoleCred}
                              className="px-3 py-1 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md disabled:opacity-50"
                            >
                              {savingRoleCred ? 'Saving...' : 'Save Role ID & Password'}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Custom Navigation Menus */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Custom Navigation Menus
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Custom pages, rate cards, external web links, and shortcuts displayed horizontally across the top
                  </p>
                </div>
                {onOpenCustomMenus && (
                  <button
                    type="button"
                    onClick={onOpenCustomMenus}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add / Manage Menus
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-100">
                {(data.customMenus || []).length === 0 ? (
                  <div className="px-5 py-6 text-center text-xs text-slate-500">
                    No custom menus created yet. Click "Add / Manage Menus" to add custom guidelines, terms, or external web resources.
                  </div>
                ) : (
                  (data.customMenus || []).map((m) => (
                    <div key={m.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {m.label}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span className="capitalize">
                            {m.type === 'custom_page' ? 'Custom Page' : m.type === 'external_link' ? 'Web Link' : 'Shortcut'}
                          </span>
                          <span>·</span>
                          <span>{m.visibleTo === 'owner_only' ? 'Owner Only' : 'All Staff'}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onNavigate(`custom_menu_${m.id}`)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                        >
                          View
                        </button>
                        {onOpenCustomMenus && (
                          <button
                            type="button"
                            onClick={onOpenCustomMenus}
                            className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md"
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Owner Modals */}
      <RestockLogModal
        open={restockModalOpen}
        data={data}
        editingLog={editingRestockLog}
        defaultProduct={restockDefaultProduct}
        defaultSupplier={supplierFilter !== 'All' ? supplierFilter : undefined}
        onClose={() => {
          setRestockModalOpen(false);
          setEditingRestockLog(null);
          setRestockDefaultProduct(null);
        }}
        onAdd={onAddRestockLog}
        onEdit={onEditRestockLog}
        onAddSupplier={(sup) => onSaveSupplier(sup, true)}
      />
      <DeleteRestockModal
        target={deletingRestockLog}
        onCancel={() => setDeletingRestockLog(null)}
        onConfirm={onDeleteRestockLog}
      />
      <PaySupplierDueModal
        log={payingDueLog}
        onCancel={() => setPayingDueLog(null)}
        onConfirm={onPaySupplierDue}
      />
      <SupplierModal
        open={supplierModalOpen}
        editingSupplier={editingSupplier}
        onClose={() => {
          setSupplierModalOpen(false);
          setEditingSupplier(null);
        }}
        onSave={onSaveSupplier}
      />
      <DeleteSupplierModal
        target={deletingSupplier}
        onCancel={() => setDeletingSupplier(null)}
        onConfirm={onDeleteSupplier}
      />
    </div>
  );
};
