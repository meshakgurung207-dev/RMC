import { Role, ShopSettings } from '../types';

export type UserRole = 'owner' | 'staff';

export type Permission =
  | 'view:dashboard'
  | 'view:repairs'
  | 'view:inventory'
  | 'view:pos'
  | 'view:cashbook'
  | 'view:backup'
  | 'view:staff'
  | 'view:owner'
  | 'view:cost_price'
  | 'view:profit'
  | 'view:suppliers'
  | 'view:audit_logs'
  | 'view:backup_logs'
  | 'create:sale'
  | 'create:repair'
  | 'collect:due'
  | 'edit:sale'
  | 'void:sale'
  | 'delete:sale'
  | 'manage:categories'
  | 'manage:staff'
  | 'manage:suppliers'
  | 'manage:restock'
  | 'manage:settings'
  | 'manage:security'
  | 'restore:backup'
  | 'export:full_backup';

export interface AuthSession {
  token: string;
  username: string;
  role: UserRole;
  displayName: string;
  roleId?: string;
  roleName?: string;
  loggedInAt: string;
}

export const OWNER_USERNAMES = ['admin', 'owner'] as const;

const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<Permission>> = {
  staff: new Set<Permission>([
    'view:dashboard',
    'view:repairs',
    'view:inventory',
    'view:pos',
    'create:sale',
    'create:repair',
    'collect:due',
  ]),
  owner: new Set<Permission>([
    'view:dashboard',
    'view:repairs',
    'view:inventory',
    'view:pos',
    'view:cashbook',
    'view:backup',
    'view:staff',
    'view:owner',
    'view:cost_price',
    'view:profit',
    'view:suppliers',
    'view:audit_logs',
    'view:backup_logs',
    'create:sale',
    'create:repair',
    'collect:due',
    'edit:sale',
    'void:sale',
    'delete:sale',
    'manage:categories',
    'manage:staff',
    'manage:suppliers',
    'manage:restock',
    'manage:settings',
    'manage:security',
    'restore:backup',
    'export:full_backup',
  ]),
};

export function hasPermission(role: UserRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].has(permission);
}

export function isOwnerUsername(username: string): boolean {
  const normalized = username.trim().toLowerCase();
  return (OWNER_USERNAMES as readonly string[]).includes(normalized);
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export function generateSaltHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function hashSecret(
  secret: string,
  saltHex?: string
): Promise<{ hash: string; salt: string }> {
  const salt = saltHex || generateSaltHex(16);
  const enc = new TextEncoder();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(secret),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: hexToBytes(salt) as BufferSource,
        iterations: 100000,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    return { hash: bytesToHex(new Uint8Array(bits)), salt };
  }
  throw new Error('Web Crypto API is unavailable in this browser.');
}

export async function verifySecretHash(
  input: string,
  expectedHash?: string,
  salt?: string
): Promise<boolean> {
  const trimmed = input.trim();
  if (!trimmed || !expectedHash || !salt) return false;
  const candidate = await hashSecret(trimmed, salt);
  return constantTimeEqual(candidate.hash, expectedHash);
}

export async function verifyOwnerPassword(
  input: string,
  settings: ShopSettings
): Promise<boolean> {
  const trimmed = input.trim();
  if (!trimmed) return false;

  if (settings.ownerPinHash && settings.ownerPinSalt) {
    const candidate = await hashSecret(trimmed, settings.ownerPinSalt);
    return constantTimeEqual(candidate.hash, settings.ownerPinHash);
  }

  const legacyPin = (settings.ownerPin || '').trim();
  if (!legacyPin) return false;

  const salt = generateSaltHex(16);
  const [candidate, expected] = await Promise.all([
    hashSecret(trimmed, salt),
    hashSecret(legacyPin, salt),
  ]);
  return constantTimeEqual(candidate.hash, expected.hash);
}

export interface AuthMatch {
  role: UserRole;
  username: string;
  displayName: string;
  roleId: string;
  roleName: string;
  needsOwnerHashUpgrade?: boolean;
}

export async function authenticateCredentials(
  username: string,
  password: string,
  settings: ShopSettings,
  roles: Role[]
): Promise<AuthMatch | null> {
  const normalized = username.trim().toLowerCase();
  const trimmedPass = password.trim();
  if (!normalized || !trimmedPass) return null;

  const ownerRole = roles.find((r) => r.id === 'role_owner' || r.isSystem);
  const customOwnerUsername = ownerRole?.username?.trim().toLowerCase();

  // Check Owner / Admin login
  if (isOwnerUsername(normalized) || (customOwnerUsername && normalized === customOwnerUsername)) {
    const valid = await verifyOwnerPassword(trimmedPass, settings);
    if (!valid) return null;
    return {
      role: 'owner',
      username: normalized,
      displayName: normalized === 'admin' ? 'Owner (admin)' : ownerRole?.name || 'Owner',
      roleId: ownerRole?.id || 'role_owner',
      roleName: ownerRole?.name || 'Owner',
      needsOwnerHashUpgrade: !settings.ownerPinHash || !settings.ownerPinSalt,
    };
  }

  // Check configured role credentials for all non-owner roles
  for (const r of roles) {
    if (r.isSystem || r.id === 'role_owner') continue;
    const roleIdStr = (r.loginId || r.username || '').trim().toLowerCase();
    if (!roleIdStr || roleIdStr !== normalized) continue;
    const valid = await verifySecretHash(trimmedPass, r.passwordHash, r.passwordSalt);
    if (valid) {
      return {
        role: 'staff',
        username: roleIdStr,
        displayName: `${r.name} (${roleIdStr})`,
        roleId: r.id,
        roleName: r.name,
      };
    }
  }

  return null;
}

export function createSession(
  role: UserRole,
  username: string,
  displayName: string,
  roleId?: string,
  roleName?: string
): AuthSession {
  const token = generateSaltHex(24);
  return {
    token,
    username: username.trim().toLowerCase(),
    role,
    displayName,
    roleId,
    roleName,
    loggedInAt: new Date().toISOString(),
  };
}
