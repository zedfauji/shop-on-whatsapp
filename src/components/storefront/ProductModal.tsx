import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import type { Product, ModifierOption } from '../../types/catalog';
import { useCart } from '../../hooks/useCart';
import { ModifierGroup } from './ModifierGroup';
import { Button } from '../ui/Button';

interface ProductModalProps {
  product: Product;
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

const PLACEHOLDER_IMG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="%23F5EDE0"/><text x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle" font-size="64">🍽️</text></svg>';

export function ProductModal({ product, onClose }: ProductModalProps): JSX.Element {
  const { addItem } = useCart();

  // Map: groupId → array of selected option ids
  const [selections, setSelections] = useState<Record<string, string[]>>(() => {
    const init: Record<string, string[]> = {};
    for (const group of product.modifier_groups) {
      // Pre-select defaults
      const defaults = group.options.filter((o) => o.is_default).map((o) => o.id);
      if (group.type === 'single' && defaults.length > 0) {
        init[group.id] = [defaults[0]];
      } else {
        init[group.id] = defaults;
      }
    }
    return init;
  });

  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const [groupErrors, setGroupErrors] = useState<Record<string, boolean>>({});

  const modalRef = useRef<HTMLDivElement>(null);

  // Lock body scroll while open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Focus trap: focus modal on mount
  useEffect(() => {
    modalRef.current?.focus();
  }, []);

  // Close on Escape
  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') onClose();
    },
    [onClose]
  );

  function handleToggle(groupId: string, option: ModifierOption, groupType: 'single' | 'multi'): void {
    setSelections((prev) => {
      const current = prev[groupId] ?? [];
      if (groupType === 'single') {
        return { ...prev, [groupId]: [option.id] };
      }
      // multi
      const group = product.modifier_groups.find((g) => g.id === groupId);
      const maxSel = group?.max_selections ?? 0;
      if (current.includes(option.id)) {
        return { ...prev, [groupId]: current.filter((id) => id !== option.id) };
      }
      if (maxSel > 0 && current.length >= maxSel) {
        // Already at max — don't add
        return prev;
      }
      return { ...prev, [groupId]: [...current, option.id] };
    });
    // Clear error for this group on interaction
    setGroupErrors((prev) => ({ ...prev, [groupId]: false }));
  }

  function validateSelections(): boolean {
    const errors: Record<string, boolean> = {};
    let valid = true;
    for (const group of product.modifier_groups) {
      const selected = selections[group.id] ?? [];
      const count = selected.length;
      if (group.type === 'single' && group.is_required && count === 0) {
        errors[group.id] = true;
        valid = false;
      } else if (group.type === 'multi') {
        if (group.is_required && count < group.min_selections) {
          errors[group.id] = true;
          valid = false;
        } else if (group.max_selections > 0 && count > group.max_selections) {
          errors[group.id] = true;
          valid = false;
        }
      }
    }
    setGroupErrors(errors);
    return valid;
  }

  function computeRunningTotal(): number {
    let delta = 0;
    for (const group of product.modifier_groups) {
      const selectedIds = selections[group.id] ?? [];
      for (const optId of selectedIds) {
        const opt = group.options.find((o) => o.id === optId);
        if (opt) delta += opt.price_delta;
      }
    }
    return (product.base_price + delta) * quantity;
  }

  function handleAddToCart(): void {
    if (!validateSelections()) return;

    const selectedModifiers: ModifierOption[] = [];
    for (const group of product.modifier_groups) {
      const selectedIds = selections[group.id] ?? [];
      for (const optId of selectedIds) {
        const opt = group.options.find((o) => o.id === optId);
        if (opt) selectedModifiers.push(opt);
      }
    }

    addItem(product, selectedModifiers, quantity, notes);
    onClose();
  }

  const allRequiredSatisfied = product.modifier_groups.every((group) => {
    if (!group.is_required) return true;
    const count = (selections[group.id] ?? []).length;
    if (group.type === 'single') return count >= 1;
    return count >= group.min_selections;
  });

  const runningTotal = computeRunningTotal();

  // Styles
  const overlayStyle: CSSProperties = {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(26, 26, 26, 0.6)',
    zIndex: 'var(--z-modal)' as CSSProperties['zIndex'],
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    padding: '0',
  };

  const modalStyle: CSSProperties = {
    backgroundColor: 'var(--color-bg-card)',
    borderRadius: 'var(--radius-xl) var(--radius-xl) 0 0',
    width: '100%',
    maxWidth: '640px',
    maxHeight: '92vh',
    overflowY: 'auto',
    outline: 'none',
    boxShadow: 'var(--shadow-lg)',
    display: 'flex',
    flexDirection: 'column',
  };

  const imageStyle: CSSProperties = {
    width: '100%',
    height: '220px',
    objectFit: 'cover',
    flexShrink: 0,
  };

  const bodyStyle: CSSProperties = {
    padding: 'var(--space-6)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-5)',
  };

  const closeButtonStyle: CSSProperties = {
    position: 'absolute',
    top: 'var(--space-4)',
    right: 'var(--space-4)',
    background: 'rgba(26,26,26,0.5)',
    color: '#fff',
    border: 'none',
    borderRadius: 'var(--radius-full)',
    width: '36px',
    height: '36px',
    cursor: 'pointer',
    fontSize: 'var(--text-lg)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    lineHeight: 1,
    zIndex: 1,
  };

  const imageWrapStyle: CSSProperties = {
    position: 'relative',
    flexShrink: 0,
  };

  const titleStyle: CSSProperties = {
    fontFamily: 'var(--font-heading)',
    fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-2xl)',
    color: 'var(--color-text)',
    lineHeight: 'var(--leading-tight)',
  };

  const descStyle: CSSProperties = {
    fontSize: 'var(--text-base)',
    color: 'var(--color-text-secondary)',
    lineHeight: 'var(--leading-relaxed)',
  };

  const priceStyle: CSSProperties = {
    fontFamily: 'var(--font-heading)',
    fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-xl)',
    color: 'var(--color-primary)',
  };

  const qtyRowStyle: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 'var(--space-4)',
  };

  const qtyBtnStyle: CSSProperties = {
    width: '36px',
    height: '36px',
    borderRadius: 'var(--radius-full)',
    border: '2px solid var(--color-primary)',
    backgroundColor: 'transparent',
    color: 'var(--color-primary)',
    fontSize: 'var(--text-xl)',
    fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    flexShrink: 0,
    lineHeight: 1,
  };

  const qtyValueStyle: CSSProperties = {
    fontFamily: 'var(--font-heading)',
    fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-xl)',
    color: 'var(--color-text)',
    minWidth: '32px',
    textAlign: 'center',
  };

  const footerStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 'var(--space-4)',
    padding: 'var(--space-6)',
    borderTop: '1px solid var(--color-border)',
    backgroundColor: 'var(--color-bg-card)',
    position: 'sticky',
    bottom: 0,
  };

  const totalStyle: CSSProperties = {
    fontFamily: 'var(--font-heading)',
    fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-xl)',
    color: 'var(--color-text)',
    whiteSpace: 'nowrap',
  };

  const notesStyle: CSSProperties = {
    width: '100%',
    padding: 'var(--space-2) var(--space-3)',
    fontFamily: 'var(--font-body)',
    fontSize: 'var(--text-sm)',
    color: 'var(--color-text)',
    backgroundColor: 'var(--color-bg)',
    border: '1.5px solid var(--color-border)',
    borderRadius: 'var(--radius-md)',
    outline: 'none',
    resize: 'vertical',
    minHeight: '64px',
  };

  return (
    <div
      style={overlayStyle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Detalles de ${product.name}`}
    >
      <div
        ref={modalRef}
        style={modalStyle}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        {/* Image */}
        <div style={imageWrapStyle}>
          <img
            src={product.image_url ?? PLACEHOLDER_IMG}
            alt={product.name}
            style={imageStyle}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = PLACEHOLDER_IMG;
            }}
          />
          <button
            style={closeButtonStyle}
            onClick={onClose}
            aria-label="Cerrar"
          >
            ×
          </button>
        </div>

        {/* Body */}
        <div style={bodyStyle}>
          <div>
            <h2 style={titleStyle}>{product.name}</h2>
            <p style={priceStyle}>{formatMXN(product.base_price)}</p>
          </div>

          {product.description && (
            <p style={descStyle}>{product.description}</p>
          )}

          {/* Modifier groups */}
          {product.modifier_groups.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
              {product.modifier_groups.map((group) => (
                <ModifierGroup
                  key={group.id}
                  group={group}
                  selectedOptionIds={selections[group.id] ?? []}
                  hasError={groupErrors[group.id] ?? false}
                  onToggle={(option, groupType) => handleToggle(group.id, option, groupType)}
                />
              ))}
            </div>
          )}

          {/* Quantity */}
          <div>
            <p style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--font-medium)' as CSSProperties['fontWeight'], marginBottom: 'var(--space-2)', color: 'var(--color-text)' }}>
              Cantidad
            </p>
            <div style={qtyRowStyle}>
              <button
                style={{ ...qtyBtnStyle, opacity: quantity <= 1 ? 0.4 : 1, cursor: quantity <= 1 ? 'not-allowed' : 'pointer' }}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1}
                aria-label="Disminuir cantidad"
              >
                −
              </button>
              <span style={qtyValueStyle}>{quantity}</span>
              <button
                style={{ ...qtyBtnStyle, opacity: quantity >= 99 ? 0.4 : 1, cursor: quantity >= 99 ? 'not-allowed' : 'pointer' }}
                onClick={() => setQuantity((q) => Math.min(99, q + 1))}
                disabled={quantity >= 99}
                aria-label="Aumentar cantidad"
              >
                +
              </button>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="product-notes"
              style={{ fontSize: 'var(--text-sm)', fontWeight: 'var(--font-medium)' as CSSProperties['fontWeight'], display: 'block', marginBottom: 'var(--space-2)', color: 'var(--color-text)' }}
            >
              Notas especiales (opcional)
            </label>
            <textarea
              id="product-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej: sin cebolla, bien cocido…"
              style={notesStyle}
            />
          </div>
        </div>

        {/* Sticky footer */}
        <div style={footerStyle}>
          <span style={totalStyle}>{formatMXN(runningTotal)}</span>
          <Button
            variant="primary"
            size="lg"
            disabled={!allRequiredSatisfied}
            onClick={handleAddToCart}
            style={{ flexShrink: 0 }}
          >
            Agregar al carrito
          </Button>
        </div>
      </div>
    </div>
  );
}
