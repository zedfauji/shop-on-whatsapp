import { useState, type CSSProperties } from 'react';
import { useParams } from 'react-router-dom';
import { useCatalog } from '../hooks/useCatalog';
import {
  useProducts,
  useCreateProduct,
  useUpdateProduct,
  useDeleteProduct,
  useCreateCategory,
  useUpdateCategory,
  useDeleteCategory,
  useReorderItems,
} from '../hooks/useMenuBuilder';
import { CategoryTree } from '../components/admin/menu/CategoryTree';
import { ProductList } from '../components/admin/menu/ProductList';
import { ProductForm } from '../components/admin/menu/ProductForm';
import { CategoryForm } from '../components/admin/menu/CategoryForm';
import { Spinner } from '../components/ui/Spinner';
import type { Category, Product } from '../types/catalog';
import type { ProductFormData, CategoryFormData } from '../hooks/useMenuBuilder';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function flattenCategories(cats: Category[]): Category[] {
  const result: Category[] = [];
  for (const cat of cats) {
    result.push(cat);
    if (cat.subcategories && cat.subcategories.length > 0) {
      result.push(...flattenCategories(cat.subcategories));
    }
  }
  return result;
}

function findCategory(cats: Category[], id: string): Category | undefined {
  for (const cat of cats) {
    if (cat.id === id) return cat;
    if (cat.subcategories) {
      const found = findCategory(cat.subcategories, id);
      if (found) return found;
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Product form state
// ---------------------------------------------------------------------------
type ProductFormState =
  | { open: false }
  | { open: true; mode: 'create'; defaultCategoryId: string }
  | { open: true; mode: 'edit'; product: Product };

// Category form state
type CategoryFormState =
  | { open: false }
  | { open: true; mode: 'create'; parentId: string | null }
  | { open: true; mode: 'edit'; category: Category };

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const pageStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  height: '100vh',
  backgroundColor: 'var(--color-bg)',
  fontFamily: 'var(--font-body)',
};

const topBarStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--space-4)',
  padding: 'var(--space-4) var(--space-6)',
  backgroundColor: 'var(--color-bg-card)',
  borderBottom: '1px solid var(--color-border)',
  boxShadow: 'var(--shadow-sm)',
};

const contentStyle: CSSProperties = {
  flex: 1,
  display: 'grid',
  gridTemplateColumns: '280px 1fr',
  overflow: 'hidden',
};

const loadingOverlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  backgroundColor: 'rgba(255,248,240,0.8)',
  zIndex: 'var(--z-overlay)' as CSSProperties['zIndex'],
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexDirection: 'column',
  gap: 'var(--space-4)',
};

// ---------------------------------------------------------------------------
// Main page component
// ---------------------------------------------------------------------------
export function MenuBuilderPage(): JSX.Element {
  const { slug } = useParams<{ slug: string }>();

  // Use catalog hook to get tenant + category tree
  const { tenant, categories, isLoading: catalogLoading, error: catalogError } = useCatalog(slug ?? '');

  // State
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [productFormState, setProductFormState] = useState<ProductFormState>({ open: false });
  const [categoryFormState, setCategoryFormState] = useState<CategoryFormState>({ open: false });

  // Queries
  const {
    data: products = [],
    isLoading: productsLoading,
  } = useProducts(selectedCategoryId ?? '');

  // Mutations
  const createProductMutation = useCreateProduct(tenant?.id ?? '');
  const updateProductMutation = useUpdateProduct(tenant?.id ?? '');
  const deleteProductMutation = useDeleteProduct();
  const createCategoryMutation = useCreateCategory(tenant?.id ?? '');
  const updateCategoryMutation = useUpdateCategory(tenant?.id ?? '');
  const deleteCategoryMutation = useDeleteCategory(tenant?.id ?? '');
  const reorderMutation = useReorderItems(tenant?.id ?? '');

  const selectedCategory = selectedCategoryId ? findCategory(categories, selectedCategoryId) : null;
  const flatCats = flattenCategories(categories);

  // -------------------------------------------------------------------------
  // Product handlers
  // -------------------------------------------------------------------------
  function handleNewProduct(): void {
    setProductFormState({
      open: true,
      mode: 'create',
      defaultCategoryId: selectedCategoryId ?? '',
    });
  }

  function handleEditProduct(product: Product): void {
    setProductFormState({ open: true, mode: 'edit', product });
  }

  async function handleSaveProduct(data: ProductFormData): Promise<void> {
    if (!tenant) return;

    if (productFormState.open && productFormState.mode === 'create') {
      await createProductMutation.mutateAsync({
        data,
        categoryId: data.category_id,
      });
    } else if (productFormState.open && productFormState.mode === 'edit') {
      await updateProductMutation.mutateAsync({
        id: productFormState.product.id,
        categoryId: productFormState.product.category_id,
        data,
      });
    }

    setProductFormState({ open: false });
  }

  function handleDeleteProduct(id: string): void {
    if (!selectedCategoryId) return;
    if (!window.confirm('¿Eliminar este producto? Esta acción no se puede deshacer.')) return;
    deleteProductMutation.mutate({ id, categoryId: selectedCategoryId });
  }

  function handleToggleProductActive(id: string, isActive: boolean): void {
    if (!selectedCategoryId) return;
    updateProductMutation.mutate({
      id,
      categoryId: selectedCategoryId,
      data: { is_active: isActive },
    });
  }

  function handleReorderProducts(items: Array<{ id: string; sort_order: number }>): void {
    reorderMutation.mutate({ table: 'products', items });
  }

  // -------------------------------------------------------------------------
  // Category handlers
  // -------------------------------------------------------------------------
  function handleAddCategory(parentId: string | null): void {
    setCategoryFormState({ open: true, mode: 'create', parentId });
  }

  function handleEditCategory(category: Category): void {
    setCategoryFormState({ open: true, mode: 'edit', category });
  }

  async function handleSaveCategory(data: CategoryFormData): Promise<void> {
    if (categoryFormState.open && categoryFormState.mode === 'create') {
      const newCat = await createCategoryMutation.mutateAsync(data);
      setSelectedCategoryId(newCat.id);
    } else if (categoryFormState.open && categoryFormState.mode === 'edit') {
      await updateCategoryMutation.mutateAsync({
        id: categoryFormState.category.id,
        data,
      });
    }
    setCategoryFormState({ open: false });
  }

  function handleDeleteCategory(id: string): void {
    if (!window.confirm('¿Eliminar esta categoría? Los productos dentro quedarán sin categoría.')) return;
    deleteCategoryMutation.mutate(id);
    if (selectedCategoryId === id) setSelectedCategoryId(null);
  }

  function handleToggleCategoryActive(id: string, isActive: boolean): void {
    updateCategoryMutation.mutate({ id, data: { is_active: isActive } });
  }

  function handleReorderCategories(items: Array<{ id: string; sort_order: number }>): void {
    reorderMutation.mutate({ table: 'categories', items });
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  if (catalogLoading && !tenant) {
    return (
      <div style={loadingOverlayStyle}>
        <Spinner size="lg" />
        <p style={{ fontFamily: 'var(--font-body)', color: 'var(--color-text-muted)' }}>
          Cargando menú…
        </p>
      </div>
    );
  }

  if (catalogError) {
    return (
      <main style={{ padding: 'var(--space-8)', fontFamily: 'var(--font-body)' }}>
        <p style={{ color: 'var(--color-error)' }}>
          Error al cargar el menú: {catalogError.message}
        </p>
      </main>
    );
  }

  // Build parent_id for category form (create mode)
  const categoryFormInitial =
    categoryFormState.open
      ? categoryFormState.mode === 'create'
        ? {
            parent_id: categoryFormState.parentId,
            is_active: true,
            sort_order: flatCats.filter((c) => c.parent_id === categoryFormState.parentId).length + 1,
          }
        : {
            id: categoryFormState.category.id,
            name: categoryFormState.category.name,
            description: categoryFormState.category.description,
            parent_id: categoryFormState.category.parent_id,
            is_active: categoryFormState.category.is_active,
            sort_order: categoryFormState.category.sort_order,
          }
      : undefined;

  const isSavingProduct =
    createProductMutation.isPending || updateProductMutation.isPending;

  const isSavingCategory =
    createCategoryMutation.isPending || updateCategoryMutation.isPending;

  return (
    <div style={pageStyle}>
      {/* Top bar */}
      <div style={topBarStyle}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <h1
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'var(--text-2xl)',
              fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
              color: 'var(--color-text)',
              lineHeight: 'var(--leading-tight)',
            }}
          >
            Constructor de Menú
          </h1>
          {tenant && (
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 'var(--text-sm)',
                color: 'var(--color-text-muted)',
              }}
            >
              {tenant.name}
            </span>
          )}
        </div>

        {(reorderMutation.isPending || deleteProductMutation.isPending || deleteCategoryMutation.isPending) && (
          <Spinner size="sm" />
        )}
      </div>

      {/* Two-panel content */}
      <div style={contentStyle}>
        {/* Left panel: Category tree */}
        <CategoryTree
          categories={categories}
          selectedCategoryId={selectedCategoryId}
          isLoading={catalogLoading}
          onSelectCategory={setSelectedCategoryId}
          onAddCategory={handleAddCategory}
          onEditCategory={handleEditCategory}
          onDeleteCategory={handleDeleteCategory}
          onToggleActive={handleToggleCategoryActive}
          onReorder={handleReorderCategories}
        />

        {/* Right panel: Product list */}
        <ProductList
          category={selectedCategory ?? null}
          products={products}
          isLoading={productsLoading}
          onNewProduct={handleNewProduct}
          onEditProduct={handleEditProduct}
          onDeleteProduct={handleDeleteProduct}
          onToggleActive={handleToggleProductActive}
          onReorder={handleReorderProducts}
        />
      </div>

      {/* Product form drawer */}
      {productFormState.open && tenant && (
        <ProductForm
          product={productFormState.mode === 'edit' ? productFormState.product : undefined}
          defaultCategoryId={
            productFormState.mode === 'create' ? productFormState.defaultCategoryId : undefined
          }
          allCategories={categories}
          isSaving={isSavingProduct}
          onSave={(data) => {
            void handleSaveProduct(data);
          }}
          onCancel={() => setProductFormState({ open: false })}
        />
      )}

      {/* Category form modal */}
      {categoryFormState.open && (
        <CategoryForm
          initialData={categoryFormInitial}
          allCategories={categories}
          editingId={
            categoryFormState.mode === 'edit' ? categoryFormState.category.id : undefined
          }
          isSaving={isSavingCategory}
          onSave={(data) => {
            void handleSaveCategory(data);
          }}
          onCancel={() => setCategoryFormState({ open: false })}
        />
      )}
    </div>
  );
}
