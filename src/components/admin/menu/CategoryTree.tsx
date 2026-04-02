import {
  useState,
  useRef,
  type CSSProperties,
  type DragEvent,
} from 'react';
import { Button } from '../../ui/Button';
import { Spinner } from '../../ui/Spinner';
import type { Category } from '../../../types/catalog';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface CategoryTreeProps {
  categories: Category[];
  selectedCategoryId: string | null;
  isLoading?: boolean;
  onSelectCategory: (id: string) => void;
  onAddCategory: (parentId: string | null) => void;
  onEditCategory: (category: Category) => void;
  onDeleteCategory: (id: string) => void;
  onToggleActive: (id: string, isActive: boolean) => void;
  onReorder: (items: Array<{ id: string; sort_order: number }>) => void;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function countProducts(cat: Category, productCounts: Record<string, number>): number {
  const own = productCounts[cat.id] ?? 0;
  const childCount = (cat.subcategories ?? []).reduce(
    (sum, sub) => sum + countProducts(sub, productCounts),
    0
  );
  return own + childCount;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const containerStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  backgroundColor: 'var(--color-bg-card)',
  borderRight: '1px solid var(--color-border)',
};

const headerStyle: CSSProperties = {
  padding: 'var(--space-4) var(--space-5)',
  borderBottom: '1px solid var(--color-border)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
};

const treeStyle: CSSProperties = {
  flex: 1,
  overflowY: 'auto',
  padding: 'var(--space-2) 0',
};

const footerStyle: CSSProperties = {
  padding: 'var(--space-3) var(--space-4)',
  borderTop: '1px solid var(--color-border)',
};

// ---------------------------------------------------------------------------
// CategoryRow
// ---------------------------------------------------------------------------
interface CategoryRowProps {
  category: Category;
  level: number;
  isSelected: boolean;
  productCounts: Record<string, number>;
  onSelect: () => void;
  onAdd: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleActive: () => void;
  isDragOver: boolean;
  onDragStart: (e: DragEvent<HTMLDivElement>) => void;
  onDragOver: (e: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  canAddSubcategory: boolean;
  children?: React.ReactNode;
}

function CategoryRow({
  category,
  level,
  isSelected,
  productCounts,
  onSelect,
  onAdd,
  onEdit,
  onDelete,
  onToggleActive,
  isDragOver,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  canAddSubcategory,
  children,
}: CategoryRowProps): JSX.Element {
  const [isHovered, setIsHovered] = useState(false);
  const totalProducts = countProducts(category, productCounts);

  const rowStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-2)',
    padding: `var(--space-2) var(--space-3)`,
    paddingLeft: `calc(var(--space-3) + ${level * 20}px)`,
    cursor: 'pointer',
    backgroundColor: isDragOver
      ? 'var(--color-primary-light)'
      : isSelected
      ? 'var(--color-primary-light)'
      : isHovered
      ? 'var(--color-bg-secondary)'
      : 'transparent',
    borderLeft: isSelected ? '3px solid var(--color-primary)' : '3px solid transparent',
    transition: 'background-color var(--transition-fast)',
    userSelect: 'none',
    position: 'relative',
  };

  return (
    <div>
      <div
        draggable
        role="treeitem"
        aria-selected={isSelected}
        style={rowStyle}
        onClick={onSelect}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onDragEnd={onDragEnd}
      >
        {/* Drag handle */}
        <span
          title="Arrastrar para reordenar"
          style={{
            cursor: 'grab',
            color: 'var(--color-text-muted)',
            fontSize: '12px',
            flexShrink: 0,
            opacity: isHovered ? 1 : 0,
            transition: 'opacity var(--transition-fast)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          ⠿
        </span>

        {/* Category icon */}
        <span style={{ fontSize: '14px', flexShrink: 0, color: 'var(--color-text-muted)' }}>
          {level === 0 ? '📂' : '📁'}
        </span>

        {/* Name */}
        <span
          style={{
            flex: 1,
            fontFamily: 'var(--font-body)',
            fontSize: 'var(--text-sm)',
            fontWeight: isSelected
              ? ('var(--font-semibold)' as CSSProperties['fontWeight'])
              : ('var(--font-normal)' as CSSProperties['fontWeight']),
            color: category.is_active ? 'var(--color-text)' : 'var(--color-text-muted)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {category.name}
        </span>

        {/* Product count badge */}
        {totalProducts > 0 && (
          <span
            style={{
              fontSize: 'var(--text-xs)',
              color: 'var(--color-text-muted)',
              backgroundColor: 'var(--color-bg-secondary)',
              borderRadius: 'var(--radius-full)',
              padding: '1px 6px',
              flexShrink: 0,
            }}
          >
            {totalProducts}
          </span>
        )}

        {/* Active toggle */}
        <button
          type="button"
          role="switch"
          aria-checked={category.is_active}
          title={category.is_active ? 'Desactivar categoría' : 'Activar categoría'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleActive();
          }}
          style={{
            width: '32px',
            height: '18px',
            borderRadius: 'var(--radius-full)',
            border: 'none',
            cursor: 'pointer',
            backgroundColor: category.is_active ? 'var(--color-success)' : 'var(--color-border)',
            position: 'relative',
            transition: 'background-color var(--transition-base)',
            flexShrink: 0,
            opacity: isHovered ? 1 : 0.4,
          }}
        >
          <span
            style={{
              position: 'absolute',
              top: '2px',
              left: category.is_active ? '16px' : '2px',
              width: '14px',
              height: '14px',
              borderRadius: 'var(--radius-full)',
              backgroundColor: 'white',
              transition: 'left var(--transition-base)',
            }}
          />
        </button>

        {/* Action buttons (visible on hover) */}
        {isHovered && (
          <span
            style={{
              display: 'flex',
              gap: 'var(--space-1)',
              flexShrink: 0,
            }}
          >
            {canAddSubcategory && (
              <button
                type="button"
                title="Agregar subcategoría"
                onClick={(e) => {
                  e.stopPropagation();
                  onAdd();
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--color-primary)',
                  fontSize: '14px',
                  padding: '2px',
                  borderRadius: 'var(--radius-sm)',
                }}
              >
                +
              </button>
            )}
            <button
              type="button"
              title="Editar categoría"
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--color-text-secondary)',
                fontSize: '12px',
                padding: '2px',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              ✎
            </button>
            <button
              type="button"
              title="Eliminar categoría"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--color-error)',
                fontSize: '12px',
                padding: '2px',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              🗑
            </button>
          </span>
        )}
      </div>

      {/* Children */}
      {children && <div role="group">{children}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Recursive tree renderer
// ---------------------------------------------------------------------------
interface RenderTreeProps {
  categories: Category[];
  level: number;
  selectedCategoryId: string | null;
  productCounts: Record<string, number>;
  dragOverId: string | null;
  onSelectCategory: (id: string) => void;
  onAddCategory: (parentId: string | null) => void;
  onEditCategory: (category: Category) => void;
  onDeleteCategory: (id: string) => void;
  onToggleActive: (id: string, isActive: boolean) => void;
  onDragStart: (id: string) => void;
  onDragOver: (e: DragEvent<HTMLDivElement>, id: string) => void;
  onDragLeave: () => void;
  onDrop: (e: DragEvent<HTMLDivElement>, targetId: string) => void;
  onDragEnd: () => void;
}

function RenderTree({
  categories,
  level,
  selectedCategoryId,
  productCounts,
  dragOverId,
  onSelectCategory,
  onAddCategory,
  onEditCategory,
  onDeleteCategory,
  onToggleActive,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
}: RenderTreeProps): JSX.Element {
  return (
    <>
      {categories.map((cat) => (
        <CategoryRow
          key={cat.id}
          category={cat}
          level={level}
          isSelected={selectedCategoryId === cat.id}
          productCounts={productCounts}
          onSelect={() => onSelectCategory(cat.id)}
          onAdd={() => onAddCategory(cat.id)}
          onEdit={() => onEditCategory(cat)}
          onDelete={() => onDeleteCategory(cat.id)}
          onToggleActive={() => onToggleActive(cat.id, !cat.is_active)}
          isDragOver={dragOverId === cat.id}
          onDragStart={(e) => {
            e.dataTransfer.setData('text/plain', cat.id);
            onDragStart(cat.id);
          }}
          onDragOver={(e) => onDragOver(e, cat.id)}
          onDragLeave={onDragLeave}
          onDrop={(e) => onDrop(e, cat.id)}
          onDragEnd={onDragEnd}
          canAddSubcategory={level < 2}
        >
          {cat.subcategories && cat.subcategories.length > 0 ? (
            <RenderTree
              categories={cat.subcategories}
              level={level + 1}
              selectedCategoryId={selectedCategoryId}
              productCounts={productCounts}
              dragOverId={dragOverId}
              onSelectCategory={onSelectCategory}
              onAddCategory={onAddCategory}
              onEditCategory={onEditCategory}
              onDeleteCategory={onDeleteCategory}
              onToggleActive={onToggleActive}
              onDragStart={onDragStart}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              onDragEnd={onDragEnd}
            />
          ) : null}
        </CategoryRow>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Main CategoryTree component
// ---------------------------------------------------------------------------
export function CategoryTree({
  categories,
  selectedCategoryId,
  isLoading = false,
  onSelectCategory,
  onAddCategory,
  onEditCategory,
  onDeleteCategory,
  onToggleActive,
  onReorder,
}: CategoryTreeProps): JSX.Element {
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const dragSourceId = useRef<string | null>(null);

  // Build a flat map of category id -> sort_order for reordering
  function flattenForReorder(cats: Category[]): Array<{ id: string; sort_order: number }> {
    const result: Array<{ id: string; sort_order: number }> = [];
    for (const cat of cats) {
      result.push({ id: cat.id, sort_order: cat.sort_order });
      if (cat.subcategories) {
        result.push(...flattenForReorder(cat.subcategories));
      }
    }
    return result;
  }

  function handleDragStart(id: string): void {
    dragSourceId.current = id;
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>, id: string): void {
    e.preventDefault();
    if (id !== dragSourceId.current) {
      setDragOverId(id);
    }
  }

  function handleDragLeave(): void {
    setDragOverId(null);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>, targetId: string): void {
    e.preventDefault();
    setDragOverId(null);

    const sourceId = dragSourceId.current;
    if (!sourceId || sourceId === targetId) return;

    const flat = flattenForReorder(categories);
    const sourceIdx = flat.findIndex((f) => f.id === sourceId);
    const targetIdx = flat.findIndex((f) => f.id === targetId);

    if (sourceIdx === -1 || targetIdx === -1) return;

    // Swap sort_order values
    const updated = flat.map((item) => {
      if (item.id === sourceId) return { ...item, sort_order: flat[targetIdx].sort_order };
      if (item.id === targetId) return { ...item, sort_order: flat[sourceIdx].sort_order };
      return item;
    });

    onReorder(updated);
    dragSourceId.current = null;
  }

  function handleDragEnd(): void {
    dragSourceId.current = null;
    setDragOverId(null);
  }

  // We need product counts — passed via productCounts prop or computed from 0 for tree display
  const productCounts: Record<string, number> = {};

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <h2
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'var(--text-lg)',
            fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
            color: 'var(--color-text)',
          }}
        >
          Categorías
        </h2>
        {isLoading && <Spinner size="sm" />}
      </div>

      <div style={treeStyle} role="tree" aria-label="Árbol de categorías">
        {!isLoading && categories.length === 0 && (
          <p
            style={{
              padding: 'var(--space-6) var(--space-4)',
              textAlign: 'center',
              color: 'var(--color-text-muted)',
              fontSize: 'var(--text-sm)',
              fontFamily: 'var(--font-body)',
            }}
          >
            No hay categorías todavía.
            <br />
            Crea la primera abajo.
          </p>
        )}

        {categories.length > 0 && (
          <RenderTree
            categories={categories}
            level={0}
            selectedCategoryId={selectedCategoryId}
            productCounts={productCounts}
            dragOverId={dragOverId}
            onSelectCategory={onSelectCategory}
            onAddCategory={onAddCategory}
            onEditCategory={onEditCategory}
            onDeleteCategory={onDeleteCategory}
            onToggleActive={onToggleActive}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onDragEnd={handleDragEnd}
          />
        )}
      </div>

      <div style={footerStyle}>
        <Button
          variant="secondary"
          size="sm"
          style={{ width: '100%' }}
          onClick={() => onAddCategory(null)}
        >
          + Nueva categoría
        </Button>
      </div>
    </div>
  );
}
