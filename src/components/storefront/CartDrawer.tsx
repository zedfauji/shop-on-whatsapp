import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart, getItemTotal, cartItemKey } from '../../hooks/useCart';
import { Button } from '../ui/Button';

interface CartDrawerProps {
  slug: string;
  onClose: () => void;
}

function formatMXN(amount: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function CartDrawer({ slug, onClose }: CartDrawerProps): JSX.Element {
  const { cartState, updateQuantity, updateNotes, removeItem } = useCart();
  const navigate = useNavigate();
  const panelRef = useRef<HTMLDivElement>(null);

  // Lock body scroll while drawer open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Focus panel on mount
  useEffect(() => {
    panelRef.current?.focus();
  }, []);

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>): void {
    if (e.key === 'Escape') onClose();
  }

  function handleCheckout(): void {
    onClose();
    navigate(`/${slug}/checkout`);
  }

  // Styles
  const overlayStyle: CSSProperties = {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(26, 26, 26, 0.5)',
    zIndex: 'var(--z-overlay)' as CSSProperties['zIndex'],
    display: 'flex',
    justifyContent: 'flex-end',
  };

  const panelStyle: CSSProperties = {
    backgroundColor: 'var(--color-bg-card)',
    width: '100%',
    maxWidth: '420px',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    boxShadow: 'var(--shadow-lg)',
    outline: 'none',
  };

  const headerStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 'var(--space-5) var(--space-6)',
    borderBottom: '1px solid var(--color-border)',
    flexShrink: 0,
  };

  const titleStyle: CSSProperties = {
    fontFamily: 'var(--font-heading)',
    fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-xl)',
    color: 'var(--color-text)',
  };

  const closeBtnStyle: CSSProperties = {
    background: 'none',
    border: 'none',
    fontSize: 'var(--text-2xl)',
    cursor: 'pointer',
    color: 'var(--color-text-secondary)',
    lineHeight: 1,
    padding: 'var(--space-1)',
  };

  const bodyStyle: CSSProperties = {
    flexGrow: 1,
    overflowY: 'auto',
    padding: 'var(--space-4) var(--space-6)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-4)',
  };

  const emptyStyle: CSSProperties = {
    flexGrow: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 'var(--space-4)',
    color: 'var(--color-text-muted)',
    textAlign: 'center',
    padding: 'var(--space-8)',
  };

  const footerStyle: CSSProperties = {
    padding: 'var(--space-5) var(--space-6)',
    borderTop: '1px solid var(--color-border)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-4)',
    flexShrink: 0,
  };

  const totalRowStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  };

  const totalLabelStyle: CSSProperties = {
    fontFamily: 'var(--font-heading)',
    fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-lg)',
    color: 'var(--color-text)',
  };

  const totalValueStyle: CSSProperties = {
    fontFamily: 'var(--font-heading)',
    fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-xl)',
    color: 'var(--color-primary)',
  };

  const itemCardStyle: CSSProperties = {
    backgroundColor: 'var(--color-bg)',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--color-border)',
    padding: 'var(--space-4)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-3)',
  };

  const itemNameStyle: CSSProperties = {
    fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-base)',
    color: 'var(--color-text)',
  };

  const modSummaryStyle: CSSProperties = {
    fontSize: 'var(--text-xs)',
    color: 'var(--color-text-muted)',
    lineHeight: 'var(--leading-normal)',
  };

  const qtyRowStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  };

  const qtyControlStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-2)',
  };

  const qtyBtnStyle: CSSProperties = {
    width: '28px',
    height: '28px',
    borderRadius: 'var(--radius-full)',
    border: '1.5px solid var(--color-primary)',
    backgroundColor: 'transparent',
    color: 'var(--color-primary)',
    fontSize: 'var(--text-base)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    lineHeight: 1,
    flexShrink: 0,
  };

  const qtyValueStyle: CSSProperties = {
    fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-base)',
    color: 'var(--color-text)',
    minWidth: '24px',
    textAlign: 'center',
  };

  const itemTotalStyle: CSSProperties = {
    fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-base)',
    color: 'var(--color-text)',
    whiteSpace: 'nowrap',
  };

  const removeBtnStyle: CSSProperties = {
    background: 'none',
    border: 'none',
    color: 'var(--color-error)',
    fontSize: 'var(--text-xs)',
    cursor: 'pointer',
    padding: 0,
    alignSelf: 'flex-start',
    textDecoration: 'underline',
  };

  const notesInputStyle: CSSProperties = {
    width: '100%',
    padding: 'var(--space-2) var(--space-3)',
    fontFamily: 'var(--font-body)',
    fontSize: 'var(--text-xs)',
    color: 'var(--color-text)',
    backgroundColor: 'var(--color-bg-card)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius-sm)',
    outline: 'none',
    resize: 'vertical',
  };

  return (
    <div
      style={overlayStyle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Carrito de compras"
    >
      <div
        ref={panelRef}
        style={panelStyle}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        {/* Header */}
        <div style={headerStyle}>
          <h2 style={titleStyle}>Su carrito</h2>
          <button style={closeBtnStyle} onClick={onClose} aria-label="Cerrar carrito">
            ×
          </button>
        </div>

        {/* Body */}
        {cartState.items.length === 0 ? (
          <div style={emptyStyle}>
            <span style={{ fontSize: '4rem' }}>🛒</span>
            <p style={{ fontSize: 'var(--text-lg)', fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'] }}>
              Tu carrito está vacío
            </p>
            <p style={{ fontSize: 'var(--text-sm)' }}>
              Agregue productos del menú para continuar.
            </p>
          </div>
        ) : (
          <div style={bodyStyle}>
            {cartState.items.map((item, index) => {
              const modKey = item.modifier_options.map((m) => m.id).sort().join(',');
              const key = cartItemKey(item.product_id, item.modifier_options);
              const modSummary = item.modifier_options.map((m) => m.name).join(', ');

              return (
                <div key={`${key}-${index}`} style={itemCardStyle}>
                  <div style={itemNameStyle}>{item.product_name}</div>

                  {modSummary && (
                    <div style={modSummaryStyle}>{modSummary}</div>
                  )}

                  {/* Notes input */}
                  <textarea
                    value={item.notes ?? ''}
                    onChange={(e) => updateNotes(index, e.target.value)}
                    placeholder="Notas especiales (opcional)"
                    style={notesInputStyle}
                    rows={2}
                    aria-label={`Notas para ${item.product_name}`}
                  />

                  <div style={qtyRowStyle}>
                    <div style={qtyControlStyle}>
                      <button
                        style={{ ...qtyBtnStyle, opacity: item.quantity <= 1 ? 0.4 : 1 }}
                        onClick={() => updateQuantity(index, item.quantity - 1)}
                        disabled={item.quantity <= 1}
                        aria-label="Disminuir cantidad"
                      >
                        −
                      </button>
                      <span style={qtyValueStyle}>{item.quantity}</span>
                      <button
                        style={{ ...qtyBtnStyle, opacity: item.quantity >= 99 ? 0.4 : 1 }}
                        onClick={() => updateQuantity(index, item.quantity + 1)}
                        disabled={item.quantity >= 99}
                        aria-label="Aumentar cantidad"
                      >
                        +
                      </button>
                    </div>
                    <span style={itemTotalStyle}>{formatMXN(getItemTotal(item))}</span>
                  </div>

                  <button
                    style={removeBtnStyle}
                    onClick={() => removeItem(item.product_id, modKey)}
                    aria-label={`Eliminar ${item.product_name} del carrito`}
                  >
                    Eliminar
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer */}
        {cartState.items.length > 0 && (
          <div style={footerStyle}>
            <div style={totalRowStyle}>
              <span style={totalLabelStyle}>Total</span>
              <span style={totalValueStyle}>{formatMXN(cartState.total_mxn)}</span>
            </div>
            <Button
              variant="primary"
              size="lg"
              onClick={handleCheckout}
              style={{ width: '100%' }}
            >
              Continuar al pago
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
