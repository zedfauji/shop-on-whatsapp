import {
  useState,
  useRef,
  type CSSProperties,
  type DragEvent,
} from 'react';
import { Button } from '../../ui/Button';
import { Spinner } from '../../ui/Spinner';
import type { Product, Category } from '../../../types/catalog';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface ProductListProps {
  category: Category | null;
  products: Product[];
  isLoading?: boolean;
  onNewProduct: () => void;
  onEditProduct: (product: Product) => void;
  onDeleteProduct: (id: string) => void;
  onToggleActive: (id: string, isActive: boolean) => void;
  onReorder: (items: Array<{ id: string; sort_order: number }>) => void;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const containerStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  height: '100%',
  backgroundColor: 'var(--color-bg)',
};

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: 'var(--space-4) var(--space-6)',
  borderBottom: '1px solid var(--color-border)',
  backgroundColor: 'var(--color-bg-card)',
};

const gridStyle: CSSProperties = {
  flex: 1,
  overflowY: 'auto',
  padding: 'var(--space-5) var(--space-6)',
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
  gap: 'var(--space-4)',
  alignContent: 'start',
};

const emptyStateStyle: CSSProperties = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 'var(--space-3)',
  color: 'var(--color-text-muted)',
  fontFamily: 'var(--font-body)',
  padding: 'var(--space-12)',
};

// ---------------------------------------------------------------------------
// Product card
// ---------------------------------------------------------------------------
interface ProductCardProps {
  product: Product;
  isDragOver: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onToggleActive: () => void;
  onDragStart: (e: DragEvent<HTMLDivElement>) => void;
  onDragOver: (e: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
}

function ProductCard({
  product,
  isDragOver,
  onEdit,
  onDelete,
  onToggleActive,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
}: ProductCardProps): JSX.Element {
  const [isHovered, setIsHovered] = useState(false);

  const cardStyle: CSSProperties = {
    backgroundColor: 'var(--color-bg-card)',
    borderRadius: 'var(--radius-lg)',
    border: isDragOver
      ? '2px dashed var(--color-primary)'
      : `1px solid ${isHovered ? 'var(--color-primary)' : 'var(--color-border)'}`,
    boxShadow: isHovered ? 'var(--shadow-md)' : 'var(--shadow-sm)',
    overflow: 'hidden',
    cursor: 'grab',
    transition: 'border-color var(--transition-fast), box-shadow var(--transition-fast)',
    opacity: product.is_active ? 1 : 0.6,
    position: 'relative',
  };

  const imageStyle: CSSProperties = {
    width: '100%',
    height: '120px',
    objectFit: 'cover',
    display: 'block',
    backgroundColor: 'var(--color-bg-secondary)',
  };

  const imagePlaceholderStyle: CSSProperties = {
    width: '100%',
    height: '120px',
    backgroundColor: 'var(--color-bg-secondary)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '32px',
    color: 'var(--color-border)',
  };

  const bodyStyle: CSSProperties = {
    padding: 'var(--space-3)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
  };

  const actionsRowStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-2)',
  };

  return (
    <div
      draggable
      style={cardStyle}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      {/* Drag handle overlay */}
      {isHovered && (
        <div
          style={{
            position: 'absolute',
            top: 'var(--space-2)',
            left: 'var(--space-2)',
            backgroundColor: 'rgba(26,26,26,0.6)',
            color: 'white',
            fontSize: '12px',
            borderRadius: 'var(--radius-sm)',
            padding: '2px 4px',
            zIndex: 1,
          }}
          title="Arrastrar para reordenar"
        >
          ⠿
        </div>
      )}

      {/* Image */}
      {product.image_url ? (
        <img src={product.image_url} alt={product.name} style={imageStyle} />
      ) : (
        <div style={imagePlaceholderStyle} aria-hidden="true">
          🍽️
        </div>
      )}

      <div style={bodyStyle}>
        {/* Name */}
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 'var(--text-sm)',
            fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
            color: 'var(--color-text)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          title={product.name}
        >
          {product.name}
        </p>

        {/* Price */}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-2)' }}>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 'var(--text-base)',
              fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
              color: 'var(--color-primary)',
            }}
          >
            ${product.base_price.toFixed(2)}
          </span>
          {product.original_price !== undefined && product.original_price > product.base_price && (
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 'var(--text-xs)',
                color: 'var(--color-text-muted)',
                textDecoration: 'line-through',
              }}
            >
              ${product.original_price.toFixed(2)}
            </span>
          )}
        </div>

        {/* Modifiers count */}
        {product.modifier_groups.length > 0 && (
          <span
            style={{
              fontSize: 'var(--text-xs)',
              color: 'var(--color-text-muted)',
              fontFamily: 'var(--font-body)',
            }}
          >
            {product.modifier_groups.length} grupo{product.modifier_groups.length !== 1 ? 's' : ''} de modificadores
          </span>
        )}

        {/* Actions row */}
        <div style={actionsRowStyle}>
          {/* Active toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={product.is_active}
            title={product.is_active ? 'Desactivar producto' : 'Activar producto'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleActive();
            }}
            style={{
              width: '36px',
              height: '20px',
              borderRadius: 'var(--radius-full)',
              border: 'none',
              cursor: 'pointer',
              backgroundColor: product.is_active ? 'var(--color-success)' : 'var(--color-border)',
              position: 'relative',
              transition: 'background-color var(--transition-base)',
              flexShrink: 0,
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: '2px',
                left: product.is_active ? '18px' : '2px',
                width: '16px',
                height: '16px',
                borderRadius: 'var(--radius-full)',
                backgroundColor: 'white',
                transition: 'left var(--transition-base)',
              }}
            />
          </button>

          {/* Edit & delete */}
          <div style={{ display: 'flex', gap: 'var(--space-1)' }}>
            <button
              type="button"
              title="Editar producto"
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              style={{
                background: 'none',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                cursor: 'pointer',
                color: 'var(--color-text-secondary)',
                fontSize: '12px',
                padding: '3px 6px',
                fontFamily: 'var(--font-body)',
              }}
            >
              Editar
            </button>
            <button
              type="button"
              title="Eliminar producto"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              style={{
                background: 'none',
                border: '1px solid var(--color-error)',
                borderRadius: 'var(--radius-sm)',
                cursor: 'pointer',
                color: 'var(--color-error)',
                fontSize: '12px',
                padding: '3px 6px',
                fontFamily: 'var(--font-body)',
              }}
            >
              🗑
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main ProductList component
// ---------------------------------------------------------------------------
export function ProductList({
  category,
  products,
  isLoading = false,
  onNewProduct,
  onEditProduct,
  onDeleteProduct,
  onToggleActive,
  onReorder,
}: ProductListProps): JSX.Element {
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const dragSourceId = useRef<string | null>(null);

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

    const sourceIdx = products.findIndex((p) => p.id === sourceId);
    const targetIdx = products.findIndex((p) => p.id === targetId);

    if (sourceIdx === -1 || targetIdx === -1) return;

    // Swap sort_order values
    const updated = products.map((p) => {
      if (p.id === sourceId) return { id: p.id, sort_order: products[targetIdx].sort_order };
      if (p.id === targetId) return { id: p.id, sort_order: products[sourceIdx].sort_order };
      return { id: p.id, sort_order: p.sort_order };
    });

    onReorder(updated);
    dragSourceId.current = null;
  }

  function handleDragEnd(): void {
    dragSourceId.current = null;
    setDragOverId(null);
  }

  if (!category) {
    return (
      <div style={{ ...containerStyle, alignItems: 'center', justifyContent: 'center' }}>
        <div style={emptyStateStyle}>
          <span style={{ fontSize: '48px' }}>📂</span>
          <p style={{ fontSize: 'var(--text-base)', fontWeight: 'var(--font-medium)' as CSSProperties['fontWeight'] }}>
            Selecciona una categoría
          </p>
          <p style={{ fontSize: 'var(--text-sm)', textAlign: 'center' }}>
            Elige una categoría en el panel izquierdo para ver y gestionar sus productos.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      <div style={headerStyle}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'var(--text-lg)',
              fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
              color: 'var(--color-text)',
            }}
          >
            {category.name}
          </h2>
          {products.length > 0 && (
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 'var(--text-xs)',
                color: 'var(--color-text-muted)',
              }}
            >
              {products.length} producto{products.length !== 1 ? 's' : ''}
            </span>
          )}
        </div>

        <Button variant="primary" size="sm" onClick={onNewProduct}>
          + Nuevo producto
        </Button>
      </div>

      {isLoading ? (
        <div style={{ ...emptyStateStyle }}>
          <Spinner size="lg" />
          <p style={{ fontSize: 'var(--text-sm)' }}>Cargando productos…</p>
        </div>
      ) : products.length === 0 ? (
        <div style={emptyStateStyle}>
          <span style={{ fontSize: '48px' }}>🍽️</span>
          <p style={{ fontSize: 'var(--text-base)', fontWeight: 'var(--font-medium)' as CSSProperties['fontWeight'] }}>
            No hay productos en esta categoría
          </p>
          <p style={{ fontSize: 'var(--text-sm)', textAlign: 'center' }}>
            Agrega el primer producto haciendo clic en el botón de arriba.
          </p>
          <Button variant="primary" size="sm" onClick={onNewProduct}>
            + Nuevo producto
          </Button>
        </div>
      ) : (
        <div style={gridStyle}>
          {products.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              isDragOver={dragOverId === product.id}
              onEdit={() => onEditProduct(product)}
              onDelete={() => onDeleteProduct(product.id)}
              onToggleActive={() => onToggleActive(product.id, !product.is_active)}
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', product.id);
                handleDragStart(product.id);
              }}
              onDragOver={(e) => handleDragOver(e, product.id)}
              onDragLeave={handleDragLeave}
              onDrop={(e) => handleDrop(e, product.id)}
              onDragEnd={handleDragEnd}
            />
          ))}
        </div>
      )}
    </div>
  );
}
