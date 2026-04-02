import type { CSSProperties } from 'react';
import type { Product } from '../../types/catalog';
import { Button } from '../ui/Button';

interface ProductCardProps {
  product: Product;
  onAdd: (product: Product) => void;
}

function formatMXN(amount: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

const PLACEHOLDER_IMG = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect width="120" height="120" fill="%23F5EDE0"/><text x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle" font-size="40">🍽️</text></svg>';

export function ProductCard({ product, onAdd }: ProductCardProps): JSX.Element {
  const isOutOfStock = product.stock_qty !== undefined && product.stock_qty !== null && product.stock_qty === 0;
  const hasDiscount =
    product.original_price !== undefined &&
    product.original_price !== null &&
    product.original_price > product.base_price;

  const cardStyle: CSSProperties = {
    backgroundColor: 'var(--color-bg-card)',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--color-border)',
    boxShadow: 'var(--shadow-sm)',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    opacity: isOutOfStock ? 0.55 : 1,
    transition: 'box-shadow var(--transition-base), transform var(--transition-base)',
    cursor: isOutOfStock ? 'default' : 'pointer',
  };

  const imageContainerStyle: CSSProperties = {
    position: 'relative',
    width: '100%',
    height: '160px',
    overflow: 'hidden',
    backgroundColor: 'var(--color-bg-secondary)',
  };

  const imageStyle: CSSProperties = {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  };

  const badgeStyle: CSSProperties = {
    position: 'absolute',
    top: 'var(--space-2)',
    left: 'var(--space-2)',
    backgroundColor: 'var(--color-text-secondary)',
    color: '#fff',
    fontSize: 'var(--text-xs)',
    fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
    padding: '2px var(--space-2)',
    borderRadius: 'var(--radius-full)',
  };

  const bodyStyle: CSSProperties = {
    padding: 'var(--space-3)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    flexGrow: 1,
  };

  const nameStyle: CSSProperties = {
    fontFamily: 'var(--font-heading)',
    fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-base)',
    color: 'var(--color-text)',
    lineHeight: 'var(--leading-tight)',
  };

  const descStyle: CSSProperties = {
    fontSize: 'var(--text-sm)',
    color: 'var(--color-text-secondary)',
    lineHeight: 'var(--leading-normal)',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    flexGrow: 1,
  };

  const priceRowStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'baseline',
    gap: 'var(--space-2)',
    marginTop: 'var(--space-1)',
  };

  const priceStyle: CSSProperties = {
    fontFamily: 'var(--font-heading)',
    fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-lg)',
    color: 'var(--color-primary)',
  };

  const originalPriceStyle: CSSProperties = {
    fontSize: 'var(--text-sm)',
    color: 'var(--color-text-muted)',
    textDecoration: 'line-through',
  };

  return (
    <article
      style={cardStyle}
      onMouseEnter={(e) => {
        if (!isOutOfStock) {
          (e.currentTarget as HTMLElement).style.boxShadow = 'var(--shadow-md)';
          (e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)';
        }
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.boxShadow = 'var(--shadow-sm)';
        (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
      }}
      aria-label={`Producto: ${product.name}`}
    >
      <div style={imageContainerStyle}>
        <img
          src={product.image_url ?? PLACEHOLDER_IMG}
          alt={product.name}
          style={imageStyle}
          loading="lazy"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = PLACEHOLDER_IMG;
          }}
        />
        {isOutOfStock && <span style={badgeStyle}>Agotado</span>}
      </div>

      <div style={bodyStyle}>
        <h3 style={nameStyle}>{product.name}</h3>

        {product.description && (
          <p style={descStyle}>{product.description}</p>
        )}

        <div style={priceRowStyle}>
          <span style={priceStyle}>{formatMXN(product.base_price)}</span>
          {hasDiscount && product.original_price !== undefined && (
            <span style={originalPriceStyle}>{formatMXN(product.original_price)}</span>
          )}
        </div>

        <Button
          variant="primary"
          size="sm"
          disabled={isOutOfStock}
          onClick={(e) => {
            e.stopPropagation();
            onAdd(product);
          }}
          style={{ width: '100%', marginTop: 'var(--space-2)' }}
        >
          {isOutOfStock ? 'Agotado' : 'Agregar'}
        </Button>
      </div>
    </article>
  );
}
