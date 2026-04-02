import { useState, useEffect, type CSSProperties, type FormEvent } from 'react';
import { z } from 'zod';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import type { Category } from '../../../types/catalog';
import type { CategoryFormData } from '../../../hooks/useMenuBuilder';

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
const categorySchema = z.object({
  name: z.string().min(1, 'El nombre es obligatorio').max(100, 'Máximo 100 caracteres'),
  description: z.string().max(500, 'Máximo 500 caracteres').optional(),
  parent_id: z.string().nullable(),
  is_active: z.boolean(),
  sort_order: z.number().int().min(0),
});

type ValidationErrors = Partial<Record<keyof CategoryFormData, string>>;

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface CategoryFormProps {
  /** When provided, the form is in edit mode */
  initialData?: Partial<CategoryFormData> & { id?: string };
  /** All categories (flat tree) for the parent selector */
  allCategories: Category[];
  /** The ID of the category being edited (to exclude from parent options) */
  editingId?: string;
  isSaving?: boolean;
  onSave: (data: CategoryFormData) => void;
  onCancel: () => void;
}

// ---------------------------------------------------------------------------
// Flatten category tree for select options
// ---------------------------------------------------------------------------
interface FlatCategoryOption {
  id: string;
  name: string;
  level: number;
}

function flattenCategories(
  cats: Category[],
  level = 0,
  excludeId?: string
): FlatCategoryOption[] {
  const result: FlatCategoryOption[] = [];
  for (const cat of cats) {
    if (cat.id === excludeId) continue;
    result.push({ id: cat.id, name: cat.name, level });
    if (cat.subcategories && cat.subcategories.length > 0) {
      result.push(...flattenCategories(cat.subcategories, level + 1, excludeId));
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const overlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  backgroundColor: 'rgba(26, 26, 26, 0.5)',
  zIndex: 'var(--z-modal)' as CSSProperties['zIndex'],
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 'var(--space-4)',
};

const modalStyle: CSSProperties = {
  backgroundColor: 'var(--color-bg-card)',
  borderRadius: 'var(--radius-lg)',
  boxShadow: 'var(--shadow-lg)',
  width: '100%',
  maxWidth: '480px',
  maxHeight: '90vh',
  overflowY: 'auto',
};

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: 'var(--space-5) var(--space-6)',
  borderBottom: '1px solid var(--color-border)',
};

const bodyStyle: CSSProperties = {
  padding: 'var(--space-6)',
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-5)',
};

const footerStyle: CSSProperties = {
  display: 'flex',
  gap: 'var(--space-3)',
  justifyContent: 'flex-end',
  padding: 'var(--space-4) var(--space-6)',
  borderTop: '1px solid var(--color-border)',
};

const labelStyle: CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 'var(--text-sm)',
  fontWeight: 'var(--font-medium)' as CSSProperties['fontWeight'],
  color: 'var(--color-text)',
  display: 'block',
  marginBottom: 'var(--space-1)',
};

const selectStyle: CSSProperties = {
  width: '100%',
  padding: 'var(--space-2) var(--space-3)',
  fontFamily: 'var(--font-body)',
  fontSize: 'var(--text-base)',
  color: 'var(--color-text)',
  backgroundColor: 'var(--color-bg-card)',
  border: '1.5px solid var(--color-border)',
  borderRadius: 'var(--radius-md)',
  outline: 'none',
};

const textareaStyle: CSSProperties = {
  width: '100%',
  padding: 'var(--space-2) var(--space-3)',
  fontFamily: 'var(--font-body)',
  fontSize: 'var(--text-base)',
  color: 'var(--color-text)',
  backgroundColor: 'var(--color-bg-card)',
  border: '1.5px solid var(--color-border)',
  borderRadius: 'var(--radius-md)',
  outline: 'none',
  resize: 'vertical',
  minHeight: '80px',
};

const toggleRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--space-3)',
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function CategoryForm({
  initialData,
  allCategories,
  editingId,
  isSaving = false,
  onSave,
  onCancel,
}: CategoryFormProps): JSX.Element {
  const [name, setName] = useState(initialData?.name ?? '');
  const [description, setDescription] = useState(initialData?.description ?? '');
  const [parentId, setParentId] = useState<string | null>(initialData?.parent_id ?? null);
  const [isActive, setIsActive] = useState(initialData?.is_active ?? true);
  const [errors, setErrors] = useState<ValidationErrors>({});

  const isEditing = Boolean(initialData?.id);
  const flatOptions = flattenCategories(allCategories, 0, editingId);

  // Re-initialize when initialData changes (e.g. switching between edit targets)
  useEffect(() => {
    setName(initialData?.name ?? '');
    setDescription(initialData?.description ?? '');
    setParentId(initialData?.parent_id ?? null);
    setIsActive(initialData?.is_active ?? true);
    setErrors({});
  }, [initialData]);

  function handleSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();

    const payload: CategoryFormData = {
      name: name.trim(),
      description: description.trim() || undefined,
      parent_id: parentId,
      is_active: isActive,
      sort_order: initialData?.sort_order ?? 1,
    };

    const result = categorySchema.safeParse(payload);
    if (!result.success) {
      const fieldErrors: ValidationErrors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0] as keyof CategoryFormData;
        fieldErrors[field] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }

    setErrors({});
    onSave(payload);
  }

  return (
    <div style={overlayStyle} role="dialog" aria-modal="true" aria-labelledby="cat-form-title">
      <div style={modalStyle}>
        <div style={headerStyle}>
          <h2
            id="cat-form-title"
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'var(--text-xl)',
              fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
              color: 'var(--color-text)',
            }}
          >
            {isEditing ? 'Editar categoría' : 'Nueva categoría'}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cerrar"
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--color-text-muted)',
              fontSize: 'var(--text-xl)',
              lineHeight: 1,
              padding: 'var(--space-1)',
            }}
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div style={bodyStyle}>
            <Input
              label="Nombre *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={errors.name}
              placeholder="Ej. Tacos, Bebidas, Postres…"
              maxLength={100}
              required
            />

            <div>
              <label style={labelStyle} htmlFor="cat-desc">
                Descripción
              </label>
              <textarea
                id="cat-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descripción opcional de la categoría"
                maxLength={500}
                style={textareaStyle}
              />
              {errors.description && (
                <span
                  role="alert"
                  style={{
                    fontSize: 'var(--text-xs)',
                    color: 'var(--color-error)',
                    marginTop: 'var(--space-1)',
                    display: 'block',
                  }}
                >
                  {errors.description}
                </span>
              )}
            </div>

            <div>
              <label style={labelStyle} htmlFor="cat-parent">
                Categoría padre
              </label>
              <select
                id="cat-parent"
                value={parentId ?? ''}
                onChange={(e) => setParentId(e.target.value === '' ? null : e.target.value)}
                style={selectStyle}
              >
                <option value="">— Sin categoría padre (raíz) —</option>
                {flatOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {'  '.repeat(opt.level)}{opt.level > 0 ? '└ ' : ''}{opt.name}
                  </option>
                ))}
              </select>
            </div>

            <div style={toggleRowStyle}>
              <span style={{ fontFamily: 'var(--font-body)', fontSize: 'var(--text-sm)', fontWeight: 'var(--font-medium)' as CSSProperties['fontWeight'], color: 'var(--color-text)' }}>
                Activa
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={isActive}
                onClick={() => setIsActive(!isActive)}
                style={{
                  width: '48px',
                  height: '26px',
                  borderRadius: 'var(--radius-full)',
                  border: 'none',
                  cursor: 'pointer',
                  backgroundColor: isActive ? 'var(--color-success)' : 'var(--color-border)',
                  position: 'relative',
                  transition: 'background-color var(--transition-base)',
                  flexShrink: 0,
                }}
              >
                <span
                  style={{
                    position: 'absolute',
                    top: '3px',
                    left: isActive ? '25px' : '3px',
                    width: '20px',
                    height: '20px',
                    borderRadius: 'var(--radius-full)',
                    backgroundColor: 'white',
                    transition: 'left var(--transition-base)',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                />
              </button>
            </div>
          </div>

          <div style={footerStyle}>
            <Button type="button" variant="ghost" onClick={onCancel} disabled={isSaving}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" isLoading={isSaving}>
              Guardar
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
