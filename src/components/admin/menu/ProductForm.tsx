import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type CSSProperties,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import { z } from 'zod';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { Spinner } from '../../ui/Spinner';
import { ModifierGroupForm, type ModifierGroupErrors } from './ModifierGroupForm';
import type { Category, Product } from '../../../types/catalog';
import type { ProductFormData, ModifierGroupFormData } from '../../../hooks/useMenuBuilder';

// ---------------------------------------------------------------------------
// Validation schema
// ---------------------------------------------------------------------------
const productSchema = z.object({
  name: z.string().min(1, 'El nombre es obligatorio').max(100, 'Máximo 100 caracteres'),
  description: z.string().max(500, 'Máximo 500 caracteres').optional(),
  base_price: z.number({ invalid_type_error: 'Ingresa un precio válido' }).positive('El precio debe ser mayor a 0'),
  original_price: z.number().positive('El precio original debe ser mayor a 0').optional(),
  category_id: z.string().min(1, 'Selecciona una categoría'),
  sku: z.string().max(100).optional(),
  stock_qty: z.number().int().min(0).optional(),
  modifier_groups: z.array(
    z.object({
      name: z.string().min(1, 'El nombre del grupo es obligatorio'),
      type: z.enum(['single', 'multi']),
      is_required: z.boolean(),
      min_selections: z.number().int().min(0),
      max_selections: z.number().int().min(1),
      options: z.array(
        z.object({
          name: z.string().min(1, 'El nombre de la opción es obligatorio'),
          price_delta: z.number(),
          is_default: z.boolean(),
        })
      ),
    }).refine(
      (g) => g.type === 'single' || g.max_selections >= g.min_selections,
      { message: 'El máximo debe ser mayor o igual al mínimo', path: ['max_selections'] }
    )
  ),
});

type FormErrors = Partial<{
  name: string;
  description: string;
  base_price: string;
  original_price: string;
  category_id: string;
  sku: string;
  stock_qty: string;
}>;

// ---------------------------------------------------------------------------
// Flatten categories for select
// ---------------------------------------------------------------------------
interface FlatCategoryOption {
  id: string;
  name: string;
  level: number;
}

function flattenCategories(cats: Category[], level = 0): FlatCategoryOption[] {
  const result: FlatCategoryOption[] = [];
  for (const cat of cats) {
    result.push({ id: cat.id, name: cat.name, level });
    if (cat.subcategories && cat.subcategories.length > 0) {
      result.push(...flattenCategories(cat.subcategories, level + 1));
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface ProductFormProps {
  /** When provided — edit mode */
  product?: Product;
  /** Pre-selected category */
  defaultCategoryId?: string;
  allCategories: Category[];
  isSaving?: boolean;
  onSave: (data: ProductFormData) => void;
  onCancel: () => void;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const overlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  backgroundColor: 'rgba(26, 26, 26, 0.4)',
  zIndex: 'var(--z-modal)' as CSSProperties['zIndex'],
  display: 'flex',
  justifyContent: 'flex-end',
};

const drawerStyle: CSSProperties = {
  width: '100%',
  maxWidth: '560px',
  height: '100%',
  backgroundColor: 'var(--color-bg-card)',
  boxShadow: 'var(--shadow-lg)',
  display: 'flex',
  flexDirection: 'column',
  overflowY: 'auto',
};

const drawerHeaderStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: 'var(--space-5) var(--space-6)',
  borderBottom: '1px solid var(--color-border)',
  position: 'sticky',
  top: 0,
  backgroundColor: 'var(--color-bg-card)',
  zIndex: 1,
};

const drawerBodyStyle: CSSProperties = {
  flex: 1,
  padding: 'var(--space-6)',
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-5)',
  overflowY: 'auto',
};

const drawerFooterStyle: CSSProperties = {
  display: 'flex',
  gap: 'var(--space-3)',
  justifyContent: 'flex-end',
  padding: 'var(--space-4) var(--space-6)',
  borderTop: '1px solid var(--color-border)',
  position: 'sticky',
  bottom: 0,
  backgroundColor: 'var(--color-bg-card)',
};

const labelStyle: CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 'var(--text-sm)',
  fontWeight: 'var(--font-medium)' as CSSProperties['fontWeight'],
  color: 'var(--color-text)',
  display: 'block',
  marginBottom: 'var(--space-1)',
};

const sectionStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-3)',
};

const sectionTitleStyle: CSSProperties = {
  fontFamily: 'var(--font-heading)',
  fontSize: 'var(--text-base)',
  fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
  color: 'var(--color-text)',
  paddingBottom: 'var(--space-2)',
  borderBottom: '1px solid var(--color-border)',
};

const rowStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 'var(--space-3)',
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
// Image upload area
// ---------------------------------------------------------------------------
interface ImageUploadAreaProps {
  preview: string | null;
  isUploading: boolean;
  onFileSelect: (file: File) => void;
}

function ImageUploadArea({ preview, isUploading, onFileSelect }: ImageUploadAreaProps): JSX.Element {
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleDrop(e: DragEvent<HTMLDivElement>): void {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) {
      onFileSelect(file);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>): void {
    const file = e.target.files?.[0];
    if (file) onFileSelect(file);
  }

  const areaStyle: CSSProperties = {
    border: `2px dashed ${isDragOver ? 'var(--color-primary)' : 'var(--color-border)'}`,
    borderRadius: 'var(--radius-md)',
    backgroundColor: isDragOver ? 'var(--color-primary-light)' : 'var(--color-bg-secondary)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    cursor: 'pointer',
    transition: 'border-color var(--transition-base), background-color var(--transition-base)',
    minHeight: preview ? 'auto' : '120px',
    overflow: 'hidden',
    position: 'relative',
  };

  return (
    <div
      style={areaStyle}
      onClick={() => fileInputRef.current?.click()}
      onDrop={handleDrop}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      role="button"
      tabIndex={0}
      aria-label="Área de carga de imagen"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
      }}
    >
      {isUploading ? (
        <div style={{ padding: 'var(--space-6)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-2)' }}>
          <Spinner size="md" />
          <span style={{ fontFamily: 'var(--font-body)', fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>
            Subiendo imagen…
          </span>
        </div>
      ) : preview ? (
        <div style={{ position: 'relative', width: '100%' }}>
          <img
            src={preview}
            alt="Vista previa"
            style={{ width: '100%', maxHeight: '200px', objectFit: 'cover', display: 'block' }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundColor: 'rgba(0,0,0,0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: 0,
              transition: 'opacity var(--transition-base)',
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLDivElement).style.opacity = '1';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLDivElement).style.opacity = '0';
            }}
          >
            <span style={{ color: 'white', fontFamily: 'var(--font-body)', fontSize: 'var(--text-sm)' }}>
              Cambiar imagen
            </span>
          </div>
        </div>
      ) : (
        <div style={{ padding: 'var(--space-6)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-2)' }}>
          <span style={{ fontSize: '32px' }}>🖼️</span>
          <span style={{ fontFamily: 'var(--font-body)', fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
            Arrastra una imagen o haz clic para seleccionar
          </span>
          <span style={{ fontFamily: 'var(--font-body)', fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
            JPG, PNG, WEBP — máx. 5 MB
          </span>
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Toggle switch
// ---------------------------------------------------------------------------
function Toggle({
  checked,
  onChange,
  label,
  id,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  id: string;
}): JSX.Element {
  return (
    <div style={toggleRowStyle}>
      <span
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 'var(--text-sm)',
          fontWeight: 'var(--font-medium)' as CSSProperties['fontWeight'],
          color: 'var(--color-text)',
        }}
      >
        {label}
      </span>
      <button
        type="button"
        role="switch"
        id={id}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        style={{
          width: '48px',
          height: '26px',
          borderRadius: 'var(--radius-full)',
          border: 'none',
          cursor: 'pointer',
          backgroundColor: checked ? 'var(--color-success)' : 'var(--color-border)',
          position: 'relative',
          transition: 'background-color var(--transition-base)',
          flexShrink: 0,
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: '3px',
            left: checked ? '25px' : '3px',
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
  );
}

// ---------------------------------------------------------------------------
// Main ProductForm component
// ---------------------------------------------------------------------------
export function ProductForm({
  product,
  defaultCategoryId,
  allCategories,
  isSaving = false,
  onSave,
  onCancel,
}: ProductFormProps): JSX.Element {
  const isEditing = Boolean(product);
  const flatCategories = flattenCategories(allCategories);

  // Form state
  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [basePrice, setBasePrice] = useState(product?.base_price?.toString() ?? '');
  const [originalPrice, setOriginalPrice] = useState(product?.original_price?.toString() ?? '');
  const [categoryId, setCategoryId] = useState(product?.category_id ?? defaultCategoryId ?? '');
  const [sku, setSku] = useState('');
  const [stockUnlimited, setStockUnlimited] = useState(product?.stock_qty === undefined || product?.stock_qty === null);
  const [stockQty, setStockQty] = useState(product?.stock_qty?.toString() ?? '');
  const [isActive, setIsActive] = useState(product?.is_active ?? true);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(product?.image_url ?? null);
  const isUploadingImage = false;
  const [modifierGroups, setModifierGroups] = useState<ModifierGroupFormData[]>(
    () =>
      (product?.modifier_groups ?? []).map((mg) => ({
        id: mg.id,
        name: mg.name,
        type: mg.type,
        is_required: mg.is_required,
        min_selections: mg.min_selections,
        max_selections: mg.max_selections,
        options: mg.options.map((o) => ({
          id: o.id,
          name: o.name,
          price_delta: o.price_delta,
          is_default: o.is_default,
        })),
      }))
  );

  const [formErrors, setFormErrors] = useState<FormErrors>({});
  const [mgErrors, setMgErrors] = useState<ModifierGroupErrors[]>([]);

  // Reset form when product changes
  useEffect(() => {
    setName(product?.name ?? '');
    setDescription(product?.description ?? '');
    setBasePrice(product?.base_price?.toString() ?? '');
    setOriginalPrice(product?.original_price?.toString() ?? '');
    setCategoryId(product?.category_id ?? defaultCategoryId ?? '');
    setSku('');
    setStockUnlimited(product?.stock_qty === undefined || product?.stock_qty === null);
    setStockQty(product?.stock_qty?.toString() ?? '');
    setIsActive(product?.is_active ?? true);
    setImageFile(null);
    setImagePreview(product?.image_url ?? null);
    setModifierGroups(
      (product?.modifier_groups ?? []).map((mg) => ({
        id: mg.id,
        name: mg.name,
        type: mg.type,
        is_required: mg.is_required,
        min_selections: mg.min_selections,
        max_selections: mg.max_selections,
        options: mg.options.map((o) => ({
          id: o.id,
          name: o.name,
          price_delta: o.price_delta,
          is_default: o.is_default,
        })),
      }))
    );
    setFormErrors({});
    setMgErrors([]);
  }, [product, defaultCategoryId]);

  const handleImageSelect = useCallback(async (file: File): Promise<void> => {
    setImageFile(file);
    // Show local preview immediately
    const reader = new FileReader();
    reader.onload = (e) => {
      setImagePreview(e.target?.result as string);
    };
    reader.readAsDataURL(file);
  }, []);

  function addModifierGroup(): void {
    const newGroup: ModifierGroupFormData = {
      name: '',
      type: 'single',
      is_required: false,
      min_selections: 1,
      max_selections: 1,
      options: [],
    };
    setModifierGroups((prev) => [...prev, newGroup]);
  }

  function updateModifierGroup(index: number, updated: ModifierGroupFormData): void {
    setModifierGroups((prev) => prev.map((g, i) => (i === index ? updated : g)));
  }

  function removeModifierGroup(index: number): void {
    setModifierGroups((prev) => prev.filter((_, i) => i !== index));
    setMgErrors((prev) => prev.filter((_, i) => i !== index));
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>): void {
    e.preventDefault();

    const parsedBasePrice = parseFloat(basePrice);
    const parsedOriginalPrice = originalPrice.trim() !== '' ? parseFloat(originalPrice) : undefined;
    const parsedStockQty = !stockUnlimited && stockQty.trim() !== '' ? parseInt(stockQty, 10) : undefined;

    const payload = {
      name: name.trim(),
      description: description.trim() || undefined,
      base_price: parsedBasePrice,
      original_price: parsedOriginalPrice,
      category_id: categoryId,
      sku: sku.trim() || undefined,
      stock_qty: parsedStockQty,
      modifier_groups: modifierGroups,
    };

    const result = productSchema.safeParse(payload);

    if (!result.success) {
      const fe: FormErrors = {};
      const mgErrs: ModifierGroupErrors[] = [];

      for (const issue of result.error.issues) {
        const path = issue.path;

        if (path[0] === 'modifier_groups' && typeof path[1] === 'number') {
          const gi = path[1];
          if (!mgErrs[gi]) mgErrs[gi] = {};
          if (path[2] === 'name') mgErrs[gi].name = issue.message;
          if (path[2] === 'max_selections') mgErrs[gi].max_selections = issue.message;
          if (path[2] === 'options' && typeof path[3] === 'number') {
            if (!mgErrs[gi].options) mgErrs[gi].options = [];
            const oi = path[3];
            if (!mgErrs[gi].options![oi]) mgErrs[gi].options![oi] = {};
            if (path[4] === 'name') {
              mgErrs[gi].options![oi]!.name = issue.message;
            }
          }
        } else {
          const field = path[0] as keyof FormErrors;
          fe[field] = issue.message;
        }
      }

      setFormErrors(fe);
      setMgErrors(mgErrs);
      return;
    }

    setFormErrors({});
    setMgErrors([]);

    const formData: ProductFormData = {
      name: payload.name,
      description: payload.description,
      base_price: payload.base_price,
      original_price: payload.original_price,
      category_id: payload.category_id,
      sku: payload.sku,
      stock_qty: payload.stock_qty,
      image: imageFile,
      is_active: isActive,
      modifier_groups: modifierGroups,
    };

    onSave(formData);
  }

  return (
    <div style={overlayStyle} role="dialog" aria-modal="true" aria-labelledby="product-form-title">
      <div style={drawerStyle}>
        <div style={drawerHeaderStyle}>
          <h2
            id="product-form-title"
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'var(--text-xl)',
              fontWeight: 'var(--font-bold)' as CSSProperties['fontWeight'],
              color: 'var(--color-text)',
            }}
          >
            {isEditing ? 'Editar producto' : 'Nuevo producto'}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cerrar panel"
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

        <form
          onSubmit={handleSubmit}
          noValidate
          style={{ display: 'flex', flexDirection: 'column', flex: 1 }}
        >
          <div style={drawerBodyStyle}>
            {/* Image upload */}
            <div style={sectionStyle}>
              <p style={sectionTitleStyle}>Imagen del producto</p>
              <ImageUploadArea
                preview={imagePreview}
                isUploading={isUploadingImage}
                onFileSelect={handleImageSelect}
              />
            </div>

            {/* Basic info */}
            <div style={sectionStyle}>
              <p style={sectionTitleStyle}>Información básica</p>

              <Input
                label="Nombre *"
                value={name}
                onChange={(e) => setName(e.target.value)}
                error={formErrors.name}
                placeholder="Nombre del producto"
                maxLength={100}
                required
              />

              <div>
                <label style={labelStyle} htmlFor="prod-desc">
                  Descripción
                </label>
                <textarea
                  id="prod-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Descripción breve del producto"
                  maxLength={500}
                  style={textareaStyle}
                />
                {formErrors.description && (
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-error)', display: 'block', marginTop: 'var(--space-1)' }}>
                    {formErrors.description}
                  </span>
                )}
              </div>

              <div>
                <label style={labelStyle} htmlFor="prod-category">
                  Categoría *
                </label>
                <select
                  id="prod-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  style={{
                    ...selectStyle,
                    borderColor: formErrors.category_id ? 'var(--color-error)' : 'var(--color-border)',
                  }}
                >
                  <option value="">— Selecciona una categoría —</option>
                  {flatCategories.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {'  '.repeat(opt.level)}{opt.level > 0 ? '└ ' : ''}{opt.name}
                    </option>
                  ))}
                </select>
                {formErrors.category_id && (
                  <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-error)', display: 'block', marginTop: 'var(--space-1)' }}>
                    {formErrors.category_id}
                  </span>
                )}
              </div>
            </div>

            {/* Pricing */}
            <div style={sectionStyle}>
              <p style={sectionTitleStyle}>Precios</p>
              <div style={rowStyle}>
                <div>
                  <label style={labelStyle} htmlFor="prod-base-price">
                    Precio base * (MXN)
                  </label>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      border: `1.5px solid ${formErrors.base_price ? 'var(--color-error)' : 'var(--color-border)'}`,
                      borderRadius: 'var(--radius-md)',
                      overflow: 'hidden',
                    }}
                  >
                    <span
                      style={{
                        padding: '0 var(--space-2)',
                        color: 'var(--color-text-muted)',
                        backgroundColor: 'var(--color-bg-secondary)',
                        borderRight: '1px solid var(--color-border)',
                        fontFamily: 'var(--font-body)',
                        display: 'flex',
                        alignItems: 'center',
                        height: '40px',
                      }}
                    >
                      $
                    </span>
                    <input
                      id="prod-base-price"
                      type="number"
                      step="0.01"
                      min="0"
                      value={basePrice}
                      onChange={(e) => setBasePrice(e.target.value)}
                      style={{
                        flex: 1,
                        padding: 'var(--space-2) var(--space-3)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 'var(--text-base)',
                        color: 'var(--color-text)',
                        border: 'none',
                        outline: 'none',
                        backgroundColor: 'transparent',
                        height: '40px',
                      }}
                      aria-label="Precio base en pesos mexicanos"
                    />
                  </div>
                  {formErrors.base_price && (
                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-error)', display: 'block', marginTop: 'var(--space-1)' }}>
                      {formErrors.base_price}
                    </span>
                  )}
                </div>

                <div>
                  <label style={labelStyle} htmlFor="prod-orig-price">
                    Precio original (tachado)
                  </label>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      border: `1.5px solid ${formErrors.original_price ? 'var(--color-error)' : 'var(--color-border)'}`,
                      borderRadius: 'var(--radius-md)',
                      overflow: 'hidden',
                    }}
                  >
                    <span
                      style={{
                        padding: '0 var(--space-2)',
                        color: 'var(--color-text-muted)',
                        backgroundColor: 'var(--color-bg-secondary)',
                        borderRight: '1px solid var(--color-border)',
                        fontFamily: 'var(--font-body)',
                        display: 'flex',
                        alignItems: 'center',
                        height: '40px',
                        textDecoration: 'line-through',
                      }}
                    >
                      $
                    </span>
                    <input
                      id="prod-orig-price"
                      type="number"
                      step="0.01"
                      min="0"
                      value={originalPrice}
                      onChange={(e) => setOriginalPrice(e.target.value)}
                      placeholder="Opcional"
                      style={{
                        flex: 1,
                        padding: 'var(--space-2) var(--space-3)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 'var(--text-base)',
                        color: 'var(--color-text)',
                        border: 'none',
                        outline: 'none',
                        backgroundColor: 'transparent',
                        height: '40px',
                      }}
                      aria-label="Precio original tachado"
                    />
                  </div>
                  {formErrors.original_price && (
                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-error)', display: 'block', marginTop: 'var(--space-1)' }}>
                      {formErrors.original_price}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Inventory */}
            <div style={sectionStyle}>
              <p style={sectionTitleStyle}>Inventario</p>

              <Input
                label="SKU (código de referencia)"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Opcional"
                maxLength={100}
              />

              <div>
                <Toggle
                  id="prod-stock-unlimited"
                  checked={stockUnlimited}
                  onChange={(v) => {
                    setStockUnlimited(v);
                    if (v) setStockQty('');
                  }}
                  label="Sin límite de stock"
                />
                {!stockUnlimited && (
                  <div style={{ marginTop: 'var(--space-3)' }}>
                    <Input
                      label="Cantidad en stock"
                      type="number"
                      min={0}
                      value={stockQty}
                      onChange={(e) => setStockQty(e.target.value)}
                      error={formErrors.stock_qty}
                      placeholder="0"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Visibility */}
            <div style={sectionStyle}>
              <p style={sectionTitleStyle}>Visibilidad</p>
              <Toggle
                id="prod-active"
                checked={isActive}
                onChange={setIsActive}
                label="Producto activo (visible en el menú)"
              />
            </div>

            {/* Modifier groups */}
            <div style={sectionStyle}>
              <p style={sectionTitleStyle}>Grupos de modificadores</p>
              {modifierGroups.length === 0 && (
                <p
                  style={{
                    fontSize: 'var(--text-sm)',
                    color: 'var(--color-text-muted)',
                    fontFamily: 'var(--font-body)',
                    fontStyle: 'italic',
                  }}
                >
                  Sin grupos de modificadores. Agrega uno si el producto tiene opciones como tamaño, extras o salsas.
                </p>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                {modifierGroups.map((mg, gi) => (
                  <ModifierGroupForm
                    key={gi}
                    index={gi}
                    data={mg}
                    errors={mgErrors[gi]}
                    onChange={(updated) => updateModifierGroup(gi, updated)}
                    onRemove={() => removeModifierGroup(gi)}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={addModifierGroup}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 'var(--space-2)',
                  background: 'none',
                  border: '1.5px dashed var(--color-primary)',
                  borderRadius: 'var(--radius-md)',
                  cursor: 'pointer',
                  padding: 'var(--space-3)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 'var(--text-sm)',
                  color: 'var(--color-primary)',
                  fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
                  width: '100%',
                  transition: 'background-color var(--transition-fast)',
                }}
              >
                + Agregar grupo de modificadores
              </button>
            </div>
          </div>

          <div style={drawerFooterStyle}>
            <Button type="button" variant="ghost" onClick={onCancel} disabled={isSaving || isUploadingImage}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSaving || isUploadingImage}
            >
              Guardar
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
