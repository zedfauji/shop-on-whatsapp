import { useState, type CSSProperties } from 'react';
import type { Category, Product } from '../../types/catalog';
import { ProductCard } from './ProductCard';
import { ProductModal } from './ProductModal';

interface ProductGridProps {
  category: Category;
  products: Product[];
}

export function ProductGrid({ category, products }: ProductGridProps): JSX.Element {
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const sectionStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-5)',
    scrollMarginTop: '72px',
  };

  const headingStyle: CSSProperties = {
    fontFamily: 'var(--font-heading)',
    fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-2xl)',
    color: 'var(--color-text)',
    paddingBottom: 'var(--space-2)',
    borderBottom: '2px solid var(--color-border)',
  };

  const gridStyle: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
    gap: 'var(--space-4)',
  };

  const emptyStyle: CSSProperties = {
    padding: 'var(--space-8)',
    textAlign: 'center',
    color: 'var(--color-text-muted)',
    fontSize: 'var(--text-sm)',
    fontStyle: 'italic',
  };

  return (
    <>
      <section
        id={`category-${category.id}`}
        style={sectionStyle}
        aria-labelledby={`heading-${category.id}`}
      >
        <h2 id={`heading-${category.id}`} style={headingStyle}>
          {category.name}
        </h2>

        {products.length === 0 ? (
          <p style={emptyStyle}>No hay productos disponibles en esta categoría.</p>
        ) : (
          <div style={gridStyle} role="list" aria-label={`Productos de ${category.name}`}>
            {products.map((product) => (
              <div key={product.id} role="listitem">
                <ProductCard
                  product={product}
                  onAdd={(p) => setSelectedProduct(p)}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {selectedProduct !== null && (
        <ProductModal
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
        />
      )}
    </>
  );
}
