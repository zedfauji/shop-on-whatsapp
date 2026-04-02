import { useState, useEffect, type CSSProperties } from 'react';
import { useParams } from 'react-router-dom';
import { CartProvider, useCart } from '../hooks/useCart';
import { useCatalog } from '../hooks/useCatalog';
import { CategoryNav } from '../components/storefront/CategoryNav';
import { ProductGrid } from '../components/storefront/ProductGrid';
import { CartDrawer } from '../components/storefront/CartDrawer';
import { Spinner } from '../components/ui/Spinner';
import { DEFAULT_THEME } from '../types/theme';
import type { TenantTheme } from '../types/theme';

// ---------------------------------------------------------------------------
// Apply a TenantTheme to document CSS variables and optionally load the font
// ---------------------------------------------------------------------------
function applyTheme(theme: TenantTheme): void {
  const root = document.documentElement;
  root.style.setProperty('--color-primary', theme.primary_color);
  root.style.setProperty('--color-accent', theme.accent_color);
  root.style.setProperty('--color-bg', theme.bg_color);

  // Load Google Font dynamically when not the default Inter
  if (theme.font !== 'Inter') {
    const fontId = `gfont-${theme.font}`;
    if (!document.getElementById(fontId)) {
      const link = document.createElement('link');
      link.id = fontId;
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(theme.font)}:wght@400;500;600;700&display=swap`;
      document.head.appendChild(link);
    }
    root.style.setProperty('--font-body', `'${theme.font}', system-ui, -apple-system, sans-serif`);
  } else {
    root.style.removeProperty('--font-body');
  }
}

// ---------------------------------------------------------------------------
// postMessage shape from ThemeEditor preview
// ---------------------------------------------------------------------------
interface ThemePreviewMessage {
  type: 'THEME_PREVIEW';
  theme: TenantTheme;
}

function isThemePreviewMessage(data: unknown): data is ThemePreviewMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as Record<string, unknown>)['type'] === 'THEME_PREVIEW' &&
    typeof (data as Record<string, unknown>)['theme'] === 'object'
  );
}

// ---------------------------------------------------------------------------
// Inner page — uses hooks that depend on CartProvider being in the tree
// ---------------------------------------------------------------------------
function StorefrontInner({ slug }: { slug: string }): JSX.Element {
  const { tenant, categories, productsByCategory, isLoading, error } = useCatalog(slug);
  const { cartState } = useCart();
  const [cartOpen, setCartOpen] = useState(false);

  // Apply tenant theme CSS variables when tenant data loads
  useEffect(() => {
    if (!tenant) return;

    const tenantWithTheme = tenant as typeof tenant & { theme?: TenantTheme };
    const theme: TenantTheme = tenantWithTheme.theme ?? DEFAULT_THEME;
    applyTheme(theme);
  }, [tenant]);

  // Listen for postMessage from ThemeEditor live-preview iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent): void => {
      if (!isThemePreviewMessage(event.data)) return;
      applyTheme(event.data.theme);
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  // Loading
  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
        <Spinner size="lg" label="Cargando menú…" />
      </div>
    );
  }

  // Error
  if (error || !tenant) {
    const message =
      error?.message === 'Restaurante no encontrado' || !tenant
        ? 'Restaurante no encontrado'
        : 'Ocurrió un error al cargar el menú. Por favor intente de nuevo.';

    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '100vh',
          gap: 'var(--space-4)',
          padding: 'var(--space-8)',
          textAlign: 'center',
        }}
      >
        <span style={{ fontSize: '4rem' }}>🍽️</span>
        <h1
          style={{
            fontFamily: 'var(--font-heading)',
            fontSize: 'var(--text-2xl)',
            color: 'var(--color-error)',
          }}
        >
          {message}
        </h1>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--text-base)' }}>
          Verifique la dirección e intente nuevamente.
        </p>
      </div>
    );
  }

  const hasItems = cartState.item_count > 0;

  // Styles
  const headerStyle: CSSProperties = {
    backgroundColor: 'var(--color-bg-card)',
    borderBottom: '1px solid var(--color-border)',
    padding: 'var(--space-4) var(--space-6)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 'var(--space-4)',
    boxShadow: 'var(--shadow-sm)',
  };

  const logoAreaStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-3)',
  };

  const logoImgStyle: CSSProperties = {
    width: '40px',
    height: '40px',
    borderRadius: 'var(--radius-md)',
    objectFit: 'cover',
  };

  const tenantNameStyle: CSSProperties = {
    fontFamily: 'var(--font-heading)',
    fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-xl)',
    color: 'var(--color-text)',
  };

  const cartBtnStyle: CSSProperties = {
    position: 'relative',
    background: 'var(--color-primary)',
    color: '#fff',
    border: 'none',
    borderRadius: 'var(--radius-full)',
    width: '48px',
    height: '48px',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '1.4rem',
    flexShrink: 0,
    boxShadow: 'var(--shadow-sm)',
    transition: 'background-color var(--transition-base)',
  };

  const badgeStyle: CSSProperties = {
    position: 'absolute',
    top: '-4px',
    right: '-4px',
    backgroundColor: 'var(--color-accent)',
    color: '#fff',
    borderRadius: 'var(--radius-full)',
    fontSize: 'var(--text-xs)',
    fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
    width: '20px',
    height: '20px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    lineHeight: 1,
    fontFamily: 'var(--font-body)',
  };

  const mainStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    minHeight: '100vh',
    backgroundColor: 'var(--color-bg)',
  };

  const contentStyle: CSSProperties = {
    maxWidth: '1200px',
    margin: '0 auto',
    width: '100%',
    padding: 'var(--space-6) var(--space-4)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-10)',
  };

  return (
    <div style={mainStyle}>
      {/* Site header */}
      <header style={headerStyle}>
        <div style={logoAreaStyle}>
          {tenant.logo_url && (
            <img src={tenant.logo_url} alt={`Logo de ${tenant.name}`} style={logoImgStyle} />
          )}
          <span style={tenantNameStyle}>{tenant.name}</span>
        </div>

        <button
          style={cartBtnStyle}
          onClick={() => setCartOpen(true)}
          aria-label={`Abrir carrito. ${cartState.item_count} ${cartState.item_count === 1 ? 'artículo' : 'artículos'}`}
        >
          🛒
          {hasItems && (
            <span style={badgeStyle} aria-hidden="true">
              {cartState.item_count > 99 ? '99+' : cartState.item_count}
            </span>
          )}
        </button>
      </header>

      {/* Category navigation */}
      {categories.length > 0 && <CategoryNav categories={categories} />}

      {/* Product sections */}
      <main style={contentStyle} id="menu-content">
        {categories.length === 0 && (
          <p
            style={{
              textAlign: 'center',
              color: 'var(--color-text-muted)',
              fontSize: 'var(--text-lg)',
              padding: 'var(--space-12)',
            }}
          >
            No hay categorías disponibles en este momento.
          </p>
        )}

        {categories.map((cat) => (
          <ProductGrid
            key={cat.id}
            category={cat}
            products={productsByCategory[cat.id] ?? []}
          />
        ))}
      </main>

      {/* Cart drawer */}
      {cartOpen && (
        <CartDrawer slug={slug} onClose={() => setCartOpen(false)} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Public export — wraps in CartProvider so useCart is available inside
// ---------------------------------------------------------------------------
export function StorefrontPage(): JSX.Element {
  const { slug } = useParams<{ slug: string }>();
  const resolvedSlug = slug ?? '';

  return (
    <CartProvider slug={resolvedSlug}>
      <StorefrontInner slug={resolvedSlug} />
    </CartProvider>
  );
}
