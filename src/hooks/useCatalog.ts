import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabaseClient';
import type { Tenant, Category, Product, ModifierGroup, ModifierOption } from '../types/catalog';

// ---------------------------------------------------------------------------
// Raw Supabase row types (before joins are resolved)
// ---------------------------------------------------------------------------
interface RawModifierOption {
  id: string;
  modifier_group_id: string;
  name: string;
  price_delta: number;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
}

interface RawModifierGroup {
  id: string;
  product_id: string;
  name: string;
  type: 'single' | 'multi';
  is_required: boolean;
  min_selections: number;
  max_selections: number;
  sort_order: number;
  modifier_options: RawModifierOption[];
}

interface RawProduct {
  id: string;
  tenant_id: string;
  category_id: string;
  name: string;
  description?: string;
  base_price: number;
  original_price?: number;
  image_url?: string;
  stock_qty?: number;
  is_active: boolean;
  sort_order: number;
  modifier_groups: RawModifierGroup[];
}

// ---------------------------------------------------------------------------
// Helper — build a recursive category tree from a flat list
// ---------------------------------------------------------------------------
function buildCategoryTree(flat: Category[]): Category[] {
  const byId = new Map<string, Category>();
  for (const cat of flat) {
    byId.set(cat.id, { ...cat, subcategories: [] });
  }

  const roots: Category[] = [];
  for (const cat of byId.values()) {
    if (cat.parent_id === null) {
      roots.push(cat);
    } else {
      const parent = byId.get(cat.parent_id);
      if (parent) {
        (parent.subcategories ??= []).push(cat);
      } else {
        // Orphaned category — treat as root
        roots.push(cat);
      }
    }
  }

  // Sort each level by sort_order
  const sortByOrder = (items: Category[]): Category[] =>
    items
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((c) => ({ ...c, subcategories: sortByOrder(c.subcategories ?? []) }));

  return sortByOrder(roots);
}

// ---------------------------------------------------------------------------
// Fetcher — all catalog data for a slug
// ---------------------------------------------------------------------------
interface CatalogData {
  tenant: Tenant;
  categories: Category[];
  productsByCategory: Record<string, Product[]>;
}

async function fetchCatalog(slug: string): Promise<CatalogData> {
  // 1. Fetch tenant
  const { data: tenantRows, error: tenantError } = await supabase
    .from('tenants')
    .select('id, name, slug, logo_url, theme')
    .eq('slug', slug)
    .limit(1);

  if (tenantError) {
    console.error('[useCatalog] tenant fetch error', { slug, error: tenantError });
    throw new Error(`Error al cargar el restaurante: ${tenantError.message}`);
  }

  if (!tenantRows || tenantRows.length === 0) {
    throw new Error('Restaurante no encontrado');
  }

  const tenant = tenantRows[0] as Tenant;

  // 2. Fetch all active categories for tenant
  const { data: categoryRows, error: categoryError } = await supabase
    .from('categories')
    .select('id, tenant_id, parent_id, name, description, image_url, sort_order, is_active')
    .eq('tenant_id', tenant.id)
    .eq('is_active', true);

  if (categoryError) {
    console.error('[useCatalog] categories fetch error', { tenantId: tenant.id, error: categoryError });
    throw new Error(`Error al cargar las categorías: ${categoryError.message}`);
  }

  const flatCategories = (categoryRows ?? []) as Category[];
  const categories = buildCategoryTree(flatCategories);

  // 3. Fetch products for all categories (with nested modifier_groups → modifier_options)
  const categoryIds = flatCategories.map((c) => c.id);
  const productsByCategory: Record<string, Product[]> = {};

  if (categoryIds.length > 0) {
    const { data: productRows, error: productError } = await supabase
      .from('products')
      .select(
        `
        id,
        tenant_id,
        category_id,
        name,
        description,
        base_price,
        original_price,
        image_url,
        stock_qty,
        is_active,
        sort_order,
        modifier_groups (
          id,
          product_id,
          name,
          type,
          is_required,
          min_selections,
          max_selections,
          sort_order,
          modifier_options (
            id,
            modifier_group_id,
            name,
            price_delta,
            is_default,
            is_active,
            sort_order
          )
        )
      `
      )
      .in('category_id', categoryIds)
      .eq('is_active', true);

    if (productError) {
      console.error('[useCatalog] products fetch error', { error: productError });
      throw new Error(`Error al cargar los productos: ${productError.message}`);
    }

    const rawProducts = (productRows ?? []) as RawProduct[];

    for (const raw of rawProducts) {
      const modifierGroups: ModifierGroup[] = (raw.modifier_groups ?? [])
        .sort((a, b) => a.sort_order - b.sort_order)
        .map(
          (mg: RawModifierGroup): ModifierGroup => ({
            id: mg.id,
            product_id: mg.product_id,
            name: mg.name,
            type: mg.type,
            is_required: mg.is_required,
            min_selections: mg.min_selections,
            max_selections: mg.max_selections,
            sort_order: mg.sort_order,
            options: (mg.modifier_options ?? [])
              .filter((o: RawModifierOption) => o.is_active)
              .sort((a: RawModifierOption, b: RawModifierOption) => a.sort_order - b.sort_order)
              .map(
                (o: RawModifierOption): ModifierOption => ({
                  id: o.id,
                  modifier_group_id: o.modifier_group_id,
                  name: o.name,
                  price_delta: o.price_delta,
                  is_default: o.is_default,
                  is_active: o.is_active,
                  sort_order: o.sort_order,
                })
              ),
          })
        );

      const product: Product = {
        id: raw.id,
        tenant_id: raw.tenant_id,
        category_id: raw.category_id,
        name: raw.name,
        description: raw.description,
        base_price: raw.base_price,
        original_price: raw.original_price,
        image_url: raw.image_url,
        stock_qty: raw.stock_qty,
        is_active: raw.is_active,
        sort_order: raw.sort_order,
        modifier_groups: modifierGroups,
      };

      if (!productsByCategory[product.category_id]) {
        productsByCategory[product.category_id] = [];
      }
      productsByCategory[product.category_id].push(product);
    }

    // Sort products within each category
    for (const catId of Object.keys(productsByCategory)) {
      productsByCategory[catId].sort((a, b) => a.sort_order - b.sort_order);
    }
  }

  return { tenant, categories, productsByCategory };
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------
export interface UseCatalogResult {
  tenant: Tenant | undefined;
  categories: Category[];
  productsByCategory: Record<string, Product[]>;
  isLoading: boolean;
  error: Error | null;
}

export function useCatalog(slug: string): UseCatalogResult {
  const { data, isLoading, error } = useQuery<CatalogData, Error>({
    queryKey: ['catalog', slug],
    queryFn: () => fetchCatalog(slug),
    staleTime: 60_000,
    enabled: Boolean(slug),
  });

  return {
    tenant: data?.tenant,
    categories: data?.categories ?? [],
    productsByCategory: data?.productsByCategory ?? {},
    isLoading,
    error: error ?? null,
  };
}
