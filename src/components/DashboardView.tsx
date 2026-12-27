import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Package,
  Plus,
  Search,
  ShieldCheck,
  ShoppingCart,
  Wrench,
} from 'lucide-react';
import { AppData, RepairTicket, SaleItem, ViewId } from '../types';
import {
  formatNPR,
  formatShortDate,
  getRestockDue,
  todayISO,
} from '../utils/storage';

interface DashboardViewProps {
  data: AppData;
  ownerUnlocked: boolean;
  cart: SaleItem[];
  onAddToCart: (productId: string) => void;
  onNavigate: (view: ViewId) => void;
  onOpenRepair: (repair: RepairTicket) => void;
}

const STATUS_STYLE: Record<string, string> = {
  Pending: 'text-amber-700',
  'In Progress': 'text-blue-700',
  'Waiting for Parts': 'text-orange-700',
  'Ready for Pickup': 'text-emerald-700',
  Delivered: 'text-slate-600',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  data,
  ownerUnlocked,
  cart,
  onAddToCart,
  onNavigate,
  onOpenRepair,
}) => {
  const [inventoryQuery, setInventoryQuery] = useState('');
  const today = todayISO();

  const metrics = useMemo(() => {
    const todaySales = data.sales
      .filter((s) => !s.voided && s.date === today)
      .reduce((sum, s) => sum + s.total, 0);

    const todayPaid = data.sales
      .filter((s) => !s.voided && s.date === today)
      .reduce((sum, s) => sum + s.paidAmount, 0);

    const pendingRepairs = data.repairs.filter(
      (r) => r.status !== 'Delivered'
    ).length;

    const readyRepairs = data.repairs.filter(
      (r) => r.status === 'Ready for Pickup'
    ).length;

    const lowStockItems = data.products.filter(
      (p) => p.stock <= p.lowStockThreshold
    );

    const totalIncome = data.cashbook
      .filter((c) => c.type === 'Income')
      .reduce((sum, c) => sum + c.amount, 0);

    const totalExpense = data.cashbook
      .filter((c) => c.type === 'Expense')
      .reduce((sum, c) => sum + c.amount, 0);

    const netProfit = totalIncome - totalExpense;

    const supplierDue = data.restockLogs.reduce(
      (sum, l) => sum + getRestockDue(l),
      0
    );

    return {
      todaySales,
      todayPaid,
      pendingRepairs,
      readyRepairs,
      lowStockItems,
      totalIncome,
      totalExpense,
      netProfit,
      supplierDue,
    };
  }, [data, today]);

  const recentRepairs = useMemo(
    () =>
      [...data.repairs]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 6),
    [data.repairs]
  );

  const staffMap = useMemo(
    () => Object.fromEntries(data.staff.map((s) => [s.id, s.name])),
    [data.staff]
  );

  const categoryMap = useMemo(
    () => Object.fromEntries(data.categories.map((c) => [c.id, c.name])),
    [data.categories]
  );

  const dashboardInventory = useMemo(() => {
    const q = inventoryQuery.trim().toLowerCase();
    return [...data.products]
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.type.toLowerCase().includes(q) ||
          (categoryMap[p.categoryId] || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.products, inventoryQuery, categoryMap]);

  const shopInitials = (data.settings.shopName || 'EF')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="space-y-6">
      {/* Shop Cover & Profile Header (visible in both Staff & Owner modes) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="relative h-32 sm:h-40 bg-gradient-to-r from-slate-800 via-slate-700 to-blue-900">
          {data.settings.coverPhoto && (
            <img
              src={data.settings.coverPhoto}
              alt="Shop cover"
              className="w-full h-full object-cover"
            />
          )}
        </div>

        <div className="px-5 sm:px-6 pb-5 pt-0 flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-end gap-4 min-w-0">
            <div className="-mt-10 sm:-mt-12 shrink-0">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-4 border-white bg-slate-900 shadow-md overflow-hidden flex items-center justify-center">
                {data.settings.profilePhoto ? (
                  <img
                    src={data.settings.profilePhoto}
                    alt="Shop profile"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                    {shopInitials || 'EF'}
                  </span>
                )}
              </div>
            </div>

            <div className="pt-2.5 min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
                {data.settings.shopName || 'Live Shop Dashboard'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                {formatShortDate(today)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {ownerUnlocked && (
              <button
                type="button"
                onClick={() => onNavigate('owner')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4" />
                Owner Menu
                {metrics.supplierDue > 0 && (
                  <span className="font-mono text-xs text-red-700 ml-0.5">
                    · Due {formatNPR(metrics.supplierDue)}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('repairs')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              New Repair Ticket
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <ShoppingCart className="w-4 h-4" />
              Open POS
            </button>
          </div>
        </div>
      </div>

      {/* Unified KPI Strip (Net Profit shown only in Owner Mode) */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          ownerUnlocked ? 'xl:grid-cols-4' : 'xl:grid-cols-3'
        } bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden`}
      >
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Today's Sales</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatNPR(metrics.todaySales)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            Collected today:{' '}
            <span className="font-mono tabular-nums text-slate-700">
              {formatNPR(metrics.todayPaid)}
            </span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Pending Repairs
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.pendingRepairs}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            Ready for pickup:{' '}
            <span className="font-mono tabular-nums text-emerald-700 font-medium">
              {metrics.readyRepairs}
            </span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Low Stock Alerts
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              metrics.lowStockItems.length > 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {metrics.lowStockItems.length}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {metrics.lowStockItems.length > 0
              ? 'Items at or below threshold'
              : 'All stock levels healthy'}
          </div>
        </div>

        {ownerUnlocked && (
          <button
            type="button"
            onClick={() => onNavigate('owner')}
            className="p-5 text-left hover:bg-slate-50 transition-colors"
          >
            <div className="text-xs font-medium text-slate-500">
              Net Profit (Owner)
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {formatNPR(metrics.netProfit)}
            </div>
            <div className="mt-1.5 text-xs text-blue-700 font-medium inline-flex items-center gap-1">
              Charts &amp; suppliers in Owner
              <ArrowRight className="w-3 h-3" />
            </div>
          </button>
        )}
      </div>

      {/* 2-Column Split: Recent Repair Tickets & Low Stock Items */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-slate-500" />
              <h2 className="text-sm font-semibold text-slate-900">
                Recent Repair Tickets
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('repairs')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {recentRepairs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No repair tickets logged yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-left text-xs text-slate-500 bg-slate-50/70">
                    <th className="px-5 py-2.5 font-medium">Ticket / Device</th>
                    <th className="px-4 py-2.5 font-medium">Customer</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-5 py-2.5 font-medium text-right">Due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentRepairs.map((r) => {
                    const partsTotal = r.partsUsed.reduce(
                      (s, p) => s + p.qty * p.unitPrice,
                      0
                    );
                    const total = partsTotal + r.laborCharge;
                    const due = Math.max(0, total - r.deposit);
                    return (
                      <tr
                        key={r.id}
                        onClick={() => onOpenRepair(r)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="px-5 py-3">
                          <div className="font-medium text-slate-900">
                            {r.deviceModel}
                          </div>
                          <div className="text-xs text-slate-500">
                            <span className="font-mono">{r.ticketNo}</span>
                            <span className="mx-1.5">·</span>
                            <span>{staffMap[r.technicianId] || 'Unassigned'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                          {r.customerName}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              STATUS_STYLE[r.status] || 'text-slate-600'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {r.posSaleId ? 'Paid' : formatNPR(due)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                Low-Stock Inventory
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              Manage stock
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {metrics.lowStockItems.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Every product and spare part is above its low-stock threshold.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.lowStockItems.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {item.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      <span className="font-mono">{item.sku}</span>
                      <span className="mx-1.5">·</span>
                      <span>{item.type}</span>
                      <span className="mx-1.5">·</span>
                      <span className="text-red-600 font-medium tabular-nums">
                        {item.stock} left (min {item.lowStockThreshold})
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Full Inventory Snapshot */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">
              Inventory Overview
            </h2>
            <span className="text-xs text-slate-500">
              · {data.products.length} items (
              {data.products.reduce((s, p) => s + p.stock, 0)} units)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={inventoryQuery}
                onChange={(e) => setInventoryQuery(e.target.value)}
                placeholder="Search inventory..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('pos')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0"
              >
                <ShoppingCart className="w-3 h-3" />
                Cart ({cart.reduce((s, i) => s + i.qty, 0)})
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              Open Inventory
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {dashboardInventory.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No inventory items match your search.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs text-slate-500 bg-slate-50/70">
                  <th className="px-5 py-2.5 font-medium">Product / SKU</th>
                  <th className="px-4 py-2.5 font-medium">Category</th>
                  <th className="px-4 py-2.5 font-medium text-right">Stock</th>
                  {ownerUnlocked && (
                    <th className="px-4 py-2.5 font-medium text-right">CP</th>
                  )}
                  <th className="px-4 py-2.5 font-medium text-right">SP</th>
                  <th className="px-5 py-2.5 font-medium text-right">Sell</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dashboardInventory.map((item) => {
                  const isLow = item.stock <= item.lowStockThreshold;
                  const outOfStock = item.stock <= 0;
                  const inCart =
                    cart.find((i) => i.kind === 'product' && i.refId === item.id)?.qty ?? 0;
                  const remaining = Math.max(0, item.stock - inCart);
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900">
                          {item.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          <span className="font-mono">{item.sku}</span>
                          <span className="mx-1.5">·</span>
                          <span>{item.type}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 text-xs whitespace-nowrap">
                        {categoryMap[item.categoryId] || 'Uncategorized'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div
                          className={`font-mono font-semibold tabular-nums ${
                            outOfStock || isLow ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {outOfStock ? '0 left' : `${item.stock} in stock`}
                        </div>
                        {inCart > 0 ? (
                          <div className="text-[11px] font-medium text-emerald-700 tabular-nums">
                            {inCart} in cart · {remaining} left
                          </div>
                        ) : isLow ? (
                          <div className="text-[11px] font-medium text-red-600">
                            {outOfStock ? 'Out of stock' : `Low (min ${item.lowStockThreshold})`}
                          </div>
                        ) : null}
                      </td>
                      {ownerUnlocked && (
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatNPR(item.costPrice)}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatNPR(item.sellPrice)}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={outOfStock || remaining <= 0}
                          onClick={() => onAddToCart(item.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-45 disabled:cursor-not-allowed rounded-md transition-colors"
                        >
                          <ShoppingCart className="w-3 h-3" />
                          {outOfStock
                            ? 'Out'
                            : remaining <= 0
                              ? `Max (${inCart})`
                              : inCart > 0
                                ? `Add (${inCart})`
                                : '+ Cart'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
