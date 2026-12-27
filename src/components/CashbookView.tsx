import React, { useMemo, useState } from 'react';
import { Download, Plus, Search, Trash2, X } from 'lucide-react';
import { AppData, CashbookEntry, PaymentMethod } from '../types';
import { downloadCSV, formatNPR, formatShortDate, genId, todayISO } from '../utils/storage';
import {
  ALL_PAYMENT_METHODS,
  PaymentSplitMap,
  SplitPaymentInput,
  createEmptySplits,
  getActiveSplits,
  sumSplits,
} from './SplitPaymentInput';

const EXPENSE_CATS = ['Rent & Shop', 'Utilities', 'Stock Restock', 'Staff Advance', 'Salary Payment', 'Tea & Snacks', 'Tools & Supplies', 'Other Expense'];
const INCOME_CATS = ['Repair & Sales', 'POS Sale', 'Due Collection', 'Accessory Bulk', 'Other Income'];

interface CashbookViewProps {
  data: AppData;
  ownerUnlocked: boolean;
  onAddEntries: (entries: CashbookEntry[]) => void;
  onDeleteEntry: (entryId: string) => void;
  onRecordExport: (detail: string) => void;
}

export const CashbookView: React.FC<CashbookViewProps> = ({
  data,
  ownerUnlocked,
  onAddEntries,
  onDeleteEntry,
  onRecordExport,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | 'Income' | 'Expense'>('All');
  const [methodFilter, setMethodFilter] = useState<'All' | PaymentMethod>('All');
  const [modalOpen, setModalOpen] = useState(false);

  const [entryType, setEntryType] = useState<'Expense' | 'Income'>('Expense');
  const [category, setCategory] = useState('Rent & Shop');
  const [selectedMethods, setSelectedMethods] = useState<PaymentMethod[]>(['Cash']);
  const [splitAmounts, setSplitAmounts] = useState<PaymentSplitMap>(() => createEmptySplits());
  const [modalError, setModalError] = useState('');
  const [date, setDate] = useState(todayISO());
  const [description, setDescription] = useState('');

  const openModal = (type: 'Expense' | 'Income') => {
    const allowedType = ownerUnlocked ? type : 'Income';
    setEntryType(allowedType);
    setCategory(allowedType === 'Expense' ? EXPENSE_CATS[0] : INCOME_CATS[0]);
    setSelectedMethods(['Cash']);
    setSplitAmounts(createEmptySplits());
    setModalError('');
    setDate(todayISO());
    setDescription('');
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const splits = getActiveSplits(selectedMethods, splitAmounts);
    const totalEntered = sumSplits(splits);
    if (totalEntered <= 0) {
      setModalError('Enter an amount greater than 0 for at least one payment method.');
      return;
    }
    const nowIso = new Date().toISOString();
    const baseDesc = description.trim() || `${entryType} — ${category}`;
    const entries: CashbookEntry[] = splits.map((sp) => ({
      id: genId('cb'),
      date: date || todayISO(),
      createdAt: nowIso,
      type: entryType,
      category,
      description: splits.length > 1 ? `${baseDesc} (${sp.method})` : baseDesc,
      amount: sp.amount,
      method: sp.method,
      refType: 'manual',
    }));
    onAddEntries(entries);
    setModalOpen(false);
  };

  const visibleByRole = useMemo(
    () => (ownerUnlocked ? data.cashbook : data.cashbook.filter((c) => c.type === 'Income')),
    [data.cashbook, ownerUnlocked]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...visibleByRole]
      .filter((c) => (!ownerUnlocked || typeFilter === 'All' ? true : c.type === typeFilter))
      .filter((c) => (methodFilter === 'All' ? true : c.method === methodFilter))
      .filter((c) => {
        if (!q) return true;
        return (
          c.description.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.method.toLowerCase().includes(q) ||
          c.date.includes(q)
        );
      })
      .sort((a, b) => {
        if (b.date !== a.date) return b.date.localeCompare(a.date);
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [visibleByRole, ownerUnlocked, search, typeFilter, methodFilter]);

  const totals = useMemo(() => {
    const income = data.cashbook.filter((c) => c.type === 'Income').reduce((s, c) => s + c.amount, 0);
    const expense = data.cashbook.filter((c) => c.type === 'Expense').reduce((s, c) => s + c.amount, 0);
    const incomeByMethod: Record<PaymentMethod, number> = {
      Cash: 0,
      eSewa: 0,
      Khalti: 0,
      'Bank/Card': 0,
    };
    for (const c of data.cashbook) {
      if (c.type === 'Income' && c.method in incomeByMethod) {
        incomeByMethod[c.method] += c.amount;
      }
    }
    return { income, expense, net: income - expense, incomeByMethod };
  }, [data.cashbook]);

  const handleExportCSV = () => {
    const headers = ['Date', 'Type', 'Category', 'Description', 'Method', 'Amount (NPR)'];
    const rows = filtered.map((c) => [c.date, c.type, c.category, c.description, c.method, c.amount]);
    downloadCSV(`electrofix_cashbook_${todayISO()}.csv`, headers, rows);
    onRecordExport(`Cashbook ledger CSV exported (${filtered.length} entries)`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Cashbook</h1>
          <p className="text-sm text-slate-500 mt-1">
            {ownerUnlocked
              ? 'Auto-synced from POS sales & Udhar due collections plus manual expenses'
              : 'Auto-synced cash inflows from POS sales & Udhar due collections'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => openModal('Income')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Income
          </button>
          {ownerUnlocked && (
            <button
              type="button"
              onClick={() => openModal('Expense')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Log Expense
            </button>
          )}
        </div>
      </div>

      {/* Totals Strip */}
      <div className={`grid grid-cols-1 ${ownerUnlocked ? 'sm:grid-cols-3' : 'sm:grid-cols-1'} bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200`}>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Total Cash Inflow</div>
          <div className="mt-1 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
            {formatNPR(totals.income)}
          </div>
        </div>
        {ownerUnlocked && (
          <>
            <div className="px-5 py-4">
              <div className="text-xs font-medium text-slate-500">Total Expenses</div>
              <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                {formatNPR(totals.expense)}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-xs font-medium text-slate-500">Net Profit (In − Out)</div>
              <div className={`mt-1 font-mono text-xl font-semibold tabular-nums ${totals.net < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                {formatNPR(totals.net)}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Income by Payment Method Breakdown */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-2.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-600">Income by Payment Method</span>
          {methodFilter !== 'All' && (
            <button
              type="button"
              onClick={() => setMethodFilter('All')}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Show all methods
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
          {ALL_PAYMENT_METHODS.map((pm) => {
            const active = methodFilter === pm;
            return (
              <button
                key={pm}
                type="button"
                onClick={() => setMethodFilter(active ? 'All' : pm)}
                className={`px-5 py-3.5 text-left transition-colors ${
                  active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-medium text-slate-500">{pm}</div>
                <div className="mt-0.5 font-mono text-base font-semibold text-slate-900 tabular-nums">
                  {formatNPR(totals.incomeByMethod[pm])}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {ownerUnlocked && (
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {(['All', 'Income', 'Expense'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    typeFilter === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as 'All' | PaymentMethod)}
            aria-label="Filter by payment method"
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
          >
            <option value="All">All Methods</option>
            {ALL_PAYMENT_METHODS.map((pm) => (
              <option key={pm} value={pm}>
                {pm}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search description, category, date..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No cashbook entries match your current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs text-slate-500">
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Description</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium">Method</th>
                  <th className="px-4 py-3 font-medium text-right">Amount</th>
                  {ownerUnlocked && <th className="px-5 py-3 font-medium text-right w-14"></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {formatShortDate(c.date)}
                    </td>
                    <td className="px-4 py-3 text-slate-900 font-medium">{c.description}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{c.category}</td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">{c.method}</td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        c.type === 'Income' ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {c.type === 'Income' ? '+' : '−'}
                      {formatNPR(c.amount)}
                    </td>
                    {ownerUnlocked && (
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteEntry(c.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md"
                          aria-label="Delete entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Ledger Entry Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Log {entryType}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {ownerUnlocked && (
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                  {(['Expense', 'Income'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setEntryType(t);
                        setCategory(t === 'Expense' ? EXPENSE_CATS[0] : INCOME_CATS[0]);
                      }}
                      className={`py-1.5 text-xs font-semibold rounded-md transition-colors ${
                        entryType === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {(entryType === 'Expense' ? EXPENSE_CATS : INCOME_CATS).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <SplitPaymentInput
                selectedMethods={selectedMethods}
                onChangeSelected={(m) => {
                  setSelectedMethods(m);
                  if (modalError) setModalError('');
                }}
                amounts={splitAmounts}
                onChangeAmounts={(a) => {
                  setSplitAmounts(a);
                  if (modalError) setModalError('');
                }}
                label="Payment Method & Amount"
              />

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g., Screen job payment, shop rent, tea..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {modalError && <p className="text-xs text-red-600 font-medium">{modalError}</p>}

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm text-slate-700 bg-slate-100 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
