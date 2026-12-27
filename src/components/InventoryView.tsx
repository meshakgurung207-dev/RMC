import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  CornerDownRight,
  Download,
  FolderCog,
  ImagePlus,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppData,
  Category,
  ItemType,
  PaymentMethod,
  Product,
  RestockLog,
  SaleItem,
  Supplier,
  SupplierPaymentMethod,
} from '../types';
import {
  downloadCSV,
  formatNPR,
  formatShortDate,
  genId,
  getRestockDue,
  getRestockPaid,
  todayISO,
} from '../utils/storage';
import { DeleteRestockModal, RestockBatchItemInput, RestockLogModal } from './RestockLogModal';
import { PaySupplierDueModal } from './SupplierModal';
import {
  buildCategoryMap,
  buildChildrenMap,
  flattenCategoryTree,
  getCategoryPath,
  getDescendantIds,
  getProductCategoryDisplay,
  getRootCategoryId,
  productMatchesCategorySubtree,
} from '../utils/categories';
import { resizeImageToDataUrl } from '../utils/image';

interface InventoryViewProps {
  data: AppData;
  ownerUnlocked: boolean;
  cart: SaleItem[];
  onAddToCart: (productId: string) => void;
  onOpenCart: () => void;
  onSaveProduct: (product: Product, isNew: boolean) => void;
  onDeleteProduct: (productId: string) => void;
  onAddCategory: (cat: Category) => void;
  onRenameCategory: (catId: string, name: string, type: ItemType, parentId?: string) => void;
  onDeleteCategory: (catId: string, reassignToId: string) => void;
  onRestock: (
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
  onPaySupplierDue: (logId: string, amount: number, method: PaymentMethod, date: string) => void;
  onSaveSupplier: (supplier: Supplier, isNew: boolean, oldName?: string) => void;
  onRecordExport: (detail: string) => void;
  initialRestockProduct?: Product | null;
  onClearInitialRestock?: () => void;
  initialOpenCategories?: boolean;
  onClearInitialOpenCategories?: () => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  data,
  ownerUnlocked,
  cart,
  onAddToCart,
  onOpenCart,
  onSaveProduct,
  onDeleteProduct,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onRestock,
  onEditRestockLog,
  onDeleteRestockLog,
  onPaySupplierDue,
  onSaveSupplier,
  onRecordExport,
  initialRestockProduct,
  onClearInitialRestock,
  initialOpenCategories,
  onClearInitialOpenCategories,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | ItemType | 'Low Stock'>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [subCategoryFilter, setSubCategoryFilter] = useState<string>('All');

  // Product modal
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [pSku, setPSku] = useState('');
  const [pName, setPName] = useState('');
  const [pCategoryId, setPCategoryId] = useState('');
  const [pSubCategoryId, setPSubCategoryId] = useState('');
  const [pType, setPType] = useState<ItemType>('Retail Product');
  const [pCost, setPCost] = useState(0);
  const [pSell, setPSell] = useState(0);
  const [pStock, setPStock] = useState(0);
  const [pLow, setPLow] = useState(3);
  const [pSupplier, setPSupplier] = useState('');
  const [pArrival, setPArrival] = useState(todayISO());
  const [pImage, setPImage] = useState('');
  const [pImageError, setPImageError] = useState('');
  const [pImageBusy, setPImageBusy] = useState(false);
  const pImageInputRef = useRef<HTMLInputElement | null>(null);

  // Category & optional Subcategory modal (Owner-only)
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<ItemType>('Retail Product');
  const [newCatParentId, setNewCatParentId] = useState<string>('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatType, setEditCatType] = useState<ItemType>('Retail Product');
  const [editCatParentId, setEditCatParentId] = useState<string>('');
  const [deletingCatId, setDeletingCatId] = useState<string | null>(null);
  const [reassignCatId, setReassignCatId] = useState('');
  const [quickSubParentId, setQuickSubParentId] = useState<string | null>(null);
  const [quickSubName, setQuickSubName] = useState('');

  // Restock modal (Owner-only)
  const [restockModalOpen, setRestockModalOpen] = useState(false);
  const [editingRestockLog, setEditingRestockLog] = useState<RestockLog | null>(null);
  const [restockDefaultProduct, setRestockDefaultProduct] = useState<Product | null>(null);
  const [deletingRestockLog, setDeletingRestockLog] = useState<RestockLog | null>(null);
  const [payingDueLog, setPayingDueLog] = useState<RestockLog | null>(null);

  const categoryMap = useMemo(
    () => buildCategoryMap(data.categories),
    [data.categories]
  );

  const subCategoriesByParent = useMemo(
    () => buildChildrenMap(data.categories),
    [data.categories]
  );

  const mainCategories = useMemo(
    () => data.categories.filter((c) => !c.parentId || !categoryMap[c.parentId]),
    [data.categories, categoryMap]
  );

  const flattenedCategories = useMemo(
    () => flattenCategoryTree(data.categories, categoryMap, subCategoriesByParent),
    [data.categories, categoryMap, subCategoriesByParent]
  );

  const supplierNames = useMemo(
    () =>
      Array.from(
        new Set(
          [
            ...(data.suppliers || []).map((s) => s.name.trim()),
            ...data.restockLogs.map((l) => l.supplier.trim()),
            ...data.products.map((p) => p.supplier.trim()),
          ].filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b)),
    [data.suppliers, data.restockLogs, data.products]
  );

  const openRestockModal = (product?: Product) => {
    if (!ownerUnlocked) return;
    setEditingRestockLog(null);
    setRestockDefaultProduct(product ?? null);
    setRestockModalOpen(true);
  };

  const openEditRestockLog = (log: RestockLog) => {
    if (!ownerUnlocked) return;
    setEditingRestockLog(log);
    setRestockDefaultProduct(null);
    setRestockModalOpen(true);
  };

  React.useEffect(() => {
    if (initialRestockProduct && ownerUnlocked) {
      openRestockModal(initialRestockProduct);
      onClearInitialRestock?.();
    } else if (initialRestockProduct) {
      onClearInitialRestock?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRestockProduct]);

  React.useEffect(() => {
    if (initialOpenCategories && ownerUnlocked) {
      setCatModalOpen(true);
      onClearInitialOpenCategories?.();
    } else if (initialOpenCategories) {
      onClearInitialOpenCategories?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOpenCategories, ownerUnlocked]);

  const openNewProduct = () => {
    setEditingProduct(null);
    const firstCat = mainCategories[0] || data.categories[0];
    setPSku('');
    setPName('');
    setPCategoryId(firstCat?.id ?? '');
    setPSubCategoryId('');
    setPType(firstCat?.type ?? 'Retail Product');
    setPCost(0);
    setPSell(0);
    setPStock(0);
    setPLow(3);
    setPSupplier('');
    setPArrival(todayISO());
    setPImage('');
    setPImageError('');
    setProductModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    // Resolve root category & deepest subcategory cleanly even for nested trees
    const effectiveId = p.subCategoryId && categoryMap[p.subCategoryId] ? p.subCategoryId : p.categoryId;
    const path = getCategoryPath(effectiveId, categoryMap);
    const resolvedMainId = path[0]?.id ?? p.categoryId;
    const resolvedSubId = path.length > 1 ? path[path.length - 1].id : '';
    setPSku(p.sku);
    setPName(p.name);
    setPCategoryId(resolvedMainId);
    setPSubCategoryId(resolvedSubId);
    setPType(p.type);
    setPCost(p.costPrice);
    setPSell(p.sellPrice);
    setPStock(p.stock);
    setPLow(p.lowStockThreshold);
    setPSupplier(p.supplier);
    setPArrival(p.arrivalDate || todayISO());
    setPImage(p.image || '');
    setPImageError('');
    setProductModalOpen(true);
  };

  const handleProductImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPImageError('');
    setPImageBusy(true);
    try {
      const dataUrl = await resizeImageToDataUrl(file, 360, 360, true, 0.78);
      setPImage(dataUrl);
    } catch (err) {
      setPImageError(err instanceof Error ? err.message : 'Failed to load image.');
    } finally {
      setPImageBusy(false);
    }
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) return;
    const cleanSubId = pSubCategoryId.trim() || undefined;
    const prod: Product = editingProduct
      ? {
          ...editingProduct,
          sku: pSku.trim() || editingProduct.sku,
          name: pName.trim(),
          categoryId: pCategoryId,
          subCategoryId: cleanSubId,
          type: pType,
          costPrice: ownerUnlocked ? Number(pCost || 0) : editingProduct.costPrice,
          sellPrice: Number(pSell || 0),
          stock: Number(pStock || 0),
          lowStockThreshold: Number(pLow || 0),
          supplier: ownerUnlocked ? pSupplier.trim() : editingProduct.supplier,
          arrivalDate: pArrival || todayISO(),
          image: pImage || undefined,
        }
      : {
          id: genId('p'),
          sku: pSku.trim() || `PRD-${Math.floor(1000 + Math.random() * 9000)}`,
          name: pName.trim(),
          categoryId: pCategoryId,
          subCategoryId: cleanSubId,
          type: pType,
          costPrice: Number(pCost || 0),
          sellPrice: Number(pSell || 0),
          stock: Number(pStock || 0),
          lowStockThreshold: Number(pLow || 0),
          supplier: pSupplier.trim(),
          arrivalDate: pArrival || todayISO(),
          image: pImage || undefined,
        };
    onSaveProduct(prod, !editingProduct);
    setProductModalOpen(false);
  };

  // Cascading filter rows: starts with children of selected main category, and expands down the active subcategory path
  const subCategoryFilterRows = useMemo(() => {
    if (categoryFilter === 'All') return [];
    const rows: { parentId: string; options: Category[]; selectedId: string }[] = [];
    const activeTrail =
      subCategoryFilter !== 'All' && subCategoryFilter !== 'NONE'
        ? getCategoryPath(subCategoryFilter, categoryMap).map((c) => c.id)
        : [categoryFilter];
    const startIdx = Math.max(0, activeTrail.indexOf(categoryFilter));
    const chain = activeTrail.slice(startIdx);

    for (let i = 0; i < chain.length; i++) {
      const parentId = chain[i];
      const kids = subCategoriesByParent[parentId] || [];
      if (kids.length === 0) break;
      const selectedId = chain[i + 1] ?? 'All';
      rows.push({ parentId, options: kids, selectedId });
    }
    return rows;
  }, [categoryFilter, subCategoryFilter, categoryMap, subCategoriesByParent]);

  const productModalSubcategories = useMemo(
    () =>
      pCategoryId
        ? flattenCategoryTree(data.categories, categoryMap, subCategoriesByParent, pCategoryId)
        : [],
    [pCategoryId, data.categories, categoryMap, subCategoriesByParent]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.products
      .filter((p) => {
        if (typeFilter === 'Low Stock') return p.stock <= p.lowStockThreshold;
        if (typeFilter === 'Retail Product' || typeFilter === 'Repair Part') return p.type === typeFilter;
        return true;
      })
      .filter((p) => {
        if (categoryFilter === 'All') return true;
        return productMatchesCategorySubtree(p, categoryFilter, categoryMap, subCategoriesByParent);
      })
      .filter((p) => {
        if (subCategoryFilter === 'All') return true;
        if (subCategoryFilter === 'NONE') return !p.subCategoryId;
        return productMatchesCategorySubtree(p, subCategoryFilter, categoryMap, subCategoriesByParent);
      })
      .filter((p) => {
        if (!q) return true;
        const { fullPath } = getProductCategoryDisplay(p, categoryMap);
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (ownerUnlocked && p.supplier.toLowerCase().includes(q)) ||
          fullPath.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.products, search, typeFilter, categoryFilter, subCategoryFilter, categoryMap, subCategoriesByParent, ownerUnlocked]);

  const totals = useMemo(() => {
    const units = data.products.reduce((s, p) => s + p.stock, 0);
    const costValue = data.products.reduce((s, p) => s + p.stock * p.costPrice, 0);
    const retailValue = data.products.reduce((s, p) => s + p.stock * p.sellPrice, 0);
    const lowCount = data.products.filter((p) => p.stock <= p.lowStockThreshold).length;
    return { units, costValue, retailValue, lowCount };
  }, [data.products]);

  const handleExportCSV = () => {
    const headers = ownerUnlocked
      ? ['SKU', 'Product Name', 'Category', 'Subcategory', 'Type', 'Stock', 'Low Threshold', 'Cost Price (NPR)', 'Sell Price (NPR)', 'Stock Cost Value', 'Supplier', 'Date Arrived']
      : ['SKU', 'Product Name', 'Category', 'Subcategory', 'Type', 'Stock', 'Low Threshold', 'Sell Price (NPR)', 'Date Arrived'];

    const rows = filteredProducts.map((p) => {
      const { rootName, subPath } = getProductCategoryDisplay(p, categoryMap);
      return ownerUnlocked
        ? [p.sku, p.name, rootName, subPath, p.type, p.stock, p.lowStockThreshold, p.costPrice, p.sellPrice, p.stock * p.costPrice, p.supplier, p.arrivalDate]
        : [p.sku, p.name, rootName, subPath, p.type, p.stock, p.lowStockThreshold, p.sellPrice, p.arrivalDate];
    });
    downloadCSV(`electrofix_inventory_${todayISO()}.csv`, headers, rows);
    onRecordExport(`Inventory CSV exported (${filteredProducts.length} items)`);
  };

  const handleExportSkuItemsCSV = () => {
    const headers = ['SKU Code', 'Product Name', 'Category', 'Subcategory', 'Stock', 'Sell Price (NPR)'];
    const rows = filteredProducts.map((p) => {
      const { rootName, subPath } = getProductCategoryDisplay(p, categoryMap);
      return [p.sku, p.name, rootName, subPath, p.stock, p.sellPrice];
    });
    downloadCSV(`electrofix_sku_items_${todayISO()}.csv`, headers, rows);
    onRecordExport(`SKU & Items CSV exported (${filteredProducts.length} items)`);
  };

  const handleAddCat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerUnlocked || !newCatName.trim()) return;
    const parent = newCatParentId ? categoryMap[newCatParentId] : undefined;
    onAddCategory({
      id: genId('cat'),
      name: newCatName.trim(),
      type: parent ? parent.type : newCatType,
      ...(newCatParentId ? { parentId: newCatParentId } : {}),
    });
    setNewCatName('');
  };

  const handleConfirmDeleteCat = () => {
    if (!ownerUnlocked || !deletingCatId) return;
    onDeleteCategory(deletingCatId, reassignCatId);
    if (categoryFilter === deletingCatId) {
      setCategoryFilter('All');
      setSubCategoryFilter('All');
    }
    if (subCategoryFilter === deletingCatId) {
      setSubCategoryFilter('All');
    }
    setDeletingCatId(null);
    setReassignCatId('');
  };

  const handleQuickAddSub = (parentId: string) => {
    if (!ownerUnlocked || !quickSubName.trim()) return;
    const parent = categoryMap[parentId];
    if (!parent) return;
    onAddCategory({
      id: genId('cat'),
      name: quickSubName.trim(),
      type: parent.type,
      parentId,
    });
    setQuickSubName('');
    // Keep inline input open so admin can rapidly add multiple subcategories under the same parent
  };

  const countForCategory = (cat: Category) =>
    data.products.filter((p) =>
      productMatchesCategorySubtree(p, cat.id, categoryMap, subCategoriesByParent)
    ).length;

  const directCountForCategory = (cat: Category) =>
    cat.parentId
      ? data.products.filter((p) => p.subCategoryId === cat.id || p.categoryId === cat.id).length
      : data.products.filter((p) => p.categoryId === cat.id && !p.subCategoryId).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Inventory & Stock</h1>
          <p className="text-sm text-slate-500 mt-1">
            {ownerUnlocked
              ? `${totals.units} total units · ${totals.lowCount} low-stock alerts · Arrival date & supplier tracking`
              : `${totals.units} total units · ${totals.lowCount} low-stock alerts`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {cart.length > 0 && (
            <button
              type="button"
              onClick={onOpenCart}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              Cart ({cart.reduce((s, i) => s + i.qty, 0)}) · Checkout
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportSkuItemsCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            title="Export SKU code and linked items only"
          >
            <Download className="w-3.5 h-3.5" />
            Export SKU & Items CSV
          </button>
          {ownerUnlocked && (
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <FolderCog className="w-3.5 h-3.5" />
              Categories
            </button>
          )}
          {ownerUnlocked && (
            <button
              type="button"
              onClick={() => openRestockModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
            >
              <PackagePlus className="w-3.5 h-3.5" />
              Restock Log
            </button>
          )}
          <button
            type="button"
            onClick={openNewProduct}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Product
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className={`grid grid-cols-1 ${ownerUnlocked ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200`}>
        {ownerUnlocked && (
          <div className="px-5 py-4">
            <div className="text-xs font-medium text-slate-500">Stock Cost Value (CP)</div>
            <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {formatNPR(totals.costValue)}
            </div>
          </div>
        )}
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Retail Value (SP)</div>
          <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
            {formatNPR(totals.retailValue)}
          </div>
        </div>
        <div className="px-5 py-4">
          <div className="text-xs font-medium text-slate-500">Low Stock Items</div>
          <div className={`mt-1 font-mono text-xl font-semibold tabular-nums ${totals.lowCount > 0 ? 'text-red-600' : 'text-slate-900'}`}>
            {totals.lowCount}
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
            {(['All', 'Retail Product', 'Repair Part', 'Low Stock'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTypeFilter(tf)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  typeFilter === tf
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={ownerUnlocked ? 'Search SKU, product, supplier...' : 'Search SKU, product...'}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* Category & Optional Subcategory Filter Buttons */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('All');
                setSubCategoryFilter('All');
              }}
              className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors ${
                categoryFilter === 'All'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              All Categories
            </button>
            {mainCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat.id);
                  setSubCategoryFilter('All');
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors ${
                  categoryFilter === cat.id
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>

          {subCategoryFilterRows.map((row, rowIdx) => (
            <div
              key={row.parentId}
              className="flex flex-wrap items-center gap-1.5"
              style={{ paddingLeft: `${Math.min(rowIdx + 1, 5) * 12}px` }}
            >
              <span className="text-[11px] font-medium text-slate-500 mr-0.5 inline-flex items-center gap-1">
                {rowIdx > 0 && <CornerDownRight className="w-3 h-3 text-slate-400" />}
                {rowIdx === 0 ? 'Subcategory:' : `${categoryMap[row.parentId]?.name || 'Sub'}:`}
              </span>
              <button
                type="button"
                onClick={() =>
                  setSubCategoryFilter(rowIdx === 0 ? 'All' : row.parentId)
                }
                className={`px-2.5 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                  row.selectedId === 'All'
                    ? 'bg-slate-800 text-white border-slate-800'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                All
              </button>
              {row.options.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSubCategoryFilter(sub.id)}
                  className={`px-2.5 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                    row.selectedId === sub.id
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {sub.name}
                  {(subCategoriesByParent[sub.id]?.length ?? 0) > 0 && (
                    <span className="ml-1 opacity-75">▸</span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Product Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredProducts.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No products found matching your filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-left text-xs text-slate-500">
                  <th className="px-5 py-3 font-medium">Product / SKU</th>
                  <th className="px-4 py-3 font-medium">Category & Type</th>
                  <th className="px-4 py-3 font-medium">Date Arrived</th>
                  <th className="px-4 py-3 font-medium text-right">Stock</th>
                  {ownerUnlocked && <th className="px-4 py-3 font-medium text-right">CP</th>}
                  <th className="px-4 py-3 font-medium text-right">SP</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const isLow = p.stock <= p.lowStockThreshold;
                  const outOfStock = p.stock <= 0;
                  const inCart =
                    cart.find((i) => i.kind === 'product' && i.refId === p.id)?.qty ?? 0;
                  const remaining = Math.max(0, p.stock - inCart);
                  const { rootName: parentName, subPath: subLabel } = getProductCategoryDisplay(
                    p,
                    categoryMap
                  );

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            title={p.image ? 'Change item picture' : 'Add item picture'}
                            className="w-10 h-10 rounded-lg border border-slate-200 bg-slate-50 hover:border-blue-400 overflow-hidden shrink-0 flex items-center justify-center transition-colors group"
                          >
                            {p.image ? (
                              <img
                                src={p.image}
                                alt={p.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Package className="w-4 h-4 text-slate-400 group-hover:text-blue-600 transition-colors" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900">{p.name}</div>
                            <div className="text-xs text-slate-500">
                              <span className="font-mono">{p.sku}</span>
                              {ownerUnlocked && p.supplier && (
                                <>
                                  <span className="mx-1.5">·</span>
                                  <span>{p.supplier}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="text-slate-800">
                          {parentName}
                          {subLabel && (
                            <span className="text-slate-500 font-normal"> › {subLabel}</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{p.type}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap font-mono">
                        {formatShortDate(p.arrivalDate)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className={`font-mono font-semibold tabular-nums ${outOfStock || isLow ? 'text-red-600' : 'text-slate-900'}`}>
                          {outOfStock ? '0 left' : `${p.stock} in stock`}
                        </div>
                        {inCart > 0 ? (
                          <div className="text-[11px] font-medium text-emerald-700 tabular-nums">
                            {inCart} in cart · {remaining} left
                          </div>
                        ) : outOfStock ? (
                          <div className="text-[11px] text-red-600 font-medium">
                            Out of stock
                          </div>
                        ) : isLow ? (
                          <div className="text-[11px] text-red-600 font-medium">
                            Low (min {p.lowStockThreshold})
                          </div>
                        ) : null}
                      </td>
                      {ownerUnlocked && (
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatNPR(p.costPrice)}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatNPR(p.sellPrice)}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={outOfStock || remaining <= 0}
                            onClick={() => onAddToCart(p.id)}
                            title={
                              outOfStock
                                ? 'Out of stock'
                                : remaining <= 0
                                  ? 'All stock already in cart'
                                  : 'Add to Cart for sale'
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-45 disabled:cursor-not-allowed rounded-md transition-colors"
                          >
                            <ShoppingCart className="w-3.5 h-3.5" />
                            {outOfStock
                              ? 'Out'
                              : remaining <= 0
                                ? `Max (${inCart})`
                                : inCart > 0
                                  ? `Add (${inCart})`
                                  : 'Add to Cart'}
                          </button>
                          {ownerUnlocked && (
                            <button
                              type="button"
                              onClick={() => openRestockModal(p)}
                              title="Restock"
                              className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors"
                            >
                              + Stock
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            title="Edit Product"
                            className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {ownerUnlocked && (
                            <button
                              type="button"
                              onClick={() => onDeleteProduct(p.id)}
                              title="Delete Product (Owner)"
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-md transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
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

      {/* Recent Supplier Restock Logs (Owner Mode Only) */}
      {ownerUnlocked && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Supplier Restock Logs
            </h2>
            <button
              type="button"
              onClick={() => openRestockModal()}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Log
            </button>
          </div>
          {data.restockLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No supplier restock logs recorded yet.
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
                    <th className="px-4 py-2.5 font-medium text-right">Total Cost</th>
                    <th className="px-5 py-2.5 font-medium text-right w-32">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...data.restockLogs]
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                    .map((log) => {
                      const due = getRestockDue(log);
                      const paid = getRestockPaid(log);
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-5 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                            {formatShortDate(log.arrivalDate)}
                            {log.editedAt && (
                              <span className="ml-1.5 font-sans text-[11px] text-slate-400">· Edited</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900">{log.productName}</div>
                            {log.notes && (
                              <div className="text-[11px] text-slate-500 mt-0.5">{log.notes}</div>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{log.supplier}</td>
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
                                Settled{log.settledMethod ? ` (${log.settledMethod})` : ''}
                              </span>
                            ) : (
                              <span className="text-slate-600">{log.paymentMethod || 'Cash'}</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700 font-medium whitespace-nowrap">
                            +{log.quantityAdded}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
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
                                onClick={() => openEditRestockLog(log)}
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

      {/* Product Add/Edit Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg max-h-[92vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
              <h2 className="text-base font-semibold text-slate-900">
                {editingProduct ? 'Edit Product / Part' : 'Add Product / Part'}
              </h2>
              <button type="button" onClick={() => setProductModalOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="p-6 space-y-4 overflow-y-auto">
              {/* Item Picture Upload (Available to all roles) */}
              <div className="flex items-center gap-4 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <button
                  type="button"
                  onClick={() => pImageInputRef.current?.click()}
                  className="w-16 h-16 rounded-lg border-2 border-dashed border-slate-300 hover:border-blue-500 bg-white overflow-hidden shrink-0 flex items-center justify-center transition-colors"
                  title="Upload item picture"
                >
                  {pImage ? (
                    <img src={pImage} alt="Product preview" className="w-full h-full object-cover" />
                  ) : (
                    <ImagePlus className="w-6 h-6 text-slate-400" />
                  )}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold text-slate-800">Item Picture (Optional)</div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Visible in Inventory & POS. Available for all staff roles to add or update.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <button
                      type="button"
                      disabled={pImageBusy}
                      onClick={() => pImageInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors disabled:opacity-50"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      {pImageBusy ? 'Processing...' : pImage ? 'Change Photo' : 'Add Photo'}
                    </button>
                    {pImage && (
                      <button
                        type="button"
                        onClick={() => {
                          setPImage('');
                          setPImageError('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 rounded-md transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                  {pImageError && (
                    <p className="text-[11px] text-red-600 mt-1">{pImageError}</p>
                  )}
                </div>
                <input
                  ref={pImageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleProductImageChange}
                  className="hidden"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Product / Part Name *</label>
                  <input
                    required
                    type="text"
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    placeholder="e.g., iPhone 14 Pro Max OLED Screen"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">SKU Code</label>
                  <input
                    type="text"
                    value={pSku}
                    onChange={(e) => setPSku(e.target.value)}
                    placeholder="Auto if blank"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Item Type</label>
                  <select
                    value={pType}
                    onChange={(e) => setPType(e.target.value as ItemType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Retail Product">Retail Product</option>
                    <option value="Repair Part">Repair Part</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={pCategoryId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setPCategoryId(id);
                      setPSubCategoryId('');
                      const found = mainCategories.find((c) => c.id === id);
                      if (found) setPType(found.type);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {mainCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Subcategory <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <select
                    value={pSubCategoryId}
                    onChange={(e) => setPSubCategoryId(e.target.value)}
                    disabled={productModalSubcategories.length === 0}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50 disabled:text-slate-400"
                  >
                    <option value="">
                      {productModalSubcategories.length === 0
                        ? 'No subcategories for this category'
                        : '— None (Optional) —'}
                    </option>
                    {productModalSubcategories.map((node) => (
                      <option key={node.category.id} value={node.category.id}>
                        {'\u00A0'.repeat(node.depth * 3)}
                        {node.depth > 0 ? '↳ ' : ''}
                        {node.pathLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date Arrived</label>
                  <input
                    type="date"
                    value={pArrival}
                    onChange={(e) => setPArrival(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                {ownerUnlocked && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Cost Price (CP Rs.)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={pCost}
                      onChange={(e) => setPCost(Math.max(0, Number(e.target.value)))}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Selling Price (SP Rs.)</label>
                  <input
                    type="number"
                    min={0}
                    value={pSell}
                    onChange={(e) => setPSell(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Stock Quantity</label>
                  <input
                    type="number"
                    min={0}
                    value={pStock}
                    onChange={(e) => setPStock(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Low Stock Alert At</label>
                  <input
                    type="number"
                    min={0}
                    value={pLow}
                    onChange={(e) => setPLow(Math.max(0, Number(e.target.value)))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                {ownerUnlocked && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Supplier</label>
                    <input
                      type="text"
                      list="inventory-product-suppliers"
                      value={pSupplier}
                      onChange={(e) => setPSupplier(e.target.value)}
                      placeholder="Write or pick any supplier name"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                    <datalist id="inventory-product-suppliers">
                      {supplierNames.map((n) => (
                        <option key={n} value={n} />
                      ))}
                    </datalist>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setProductModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">
                  {editingProduct ? 'Save Changes' : 'Add Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Owner-Only Restock Log Add/Edit & Remove Modals */}
      {ownerUnlocked && (
        <>
          <RestockLogModal
            open={restockModalOpen}
            data={data}
            editingLog={editingRestockLog}
            defaultProduct={restockDefaultProduct}
            onClose={() => {
              setRestockModalOpen(false);
              setEditingRestockLog(null);
              setRestockDefaultProduct(null);
            }}
            onAdd={onRestock}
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
        </>
      )}

      {/* Owner-Only Dynamic Category & Optional Subcategory Management Modal */}
      {ownerUnlocked && catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-xl max-h-[88vh] bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Manage Categories &amp; Subcategories (Owner)
                </h2>
                <p className="text-xs text-slate-500">
                  Create main categories, subcategories, and nested sub-subcategories at any depth
                </p>
              </div>
              <button type="button" onClick={() => setCatModalOpen(false)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <form onSubmit={handleAddCat} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder={newCatParentId ? 'New subcategory name...' : 'New category name...'}
                  className="sm:col-span-5 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <select
                  value={newCatParentId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setNewCatParentId(pid);
                    if (pid && categoryMap[pid]) {
                      setNewCatType(categoryMap[pid].type);
                    }
                  }}
                  aria-label="Parent category or subcategory (optional)"
                  className="sm:col-span-4 px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Main Category (No Parent)</option>
                  {flattenedCategories.map((node) => (
                    <option key={node.category.id} value={node.category.id}>
                      {'\u00A0'.repeat(node.depth * 2)}
                      {node.depth > 0 ? '↳ ' : ''}
                      Under: {node.pathLabel}
                    </option>
                  ))}
                </select>
                <select
                  value={newCatType}
                  disabled={Boolean(newCatParentId)}
                  onChange={(e) => setNewCatType(e.target.value as ItemType)}
                  className="sm:col-span-3 px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                >
                  <option value="Retail Product">Retail Product</option>
                  <option value="Repair Part">Repair Part</option>
                </select>
                <div className="sm:col-span-12 flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {newCatParentId ? 'Add Subcategory' : 'Add Category'}
                  </button>
                </div>
              </form>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {flattenedCategories.map((node) => {
                  const entry = node.category;
                  const depth = node.depth;
                  const isSub = depth > 0;
                  const count = countForCategory(entry);
                  const directCount = directCountForCategory(entry);
                  const isEditing = editingCatId === entry.id;
                  const isDeleting = deletingCatId === entry.id;
                  const isQuickAdding = quickSubParentId === entry.id;
                  const entryDescendants = getDescendantIds(entry.id, subCategoriesByParent);
                  const childSubCount = (subCategoriesByParent[entry.id] || []).length;
                  const validParentOptions = flattenedCategories.filter(
                    (n) => n.category.id !== entry.id && !entryDescendants.has(n.category.id)
                  );
                  const deleteOptions = isSub
                    ? flattenedCategories.filter(
                        (n) =>
                          n.category.id !== entry.id &&
                          !entryDescendants.has(n.category.id) &&
                          getRootCategoryId(n.category.id, categoryMap) ===
                            getRootCategoryId(entry.id, categoryMap)
                      )
                    : mainCategories
                        .filter((c) => c.id !== entry.id)
                        .map((c) => ({ category: c, depth: 0, path: [c], pathLabel: c.name }));

                  return (
                    <div
                      key={entry.id}
                      className={`pr-4 py-3 ${isSub ? 'bg-slate-50/70' : 'bg-white'}`}
                      style={{ paddingLeft: `${16 + Math.min(depth, 6) * 20}px` }}
                    >
                      {isEditing ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={editCatName}
                            onChange={(e) => setEditCatName(e.target.value)}
                            className="flex-1 min-w-[130px] px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                          />
                          <select
                            value={editCatParentId}
                            onChange={(e) => {
                              const pid = e.target.value;
                              setEditCatParentId(pid);
                              if (pid && categoryMap[pid]) {
                                setEditCatType(categoryMap[pid].type);
                              }
                            }}
                            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white max-w-[200px]"
                          >
                            <option value="">Main Category</option>
                            {validParentOptions.map((opt) => (
                              <option key={opt.category.id} value={opt.category.id}>
                                {'\u00A0'.repeat(opt.depth * 2)}
                                Under: {opt.pathLabel}
                              </option>
                            ))}
                          </select>
                          <select
                            value={editCatType}
                            disabled={Boolean(editCatParentId)}
                            onChange={(e) => setEditCatType(e.target.value as ItemType)}
                            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                          >
                            <option value="Retail Product">Retail Product</option>
                            <option value="Repair Part">Repair Part</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              if (editCatName.trim()) {
                                onRenameCategory(
                                  entry.id,
                                  editCatName.trim(),
                                  editCatType,
                                  editCatParentId || undefined
                                );
                              }
                              setEditingCatId(null);
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-md"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCatId(null)}
                            className="px-2.5 py-1.5 text-xs text-slate-600 bg-slate-100 rounded-md"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : isDeleting ? (
                        <div className="space-y-2">
                          <div className="text-xs text-red-700 font-medium">
                            Remove &ldquo;{entry.name}&rdquo;?{' '}
                            {childSubCount > 0 && (
                              <span>
                                ({childSubCount} child subcategor{childSubCount === 1 ? 'y' : 'ies'} will move up to parent){' '}
                              </span>
                            )}
                            {directCount > 0
                              ? isSub
                                ? `Reassign or move ${directCount} item(s):`
                                : `Reassign ${count} item(s) to:`
                              : 'No direct items assigned.'}
                          </div>
                          {(directCount > 0 || (!isSub && count > 0)) && (
                            <select
                              value={reassignCatId}
                              onChange={(e) => setReassignCatId(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              {isSub && (
                                <option value="NONE">
                                  Move to Parent ({entry.parentId ? categoryMap[entry.parentId]?.name || 'None' : 'None'})
                                </option>
                              )}
                              {deleteOptions.map((opt) => (
                                <option key={opt.category.id} value={opt.category.id}>
                                  {opt.pathLabel} ({opt.category.type})
                                </option>
                              ))}
                            </select>
                          )}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={handleConfirmDeleteCat}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                            >
                              Confirm Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingCatId(null)}
                              className="px-3 py-1.5 text-xs text-slate-700 bg-slate-100 rounded-md"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 min-w-0">
                              {isSub && (
                                <CornerDownRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-slate-900 truncate">
                                  {entry.name}
                                  {isSub && (
                                    <span className="ml-2 text-[11px] font-normal text-slate-500">
                                      {depth === 1 ? 'Subcategory' : `Level ${depth} Sub`}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500">
                                  {entry.type} ·{' '}
                                  <span className="tabular-nums">{count} item(s)</span>
                                  {childSubCount > 0 && (
                                    <span className="text-slate-400">
                                      {' '}· {childSubCount} sub(s)
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  if (isQuickAdding) {
                                    setQuickSubParentId(null);
                                    setQuickSubName('');
                                  } else {
                                    setQuickSubParentId(entry.id);
                                    setQuickSubName('');
                                    setEditingCatId(null);
                                    setDeletingCatId(null);
                                  }
                                }}
                                className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
                                  isQuickAdding
                                    ? 'bg-blue-700 text-white'
                                    : 'text-blue-700 bg-blue-50 hover:bg-blue-100'
                                }`}
                                title={`Add subcategory under ${entry.name}`}
                              >
                                <Plus className="w-3 h-3" />
                                Sub
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCatId(entry.id);
                                  setEditCatName(entry.name);
                                  setEditCatType(entry.type);
                                  setEditCatParentId(entry.parentId || '');
                                  setQuickSubParentId(null);
                                }}
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                                aria-label="Edit category"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={!isSub && mainCategories.length <= 1}
                                onClick={() => {
                                  const fallback = isSub
                                    ? 'NONE'
                                    : mainCategories.find((c) => c.id !== entry.id)?.id || '';
                                  setDeletingCatId(entry.id);
                                  setReassignCatId(fallback);
                                  setQuickSubParentId(null);
                                }}
                                className="p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-30 rounded-md"
                                aria-label="Delete category"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isQuickAdding && (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                handleQuickAddSub(entry.id);
                              }}
                              className="flex items-center gap-2 pt-1 pl-5"
                            >
                              <CornerDownRight className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                              <input
                                type="text"
                                autoFocus
                                value={quickSubName}
                                onChange={(e) => setQuickSubName(e.target.value)}
                                placeholder={`Add subcategory under "${entry.name}"...`}
                                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-blue-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                              <button
                                type="submit"
                                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
                              >
                                Add
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setQuickSubParentId(null);
                                  setQuickSubName('');
                                }}
                                className="px-2 py-1.5 text-xs text-slate-600 bg-white border border-slate-300 rounded-md"
                              >
                                Done
                              </button>
                            </form>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
