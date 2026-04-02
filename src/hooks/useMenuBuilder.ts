import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabaseClient';
import type { Category, Product, ModifierGroup, ModifierOption } from '../types/catalog';

// ---------------------------------------------------------------------------
// Form Data Types
// ---------------------------------------------------------------------------
export interface ModifierOptionFormData {
  id?: string;
  name: string;
  price_delta: number;
  is_default: boolean;
}

export interface ModifierGroupFormData {
  id?: string;
  name: string;
  type: 'single' | 'multi';
  is_required: boolean;
  min_selections: number;
  max_selections: number;
  options: ModifierOptionFormData[];
}

export interface ProductFormData {
  name: string;
  description?: string;
  base_price: number;
  original_price?: number;
  category_id: string;
  sku?: string;
  stock_qty?: number;
  image: File | null;
  is_active: boolean;
  modifier_groups: ModifierGroupFormData[];
}

export interface CategoryFormData {
  name: string;
  description?: string;
  parent_id: string | null;
  is_active: boolean;
  sort_order: number;
}

// ---------------------------------------------------------------------------
// Raw Supabase row types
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
  sku?: string;
  stock_qty?: number;
  is_active: boolean;
  sort_order: number;
  modifier_groups: RawModifierGroup[];
}

// ---------------------------------------------------------------------------
// Helper: build category tree from flat list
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
        roots.push(cat);
      }
    }
  }
  const sortByOrder = (items: Category[]): Category[] =>
    items
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((c) => ({ ...c, subcategories: sortByOrder(c.subcategories ?? []) }));
  return sortByOrder(roots);
}

// ---------------------------------------------------------------------------
// Image upload — routed through compress-image Edge Function
// ---------------------------------------------------------------------------

interface CompressImageResponse {
  url: string;
  size_bytes: number;
  note: string;
}

/**
 * Uploads a product image via the `compress-image` Edge Function.
 *
 * The function handles storage, path namespacing under the tenant folder, and
 * returns the CDN public URL.  Files larger than 5 MB or with non-image MIME
 * types are rejected by the function with HTTP 413 / 415.
 *
 * @param file     - The image File selected by the user.
 * @param tenantId - UUID of the tenant that owns this product.
 * @returns CDN public URL of the uploaded image.
 * @throws Error if the upload fails for any reason.
 */
export async function uploadProductImage(file: File, tenantId: string): Promise<string> {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

  const endpoint = `${supabaseUrl}/functions/v1/compress-image?tenant_id=${encodeURIComponent(tenantId)}`;

  const formData = new FormData();
  formData.append('file', file);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${anonKey}`,
      },
      body: formData,
    });
  } catch (networkErr) {
    throw new Error(
      `Error de red al subir imagen: ${networkErr instanceof Error ? networkErr.message : String(networkErr)}`,
    );
  }

  if (response.status === 413) {
    throw new Error('El archivo es demasiado grande (máximo 5 MB)');
  }

  if (response.status === 415) {
    throw new Error('Tipo de archivo no permitido. Se aceptan: JPEG, PNG, WebP, GIF');
  }

  if (!response.ok) {
    let errorMessage = `Error al subir imagen (HTTP ${response.status})`;
    try {
      const errorBody = (await response.json()) as { error?: string };
      if (typeof errorBody.error === 'string') {
        errorMessage = errorBody.error;
      }
    } catch {
      // ignore JSON parse failure — use the generic message above
    }
    throw new Error(errorMessage);
  }

  let body: CompressImageResponse;
  try {
    body = (await response.json()) as CompressImageResponse;
  } catch (parseErr) {
    throw new Error(
      `Respuesta inválida del servidor al subir imagen: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`,
    );
  }

  if (typeof body.url !== 'string' || body.url.trim() === '') {
    throw new Error('El servidor no devolvió una URL de imagen válida');
  }

  return body.url;
}

// ---------------------------------------------------------------------------
// Query: categories for a tenant (all — not just active)
// ---------------------------------------------------------------------------
async function fetchAdminCategories(tenantId: string): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('id, tenant_id, parent_id, name, description, image_url, sort_order, is_active')
    .eq('tenant_id', tenantId)
    .order('sort_order', { ascending: true });

  if (error) throw new Error(`Error al cargar categorías: ${error.message}`);

  const flat = (data ?? []) as Category[];
  return buildCategoryTree(flat);
}

export function useCategories(tenantId: string) {
  return useQuery<Category[], Error>({
    queryKey: ['admin-categories', tenantId],
    queryFn: () => fetchAdminCategories(tenantId),
    enabled: Boolean(tenantId),
    staleTime: 30_000,
  });
}

// ---------------------------------------------------------------------------
// Query: products for a category (admin — all is_active states)
// ---------------------------------------------------------------------------
async function fetchAdminProducts(categoryId: string): Promise<Product[]> {
  const { data, error } = await supabase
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
      sku,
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
    .eq('category_id', categoryId)
    .order('sort_order', { ascending: true });

  if (error) throw new Error(`Error al cargar productos: ${error.message}`);

  const rawProducts = (data ?? []) as RawProduct[];
  return rawProducts.map((raw): Product => ({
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
    modifier_groups: (raw.modifier_groups ?? [])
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
      ),
  }));
}

export function useProducts(categoryId: string) {
  return useQuery<Product[], Error>({
    queryKey: ['admin-products', categoryId],
    queryFn: () => fetchAdminProducts(categoryId),
    enabled: Boolean(categoryId),
    staleTime: 30_000,
  });
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------
export function useCreateProduct(tenantId: string) {
  const queryClient = useQueryClient();

  return useMutation<Product, Error, { data: ProductFormData; categoryId: string }>({
    mutationFn: async ({ data }) => {
      let imageUrl: string | undefined;
      if (data.image) {
        imageUrl = await uploadProductImage(data.image, tenantId);
      }

      // Count existing products to set sort_order
      const { count } = await supabase
        .from('products')
        .select('id', { count: 'exact', head: true })
        .eq('category_id', data.category_id);

      const nextOrder = (count ?? 0) + 1;

      const { data: productRow, error: productError } = await supabase
        .from('products')
        .insert({
          tenant_id: tenantId,
          category_id: data.category_id,
          name: data.name,
          description: data.description ?? null,
          base_price: data.base_price,
          original_price: data.original_price ?? null,
          image_url: imageUrl ?? null,
          sku: data.sku ?? null,
          stock_qty: data.stock_qty ?? null,
          is_active: data.is_active,
          sort_order: nextOrder,
        })
        .select('id, tenant_id, category_id, name, description, base_price, original_price, image_url, sku, stock_qty, is_active, sort_order')
        .single();

      if (productError || !productRow) {
        throw new Error(`Error al crear producto: ${productError?.message ?? 'sin respuesta'}`);
      }

      // Insert modifier groups and their options
      const modifierGroups: ModifierGroup[] = [];
      for (let gi = 0; gi < data.modifier_groups.length; gi++) {
        const grp = data.modifier_groups[gi];
        const { data: mgRow, error: mgError } = await supabase
          .from('modifier_groups')
          .insert({
            product_id: productRow.id,
            name: grp.name,
            type: grp.type,
            is_required: grp.is_required,
            min_selections: grp.min_selections,
            max_selections: grp.max_selections,
            sort_order: gi + 1,
          })
          .select('id, product_id, name, type, is_required, min_selections, max_selections, sort_order')
          .single();

        if (mgError || !mgRow) {
          throw new Error(`Error al crear grupo de modificadores: ${mgError?.message ?? 'sin respuesta'}`);
        }

        const options: ModifierOption[] = [];
        for (let oi = 0; oi < grp.options.length; oi++) {
          const opt = grp.options[oi];
          const { data: optRow, error: optError } = await supabase
            .from('modifier_options')
            .insert({
              modifier_group_id: mgRow.id,
              name: opt.name,
              price_delta: opt.price_delta,
              is_default: opt.is_default,
              is_active: true,
              sort_order: oi + 1,
            })
            .select('id, modifier_group_id, name, price_delta, is_default, is_active, sort_order')
            .single();

          if (optError || !optRow) {
            throw new Error(`Error al crear opción: ${optError?.message ?? 'sin respuesta'}`);
          }
          options.push(optRow as ModifierOption);
        }

        modifierGroups.push({ ...(mgRow as Omit<ModifierGroup, 'options'>), options });
      }

      return {
        id: productRow.id,
        tenant_id: productRow.tenant_id,
        category_id: productRow.category_id,
        name: productRow.name,
        description: productRow.description,
        base_price: productRow.base_price,
        original_price: productRow.original_price,
        image_url: productRow.image_url,
        stock_qty: productRow.stock_qty,
        is_active: productRow.is_active,
        sort_order: productRow.sort_order,
        modifier_groups: modifierGroups,
      };
    },
    onMutate: async ({ data, categoryId }) => {
      await queryClient.cancelQueries({ queryKey: ['admin-products', categoryId] });
      const previous = queryClient.getQueryData<Product[]>(['admin-products', categoryId]);

      const optimistic: Product = {
        id: `temp-${Date.now()}`,
        tenant_id: tenantId,
        category_id: categoryId,
        name: data.name,
        description: data.description,
        base_price: data.base_price,
        original_price: data.original_price,
        image_url: undefined,
        stock_qty: data.stock_qty,
        is_active: data.is_active,
        sort_order: 9999,
        modifier_groups: [],
      };

      queryClient.setQueryData<Product[]>(['admin-products', categoryId], (old) =>
        old ? [...old, optimistic] : [optimistic]
      );

      return { previous };
    },
    onError: (_err, { categoryId }, context) => {
      const ctx = context as { previous: Product[] | undefined } | undefined;
      if (ctx?.previous !== undefined) {
        queryClient.setQueryData(['admin-products', categoryId], ctx.previous);
      }
    },
    onSettled: (_data, _err, { categoryId }) => {
      queryClient.invalidateQueries({ queryKey: ['admin-products', categoryId] });
    },
  });
}

export function useUpdateProduct(tenantId: string) {
  const queryClient = useQueryClient();

  return useMutation<void, Error, { id: string; categoryId: string; data: Partial<ProductFormData> }>({
    mutationFn: async ({ id, data }) => {
      let imageUrl: string | undefined;
      if (data.image) {
        imageUrl = await uploadProductImage(data.image, tenantId);
      }

      const updatePayload: Record<string, unknown> = {};
      if (data.name !== undefined) updatePayload.name = data.name;
      if (data.description !== undefined) updatePayload.description = data.description;
      if (data.base_price !== undefined) updatePayload.base_price = data.base_price;
      if (data.original_price !== undefined) updatePayload.original_price = data.original_price;
      if (data.category_id !== undefined) updatePayload.category_id = data.category_id;
      if (data.sku !== undefined) updatePayload.sku = data.sku;
      if (data.stock_qty !== undefined) updatePayload.stock_qty = data.stock_qty;
      if (data.is_active !== undefined) updatePayload.is_active = data.is_active;
      if (imageUrl !== undefined) updatePayload.image_url = imageUrl;

      const { error } = await supabase
        .from('products')
        .update(updatePayload)
        .eq('id', id);

      if (error) throw new Error(`Error al actualizar producto: ${error.message}`);

      // Handle modifier groups update if provided
      if (data.modifier_groups !== undefined) {
        // Delete existing groups (cascade deletes options)
        await supabase.from('modifier_groups').delete().eq('product_id', id);

        for (let gi = 0; gi < data.modifier_groups.length; gi++) {
          const grp = data.modifier_groups[gi];
          const { data: mgRow, error: mgError } = await supabase
            .from('modifier_groups')
            .insert({
              product_id: id,
              name: grp.name,
              type: grp.type,
              is_required: grp.is_required,
              min_selections: grp.min_selections,
              max_selections: grp.max_selections,
              sort_order: gi + 1,
            })
            .select('id')
            .single();

          if (mgError || !mgRow) {
            throw new Error(`Error al actualizar grupo de modificadores: ${mgError?.message ?? 'sin respuesta'}`);
          }

          for (let oi = 0; oi < grp.options.length; oi++) {
            const opt = grp.options[oi];
            const { error: optError } = await supabase
              .from('modifier_options')
              .insert({
                modifier_group_id: mgRow.id,
                name: opt.name,
                price_delta: opt.price_delta,
                is_default: opt.is_default,
                is_active: true,
                sort_order: oi + 1,
              });

            if (optError) {
              throw new Error(`Error al actualizar opción: ${optError.message}`);
            }
          }
        }
      }
    },
    onMutate: async ({ id, categoryId, data }) => {
      await queryClient.cancelQueries({ queryKey: ['admin-products', categoryId] });
      const previous = queryClient.getQueryData<Product[]>(['admin-products', categoryId]);

      queryClient.setQueryData<Product[]>(['admin-products', categoryId], (old) =>
        (old ?? []).map((p) =>
          p.id === id
            ? {
                ...p,
                ...(data.name !== undefined && { name: data.name }),
                ...(data.is_active !== undefined && { is_active: data.is_active }),
                ...(data.base_price !== undefined && { base_price: data.base_price }),
              }
            : p
        )
      );

      return { previous };
    },
    onError: (_err, { categoryId }, context) => {
      const ctx = context as { previous: Product[] | undefined } | undefined;
      if (ctx?.previous !== undefined) {
        queryClient.setQueryData(['admin-products', categoryId], ctx.previous);
      }
    },
    onSettled: (_data, _err, { categoryId }) => {
      queryClient.invalidateQueries({ queryKey: ['admin-products', categoryId] });
    },
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, { id: string; categoryId: string }>({
    mutationFn: async ({ id }) => {
      const { error } = await supabase.from('products').delete().eq('id', id);
      if (error) throw new Error(`Error al eliminar producto: ${error.message}`);
    },
    onMutate: async ({ id, categoryId }) => {
      await queryClient.cancelQueries({ queryKey: ['admin-products', categoryId] });
      const previous = queryClient.getQueryData<Product[]>(['admin-products', categoryId]);
      queryClient.setQueryData<Product[]>(['admin-products', categoryId], (old) =>
        (old ?? []).filter((p) => p.id !== id)
      );
      return { previous };
    },
    onError: (_err, { categoryId }, context) => {
      const ctx = context as { previous: Product[] | undefined } | undefined;
      if (ctx?.previous !== undefined) {
        queryClient.setQueryData(['admin-products', categoryId], ctx.previous);
      }
    },
    onSettled: (_data, _err, { categoryId }) => {
      queryClient.invalidateQueries({ queryKey: ['admin-products', categoryId] });
    },
  });
}

export function useCreateCategory(tenantId: string) {
  const queryClient = useQueryClient();

  return useMutation<Category, Error, CategoryFormData>({
    mutationFn: async (data) => {
      const { data: row, error } = await supabase
        .from('categories')
        .insert({
          tenant_id: tenantId,
          parent_id: data.parent_id,
          name: data.name,
          description: data.description ?? null,
          is_active: data.is_active,
          sort_order: data.sort_order,
        })
        .select('id, tenant_id, parent_id, name, description, image_url, sort_order, is_active')
        .single();

      if (error || !row) {
        throw new Error(`Error al crear categoría: ${error?.message ?? 'sin respuesta'}`);
      }
      return row as Category;
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-categories', tenantId] });
    },
  });
}

export function useUpdateCategory(tenantId: string) {
  const queryClient = useQueryClient();

  return useMutation<void, Error, { id: string; data: Partial<CategoryFormData> }>({
    mutationFn: async ({ id, data }) => {
      const { error } = await supabase
        .from('categories')
        .update(data)
        .eq('id', id);
      if (error) throw new Error(`Error al actualizar categoría: ${error.message}`);
    },
    onMutate: async ({ id, data }) => {
      await queryClient.cancelQueries({ queryKey: ['admin-categories', tenantId] });
      const previous = queryClient.getQueryData<Category[]>(['admin-categories', tenantId]);

      // Optimistic flat update helper — we update the cached tree
      const updateInTree = (cats: Category[]): Category[] =>
        cats.map((c) => ({
          ...(c.id === id ? { ...c, ...data } : c),
          subcategories: updateInTree(c.subcategories ?? []),
        }));

      queryClient.setQueryData<Category[]>(['admin-categories', tenantId], (old) =>
        old ? updateInTree(old) : old
      );

      return { previous };
    },
    onError: (_err, _vars, context) => {
      const ctx = context as { previous: Category[] | undefined } | undefined;
      if (ctx?.previous !== undefined) {
        queryClient.setQueryData(['admin-categories', tenantId], ctx.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-categories', tenantId] });
    },
  });
}

export function useDeleteCategory(tenantId: string) {
  const queryClient = useQueryClient();

  return useMutation<void, Error, string>({
    mutationFn: async (id) => {
      const { error } = await supabase.from('categories').delete().eq('id', id);
      if (error) throw new Error(`Error al eliminar categoría: ${error.message}`);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-categories', tenantId] });
    },
  });
}

export function useReorderItems(tenantId: string) {
  const queryClient = useQueryClient();

  return useMutation<void, Error, { table: 'products' | 'categories'; items: Array<{ id: string; sort_order: number }> }>({
    mutationFn: async ({ table, items }) => {
      // Batch PATCH via individual updates (Supabase JS v2 doesn't have batch update)
      const updates = items.map(({ id, sort_order }) =>
        supabase.from(table).update({ sort_order }).eq('id', id)
      );
      const results = await Promise.all(updates);
      for (const result of results) {
        if (result.error) {
          throw new Error(`Error al reordenar: ${result.error.message}`);
        }
      }
    },
    onSettled: (_data, _err, { table }) => {
      if (table === 'categories') {
        queryClient.invalidateQueries({ queryKey: ['admin-categories', tenantId] });
      }
    },
  });
}
