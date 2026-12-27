import React, { useMemo } from 'react';
import { Banknote, X } from 'lucide-react';
import { PaymentMethod } from '../types';
import { formatNPR } from '../utils/storage';

export const ALL_PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'eSewa', 'Khalti', 'Bank/Card'];

export interface PaymentSplitMap {
  Cash: string;
  eSewa: string;
  Khalti: string;
  'Bank/Card': string;
}

export function createEmptySplits(): PaymentSplitMap {
  return { Cash: '', eSewa: '', Khalti: '', 'Bank/Card': '' };
}

export function getQuickCashOptions(target: number): number[] {
  if (target <= 0) return [];
  const candidates = new Set<number>();
  const next100 = Math.ceil((target + 1) / 100) * 100;
  if (next100 > target) candidates.add(next100);
  for (const bill of [100, 200, 500, 1000, 1500, 2000, 2500, 5000]) {
    if (bill > target) candidates.add(bill);
  }
  return Array.from(candidates)
    .sort((a, b) => a - b)
    .slice(0, 4);
}

export function getActiveSplits(
  selected: PaymentMethod[],
  amounts: PaymentSplitMap,
  targetTotal?: number
): { method: PaymentMethod; amount: number }[] {
  if (selected.length === 1 && targetTotal !== undefined) {
    const m = selected[0];
    const raw = amounts[m].trim();
    const val = raw === '' ? targetTotal : Math.max(0, Number(raw) || 0);
    const capped = targetTotal > 0 ? Math.min(targetTotal, val) : val;
    return capped > 0 ? [{ method: m, amount: capped }] : [];
  }
  return selected
    .map((m) => ({ method: m, amount: Math.max(0, Number(amounts[m]) || 0) }))
    .filter((s) => s.amount > 0);
}

export function sumSplits(splits: { method: PaymentMethod; amount: number }[]): number {
  return splits.reduce((sum, s) => sum + s.amount, 0);
}

export interface CashChangeSummary {
  splits: { method: PaymentMethod; amount: number }[];
  paidAmount: number;
  dueAmount: number;
  overpaidAmount: number;
  /** Total physical/digital amount tendered when it covers the full bill */
  cashTendered?: number;
  /** Raw sum entered across all selected methods */
  totalGiven: number;
  changeReturned: number;
  /** Remaining bill amount after all other selected methods */
  cashTarget: number;
}

export function resolvePaymentWithCashChange(
  selected: PaymentMethod[],
  amounts: PaymentSplitMap,
  targetTotal: number
): CashChangeSummary {
  const isSingle = selected.length === 1;
  const rawEntries: { method: PaymentMethod; entered: number; hasInput: boolean }[] = selected.map(
    (m) => {
      const raw = amounts[m].trim();
      const hasInput = raw !== '';
      const entered = hasInput
        ? Math.max(0, Number(raw) || 0)
        : isSingle
          ? Math.max(0, targetTotal)
          : 0;
      return { method: m, entered, hasInput };
    }
  );

  const anyInput = rawEntries.some((e) => e.hasInput);
  const totalGiven = rawEntries.reduce((sum, e) => sum + e.entered, 0);

  // Allocate non-cash methods first so any excess change comes out of Cash first when possible.
  const appliedByMethod = new Map<PaymentMethod, number>();
  let remaining = Math.max(0, targetTotal);

  for (const entry of rawEntries) {
    if (entry.method === 'Cash') continue;
    const take = Math.min(remaining, entry.entered);
    appliedByMethod.set(entry.method, take);
    remaining -= take;
  }
  for (const entry of rawEntries) {
    if (entry.method !== 'Cash') continue;
    const take = Math.min(remaining, entry.entered);
    appliedByMethod.set(entry.method, take);
    remaining -= take;
  }

  // Preserve original button selection order in final recorded splits.
  const splits: { method: PaymentMethod; amount: number }[] = [];
  for (const m of selected) {
    const amt = appliedByMethod.get(m) ?? 0;
    if (amt > 0) splits.push({ method: m, amount: amt });
  }

  const paidAmount = Math.min(Math.max(0, targetTotal), totalGiven);
  const dueAmount = Math.max(0, targetTotal - paidAmount);
  const changeReturned =
    anyInput && targetTotal > 0 && totalGiven > targetTotal ? totalGiven - targetTotal : 0;
  const cashTendered =
    anyInput && targetTotal > 0 && totalGiven >= targetTotal ? totalGiven : undefined;

  const nonCashEntered = rawEntries
    .filter((e) => e.method !== 'Cash')
    .reduce((sum, e) => sum + e.entered, 0);
  const cashTarget = Math.max(0, targetTotal - nonCashEntered);

  return {
    splits,
    paidAmount,
    dueAmount,
    overpaidAmount: 0,
    cashTendered,
    totalGiven,
    changeReturned,
    cashTarget,
  };
}

export function formatSplitSummary(
  payments: { method: string; amount: number }[],
  fallback?: string
): string {
  if (!payments || payments.length === 0) return fallback || '—';
  if (payments.length === 1) return payments[0].method;
  // Aggregate same method if paid across multiple records
  const map = new Map<string, number>();
  for (const p of payments) {
    map.set(p.method, (map.get(p.method) || 0) + p.amount);
  }
  return Array.from(map.entries())
    .map(([m, amt]) => `${m} ${formatNPR(amt)}`)
    .join(' + ');
}

interface SplitPaymentInputProps {
  selectedMethods: PaymentMethod[];
  onChangeSelected: (methods: PaymentMethod[]) => void;
  amounts: PaymentSplitMap;
  onChangeAmounts: (amounts: PaymentSplitMap) => void;
  /** Optional target bill total for single-method auto-fill & quick remainder button */
  targetTotal?: number;
  label?: string;
  /** When true, the Cash input doubles as Cash Given by Customer and calculates change to return */
  enableCashChange?: boolean;
}

export const SplitPaymentInput: React.FC<SplitPaymentInputProps> = ({
  selectedMethods,
  onChangeSelected,
  amounts,
  onChangeAmounts,
  targetTotal,
  label = 'Payment Method (select one or multiple)',
  enableCashChange = false,
}) => {
  const toggleMethod = (pm: PaymentMethod) => {
    const isOn = selectedMethods.includes(pm);
    if (isOn) {
      if (selectedMethods.length === 1) return; // keep at least one selected
      const next = selectedMethods.filter((m) => m !== pm);
      const nextAmounts = { ...amounts, [pm]: '' };
      onChangeSelected(next);
      onChangeAmounts(nextAmounts);
    } else {
      const next = [...selectedMethods, pm];
      const nextAmounts = { ...amounts };
      if (selectedMethods.length === 1 && targetTotal !== undefined && targetTotal > 0) {
        const firstMethod = selectedMethods[0];
        if (nextAmounts[firstMethod].trim() === '') {
          nextAmounts[firstMethod] = '';
        } else {
          const entered = Math.max(0, Number(nextAmounts[firstMethod]) || 0);
          const rem = Math.max(0, targetTotal - entered);
          if (rem > 0) nextAmounts[pm] = String(rem);
        }
      }
      onChangeSelected(next);
      onChangeAmounts(nextAmounts);
    }
  };

  const fillRemainder = (pm: PaymentMethod) => {
    if (targetTotal === undefined) return;
    const otherSum = selectedMethods
      .filter((m) => m !== pm)
      .reduce((s, m) => s + (Math.max(0, Number(amounts[m]) || 0)), 0);
    const rem = Math.max(0, targetTotal - otherSum);
    onChangeAmounts({ ...amounts, [pm]: rem > 0 ? String(rem) : '' });
  };

  const isSplit = selectedMethods.length > 1;
  const showCashTools = enableCashChange && targetTotal !== undefined && targetTotal > 0;

  const cashResolution = useMemo(
    () =>
      enableCashChange && targetTotal !== undefined
        ? resolvePaymentWithCashChange(selectedMethods, amounts, targetTotal)
        : null,
    [enableCashChange, selectedMethods, amounts, targetTotal]
  );

  const activeSplits = cashResolution
    ? cashResolution.splits
    : getActiveSplits(selectedMethods, amounts, targetTotal);
  const totalEntered = sumSplits(activeSplits);
  const totalGiven = cashResolution?.totalGiven ?? totalEntered;
  const changeToReturn = cashResolution?.changeReturned ?? 0;
  const remainingDue = cashResolution?.dueAmount ?? 0;
  const anyInputEntered = selectedMethods.some((m) => amounts[m].trim() !== '');

  const singleMethod = selectedMethods[0];
  const singleRaw = amounts[singleMethod].trim();
  const singleEntered = singleRaw === '' ? null : Math.max(0, Number(singleRaw) || 0);
  const singleTarget = targetTotal ?? 0;
  const singleQuickOptions = useMemo(() => getQuickCashOptions(singleTarget), [singleTarget]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
          {showCashTools && <Banknote className="w-3.5 h-3.5 text-emerald-700" />}
          {label}
        </span>
        {isSplit && (
          <span className="text-[11px] font-medium text-blue-700">
            Split ({selectedMethods.length} methods)
          </span>
        )}
      </div>

      {/* Multi-select toggle buttons */}
      <div className="grid grid-cols-4 gap-1.5">
        {ALL_PAYMENT_METHODS.map((pm) => {
          const active = selectedMethods.includes(pm);
          return (
            <button
              key={pm}
              type="button"
              onClick={() => toggleMethod(pm)}
              aria-pressed={active}
              className={`py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {pm}
            </button>
          );
        })}
      </div>

      {/* Amount inputs */}
      {isSplit ? (
        <div className="space-y-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
          {selectedMethods.map((pm) => {
            const otherSum = selectedMethods
              .filter((m) => m !== pm)
              .reduce((s, m) => s + (Math.max(0, Number(amounts[m]) || 0)), 0);
            const rem = targetTotal !== undefined ? Math.max(0, targetTotal - otherSum) : 0;
            const rowRaw = amounts[pm].trim();
            const rowEntered = rowRaw === '' ? null : Math.max(0, Number(rowRaw) || 0);
            const rowQuickBills = showCashTools && rem > 0 ? getQuickCashOptions(rem).slice(0, 3) : [];

            return (
              <div key={pm} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-20 text-xs font-semibold text-slate-800 shrink-0">
                    {pm}
                  </span>
                  <div className="relative flex-1">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-400">
                      Rs.
                    </span>
                    <input
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={amounts[pm]}
                      onChange={(e) =>
                        onChangeAmounts({ ...amounts, [pm]: e.target.value })
                      }
                      placeholder={showCashTools && rem > 0 ? String(rem) : '0'}
                      className={`w-full pl-8 pr-7 py-1.5 text-sm font-mono bg-white border rounded-md focus:outline-none focus:ring-2 ${
                        showCashTools
                          ? 'border-emerald-300 font-semibold focus:ring-emerald-600'
                          : 'border-slate-300 focus:ring-blue-600'
                      }`}
                    />
                    {amounts[pm] !== '' && (
                      <button
                        type="button"
                        onClick={() => onChangeAmounts({ ...amounts, [pm]: '' })}
                        aria-label={`Clear ${pm} amount`}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {targetTotal !== undefined && targetTotal > 0 && rem > 0 && (
                    <button
                      type="button"
                      onClick={() => fillRemainder(pm)}
                      className="px-2 py-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap shrink-0"
                      title="Fill remaining balance"
                    >
                      Fill {formatNPR(rem)}
                    </button>
                  )}
                </div>

                {showCashTools && rem > 0 && (
                  <div className="flex flex-wrap gap-1 pl-[88px]">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeAmounts({ ...amounts, [pm]: String(rem) })
                      }
                      className={`px-2 py-0.5 text-[10px] font-mono font-semibold rounded border transition-colors ${
                        rowEntered === rem
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50'
                      }`}
                    >
                      Exact ({rem})
                    </button>
                    {rowQuickBills.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() =>
                          onChangeAmounts({ ...amounts, [pm]: String(amt) })
                        }
                        className={`px-2 py-0.5 text-[10px] font-mono font-medium rounded border transition-colors ${
                          rowEntered === amt
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400 hover:text-emerald-800'
                        }`}
                      >
                        {amt.toLocaleString('en-NP')}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {showCashTools && anyInputEntered && (
            changeToReturn > 0 ? (
              <div className="flex items-center justify-between px-3 py-2 bg-emerald-700 text-white rounded-md">
                <span className="text-xs font-semibold">Return to Customer</span>
                <span className="font-mono text-base font-bold tabular-nums">
                  {formatNPR(changeToReturn)}
                </span>
              </div>
            ) : remainingDue === 0 ? (
              <div className="flex items-center justify-between px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-md text-xs font-semibold">
                <span>Exact Amount — No Change</span>
                <span className="font-mono tabular-nums">{formatNPR(0)}</span>
              </div>
            ) : (
              <div className="flex items-center justify-between px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-md text-xs">
                <span className="font-medium">Remaining Due (Udhar)</span>
                <span className="font-mono font-bold tabular-nums">
                  {formatNPR(remainingDue)}
                </span>
              </div>
            )
          )}

          <div className="pt-1.5 border-t border-slate-200 space-y-1 text-xs">
            {showCashTools && totalGiven !== totalEntered && (
              <div className="flex items-center justify-between text-slate-600">
                <span>Total Given</span>
                <span className="font-mono tabular-nums">{formatNPR(totalGiven)}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-slate-600">
                {showCashTools ? 'Applied to Bill' : 'Total Entered'}
              </span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatNPR(totalEntered)}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                Rs.
              </span>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                max={
                  !showCashTools && targetTotal !== undefined && targetTotal > 0
                    ? targetTotal
                    : undefined
                }
                value={amounts[singleMethod]}
                onChange={(e) =>
                  onChangeAmounts({ ...amounts, [singleMethod]: e.target.value })
                }
                placeholder={
                  targetTotal !== undefined
                    ? showCashTools
                      ? `Full (${targetTotal}) or amount given (e.g. 1000)`
                      : `Full (${targetTotal})`
                    : 'Enter amount'
                }
                className={`w-full pl-9 pr-8 py-2 text-sm font-mono bg-white border rounded-lg focus:outline-none focus:ring-2 ${
                  showCashTools
                    ? 'border-emerald-300 font-semibold focus:ring-emerald-600'
                    : 'border-slate-300 focus:ring-blue-600'
                }`}
              />
              {amounts[singleMethod] !== '' && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeAmounts({ ...amounts, [singleMethod]: '' })
                  }
                  aria-label="Clear amount"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {targetTotal !== undefined && targetTotal > 0 && (
              <button
                type="button"
                onClick={() =>
                  onChangeAmounts({ ...amounts, [singleMethod]: '0' })
                }
                className="px-2.5 py-2 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg whitespace-nowrap shrink-0"
                title="Mark full amount as Udhar due"
              >
                Udhar (0)
              </button>
            )}
          </div>

          {showCashTools && (
            <>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onChangeAmounts({ ...amounts, [singleMethod]: String(singleTarget) })
                  }
                  className={`px-2.5 py-1 text-[11px] font-mono font-semibold rounded border transition-colors ${
                    singleEntered === singleTarget
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50'
                  }`}
                >
                  Exact ({singleTarget})
                </button>
                {singleQuickOptions.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() =>
                      onChangeAmounts({ ...amounts, [singleMethod]: String(amt) })
                    }
                    className={`px-2.5 py-1 text-[11px] font-mono font-medium rounded border transition-colors ${
                      singleEntered === amt
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-400 hover:text-emerald-800'
                    }`}
                  >
                    Rs. {amt.toLocaleString('en-NP')}
                  </button>
                ))}
              </div>

              {singleEntered !== null && (
                changeToReturn > 0 ? (
                  <div className="flex items-center justify-between px-3.5 py-2.5 bg-emerald-700 text-white rounded-lg">
                    <span className="text-xs font-semibold">Return to Customer</span>
                    <span className="font-mono text-lg font-bold tabular-nums">
                      {formatNPR(changeToReturn)}
                    </span>
                  </div>
                ) : singleEntered === singleTarget ? (
                  <div className="flex items-center justify-between px-3 py-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-semibold">
                    <span>Exact Amount — No Change</span>
                    <span className="font-mono tabular-nums">{formatNPR(0)}</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between px-3 py-2 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg text-xs">
                    <span className="font-medium">Remaining Due (Udhar)</span>
                    <span className="font-mono font-bold tabular-nums">
                      {formatNPR(Math.max(0, singleTarget - singleEntered))}
                    </span>
                  </div>
                )
              )}
            </>
          )}
        </div>
      )}

      <p className="text-[11px] text-slate-500">
        {isSplit
          ? showCashTools
            ? 'Each method is logged separately. Extra amount across any method shows change to return.'
            : 'Each method is logged separately in Cashbook and receipts.'
          : showCashTools
            ? 'Enter the amount given (e.g. 1000) to see change to return, or tap a second method to split.'
            : 'Tap a second method above to split (e.g. eSewa 500 + Cash 200).'}
      </p>
    </div>
  );
};


