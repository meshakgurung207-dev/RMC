/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Package,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Upload,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  AppData,
  AttendanceStatus,
  CashbookEntry,
  Category,
  CustomMenu,
  ItemType,
  PaymentMethod,
  Product,
  ReceiptPayload,
  RepairPartUsed,
  RepairStatus,
  RepairTicket,
  RestockLog,
  Role,
  Sale,
  SaleItem,
  ShopSettings,
  StaffMember,
  Supplier,
  SupplierPaymentMethod,
  ViewId,
} from './types';
import {
  downloadJSON,
  formatNPR,
  genId,
  getRestockDue,
  getRestockPaid,
  loadAppData,
  nowTimestamp,
  saveAppData,
  todayISO,
} from './utils/storage';
import {
  AuthSession,
  Permission,
  authenticateCredentials,
  createSession,
  hasPermission,
  hashSecret,
  isOwnerUsername,
  verifyOwnerPassword,
} from './utils/auth';
import { DashboardView } from './components/DashboardView';
import { RepairsView } from './components/RepairsView';
import { InventoryView } from './components/InventoryView';
import { PosView } from './components/PosView';
import { CashbookView } from './components/CashbookView';
import { StaffView } from './components/StaffView';
import { OwnerView } from './components/OwnerView';
import { BackupView } from './components/BackupView';
import { LoginView } from './components/LoginView';
import { OwnerPinModal } from './components/OwnerPinModal';
import { ReceiptModal } from './components/ReceiptModal';
import { WhatsAppModal } from './components/WhatsAppModal';
import { CustomMenuModal, MENU_ICONS } from './components/CustomMenuModal';
import { CustomMenuView } from './components/CustomMenuView';
import { RestockBatchItemInput } from './components/RestockLogModal';
import {
  buildCategoryMap,
  buildChildrenMap,
  getDescendantIds,
  getRootCategoryId,
} from './utils/categories';

interface NavItem {
  id: ViewId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Live Dashboard', icon: LayoutDashboard },
  { id: 'repairs', label: 'Repair Tickets', icon: Wrench },
  { id: 'inventory', label: 'Inventory & Stock', icon: Package },
  { id: 'pos', label: 'POS & Live Sales', icon: ShoppingCart },
  { id: 'cashbook', label: 'Cashbook', icon: BookOpen },
  { id: 'staff', label: 'Staff & Salary', icon: Users },
  { id: 'backup', label: 'Accounts & Backup', icon: CloudUpload },
];

export default function App() {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [activeView, setActiveView] = useState<string>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [customMenuModalOpen, setCustomMenuModalOpen] = useState(false);
  const [editingCustomMenu, setEditingCustomMenu] = useState<CustomMenu | null>(null);

  // In-memory authenticated session (cleared on refresh/sign-out; never stored in localStorage)
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [pinModalOpen, setPinModalOpen] = useState(false);

  const ownerUnlocked = hasPermission(authSession?.role, 'view:owner');

  // Shared POS cart so products can be added directly from Inventory or Dashboard
  const [cart, setCart] = useState<SaleItem[]>([]);

  // Cross-view triggers
  const [initialRestockProduct, setInitialRestockProduct] = useState<Product | null>(null);
  const [initialEditRepair, setInitialEditRepair] = useState<RepairTicket | null>(null);
  const [pendingRepairForPos, setPendingRepairForPos] = useState<RepairTicket | null>(null);
  const [openInventoryCategories, setOpenInventoryCategories] = useState(false);

  // Shared modals
  const [receipt, setReceipt] = useState<ReceiptPayload | null>(null);
  const [waState, setWaState] = useState<{
    open: boolean;
    customerName: string;
    phone: string;
    message: string;
  }>({ open: false, customerName: '', phone: '', message: '' });

  // Toast
  const [toast, setToast] = useState<{ message: string; kind: 'success' | 'error' } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    saveAppData(data);
  }, [data]);

  useEffect(() => {
    if (!ownerUnlocked && (activeView === 'staff' || activeView === 'cashbook' || activeView === 'backup')) {
      setActiveView('dashboard');
    }
  }, [ownerUnlocked, activeView]);

  const showToast = (message: string, kind: 'success' | 'error' = 'success') => {
    setToast({ message, kind });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  };

  const pushAudit = (prev: AppData, action: string, detail: string) => [
    { id: genId('au'), timestamp: nowTimestamp(), action, detail },
    ...prev.auditLogs.slice(0, 99),
  ];

  const requirePermission = (permission: Permission, actionLabel?: string): boolean => {
    if (!authSession || !hasPermission(authSession.role, permission)) {
      showToast(
        actionLabel
          ? `Owner authorization required to ${actionLabel}.`
          : 'Owner authorization required.',
        'error'
      );
      return false;
    }
    return true;
  };

  const handleAuthenticate = async (
    username: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const match = await authenticateCredentials(
      username,
      password,
      data.settings,
      data.roles
    );
    if (!match) {
      return { ok: false, error: 'Invalid username or password.' };
    }

    if (match.role === 'owner' && match.needsOwnerHashUpgrade) {
      try {
        const { hash, salt } = await hashSecret(password.trim());
        setData((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            ownerPin: '',
            ownerPinHash: hash,
            ownerPinSalt: salt,
          },
          auditLogs: pushAudit(
            prev,
            'Owner Signed In',
            `Authenticated as ${match.username} (credentials secured)`
          ),
        }));
      } catch {
        setData((prev) => ({
          ...prev,
          auditLogs: pushAudit(prev, 'Owner Signed In', `Authenticated as ${match.username}`),
        }));
      }
    } else {
      setData((prev) => ({
        ...prev,
        auditLogs: pushAudit(
          prev,
          match.role === 'owner' ? 'Owner Signed In' : 'Role Account Signed In',
          `${match.roleName} (${match.username})`
        ),
      }));
    }

    setAuthSession(
      createSession(match.role, match.username, match.displayName, match.roleId, match.roleName)
    );
    showToast(`Signed in as ${match.displayName}.`);
    return { ok: true };
  };

  const handleOwnerModalAuthenticate = async (
    username: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const match = await authenticateCredentials(
      username,
      password,
      data.settings,
      data.roles
    );
    if (!match || match.role !== 'owner') {
      return { ok: false, error: 'Invalid Owner username or password.' };
    }

    if (match.needsOwnerHashUpgrade) {
      try {
        const { hash, salt } = await hashSecret(password.trim());
        setData((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            ownerPin: '',
            ownerPinHash: hash,
            ownerPinSalt: salt,
          },
          auditLogs: pushAudit(prev, 'Owner Signed In', `Authenticated as ${match.username}`),
        }));
      } catch {
        setData((prev) => ({
          ...prev,
          auditLogs: pushAudit(prev, 'Owner Signed In', `Authenticated as ${match.username}`),
        }));
      }
    } else {
      setData((prev) => ({
        ...prev,
        auditLogs: pushAudit(prev, 'Owner Signed In', `Authenticated as ${match.username}`),
      }));
    }

    setAuthSession(
      createSession('owner', match.username, match.displayName, match.roleId, match.roleName)
    );
    showToast(`Signed in as ${match.displayName}.`);
    return { ok: true };
  };

  const handleLogout = () => {
    const prevUser = authSession?.username || 'user';
    setAuthSession(null);
    setPinModalOpen(false);
    setActiveView('dashboard');
    setCart([]);
    setData((prev) => ({
      ...prev,
      auditLogs: pushAudit(prev, 'Signed Out', `Session ended (${prevUser})`),
    }));
    showToast('Signed out.');
  };

  const handleChangeOwnerPin = async (
    currentPin: string,
    newPin: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!requirePermission('manage:security', 'change the Owner PIN')) {
      return { ok: false, error: 'Owner authorization required.' };
    }
    const valid = await verifyOwnerPassword(currentPin, data.settings);
    if (!valid) {
      return { ok: false, error: 'Current PIN is incorrect.' };
    }
    try {
      const { hash, salt } = await hashSecret(newPin);
      setData((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ownerPin: '',
          ownerPinHash: hash,
          ownerPinSalt: salt,
        },
        auditLogs: pushAudit(prev, 'Owner Password Updated', 'New salted hash saved'),
      }));
      return { ok: true };
    } catch {
      return { ok: false, error: 'Unable to update password in this browser.' };
    }
  };

  const handleSaveRoleCredentials = async (
    roleId: string,
    username: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!requirePermission('manage:security', 'manage role login credentials')) {
      return { ok: false, error: 'Owner authorization required.' };
    }
    const targetRole = data.roles.find((r) => r.id === roleId);
    if (!targetRole) {
      return { ok: false, error: 'Role not found.' };
    }

    const isOwnerRole = Boolean(targetRole.isSystem || targetRole.id === 'role_owner');
    const cleanUser = username.trim().toLowerCase();
    const cleanPass = password.trim();

    if (isOwnerRole) {
      if (cleanUser && !isOwnerUsername(cleanUser)) {
        const conflict = data.roles.some(
          (r) => r.id !== roleId && r.username?.trim().toLowerCase() === cleanUser
        );
        if (conflict) {
          return { ok: false, error: 'That username is already assigned to another role.' };
        }
      }
      if (cleanPass && cleanPass.length < 4) {
        return { ok: false, error: 'Password must be at least 4 characters.' };
      }

      const ownerAlias = cleanUser && !isOwnerUsername(cleanUser) ? cleanUser : undefined;
      if (cleanPass) {
        const { hash, salt } = await hashSecret(cleanPass);
        setData((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            ownerPin: '',
            ownerPinHash: hash,
            ownerPinSalt: salt,
          },
          roles: prev.roles.map((r) =>
            r.id === roleId ? { ...r, username: ownerAlias } : r
          ),
          auditLogs: pushAudit(prev, 'Owner Credentials Updated', `${targetRole.name} login updated`),
        }));
      } else {
        setData((prev) => ({
          ...prev,
          roles: prev.roles.map((r) =>
            r.id === roleId ? { ...r, username: ownerAlias } : r
          ),
          auditLogs: pushAudit(prev, 'Owner Alias Updated', ownerAlias ? `Alias: ${ownerAlias}` : 'Default admin/owner'),
        }));
      }
      showToast(`Updated login settings for ${targetRole.name}.`);
      return { ok: true };
    }

    // Staff role credential update or removal
    if (!cleanUser && !cleanPass) {
      setData((prev) => ({
        ...prev,
        roles: prev.roles.map((r) =>
          r.id === roleId
            ? { ...r, username: undefined, passwordHash: undefined, passwordSalt: undefined }
            : r
        ),
        auditLogs: pushAudit(prev, 'Role Login Removed', targetRole.name),
      }));
      showToast(`Removed login credentials for ${targetRole.name}.`);
      return { ok: true };
    }

    if (!cleanUser) {
      return { ok: false, error: 'Enter a username for this role.' };
    }
    if (isOwnerUsername(cleanUser)) {
      return { ok: false, error: '"admin" and "owner" are reserved for Owner.' };
    }
    const conflict = data.roles.some(
      (r) => r.id !== roleId && r.username?.trim().toLowerCase() === cleanUser
    );
    if (conflict) {
      return { ok: false, error: 'That username is already assigned to another role.' };
    }
    if (!cleanPass && !targetRole.passwordHash) {
      return { ok: false, error: 'Password is required (minimum 4 characters).' };
    }
    if (cleanPass && cleanPass.length < 4) {
      return { ok: false, error: 'Password must be at least 4 characters.' };
    }

    if (cleanPass) {
      const { hash, salt } = await hashSecret(cleanPass);
      setData((prev) => ({
        ...prev,
        roles: prev.roles.map((r) =>
          r.id === roleId
            ? { ...r, username: cleanUser, passwordHash: hash, passwordSalt: salt }
            : r
        ),
        auditLogs: pushAudit(
          prev,
          'Role Login Updated (Owner)',
          `${targetRole.name} → @${cleanUser}`
        ),
      }));
    } else {
      setData((prev) => ({
        ...prev,
        roles: prev.roles.map((r) =>
          r.id === roleId ? { ...r, username: cleanUser } : r
        ),
        auditLogs: pushAudit(
          prev,
          'Role Username Updated (Owner)',
          `${targetRole.name} → @${cleanUser}`
        ),
      }));
    }

    showToast(`Saved login credentials for ${targetRole.name} (@${cleanUser}).`);
    return { ok: true };
  };

  // --- Custom Navigation Menus (Owner Managed) ---
  const handleSaveCustomMenu = (menu: CustomMenu, isNew: boolean) => {
    if (!requirePermission('manage:settings', 'manage custom navigation menus')) return;
    setData((prev) => {
      const nextMenus = isNew
        ? [...(prev.customMenus || []), menu]
        : (prev.customMenus || []).map((m) => (m.id === menu.id ? menu : m));
      return {
        ...prev,
        customMenus: nextMenus,
        auditLogs: pushAudit(
          prev,
          isNew ? 'Custom Menu Created (Owner)' : 'Custom Menu Updated (Owner)',
          menu.label
        ),
      };
    });
    if (menu.type === 'custom_page') {
      setActiveView(`custom_menu_${menu.id}`);
    }
    showToast(isNew ? `Added menu "${menu.label}" to navigation.` : `Updated menu "${menu.label}".`);
  };

  const handleDeleteCustomMenu = (menuId: string) => {
    if (!requirePermission('manage:settings', 'remove custom navigation menus')) return;
    setData((prev) => {
      const target = prev.customMenus?.find((m) => m.id === menuId);
      return {
        ...prev,
        customMenus: (prev.customMenus || []).filter((m) => m.id !== menuId),
        auditLogs: pushAudit(
          prev,
          'Custom Menu Removed (Owner)',
          target?.label || menuId
        ),
      };
    });
    if (activeView === `custom_menu_${menuId}`) {
      setActiveView('dashboard');
    }
    showToast('Custom menu removed.');
  };

  // --- JSON Backup & Restore (Owner Only) ---
  const handleExportJSON = () => {
    if (!requirePermission('export:full_backup', 'export a full JSON backup')) return;
    const filename = `electrofix_backup_${todayISO()}.json`;
    downloadJSON(filename, data);
    setData((prev) => ({
      ...prev,
      backupLogs: [
        {
          id: genId('bk'),
          timestamp: nowTimestamp(),
          type: 'JSON Export',
          detail: `Saved full backup (${filename})`,
          status: 'Success',
        },
        ...prev.backupLogs,
      ],
    }));
    showToast(`Downloaded ${filename}`);
  };

  const handleTriggerRestore = () => {
    if (!requirePermission('restore:backup', 'restore a JSON backup')) return;
    restoreInputRef.current?.click();
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!requirePermission('restore:backup', 'restore a JSON backup')) {
      e.target.value = '';
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<AppData>;
        if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.repairs)) {
          throw new Error('Invalid backup structure');
        }
        setData((prev) => ({
          settings: { ...prev.settings, ...(parsed.settings ?? {}) },
          categories: Array.isArray(parsed.categories) ? parsed.categories : prev.categories,
          products: parsed.products ?? prev.products,
          suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : prev.suppliers,
          restockLogs: Array.isArray(parsed.restockLogs) ? parsed.restockLogs : [],
          repairs: parsed.repairs ?? prev.repairs,
          sales: Array.isArray(parsed.sales) ? parsed.sales : [],
          cashbook: Array.isArray(parsed.cashbook) ? parsed.cashbook : [],
          roles: Array.isArray(parsed.roles) && parsed.roles.length > 0 ? parsed.roles : prev.roles,
          staff: Array.isArray(parsed.staff) ? parsed.staff : prev.staff,
          attendance: parsed.attendance && typeof parsed.attendance === 'object' ? parsed.attendance : prev.attendance,
          customMenus: Array.isArray(parsed.customMenus) ? parsed.customMenus : prev.customMenus,
          backupLogs: [
            {
              id: genId('bk'),
              timestamp: nowTimestamp(),
              type: 'JSON Restore',
              detail: `Restored from ${file.name}`,
              status: 'Success',
            },
            ...(Array.isArray(parsed.backupLogs) ? parsed.backupLogs : prev.backupLogs),
          ],
          auditLogs: pushAudit(prev, 'JSON Restored', `Database restored from ${file.name}`),
        }));
        showToast('Backup restored successfully.');
      } catch {
        showToast('Invalid JSON backup file. No data was overwritten.', 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  // --- Repair Ticket Handlers ---
  const handleSaveTicket = (ticket: RepairTicket, isNew: boolean, prevParts: RepairPartUsed[]) => {
    setData((prev) => {
      // Compute stock delta: restore prevParts, then deduct ticket.partsUsed
      const deltaMap: Record<string, number> = {};
      for (const p of prevParts) {
        deltaMap[p.productId] = (deltaMap[p.productId] || 0) + p.qty;
      }
      for (const p of ticket.partsUsed) {
        deltaMap[p.productId] = (deltaMap[p.productId] || 0) - p.qty;
      }

      const nextProducts = prev.products.map((prod) => {
        const d = deltaMap[prod.id] || 0;
        if (d === 0) return prod;
        return { ...prod, stock: Math.max(0, prod.stock + d) };
      });

      const nextRepairs = isNew
        ? [ticket, ...prev.repairs]
        : prev.repairs.map((r) => (r.id === ticket.id ? ticket : r));

      return {
        ...prev,
        products: nextProducts,
        repairs: nextRepairs,
        auditLogs: pushAudit(
          prev,
          isNew ? 'Repair Ticket Created' : 'Repair Ticket Updated',
          `${ticket.ticketNo} · ${ticket.deviceModel} (${ticket.status})`
        ),
      };
    });
    showToast(isNew ? `Ticket ${ticket.ticketNo} created.` : `Ticket ${ticket.ticketNo} updated.`);
  };

  const handleUpdateRepairStatus = (ticketId: string, status: RepairStatus) => {
    setData((prev) => ({
      ...prev,
      repairs: prev.repairs.map((r) =>
        r.id === ticketId
          ? {
              ...r,
              status,
              updatedAt: nowTimestamp(),
              deliveredAt: status === 'Delivered' ? r.deliveredAt || nowTimestamp() : r.deliveredAt,
            }
          : r
      ),
    }));
    showToast(`Status updated to ${status}.`);
  };

  const handleDeleteTicket = (ticketId: string) => {
    setData((prev) => {
      const target = prev.repairs.find((r) => r.id === ticketId);
      if (!target) return prev;
      // Restore unused parts
      const nextProducts = prev.products.map((prod) => {
        const used = target.partsUsed.find((p) => p.productId === prod.id);
        return used ? { ...prod, stock: prod.stock + used.qty } : prod;
      });
      return {
        ...prev,
        products: nextProducts,
        repairs: prev.repairs.filter((r) => r.id !== ticketId),
        auditLogs: pushAudit(prev, 'Repair Ticket Deleted', `${target.ticketNo} · ${target.deviceModel}`),
      };
    });
    showToast('Repair ticket deleted and parts restored to stock.');
  };

  // --- Inventory Handlers ---
  const handleSaveProduct = (product: Product, isNew: boolean) => {
    setData((prev) => ({
      ...prev,
      products: isNew
        ? [product, ...prev.products]
        : prev.products.map((p) => (p.id === product.id ? product : p)),
      auditLogs: pushAudit(
        prev,
        isNew ? 'Product Added' : 'Product Updated',
        `${product.sku} · ${product.name}`
      ),
    }));
    showToast(isNew ? 'Product added to inventory.' : 'Product updated.');
  };

  const handleDeleteProduct = (productId: string) => {
    setData((prev) => {
      const target = prev.products.find((p) => p.id === productId);
      return {
        ...prev,
        products: prev.products.filter((p) => p.id !== productId),
        auditLogs: pushAudit(prev, 'Product Deleted', target ? `${target.sku} · ${target.name}` : productId),
      };
    });
    setCart((prev) => prev.filter((i) => !(i.kind === 'product' && i.refId === productId)));
    showToast('Product removed from inventory.');
  };

  const handleAddCategory = (cat: Category) => {
    if (!requirePermission('manage:categories', 'add categories')) return;
    setData((prev) => ({
      ...prev,
      categories: [...prev.categories, cat],
      auditLogs: pushAudit(
        prev,
        cat.parentId ? 'Subcategory Added (Owner)' : 'Category Added (Owner)',
        cat.name
      ),
    }));
    showToast(`${cat.parentId ? 'Subcategory' : 'Category'} "${cat.name}" added.`);
  };

  const handleRenameCategory = (
    catId: string,
    name: string,
    type: ItemType,
    parentId?: string
  ) => {
    if (!requirePermission('manage:categories', 'edit categories')) return;
    setData((prev) => {
      const childrenMap = buildChildrenMap(prev.categories);
      const descendants = getDescendantIds(catId, childrenMap);
      // Prevent circular nesting (cannot move category under itself or its own descendant)
      const safeParentId =
        parentId && parentId !== catId && !descendants.has(parentId)
          ? parentId
          : undefined;
      const parentCat = safeParentId
        ? prev.categories.find((c) => c.id === safeParentId)
        : undefined;
      const resolvedType: ItemType = parentCat ? parentCat.type : type;

      return {
        ...prev,
        categories: prev.categories.map((c) => {
          if (c.id === catId) {
            return { ...c, name, type: resolvedType, parentId: safeParentId };
          }
          // Keep all nested descendant subcategories aligned with the updated type
          if (descendants.has(c.id)) {
            return { ...c, type: resolvedType };
          }
          return c;
        }),
        auditLogs: pushAudit(prev, 'Category Updated (Owner)', name),
      };
    });
    showToast(`Category updated to "${name}".`);
  };

  const handleDeleteCategory = (catId: string, reassignToId: string) => {
    if (!requirePermission('manage:categories', 'delete categories')) return;
    setData((prev) => {
      const target = prev.categories.find((c) => c.id === catId);
      if (!target) return prev;
      const catMap = buildCategoryMap(prev.categories);
      const childrenMap = buildChildrenMap(prev.categories);
      const descendants = getDescendantIds(catId, childrenMap);
      const isSub = Boolean(target.parentId && catMap[target.parentId]);

      if (isSub) {
        const parentId = target.parentId!;
        const parentNode = catMap[parentId];
        const useReassign =
          reassignToId &&
          reassignToId !== 'NONE' &&
          reassignToId !== catId &&
          !descendants.has(reassignToId) &&
          Boolean(catMap[reassignToId]);
        const nextParentForChildren = useReassign ? reassignToId : parentId;
        const nextSubId = useReassign
          ? reassignToId
          : parentNode?.parentId
          ? parentId
          : undefined;
        const nextRootId = getRootCategoryId(nextParentForChildren, catMap);
        const nextType = catMap[nextParentForChildren]?.type ?? target.type;

        return {
          ...prev,
          products: prev.products.map((p) => {
            if (p.subCategoryId === catId) {
              return { ...p, categoryId: nextRootId, subCategoryId: nextSubId };
            }
            if (p.categoryId === catId) {
              return { ...p, categoryId: nextRootId, subCategoryId: nextSubId };
            }
            return p;
          }),
          categories: prev.categories
            .filter((c) => c.id !== catId)
            .map((c) => {
              if (c.parentId === catId) {
                return { ...c, parentId: nextParentForChildren, type: nextType };
              }
              if (descendants.has(c.id)) {
                return { ...c, type: nextType };
              }
              return c;
            }),
          auditLogs: pushAudit(prev, 'Subcategory Removed (Owner)', target.name),
        };
      }

      const fallbackMain =
        (reassignToId &&
        reassignToId !== catId &&
        !descendants.has(reassignToId) &&
        catMap[reassignToId]
          ? reassignToId
          : prev.categories.find(
              (c) => c.id !== catId && (!c.parentId || !catMap[c.parentId])
            )?.id) || '';
      const fallbackCat = fallbackMain ? catMap[fallbackMain] : undefined;

      return {
        ...prev,
        products: prev.products.map((p) =>
          p.categoryId === catId && fallbackMain ? { ...p, categoryId: fallbackMain } : p
        ),
        categories: prev.categories
          .filter((c) => c.id !== catId)
          .map((c) => {
            if (c.parentId === catId && fallbackMain) {
              return { ...c, parentId: fallbackMain, type: fallbackCat?.type ?? c.type };
            }
            if (descendants.has(c.id) && fallbackCat) {
              return { ...c, type: fallbackCat.type };
            }
            return c;
          }),
        auditLogs: pushAudit(prev, 'Category Removed (Owner)', target.name),
      };
    });
    showToast('Category removed and items updated.');
  };

  const handleSaveSupplier = (supplier: Supplier, isNew: boolean, oldName?: string) => {
    if (!requirePermission('manage:suppliers', 'manage suppliers')) return;
    setData((prev) => {
      const existsByName = prev.suppliers.find(
        (s) => s.id !== supplier.id && s.name.trim().toLowerCase() === supplier.name.trim().toLowerCase()
      );
      if (existsByName && isNew) {
        return {
          ...prev,
          suppliers: prev.suppliers.map((s) =>
            s.id === existsByName.id
              ? {
                  ...s,
                  phone: supplier.phone || s.phone,
                  address: supplier.address || s.address,
                  notes: supplier.notes || s.notes,
                }
              : s
          ),
        };
      }

      const nextSuppliers = isNew
        ? [supplier, ...prev.suppliers]
        : prev.suppliers.map((s) => (s.id === supplier.id ? supplier : s));

      const renamed = Boolean(oldName && oldName.trim() && oldName.trim() !== supplier.name.trim());
      const nextProducts = renamed
        ? prev.products.map((p) =>
            p.supplier.trim() === oldName!.trim() ? { ...p, supplier: supplier.name } : p
          )
        : prev.products;
      const nextLogs = renamed
        ? prev.restockLogs.map((l) =>
            l.supplier.trim() === oldName!.trim() ? { ...l, supplier: supplier.name } : l
          )
        : prev.restockLogs;

      return {
        ...prev,
        suppliers: nextSuppliers,
        products: nextProducts,
        restockLogs: nextLogs,
        auditLogs: pushAudit(
          prev,
          isNew ? 'Supplier Added (Owner)' : 'Supplier Updated (Owner)',
          supplier.name
        ),
      };
    });
    showToast(isNew ? `Added supplier: ${supplier.name}.` : `Updated supplier: ${supplier.name}.`);
  };

  const handleDeleteSupplier = (supplierId: string) => {
    if (!requirePermission('manage:suppliers', 'remove suppliers')) return;
    setData((prev) => {
      const target = prev.suppliers.find((s) => s.id === supplierId);
      if (!target) return prev;
      return {
        ...prev,
        suppliers: prev.suppliers.filter((s) => s.id !== supplierId),
        auditLogs: pushAudit(prev, 'Supplier Removed (Owner)', target.name),
      };
    });
    showToast('Supplier removed.');
  };

  const handleRestock = (
    logOrBatchItems: RestockLog | RestockBatchItemInput[],
    paymentMethodOrBatch:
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
    addToInventory = false
  ) => {
    if (Array.isArray(logOrBatchItems)) {
      const batch = paymentMethodOrBatch as {
        supplier: string;
        arrivalDate: string;
        notes: string;
        logExpense: boolean;
        paymentMethod: SupplierPaymentMethod;
        paidNow: number;
        paidNowMethod: PaymentMethod;
      };
      const items = logOrBatchItems;
      setData((prev) => {
        let nextProducts = [...prev.products];
        let nextRestockLogs = [...prev.restockLogs];
        let nextCashbook = [...prev.cashbook];

        const totalBatchCost = items.reduce(
          (sum, i) => sum + i.quantityAdded * i.unitCost,
          0
        );
        const isDue = batch.paymentMethod === 'Due';
        const totalPaidBatch = isDue
          ? Math.min(totalBatchCost, Math.max(0, batch.paidNow))
          : totalBatchCost;
        let paidAllocated = 0;

        items.forEach((item, idx) => {
          const itemTotal = item.quantityAdded * item.unitCost;
          const itemPaid =
            totalBatchCost > 0
              ? idx === items.length - 1
                ? totalPaidBatch - paidAllocated
                : Math.round((itemTotal / totalBatchCost) * totalPaidBatch)
              : 0;
          paidAllocated += itemPaid;
          const itemDue = Math.max(0, itemTotal - itemPaid);

          let resolvedProductId = item.productId;
          if (resolvedProductId && nextProducts.some((p) => p.id === resolvedProductId)) {
            nextProducts = nextProducts.map((p) =>
              p.id === resolvedProductId
                ? {
                    ...p,
                    stock: p.stock + item.quantityAdded,
                    costPrice: item.unitCost > 0 ? item.unitCost : p.costPrice,
                    supplier: batch.supplier || p.supplier,
                    arrivalDate: batch.arrivalDate,
                  }
                : p
            );
          } else if (item.addToInventory && item.productName.trim()) {
            const defaultCat = prev.categories[0];
            const newProd: Product = {
              id: genId('p'),
              sku: `ARR-${Math.floor(1000 + Math.random() * 9000)}`,
              name: item.productName.trim(),
              categoryId: defaultCat?.id ?? '',
              type: defaultCat?.type ?? 'Retail Product',
              costPrice: item.unitCost,
              sellPrice: item.unitCost > 0 ? Math.round(item.unitCost * 1.25) : 0,
              stock: item.quantityAdded,
              lowStockThreshold: 2,
              supplier: batch.supplier,
              arrivalDate: batch.arrivalDate,
            };
            resolvedProductId = newProd.id;
            nextProducts = [newProd, ...nextProducts];
          }

          const logId = genId('rl');
          const storedLog: RestockLog = {
            id: logId,
            productId: resolvedProductId,
            productName: item.productName.trim(),
            quantityAdded: item.quantityAdded,
            unitCost: item.unitCost,
            totalCost: itemTotal,
            supplier: batch.supplier,
            arrivalDate: batch.arrivalDate,
            notes: batch.notes || undefined,
            paymentMethod: batch.paymentMethod,
            paidAmount: itemPaid,
            dueAmount: itemDue,
            paidNowMethod: isDue && itemPaid > 0 ? batch.paidNowMethod : undefined,
            loggedExpense: batch.logExpense && itemPaid > 0,
            createdAt: new Date().toISOString(),
          };

          nextRestockLogs = [storedLog, ...nextRestockLogs];

          if (batch.logExpense && itemPaid > 0) {
            nextCashbook = [
              {
                id: genId('cb'),
                date: batch.arrivalDate,
                createdAt: nowTimestamp(),
                type: 'Expense' as const,
                category: 'Stock Restock',
                description:
                  itemDue > 0
                    ? `Partial payment: ${item.productName.trim()} (+${item.quantityAdded} pcs from ${batch.supplier})`
                    : `Restock ${item.productName.trim()} (+${item.quantityAdded} pcs from ${batch.supplier})`,
                amount: itemPaid,
                method: isDue ? batch.paidNowMethod : (batch.paymentMethod as PaymentMethod),
                refType: 'restock' as const,
                refId: logId,
              },
              ...nextCashbook,
            ];
          }
        });

        const cleanSupName = batch.supplier.trim();
        const supExists =
          !cleanSupName ||
          prev.suppliers.some((s) => s.name.trim().toLowerCase() === cleanSupName.toLowerCase());
        const nextSuppliers = supExists
          ? prev.suppliers
          : [
              {
                id: genId('sup'),
                name: cleanSupName,
                createdAt: nowTimestamp(),
              },
              ...prev.suppliers,
            ];

        return {
          ...prev,
          products: nextProducts,
          suppliers: nextSuppliers,
          restockLogs: nextRestockLogs,
          cashbook: nextCashbook,
          auditLogs: pushAudit(
            prev,
            'Batch Stock Restocked',
            `Recorded arrival of ${items.length} products from ${batch.supplier} (${formatNPR(totalBatchCost)})`
          ),
        };
      });
      showToast(`Recorded batch arrival for ${items.length} products successfully.`);
    } else {
      const log = logOrBatchItems;
      const paymentMethod = paymentMethodOrBatch as SupplierPaymentMethod;
      setData((prev) => {
        let resolvedProductId = log.productId;
        let nextProducts = prev.products;

        if (resolvedProductId && prev.products.some((p) => p.id === resolvedProductId)) {
          nextProducts = prev.products.map((p) =>
            p.id === resolvedProductId
              ? {
                  ...p,
                  stock: p.stock + log.quantityAdded,
                  costPrice: log.unitCost > 0 ? log.unitCost : p.costPrice,
                  supplier: log.supplier || p.supplier,
                  arrivalDate: log.arrivalDate,
                }
              : p
          );
        } else if (addToInventory) {
          const defaultCat = prev.categories[0];
          const newProd: Product = {
            id: genId('p'),
            sku: `ARR-${Math.floor(1000 + Math.random() * 9000)}`,
            name: log.productName,
            categoryId: defaultCat?.id ?? '',
            type: defaultCat?.type ?? 'Retail Product',
            costPrice: log.unitCost,
            sellPrice: log.unitCost > 0 ? Math.round(log.unitCost * 1.25) : 0,
            stock: log.quantityAdded,
            lowStockThreshold: 2,
            supplier: log.supplier,
            arrivalDate: log.arrivalDate,
          };
          resolvedProductId = newProd.id;
          nextProducts = [newProd, ...prev.products];
        }

        const paidAmt = getRestockPaid({ ...log, paymentMethod });
        const dueAmt = getRestockDue({ ...log, paymentMethod, paidAmount: paidAmt });
        const cashMethod: PaymentMethod =
          paymentMethod === 'Due' ? (log.paidNowMethod ?? 'Cash') : paymentMethod;

        const nextCashbook =
          log.loggedExpense && paidAmt > 0
            ? [
                {
                  id: genId('cb'),
                  date: log.arrivalDate,
                  createdAt: nowTimestamp(),
                  type: 'Expense' as const,
                  category: 'Stock Restock',
                  description:
                    dueAmt > 0
                      ? `Partial payment: ${log.productName} (+${log.quantityAdded} pcs from ${log.supplier})`
                      : `Restock ${log.productName} (+${log.quantityAdded} pcs from ${log.supplier})`,
                  amount: paidAmt,
                  method: cashMethod,
                  refType: 'restock' as const,
                  refId: log.id,
                },
                ...prev.cashbook,
              ]
            : prev.cashbook;

        const storedLog: RestockLog = {
          ...log,
          productId: resolvedProductId,
          paymentMethod,
          paidAmount: paidAmt,
          dueAmount: dueAmt,
          loggedExpense: log.loggedExpense && paidAmt > 0,
        };

        const cleanSupName = log.supplier.trim();
        const supExists =
          !cleanSupName ||
          prev.suppliers.some((s) => s.name.trim().toLowerCase() === cleanSupName.toLowerCase());
        const nextSuppliers = supExists
          ? prev.suppliers
          : [
              {
                id: genId('sup'),
                name: cleanSupName,
                createdAt: nowTimestamp(),
              },
              ...prev.suppliers,
            ];

        const existingIdx = prev.restockLogs.findIndex((l) => l.id === log.id);
        const nextRestockLogs =
          existingIdx >= 0
            ? prev.restockLogs.map((l) => (l.id === log.id ? storedLog : l))
            : [storedLog, ...prev.restockLogs];

        return {
          ...prev,
          products: nextProducts,
          suppliers: nextSuppliers,
          restockLogs: nextRestockLogs,
          cashbook: nextCashbook,
          auditLogs: pushAudit(
            prev,
            dueAmt > 0 ? 'Stock Restocked (Due)' : 'Stock Restocked',
            `${log.productName} (+${log.quantityAdded} pcs from ${log.supplier}, ${formatNPR(log.totalCost)}${dueAmt > 0 ? `, Due ${formatNPR(dueAmt)}` : ''})`
          ),
        };
      });
      showToast('Product arrived log saved.');
    }
  };

  const handleEditRestockLog = (
    updated: RestockLog,
    paymentMethod: SupplierPaymentMethod,
    addToInventory = false
  ) => {
    if (!requirePermission('manage:restock', 'edit supplier restock logs')) return;
    setData((prev) => {
      const oldLog = prev.restockLogs.find((l) => l.id === updated.id);
      if (!oldLog) return prev;

      let resolvedProductId = updated.productId;
      let nextProducts = [...prev.products];

      // Create new inventory item on edit if requested and not yet linked
      if (!resolvedProductId && addToInventory) {
        const defaultCat = prev.categories[0];
        const newProd: Product = {
          id: genId('p'),
          sku: `ARR-${Math.floor(1000 + Math.random() * 9000)}`,
          name: updated.productName,
          categoryId: defaultCat?.id ?? '',
          type: defaultCat?.type ?? 'Retail Product',
          costPrice: updated.unitCost,
          sellPrice: updated.unitCost > 0 ? Math.round(updated.unitCost * 1.25) : 0,
          stock: updated.quantityAdded,
          lowStockThreshold: 2,
          supplier: updated.supplier,
          arrivalDate: updated.arrivalDate,
        };
        resolvedProductId = newProd.id;
        nextProducts = [newProd, ...nextProducts];
      } else {
        const latestForTarget = resolvedProductId
          ? [...prev.restockLogs]
              .filter((l) => l.productId === resolvedProductId || l.id === updated.id)
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
          : undefined;
        const isLatestForProduct = latestForTarget?.id === updated.id;

        nextProducts = nextProducts.map((p) => {
          if (
            oldLog.productId &&
            resolvedProductId &&
            oldLog.productId === resolvedProductId &&
            p.id === resolvedProductId
          ) {
            const stockDelta = updated.quantityAdded - oldLog.quantityAdded;
            return {
              ...p,
              stock: Math.max(0, p.stock + stockDelta),
              ...(isLatestForProduct
                ? {
                    costPrice: updated.unitCost > 0 ? updated.unitCost : p.costPrice,
                    supplier: updated.supplier || p.supplier,
                    arrivalDate: updated.arrivalDate,
                  }
                : {}),
            };
          }
          if (oldLog.productId && p.id === oldLog.productId) {
            return { ...p, stock: Math.max(0, p.stock - oldLog.quantityAdded) };
          }
          if (resolvedProductId && p.id === resolvedProductId) {
            return {
              ...p,
              stock: Math.max(0, p.stock + updated.quantityAdded),
              costPrice: updated.unitCost > 0 ? updated.unitCost : p.costPrice,
              supplier: updated.supplier || p.supplier,
              arrivalDate: updated.arrivalDate,
            };
          }
          return p;
        });
      }

      const paidAmt = getRestockPaid({ ...updated, paymentMethod });
      const dueAmt = getRestockDue({ ...updated, paymentMethod, paidAmount: paidAmt });
      const cashMethod: PaymentMethod =
        paymentMethod === 'Due' ? (updated.paidNowMethod ?? 'Cash') : paymentMethod;

      const storedLog: RestockLog = {
        ...updated,
        productId: resolvedProductId,
        paymentMethod,
        paidAmount: paidAmt,
        dueAmount: dueAmt,
        loggedExpense: updated.loggedExpense && paidAmt > 0,
        editedAt: nowTimestamp(),
      };

      const nextRestockLogs = prev.restockLogs.map((l) =>
        l.id === updated.id ? storedLog : l
      );

      // Sync linked Cashbook expense entry
      const existingEntryIdx = prev.cashbook.findIndex(
        (c) => c.refType === 'restock' && c.refId === updated.id
      );
      let nextCashbook = [...prev.cashbook];
      const desc =
        dueAmt > 0
          ? `Partial payment: ${updated.productName} (+${updated.quantityAdded} pcs from ${updated.supplier})`
          : `Restock ${updated.productName} (+${updated.quantityAdded} pcs from ${updated.supplier})`;

      if (updated.loggedExpense && paidAmt > 0) {
        if (existingEntryIdx >= 0) {
          nextCashbook[existingEntryIdx] = {
            ...nextCashbook[existingEntryIdx],
            date: updated.arrivalDate,
            description: desc,
            amount: paidAmt,
            method: cashMethod,
          };
        } else {
          nextCashbook = [
            {
              id: genId('cb'),
              date: updated.arrivalDate,
              createdAt: nowTimestamp(),
              type: 'Expense',
              category: 'Stock Restock',
              description: desc,
              amount: paidAmt,
              method: cashMethod,
              refType: 'restock',
              refId: updated.id,
            },
            ...nextCashbook,
          ];
        }
      } else if (existingEntryIdx >= 0) {
        nextCashbook.splice(existingEntryIdx, 1);
      }

      const cleanSupName = updated.supplier.trim();
      const supExists =
        !cleanSupName ||
        prev.suppliers.some((s) => s.name.trim().toLowerCase() === cleanSupName.toLowerCase());
      const nextSuppliers = supExists
        ? prev.suppliers
        : [
            {
              id: genId('sup'),
              name: cleanSupName,
              createdAt: nowTimestamp(),
            },
            ...prev.suppliers,
          ];

      return {
        ...prev,
        products: nextProducts,
        suppliers: nextSuppliers,
        restockLogs: nextRestockLogs,
        cashbook: nextCashbook,
        auditLogs: pushAudit(
          prev,
          'Supplier Log Edited (Owner)',
          `${updated.productName} (+${updated.quantityAdded} pcs from ${updated.supplier}, ${formatNPR(updated.totalCost)}${dueAmt > 0 ? `, Due ${formatNPR(dueAmt)}` : ''})`
        ),
      };
    });
    showToast('Supplier restock log updated.');
  };

  const handlePaySupplierDue = (
    logId: string,
    amount: number,
    method: PaymentMethod,
    date: string
  ) => {
    if (!requirePermission('manage:suppliers', 'record supplier payments')) return;
    setData((prev) => {
      const target = prev.restockLogs.find((l) => l.id === logId);
      if (!target) return prev;
      const currentDue = getRestockDue(target);
      const pay = Math.min(currentDue, Math.max(0, amount));
      if (pay <= 0) return prev;
      const nextPaid = getRestockPaid(target) + pay;
      const nextDue = Math.max(0, currentDue - pay);

      const nextLogs = prev.restockLogs.map((l) =>
        l.id === logId
          ? {
              ...l,
              paidAmount: nextPaid,
              dueAmount: nextDue,
              settledAt: nextDue === 0 ? nowTimestamp() : l.settledAt,
              settledMethod: method,
            }
          : l
      );

      const nextCashbook = [
        {
          id: genId('cb'),
          date: date || todayISO(),
          createdAt: nowTimestamp(),
          type: 'Expense' as const,
          category: 'Supplier Payment',
          description: `Supplier due paid to ${target.supplier} (${target.productName})`,
          amount: pay,
          method,
          refType: 'supplier_payment' as const,
          refId: logId,
        },
        ...prev.cashbook,
      ];

      return {
        ...prev,
        restockLogs: nextLogs,
        cashbook: nextCashbook,
        auditLogs: pushAudit(
          prev,
          'Supplier Due Paid (Owner)',
          `${formatNPR(pay)} to ${target.supplier} via ${method} (${nextDue === 0 ? 'Settled' : `Rem. ${formatNPR(nextDue)}`})`
        ),
      };
    });
    showToast(`Recorded ${formatNPR(amount)} supplier payment via ${method}.`);
  };

  const handleDeleteRestockLog = (logId: string) => {
    if (!requirePermission('manage:restock', 'remove supplier restock logs')) return;
    setData((prev) => {
      const target = prev.restockLogs.find((l) => l.id === logId);
      if (!target) return prev;

      const nextProducts = prev.products.map((p) =>
        p.id === target.productId
          ? { ...p, stock: Math.max(0, p.stock - target.quantityAdded) }
          : p
      );

      const nextCashbook = prev.cashbook.filter(
        (c) => !((c.refType === 'restock' || c.refType === 'supplier_payment') && c.refId === logId)
      );

      return {
        ...prev,
        products: nextProducts,
        restockLogs: prev.restockLogs.filter((l) => l.id !== logId),
        cashbook: nextCashbook,
        auditLogs: pushAudit(
          prev,
          'Supplier Log Removed (Owner)',
          `${target.productName} (-${target.quantityAdded} pcs from ${target.supplier}, ${formatNPR(target.totalCost)})`
        ),
      };
    });
    showToast('Supplier restock log removed.');
  };

  // --- POS & Live Sales Handlers ---
  const handleCompleteSale = (sale: Sale) => {
    setData((prev) => {
      // Deduct stock for retail/part items sold directly
      const nextProducts = prev.products.map((p) => {
        const soldQty = sale.items
          .filter((i) => i.kind === 'product' && i.refId === p.id)
          .reduce((s, i) => s + i.qty, 0);
        return soldQty > 0 ? { ...p, stock: Math.max(0, p.stock - soldQty) } : p;
      });

      // Mark repair tickets linked to this sale as Delivered + invoiced
      const repairIds = new Set(sale.items.filter((i) => i.kind === 'repair').map((i) => i.refId));
      const nextRepairs = prev.repairs.map((r) =>
        repairIds.has(r.id)
          ? {
              ...r,
              status: 'Delivered' as RepairStatus,
              posSaleId: sale.id,
              deliveredAt: r.deliveredAt || nowTimestamp(),
              updatedAt: nowTimestamp(),
            }
          : r
      );

      // Sync each payment method split separately to Cashbook
      const newCashbookEntries: CashbookEntry[] = sale.payments
        .filter((p) => p.amount > 0)
        .map((p) => ({
          id: genId('cb'),
          date: sale.date,
          createdAt: nowTimestamp(),
          type: 'Income' as const,
          category: 'POS Sale',
          description: `${sale.invoiceNo} — ${sale.customerName}${sale.description ? ` · ${sale.description}` : ''}${sale.payments.length > 1 ? ` (${p.method})` : ''}${sale.dueAmount > 0 ? ' (Partial)' : ''}`,
          amount: p.amount,
          method: p.method,
          refType: 'sale' as const,
          refId: sale.id,
        }));

      const nextCashbook = [...newCashbookEntries, ...prev.cashbook];

      return {
        ...prev,
        products: nextProducts,
        repairs: nextRepairs,
        sales: [sale, ...prev.sales],
        cashbook: nextCashbook,
      };
    });
    showToast(`Invoice ${sale.invoiceNo} completed.`);
  };

  const handleCollectDue = (
    saleId: string,
    splits: { method: PaymentMethod; amount: number }[]
  ) => {
    const cleanSplits = splits.filter((sp) => sp.amount > 0);
    const totalCollected = cleanSplits.reduce((s, sp) => s + sp.amount, 0);
    if (totalCollected <= 0) return;

    setData((prev) => {
      const target = prev.sales.find((s) => s.id === saleId);
      if (!target) return prev;
      const today = todayISO();
      const now = nowTimestamp();

      const newPayments = cleanSplits.map((sp) => ({
        id: genId('pay'),
        amount: sp.amount,
        method: sp.method,
        date: today,
        note: 'Udhar due collected',
      }));

      const newCashEntries: CashbookEntry[] = cleanSplits.map((sp) => ({
        id: genId('cb'),
        date: today,
        createdAt: now,
        type: 'Income',
        category: 'Due Collection',
        description: `Due collected · ${target.invoiceNo} — ${target.customerName}${cleanSplits.length > 1 ? ` (${sp.method})` : ''}`,
        amount: sp.amount,
        method: sp.method,
        refType: 'due_collection',
        refId: saleId,
      }));

      const summary = cleanSplits.map((sp) => `${sp.method} ${formatNPR(sp.amount)}`).join(' + ');

      return {
        ...prev,
        sales: prev.sales.map((s) =>
          s.id === saleId
            ? {
                ...s,
                paidAmount: s.paidAmount + totalCollected,
                dueAmount: Math.max(0, s.dueAmount - totalCollected),
                payments: [...s.payments, ...newPayments],
              }
            : s
        ),
        cashbook: [...newCashEntries, ...prev.cashbook],
        auditLogs: pushAudit(
          prev,
          'Udhar Due Collected',
          `${target.invoiceNo} · ${summary}`
        ),
      };
    });
    showToast(`Collected ${formatNPR(totalCollected)} and synced to Cashbook.`);
  };

  const handleVoidSale = (saleId: string, reason: string) => {
    if (!requirePermission('void:sale', 'void invoices')) return;
    setData((prev) => {
      const target = prev.sales.find((s) => s.id === saleId);
      if (!target || target.voided) return prev;

      const nextProducts = prev.products.map((p) => {
        const qtyToRestore = target.items
          .filter((i) => i.kind === 'product' && i.refId === p.id)
          .reduce((s, i) => s + i.qty, 0);
        return qtyToRestore > 0 ? { ...p, stock: p.stock + qtyToRestore } : p;
      });

      const nextRepairs = prev.repairs.map((r) =>
        r.posSaleId === saleId ? { ...r, posSaleId: undefined, status: 'Ready for Pickup' as RepairStatus } : r
      );

      // Reverse each payment method amount separately
      const reversalByMethod = new Map<PaymentMethod, number>();
      if (target.payments.length > 0) {
        for (const p of target.payments) {
          reversalByMethod.set(p.method, (reversalByMethod.get(p.method) || 0) + p.amount);
        }
      } else if (target.paidAmount > 0) {
        reversalByMethod.set(target.paymentMethod, target.paidAmount);
      }

      const today = todayISO();
      const now = nowTimestamp();
      const reversalEntries: CashbookEntry[] = Array.from(reversalByMethod.entries()).map(
        ([method, amt]) => ({
          id: genId('cb'),
          date: today,
          createdAt: now,
          type: 'Expense' as const,
          category: 'Other Expense',
          description: `Void reversal · ${target.invoiceNo} (${reason})`,
          amount: amt,
          method,
          refType: 'sale' as const,
          refId: saleId,
        })
      );

      return {
        ...prev,
        products: nextProducts,
        repairs: nextRepairs,
        sales: prev.sales.map((s) =>
          s.id === saleId
            ? { ...s, voided: true, voidReason: reason, voidedAt: now, dueAmount: 0 }
            : s
        ),
        cashbook: [...reversalEntries, ...prev.cashbook],
        auditLogs: pushAudit(prev, 'Sale Voided (Owner)', `${target.invoiceNo} — ${reason}`),
      };
    });
    showToast('Sale voided, stock restored, and reversal logged.');
  };

  const handleEditSale = (updated: Sale) => {
    if (!requirePermission('edit:sale', 'edit invoices')) return;
    setData((prev) => {
      const target = prev.sales.find((s) => s.id === updated.id);
      if (!target) return prev;
      const now = nowTimestamp();

      // Voided invoices: allow owner to edit metadata without touching stock or Cashbook
      if (target.voided) {
        return {
          ...prev,
          sales: prev.sales.map((s) =>
            s.id === updated.id ? { ...updated, voided: true, dueAmount: 0, editedAt: now } : s
          ),
          auditLogs: pushAudit(
            prev,
            'Voided Invoice Edited (Owner)',
            `${target.invoiceNo !== updated.invoiceNo ? `${target.invoiceNo} → ${updated.invoiceNo}` : updated.invoiceNo} · ${updated.customerName}`
          ),
        };
      }

      // Stock delta: restore old sold product quantities, then deduct new ones
      const deltaMap: Record<string, number> = {};
      for (const item of target.items) {
        if (item.kind === 'product') {
          deltaMap[item.refId] = (deltaMap[item.refId] || 0) + item.qty;
        }
      }
      for (const item of updated.items) {
        if (item.kind === 'product') {
          deltaMap[item.refId] = (deltaMap[item.refId] || 0) - item.qty;
        }
      }
      const nextProducts = prev.products.map((p) => {
        const d = deltaMap[p.id] || 0;
        return d === 0 ? p : { ...p, stock: Math.max(0, p.stock + d) };
      });

      // Unlink repairs removed from this invoice
      const nextRepairIds = new Set(
        updated.items.filter((i) => i.kind === 'repair').map((i) => i.refId)
      );
      const nextRepairs = prev.repairs.map((r) =>
        r.posSaleId === updated.id && !nextRepairIds.has(r.id)
          ? { ...r, posSaleId: undefined, status: 'Ready for Pickup' as RepairStatus }
          : r
      );

      // Sync Cashbook Income entries tied to this sale
      const preservedCashbook = prev.cashbook.filter(
        (c) =>
          !(
            c.type === 'Income' &&
            (c.refType === 'sale' || c.refType === 'due_collection') &&
            c.refId === updated.id
          )
      );
      const replacementCashEntries: CashbookEntry[] = updated.payments
        .filter((p) => p.amount > 0)
        .map((p) => ({
          id: genId('cb'),
          date: updated.date,
          createdAt: now,
          type: 'Income' as const,
          category: 'POS Sale',
          description: `${updated.invoiceNo} — ${updated.customerName}${updated.description ? ` · ${updated.description}` : ''}${updated.payments.length > 1 ? ` (${p.method})` : ''}${updated.dueAmount > 0 ? ' (Partial)' : ''}`,
          amount: p.amount,
          method: p.method,
          refType: 'sale' as const,
          refId: updated.id,
        }));

      const paymentSummary = updated.payments
        .filter((p) => p.amount > 0)
        .map((p) => `${p.method} ${formatNPR(p.amount)}`)
        .join(' + ');

      return {
        ...prev,
        products: nextProducts,
        repairs: nextRepairs,
        sales: prev.sales.map((s) =>
          s.id === updated.id ? { ...updated, editedAt: now } : s
        ),
        cashbook: [...replacementCashEntries, ...preservedCashbook],
        auditLogs: pushAudit(
          prev,
          'Sale Edited (Owner)',
          `${target.invoiceNo !== updated.invoiceNo ? `${target.invoiceNo} → ${updated.invoiceNo}` : updated.invoiceNo} · ${updated.customerName} · Total ${formatNPR(updated.total)}${paymentSummary ? ` (${paymentSummary})` : ''}`
        ),
      };
    });
    showToast('Sale record updated and synced.');
  };

  const handleDeleteSale = (
    saleId: string,
    options: { restoreStock: boolean; removeCashbook: boolean }
  ) => {
    if (!requirePermission('delete:sale', 'delete invoices')) return;
    let deletedInvoiceNo = '';
    setData((prev) => {
      const target = prev.sales.find((s) => s.id === saleId);
      if (!target) return prev;
      deletedInvoiceNo = target.invoiceNo;

      const nextProducts =
        options.restoreStock && !target.voided
          ? prev.products.map((p) => {
              const qtyToRestore = target.items
                .filter((i) => i.kind === 'product' && i.refId === p.id)
                .reduce((s, i) => s + i.qty, 0);
              return qtyToRestore > 0 ? { ...p, stock: p.stock + qtyToRestore } : p;
            })
          : prev.products;

      const nextRepairs = prev.repairs.map((r) =>
        r.posSaleId === saleId
          ? { ...r, posSaleId: undefined, status: 'Ready for Pickup' as RepairStatus }
          : r
      );

      const nextCashbook = options.removeCashbook
        ? prev.cashbook.filter(
            (c) =>
              !(
                (c.refType === 'sale' || c.refType === 'due_collection') &&
                c.refId === saleId
              )
          )
        : prev.cashbook;

      return {
        ...prev,
        products: nextProducts,
        repairs: nextRepairs,
        sales: prev.sales.filter((s) => s.id !== saleId),
        cashbook: nextCashbook,
        auditLogs: pushAudit(
          prev,
          'Sale Invoice Deleted (Owner)',
          `${target.invoiceNo} · ${target.customerName} · Total ${formatNPR(target.total)}${options.restoreStock && !target.voided ? ' · stock restored' : ''}${options.removeCashbook ? ' · cashbook removed' : ''}`
        ),
      };
    });
    showToast(`Invoice ${deletedInvoiceNo || ''} deleted permanently.`);
  };

  // --- Cashbook Handlers ---
  const handleAddCashbookEntries = (entries: CashbookEntry[]) => {
    if (entries.length === 0) return;
    setData((prev) => ({
      ...prev,
      cashbook: [...entries, ...prev.cashbook],
    }));
    const total = entries.reduce((s, e) => s + e.amount, 0);
    const kind = entries[0].type;
    showToast(
      entries.length > 1
        ? `${kind} of ${formatNPR(total)} logged across ${entries.length} methods.`
        : `${kind} of ${formatNPR(total)} logged.`
    );
  };

  const handleDeleteCashbook = (entryId: string) => {
    setData((prev) => ({
      ...prev,
      cashbook: prev.cashbook.filter((c) => c.id !== entryId),
      auditLogs: pushAudit(prev, 'Cashbook Entry Deleted', entryId),
    }));
    showToast('Cashbook entry removed.');
  };

  // --- Staff & Role Handlers (Owner Only) ---
  const handleSaveStaff = (member: StaffMember, isNew: boolean) => {
    if (!requirePermission('manage:staff', 'manage staff')) return;
    setData((prev) => ({
      ...prev,
      staff: isNew
        ? [...prev.staff, member]
        : prev.staff.map((s) => (s.id === member.id ? member : s)),
      auditLogs: pushAudit(prev, isNew ? 'Staff Added' : 'Staff Updated', member.name),
    }));
    showToast(isNew ? `${member.name} added to staff.` : `${member.name} updated.`);
  };

  const handleDeleteStaff = (staffId: string) => {
    if (!requirePermission('manage:staff', 'remove staff')) return;
    setData((prev) => {
      const target = prev.staff.find((s) => s.id === staffId);
      return {
        ...prev,
        staff: prev.staff.filter((s) => s.id !== staffId),
        auditLogs: pushAudit(prev, 'Staff Removed', target?.name || staffId),
      };
    });
    showToast('Staff member removed.');
  };

  const handleUpdateStaffRole = (staffId: string, roleId: string) => {
    if (!requirePermission('manage:staff', 'update staff roles')) return;
    setData((prev) => {
      const member = prev.staff.find((s) => s.id === staffId);
      const role = prev.roles.find((r) => r.id === roleId);
      return {
        ...prev,
        staff: prev.staff.map((s) => (s.id === staffId ? { ...s, roleId } : s)),
        auditLogs: pushAudit(
          prev,
          'Role Changed (Owner)',
          `${member?.name ?? staffId} → ${role?.name ?? roleId}`
        ),
      };
    });
    showToast('Staff role updated.');
  };

  const handleSetAttendance = (
    staffId: string,
    bsDateKey: string,
    status: AttendanceStatus
  ) => {
    if (!requirePermission('manage:staff', 'mark attendance')) return;
    setData((prev) => ({
      ...prev,
      attendance: {
        ...prev.attendance,
        [staffId]: {
          ...(prev.attendance[staffId] || {}),
          [bsDateKey]: status,
        },
      },
    }));
  };

  const handleUpdateWeeklyOff = (staffId: string, days: number[]) => {
    if (!requirePermission('manage:staff', 'update weekly off schedule')) return;
    setData((prev) => {
      const member = prev.staff.find((s) => s.id === staffId);
      const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const label = days.length > 0 ? days.map((d) => dayLabels[d]).join(', ') : 'None';
      return {
        ...prev,
        staff: prev.staff.map((s) =>
          s.id === staffId ? { ...s, weeklyOffDays: [...days].sort((a, b) => a - b) } : s
        ),
        auditLogs: pushAudit(
          prev,
          'Weekly Off Updated',
          `${member?.name ?? staffId} → ${label}`
        ),
      };
    });
    showToast('Weekly off schedule updated.');
  };

  const handleUpdatePayMode = (staffId: string, mode: 'monthly' | 'daily') => {
    if (!requirePermission('manage:staff', 'update pay mode')) return;
    setData((prev) => {
      const member = prev.staff.find((s) => s.id === staffId);
      return {
        ...prev,
        staff: prev.staff.map((s) => (s.id === staffId ? { ...s, payMode: mode } : s)),
        auditLogs: pushAudit(
          prev,
          'Salary Mode Switched',
          `${member?.name ?? staffId} → ${mode === 'monthly' ? 'Monthly Salary' : 'Daily Wage'}`
        ),
      };
    });
    showToast(`Switched to ${mode === 'monthly' ? 'Monthly Salary' : 'Daily Wage'} mode.`);
  };

  const handleLogAdvance = (staffId: string, amount: number, method: PaymentMethod, syncCashbook: boolean) => {
    if (!requirePermission('manage:staff', 'log staff advances')) return;
    setData((prev) => {
      const member = prev.staff.find((s) => s.id === staffId);
      if (!member) return prev;
      return {
        ...prev,
        staff: prev.staff.map((s) =>
          s.id === staffId ? { ...s, advances: s.advances + amount } : s
        ),
        cashbook: syncCashbook
          ? [
              {
                id: genId('cb'),
                date: todayISO(),
                createdAt: nowTimestamp(),
                type: 'Expense',
                category: 'Staff Advance',
                description: `Peski advance to ${member.name}`,
                amount,
                method,
                refType: 'salary_advance',
                refId: staffId,
              },
              ...prev.cashbook,
            ]
          : prev.cashbook,
        auditLogs: pushAudit(prev, 'Peski Advance Logged', `${member.name} · ${formatNPR(amount)}`),
      };
    });
    showToast(`Logged ${formatNPR(amount)} advance (peski).`);
  };

  const handleSettleSalary = (staffId: string, amount: number, method: PaymentMethod, syncCashbook: boolean) => {
    if (!requirePermission('manage:staff', 'settle staff salaries')) return;
    setData((prev) => {
      const member = prev.staff.find((s) => s.id === staffId);
      if (!member) return prev;
      return {
        ...prev,
        staff: prev.staff.map((s) =>
          s.id === staffId ? { ...s, paidAmount: s.paidAmount + amount } : s
        ),
        cashbook: syncCashbook
          ? [
              {
                id: genId('cb'),
                date: todayISO(),
                createdAt: nowTimestamp(),
                type: 'Expense',
                category: 'Salary Payment',
                description: `Salary payment to ${member.name}`,
                amount,
                method,
                refType: 'salary_payment',
                refId: staffId,
              },
              ...prev.cashbook,
            ]
          : prev.cashbook,
        auditLogs: pushAudit(prev, 'Salary Paid', `${member.name} · ${formatNPR(amount)}`),
      };
    });
    showToast(`Recorded salary payment of ${formatNPR(amount)}.`);
  };

  const handleAddRole = (role: Role) => {
    if (!requirePermission('manage:staff', 'add roles')) return;
    setData((prev) => ({
      ...prev,
      roles: [...prev.roles, role],
      auditLogs: pushAudit(prev, 'Role Added (Owner)', role.name),
    }));
    showToast(`Role "${role.name}" created.`);
  };

  const handleRenameRole = (roleId: string, newName: string) => {
    if (!requirePermission('manage:staff', 'rename roles')) return;
    setData((prev) => ({
      ...prev,
      roles: prev.roles.map((r) => (r.id === roleId ? { ...r, name: newName } : r)),
      auditLogs: pushAudit(prev, 'Role Renamed (Owner)', newName),
    }));
    showToast(`Role renamed to "${newName}".`);
  };

  const handleDeleteRole = (roleId: string, reassignRoleId: string) => {
    if (!requirePermission('manage:staff', 'remove roles')) return;
    setData((prev) => {
      const target = prev.roles.find((r) => r.id === roleId);
      return {
        ...prev,
        staff: prev.staff.map((s) =>
          s.roleId === roleId ? { ...s, roleId: reassignRoleId } : s
        ),
        roles: prev.roles.filter((r) => r.id !== roleId),
        auditLogs: pushAudit(prev, 'Role Removed (Owner)', target?.name || roleId),
      };
    });
    showToast('Role removed and staff reassigned.');
  };

  // --- Settings & Backup Logs ---
  const handleUpdateSettings = (patch: Partial<ShopSettings>, auditNote?: string) => {
    if (!requirePermission('manage:settings', 'update shop settings')) return;
    // Do not allow raw ownerPin edits via generic settings update
    const { ownerPin: _ignoredPin, ownerPinHash: _ignoredHash, ownerPinSalt: _ignoredSalt, ...safePatch } = patch;
    setData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...safePatch },
      auditLogs: auditNote ? pushAudit(prev, 'Settings Updated', auditNote) : prev.auditLogs,
    }));
  };

  const handleLogBackup = (
    type: 'CSV Export' | 'Google Sheets Sync',
    detail: string,
    status: 'Success' | 'Failed'
  ) => {
    setData((prev) => ({
      ...prev,
      backupLogs: [
        { id: genId('bk'), timestamp: nowTimestamp(), type, detail, status },
        ...prev.backupLogs,
      ],
    }));
  };

  const handleAddProductToCart = (productId: string) => {
    const prod = data.products.find((p) => p.id === productId);
    if (!prod) return;
    if (prod.stock <= 0) {
      showToast(`${prod.name} is out of stock.`, 'error');
      return;
    }
    const existing = cart.find((i) => i.kind === 'product' && i.refId === prod.id);
    if (existing && existing.qty >= prod.stock) {
      showToast(`All ${prod.stock} available units of ${prod.name} are already in cart.`, 'error');
      return;
    }
    const nextQty = existing ? existing.qty + 1 : 1;
    setCart((prev) => {
      const found = prev.find((i) => i.kind === 'product' && i.refId === prod.id);
      if (found) {
        if (found.qty >= prod.stock) return prev;
        return prev.map((i) =>
          i.kind === 'product' && i.refId === prod.id ? { ...i, qty: i.qty + 1 } : i
        );
      }
      return [
        ...prev,
        {
          kind: 'product',
          refId: prod.id,
          name: prod.name,
          qty: 1,
          unitPrice: prod.sellPrice,
          unitCost: prod.costPrice,
        },
      ];
    });
    showToast(`Added "${prod.name}" to cart (${nextQty} in cart).`);
  };

  const cartItemCount = cart.reduce((sum, i) => sum + i.qty, 0);
  const pendingRepairsCount = data.repairs.filter((r) => r.status !== 'Delivered').length;
  const lowStockCount = data.products.filter((p) => p.stock <= p.lowStockThreshold).length;
  // Keep Owner menu item always visible in navigation (gated if non-owner opens it)
  const visibleNavItems = ownerUnlocked
    ? NAV_ITEMS
    : NAV_ITEMS.filter((item) => item.id !== 'staff' && item.id !== 'cashbook' && item.id !== 'backup');

  const customMenus = data.customMenus || [];
  const visibleCustomMenus = customMenus.filter(
    (m) => m.visibleTo === 'all' || ownerUnlocked
  );

  const isCustomView = activeView.startsWith('custom_menu_');
  const activeCustomMenu = isCustomView
    ? customMenus.find((m) => m.id === activeView.replace('custom_menu_', ''))
    : undefined;
  const activeStandardNav = visibleNavItems.find((n) => n.id === activeView);
  const activeNavLabel = isCustomView
    ? activeCustomMenu?.label || 'Custom Menu'
    : activeStandardNav?.label || 'Dashboard';

  const renderMobileDrawer = () => (
    <div className="flex flex-col h-full bg-slate-900 text-white">
      {/* Brand Header */}
      <div className="px-5 h-14 flex items-center justify-between border-b border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveView('dashboard');
            setMobileMenuOpen(false);
          }}
          className="flex items-center gap-2.5 min-w-0"
        >
          {data.settings.profilePhoto ? (
            <img
              src={data.settings.profilePhoto}
              alt="Shop profile"
              className="w-7 h-7 rounded-lg object-cover shrink-0 border border-slate-700"
            />
          ) : (
            <div className="w-7 h-7 rounded-lg bg-blue-700 flex items-center justify-center font-bold text-xs shrink-0 text-white">
              {(data.settings.shopName || 'EF').slice(0, 2).toUpperCase()}
            </div>
          )}
          <span className="font-display text-base font-bold tracking-tight text-white truncate">
            {data.settings.shopName || 'ElectroFix Pro'}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="p-1.5 text-slate-400 hover:text-white rounded-md"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider px-3 pb-1">
          Workspace Modules
        </div>
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          const count =
            item.id === 'repairs'
              ? pendingRepairsCount
              : item.id === 'inventory'
              ? lowStockCount
              : item.id === 'pos'
              ? cartItemCount
              : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveView(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {count > 0 && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isActive
                      ? 'text-blue-100'
                      : item.id === 'inventory'
                      ? 'text-amber-400'
                      : 'text-slate-400'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}

        {/* Custom Menus Section */}
        {visibleCustomMenus.length > 0 && (
          <div className="pt-3 border-t border-slate-800/80 mt-2">
            <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider px-3 pb-1">
              Custom Menus
            </div>
            {visibleCustomMenus.map((m) => {
              const IconComp = MENU_ICONS[m.iconName || 'FileText'] || FileText;
              const isActive = activeView === `custom_menu_${m.id}`;

              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (m.type === 'external_link' && m.url) {
                      window.open(m.url, '_blank', 'noopener,noreferrer');
                    } else if (m.type === 'quick_link' && m.targetView) {
                      setActiveView(m.targetView);
                    } else {
                      setActiveView(`custom_menu_${m.id}`);
                    }
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <IconComp className="w-4 h-4 shrink-0" />
                    <span className="truncate">{m.label}</span>
                  </span>
                  {m.type === 'external_link' && (
                    <ExternalLink className="w-3.5 h-3.5 opacity-60 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Owner Add Menu Button */}
        {ownerUnlocked && (
          <div className="pt-3 px-1">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setEditingCustomMenu(null);
                setCustomMenuModalOpen(true);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-blue-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>+ Add Custom Menu</span>
            </button>
          </div>
        )}
      </nav>

      {/* Drawer Footer */}
      <div className="p-4 border-t border-slate-800 space-y-2.5 shrink-0">
        {ownerUnlocked && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExportJSON}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Backup
            </button>
            <button
              type="button"
              onClick={handleTriggerRestore}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Restore
            </button>
          </div>
        )}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="min-w-0 px-1">
            <div className="text-xs font-semibold text-white truncate">
              {authSession?.displayName || 'Staff'}
            </div>
            <div className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">
              {authSession?.role === 'owner' ? 'Full Access' : 'Limited Access'}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  if (!authSession) {
    return (
      <>
        <LoginView
          settings={data.settings}
          onLogin={handleAuthenticate}
        />
        {toast && (
          <div
            role="status"
            className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium border ${
              toast.kind === 'error'
                ? 'bg-red-700 text-white border-red-800'
                : 'bg-slate-900 text-white border-slate-800'
            }`}
          >
            {toast.message}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f6f8] text-slate-900">
      {/* Hidden JSON Restore Input */}
      <input
        ref={restoreInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={handleRestoreFile}
      />

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[280px] max-w-[84vw] h-full shadow-2xl">
            {renderMobileDrawer()}
          </aside>
        </div>
      )}

      {/* Top Header Row (Brand Wordmark + Owner & Session Actions) */}
      <header className="sticky top-0 z-40 h-14 bg-slate-900 border-b border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 text-white shadow-xs">
        {/* Left: Mobile hamburger + Shop Wordmark */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden p-1.5 -ml-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setActiveView('dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-95 transition-opacity"
          >
            {data.settings.profilePhoto ? (
              <img
                src={data.settings.profilePhoto}
                alt="Shop profile"
                className="w-7 h-7 rounded-lg object-cover shrink-0 border border-slate-700"
              />
            ) : (
              <div className="w-7 h-7 rounded-lg bg-blue-700 flex items-center justify-center font-bold text-xs shrink-0 text-white">
                {(data.settings.shopName || 'EF').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex items-baseline gap-2">
              <span className="font-display text-base font-bold tracking-tight text-white truncate">
                {data.settings.shopName || 'ElectroFix Pro'}
              </span>
              <span className="text-[11px] text-slate-400 hidden sm:inline truncate">
                Electronics ERP &amp; POS
              </span>
            </div>
          </button>
        </div>

        {/* Right: Quick Backup / Owner Auth / User Session / Sign Out */}
        <div className="flex items-center gap-2 shrink-0">
          {ownerUnlocked && (
            <div className="hidden md:flex items-center gap-1.5 mr-1 border-r border-slate-700/80 pr-2">
              <button
                type="button"
                onClick={handleExportJSON}
                title="Backup Local Database to JSON"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 hover:text-white rounded-md transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Backup</span>
              </button>
              <button
                type="button"
                onClick={handleTriggerRestore}
                title="Restore Database from JSON"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 hover:text-white rounded-md transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Restore</span>
              </button>
            </div>
          )}

          {ownerUnlocked && (
            <button
              type="button"
              onClick={() => setActiveView('owner')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-700/50 transition-colors whitespace-nowrap"
              title="Open Admin Management Panel"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Admin Panel ({authSession?.displayName || 'Admin'})</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 hover:text-white rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Horizontal Navigation Menu Strip */}
      <nav aria-label="Main horizontal navigation" className="sticky top-14 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 shadow-xs">
        <div className="flex items-center justify-between gap-3 py-2">
          {/* Scrollable list of horizontal navigation pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 min-w-0">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              const count =
                item.id === 'repairs'
                  ? pendingRepairsCount
                  : item.id === 'inventory'
                  ? lowStockCount
                  : item.id === 'pos'
                  ? cartItemCount
                  : 0;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-blue-700 text-white shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                  {count > 0 && (
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.2 rounded-full tabular-nums ${
                        isActive
                          ? 'bg-blue-800 text-blue-100'
                          : item.id === 'inventory'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Custom Menus Added by Owner */}
            {visibleCustomMenus.map((m) => {
              const IconComp = MENU_ICONS[m.iconName || 'FileText'] || FileText;
              const isActive = activeView === `custom_menu_${m.id}`;

              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    if (m.type === 'external_link' && m.url) {
                      window.open(m.url, '_blank', 'noopener,noreferrer');
                    } else if (m.type === 'quick_link' && m.targetView) {
                      setActiveView(m.targetView);
                    } else {
                      setActiveView(`custom_menu_${m.id}`);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
                    isActive
                      ? 'bg-blue-700 text-white border-blue-700 shadow-xs font-semibold'
                      : 'text-slate-700 bg-slate-50/70 border-slate-200/80 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                  title={`${m.label} (${m.type === 'custom_page' ? 'Page' : m.type === 'external_link' ? 'Web Link' : 'Shortcut'})`}
                >
                  <IconComp className="w-3.5 h-3.5 shrink-0" />
                  <span>{m.label}</span>
                  {m.type === 'external_link' && (
                    <ExternalLink className="w-3 h-3 opacity-60 ml-0.5" />
                  )}
                </button>
              );
            })}

            {/* Owner: Add Menu Button Directly on Horizontal Navigation */}
            {ownerUnlocked && (
              <button
                type="button"
                onClick={() => {
                  setEditingCustomMenu(null);
                  setCustomMenuModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors whitespace-nowrap shrink-0"
                title="Add custom menu, guidelines page, or external web link"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Add Menu</span>
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Main Content Canvas */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {activeView === 'dashboard' && (
            <DashboardView
              data={data}
              ownerUnlocked={ownerUnlocked}
              cart={cart}
              onAddToCart={handleAddProductToCart}
              onNavigate={setActiveView}
              onOpenRepair={(rep) => {
                setInitialEditRepair(rep);
                setActiveView('repairs');
              }}
            />
          )}

          {activeView === 'repairs' && (
            <RepairsView
              data={data}
              ownerUnlocked={ownerUnlocked}
              onSaveTicket={handleSaveTicket}
              onUpdateStatus={handleUpdateRepairStatus}
              onDeleteTicket={handleDeleteTicket}
              onPrintReceipt={setReceipt}
              onWhatsApp={(customerName, phone, message) =>
                setWaState({ open: true, customerName, phone, message })
              }
              onSendToPos={(ticket) => {
                setPendingRepairForPos(ticket);
                setActiveView('pos');
              }}
              initialEditTicket={initialEditRepair}
              onClearInitialEdit={() => setInitialEditRepair(null)}
            />
          )}

          {activeView === 'inventory' && (
            <InventoryView
              data={data}
              ownerUnlocked={ownerUnlocked}
              cart={cart}
              onAddToCart={handleAddProductToCart}
              onOpenCart={() => setActiveView('pos')}
              onSaveProduct={handleSaveProduct}
              onDeleteProduct={handleDeleteProduct}
              onAddCategory={handleAddCategory}
              onRenameCategory={handleRenameCategory}
              onDeleteCategory={handleDeleteCategory}
              onRestock={handleRestock}
              onEditRestockLog={handleEditRestockLog}
              onDeleteRestockLog={handleDeleteRestockLog}
              onPaySupplierDue={handlePaySupplierDue}
              onSaveSupplier={handleSaveSupplier}
              onRecordExport={(detail) => handleLogBackup('CSV Export', detail, 'Success')}
              initialRestockProduct={initialRestockProduct}
              onClearInitialRestock={() => setInitialRestockProduct(null)}
              initialOpenCategories={openInventoryCategories}
              onClearInitialOpenCategories={() => setOpenInventoryCategories(false)}
            />
          )}

          {activeView === 'pos' && (
            <PosView
              data={data}
              ownerUnlocked={ownerUnlocked}
              cart={cart}
              setCart={setCart}
              onCompleteSale={handleCompleteSale}
              onCollectDue={handleCollectDue}
              onVoidSale={handleVoidSale}
              onDeleteSale={handleDeleteSale}
              onEditSale={handleEditSale}
              onPrintReceipt={setReceipt}
              onRecordExport={(detail) => handleLogBackup('CSV Export', detail, 'Success')}
              pendingRepairForPos={pendingRepairForPos}
              onClearPendingRepair={() => setPendingRepairForPos(null)}
            />
          )}

          {activeView === 'cashbook' && (
            <CashbookView
              data={data}
              ownerUnlocked={ownerUnlocked}
              onAddEntries={handleAddCashbookEntries}
              onDeleteEntry={handleDeleteCashbook}
              onRecordExport={(detail) => handleLogBackup('CSV Export', detail, 'Success')}
            />
          )}

          {activeView === 'staff' && ownerUnlocked && (
            <StaffView
              data={data}
              onSaveStaff={handleSaveStaff}
              onDeleteStaff={handleDeleteStaff}
              onUpdateStaffRole={handleUpdateStaffRole}
              onSetAttendance={handleSetAttendance}
              onUpdateWeeklyOff={handleUpdateWeeklyOff}
              onUpdatePayMode={handleUpdatePayMode}
              onLogAdvance={handleLogAdvance}
              onSettleSalary={handleSettleSalary}
              onAddRole={handleAddRole}
              onRenameRole={handleRenameRole}
              onDeleteRole={handleDeleteRole}
              onSaveRoleCredentials={handleSaveRoleCredentials}
            />
          )}

          {activeView === 'owner' && (
            ownerUnlocked ? (
              <OwnerView
                data={data}
                onNavigate={setActiveView}
                onAddRestockLog={handleRestock}
                onEditRestockLog={handleEditRestockLog}
                onDeleteRestockLog={handleDeleteRestockLog}
                onPaySupplierDue={handlePaySupplierDue}
                onSaveSupplier={handleSaveSupplier}
                onDeleteSupplier={handleDeleteSupplier}
                onUpdateSettings={handleUpdateSettings}
                onChangeOwnerPin={handleChangeOwnerPin}
                onSaveRoleCredentials={handleSaveRoleCredentials}
                onOpenCategories={() => {
                  setOpenInventoryCategories(true);
                  setActiveView('inventory');
                }}
                onOpenCustomMenus={() => setCustomMenuModalOpen(true)}
                onRecordExport={(detail) => handleLogBackup('CSV Export', detail, 'Success')}
                onToast={showToast}
              />
            ) : (
              <div className="max-w-md mx-auto mt-10 bg-white border border-slate-200 rounded-xl p-7 text-center space-y-4">
                <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h1 className="text-lg font-bold text-slate-900">Owner Access Required</h1>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Financial profit breakdowns, suppliers, role login credentials, categories, and shop settings are protected for Owner / Admin only.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPinModalOpen(true)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Sign In as Owner
                </button>
              </div>
            )
          )}

          {activeView === 'backup' && (
            <BackupView
              data={data}
              ownerUnlocked={ownerUnlocked}
              onUpdateSettings={handleUpdateSettings}
              onExportJSON={handleExportJSON}
              onTriggerRestoreJSON={handleTriggerRestore}
              onLogBackup={handleLogBackup}
              onToast={showToast}
            />
          )}

          {/* Custom Menu View */}
          {activeView.startsWith('custom_menu_') && (() => {
            const menuId = activeView.replace('custom_menu_', '');
            const customMenu = data.customMenus?.find((m) => m.id === menuId);
            if (!customMenu) {
              return (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                  <p className="text-sm text-slate-600">Custom menu item not found or was removed.</p>
                  <button
                    type="button"
                    onClick={() => setActiveView('dashboard')}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    Return to Dashboard
                  </button>
                </div>
              );
            }
            return (
              <CustomMenuView
                menu={customMenu}
                ownerUnlocked={ownerUnlocked}
                onEditMenu={(m) => {
                  setEditingCustomMenu(m);
                  setCustomMenuModalOpen(true);
                }}
                onDeleteMenu={handleDeleteCustomMenu}
                onNavigateView={(v) => setActiveView(v)}
              />
            );
          })()}
        </main>

      {/* Global Modals */}
      <CustomMenuModal
        open={customMenuModalOpen}
        onClose={() => {
          setCustomMenuModalOpen(false);
          setEditingCustomMenu(null);
        }}
        editingMenu={editingCustomMenu}
        allMenus={data.customMenus || []}
        onSaveMenu={handleSaveCustomMenu}
        onDeleteMenu={handleDeleteCustomMenu}
      />

      <OwnerPinModal
        open={pinModalOpen}
        onClose={() => setPinModalOpen(false)}
        onAuthenticate={handleOwnerModalAuthenticate}
      />

      <ReceiptModal
        receipt={receipt}
        settings={data.settings}
        onClose={() => setReceipt(null)}
      />

      <WhatsAppModal
        open={waState.open}
        onClose={() => setWaState((prev) => ({ ...prev, open: false }))}
        customerName={waState.customerName}
        customerPhone={waState.phone}
        initialMessage={waState.message}
      />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium border ${
            toast.kind === 'error'
              ? 'bg-red-700 text-white border-red-800'
              : 'bg-slate-900 text-white border-slate-800'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
