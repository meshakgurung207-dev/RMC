import { Category, Product } from '../types';

export type CategoryMap = Record<string, Category>;
export type CategoryChildrenMap = Record<string, Category[]>;

export function buildCategoryMap(categories: Category[]): CategoryMap {
  return Object.fromEntries(categories.map((c) => [c.id, c]));
}

export function buildChildrenMap(categories: Category[]): CategoryChildrenMap {
  const map: CategoryChildrenMap = {};
  for (const c of categories) {
    if (c.parentId) {
      if (!map[c.parentId]) map[c.parentId] = [];
      map[c.parentId].push(c);
    }
  }
  return map;
}

/** Returns root-to-node path array, guarded against accidental cycles */
export function getCategoryPath(catId: string, categoryMap: CategoryMap): Category[] {
  const path: Category[] = [];
  const visited = new Set<string>();
  let curr: Category | undefined = categoryMap[catId];
  while (curr && !visited.has(curr.id)) {
    visited.add(curr.id);
    path.unshift(curr);
    curr = curr.parentId ? categoryMap[curr.parentId] : undefined;
  }
  return path;
}

export function getRootCategoryId(catId: string, categoryMap: CategoryMap): string {
  const path = getCategoryPath(catId, categoryMap);
  return path[0]?.id ?? catId;
}

export function getCategoryPathString(
  catId: string | undefined,
  categoryMap: CategoryMap,
  separator = ' › '
): string {
  if (!catId) return '';
  return getCategoryPath(catId, categoryMap)
    .map((c) => c.name)
    .join(separator);
}

/** Returns subcategory path excluding the root category name */
export function getSubCategoryPathString(
  subCatId: string | undefined,
  categoryMap: CategoryMap,
  separator = ' › '
): string {
  if (!subCatId) return '';
  const path = getCategoryPath(subCatId, categoryMap);
  if (path.length <= 1) return path[0]?.name ?? '';
  return path
    .slice(1)
    .map((c) => c.name)
    .join(separator);
}

/** Returns all descendant IDs of a category (children, grandchildren, etc.) */
export function getDescendantIds(
  catId: string,
  childrenMap: CategoryChildrenMap
): Set<string> {
  const result = new Set<string>();
  const stack = [...(childrenMap[catId] || [])];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (result.has(node.id) || node.id === catId) continue;
    result.add(node.id);
    const kids = childrenMap[node.id];
    if (kids) stack.push(...kids);
  }
  return result;
}

export interface FlattenedCategoryNode {
  category: Category;
  depth: number;
  path: Category[];
  pathLabel: string;
}

/** Returns depth-first ordered list of categories starting from roots (or a specific root) */
export function flattenCategoryTree(
  categories: Category[],
  categoryMap?: CategoryMap,
  childrenMap?: CategoryChildrenMap,
  rootId?: string
): FlattenedCategoryNode[] {
  const cMap = categoryMap ?? buildCategoryMap(categories);
  const kMap = childrenMap ?? buildChildrenMap(categories);
  const result: FlattenedCategoryNode[] = [];
  const visited = new Set<string>();

  const walk = (node: Category, depth: number, trail: Category[]) => {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    const nextTrail = [...trail, node];
    result.push({
      category: node,
      depth,
      path: nextTrail,
      pathLabel: nextTrail.map((c) => c.name).join(' › '),
    });
    const children = kMap[node.id] || [];
    for (const child of children) {
      walk(child, depth + 1, nextTrail);
    }
  };

  if (rootId) {
    const rootChildren = kMap[rootId] || [];
    for (const child of rootChildren) {
      walk(child, 0, []);
    }
    return result;
  }

  // Roots are categories with no parentId or whose parent no longer exists
  const roots = categories.filter((c) => !c.parentId || !cMap[c.parentId]);
  for (const r of roots) {
    walk(r, 0, []);
  }
  return result;
}

/** Returns the deepest category/subcategory ID assigned to a product */
export function getProductEffectiveCategoryId(
  product: Product,
  categoryMap: CategoryMap
): string {
  if (product.subCategoryId && categoryMap[product.subCategoryId]) {
    return product.subCategoryId;
  }
  return product.categoryId;
}

/** Returns formatted main category name + optional nested subcategory path for a product */
export function getProductCategoryDisplay(
  product: Product,
  categoryMap: CategoryMap
): { rootName: string; subPath: string; fullPath: string } {
  const effectiveId = getProductEffectiveCategoryId(product, categoryMap);
  const path = getCategoryPath(effectiveId, categoryMap);
  if (path.length === 0) {
    return { rootName: 'Uncategorized', subPath: '', fullPath: 'Uncategorized' };
  }
  const rootName = path[0].name;
  const subPath = path.length > 1 ? path.slice(1).map((c) => c.name).join(' › ') : '';
  return {
    rootName,
    subPath,
    fullPath: subPath ? `${rootName} › ${subPath}` : rootName,
  };
}

/** Checks if a product belongs directly to filterCatId or any of its nested descendants */
export function productMatchesCategorySubtree(
  product: Product,
  filterCatId: string,
  categoryMap: CategoryMap,
  childrenMap: CategoryChildrenMap
): boolean {
  const descendants = getDescendantIds(filterCatId, childrenMap);
  const effectiveId = getProductEffectiveCategoryId(product, categoryMap);
  if (effectiveId === filterCatId || descendants.has(effectiveId)) return true;
  if (product.categoryId === filterCatId || descendants.has(product.categoryId)) return true;
  if (
    product.subCategoryId &&
    (product.subCategoryId === filterCatId || descendants.has(product.subCategoryId))
  ) {
    return true;
  }
  return false;
}
