import { useState, useEffect, type CSSProperties } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { useCatalog } from '../hooks/useCatalog';
import { ThemeEditor } from '../components/admin/ThemeEditor';
import { Spinner } from '../components/ui/Spinner';

// ---------------------------------------------------------------------------
// Page styles
// ---------------------------------------------------------------------------

const pageStyle: CSSProperties = {
  minHeight: '100vh',
  backgroundColor: 'var(--color-bg)',
  display: 'flex',
  flexDirection: 'column',
};

const headerStyle: CSSProperties = {
  backgroundColor: 'var(--color-bg-card)',
  borderBottom: '1px solid var(--color-border)',
  boxShadow: 'var(--shadow-sm)',
  padding: 'var(--space-4) var(--space-6)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: 'var(--space-3)',
  position: 'sticky',
  top: 0,
  zIndex: 'var(--z-raised)' as CSSProperties['zIndex'],
};

const mainStyle: CSSProperties = {
  flex: 1,
  padding: 'var(--space-8) var(--space-6)',
  maxWidth: '1400px',
  width: '100%',
  margin: '0 auto',
};

const navLinkStyle: CSSProperties = {
  fontSize: 'var(--text-sm)',
  color: 'var(--color-primary)',
  fontWeight: 600,
  textDecoration: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 'var(--space-1)',
};

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export function ThemeEditorPage(): JSX.Element {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const resolvedSlug = slug ?? '';

  const [isAuthChecking, setIsAuthChecking] = useState(true);

  // Fetch tenant to obtain tenantId
  const { tenant, isLoading: isCatalogLoading } = useCatalog(resolvedSlug);

  // Auth guard
  useEffect(() => {
    let cancelled = false;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled) return;

      if (!session) {
        navigate(`/login?redirect=/${resolvedSlug}/admin/theme`, { replace: true });
        return;
      }

      setIsAuthChecking(false);
    }).catch((err) => {
      if (cancelled) return;
      console.error('[ThemeEditorPage] Error al verificar sesión', err);
      setIsAuthChecking(false);
    });

    return () => {
      cancelled = true;
    };
  }, [resolvedSlug, navigate]);

  // Loading
  if (isAuthChecking || isCatalogLoading) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          backgroundColor: 'var(--color-bg)',
          flexDirection: 'column',
          gap: 'var(--space-4)',
        }}
      >
        <Spinner size="lg" label="Cargando editor de tema…" />
        <p style={{ color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
          Cargando editor de tema…
        </p>
      </div>
    );
  }

  // Tenant not found
  if (!tenant) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          backgroundColor: 'var(--color-bg)',
          flexDirection: 'column',
          gap: 'var(--space-4)',
        }}
      >
        <p style={{ color: 'var(--color-error)', fontSize: 'var(--text-lg)', fontWeight: 600 }}>
          Restaurante no encontrado
        </p>
        <p style={{ color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
          No se encontró el tenant con identificador "{resolvedSlug}".
        </p>
      </div>
    );
  }

  return (
    <div style={pageStyle}>
      {/* Header */}
      <header style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
          {tenant.logo_url && (
            <img
              src={tenant.logo_url}
              alt={`Logo de ${tenant.name}`}
              style={{
                width: '40px',
                height: '40px',
                borderRadius: 'var(--radius-md)',
                objectFit: 'cover',
              }}
            />
          )}
          <div>
            <h1
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'var(--text-xl)',
                fontWeight: 700,
                color: 'var(--color-text)',
                margin: 0,
                lineHeight: 1.2,
              }}
            >
              {tenant.name}
            </h1>
            <p
              style={{
                fontSize: 'var(--text-sm)',
                color: 'var(--color-text-muted)',
                margin: 0,
                lineHeight: 1.4,
              }}
            >
              Panel de Administración — Editor de Tema
            </p>
          </div>
        </div>

        <nav
          aria-label="Navegación de administración"
          style={{ display: 'flex', gap: 'var(--space-4)', alignItems: 'center' }}
        >
          <Link to={`/${resolvedSlug}/admin`} style={navLinkStyle}>
            ← Cola de pedidos
          </Link>
          <Link to={`/${resolvedSlug}/admin/menu`} style={navLinkStyle}>
            Menú
          </Link>
        </nav>
      </header>

      {/* Main */}
      <main style={mainStyle}>
        <ThemeEditor tenantId={tenant.id} slug={resolvedSlug} />
      </main>
    </div>
  );
}
