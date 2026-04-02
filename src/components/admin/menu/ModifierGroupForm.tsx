import { type CSSProperties } from 'react';
import { Input } from '../../ui/Input';
import type { ModifierGroupFormData, ModifierOptionFormData } from '../../../hooks/useMenuBuilder';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface ModifierGroupFormProps {
  index: number;
  data: ModifierGroupFormData;
  errors?: ModifierGroupErrors;
  onChange: (updated: ModifierGroupFormData) => void;
  onRemove: () => void;
}

export interface ModifierGroupErrors {
  name?: string;
  max_selections?: string;
  options?: Array<{ name?: string; price_delta?: string } | undefined>;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const groupCardStyle: CSSProperties = {
  border: '1.5px solid var(--color-border)',
  borderRadius: 'var(--radius-md)',
  overflow: 'hidden',
};

const groupHeaderStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--space-3)',
  padding: 'var(--space-3) var(--space-4)',
  backgroundColor: 'var(--color-bg-secondary)',
  borderBottom: '1px solid var(--color-border)',
};

const groupBodyStyle: CSSProperties = {
  padding: 'var(--space-4)',
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-4)',
};

const rowStyle: CSSProperties = {
  display: 'flex',
  gap: 'var(--space-3)',
  alignItems: 'flex-end',
};

const toggleRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--space-2)',
};

const optionRowStyle: CSSProperties = {
  display: 'flex',
  gap: 'var(--space-2)',
  alignItems: 'center',
  padding: 'var(--space-2)',
  backgroundColor: 'var(--color-bg)',
  borderRadius: 'var(--radius-sm)',
  border: '1px solid var(--color-border)',
};

const labelSmStyle: CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 'var(--text-xs)',
  fontWeight: 'var(--font-medium)' as CSSProperties['fontWeight'],
  color: 'var(--color-text-secondary)',
};

const sectionLabelStyle: CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 'var(--text-sm)',
  fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
  color: 'var(--color-text)',
  marginBottom: 'var(--space-2)',
};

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
      <button
        type="button"
        role="switch"
        id={id}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        style={{
          width: '36px',
          height: '20px',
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
            top: '2px',
            left: checked ? '18px' : '2px',
            width: '16px',
            height: '16px',
            borderRadius: 'var(--radius-full)',
            backgroundColor: 'white',
            transition: 'left var(--transition-base)',
          }}
        />
      </button>
      <label htmlFor={id} style={labelSmStyle} onClick={() => onChange(!checked)}>
        {label}
      </label>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Type selector
// ---------------------------------------------------------------------------
function TypeSelector({
  value,
  onChange,
}: {
  value: 'single' | 'multi';
  onChange: (v: 'single' | 'multi') => void;
}): JSX.Element {
  const btnBase: CSSProperties = {
    padding: 'var(--space-1) var(--space-3)',
    border: '1.5px solid var(--color-border)',
    borderRadius: 'var(--radius-md)',
    cursor: 'pointer',
    fontFamily: 'var(--font-body)',
    fontSize: 'var(--text-sm)',
    transition: 'all var(--transition-fast)',
  };

  return (
    <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
      <button
        type="button"
        style={{
          ...btnBase,
          backgroundColor: value === 'single' ? 'var(--color-primary)' : 'transparent',
          color: value === 'single' ? 'white' : 'var(--color-text)',
          borderColor: value === 'single' ? 'var(--color-primary)' : 'var(--color-border)',
        }}
        onClick={() => onChange('single')}
      >
        Radio (única)
      </button>
      <button
        type="button"
        style={{
          ...btnBase,
          backgroundColor: value === 'multi' ? 'var(--color-primary)' : 'transparent',
          color: value === 'multi' ? 'white' : 'var(--color-text)',
          borderColor: value === 'multi' ? 'var(--color-primary)' : 'var(--color-border)',
        }}
        onClick={() => onChange('multi')}
      >
        Casillas (múltiple)
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Option preview
// ---------------------------------------------------------------------------
function OptionPreview({
  type,
  options,
}: {
  type: 'single' | 'multi';
  options: ModifierOptionFormData[];
}): JSX.Element {
  if (options.length === 0) return <></>;

  return (
    <div
      style={{
        padding: 'var(--space-3)',
        backgroundColor: 'var(--color-bg-secondary)',
        borderRadius: 'var(--radius-sm)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-2)',
      }}
    >
      <span style={{ ...labelSmStyle, color: 'var(--color-text-muted)', marginBottom: 'var(--space-1)' }}>
        Vista previa del cliente:
      </span>
      {options.map((opt, idx) => (
        <div
          key={idx}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--space-2)',
            fontFamily: 'var(--font-body)',
            fontSize: 'var(--text-sm)',
            color: 'var(--color-text)',
          }}
        >
          {type === 'single' ? (
            <span
              style={{
                width: '16px',
                height: '16px',
                borderRadius: '50%',
                border: `2px solid ${opt.is_default ? 'var(--color-primary)' : 'var(--color-border)'}`,
                backgroundColor: opt.is_default ? 'var(--color-primary)' : 'transparent',
                flexShrink: 0,
              }}
            />
          ) : (
            <span
              style={{
                width: '16px',
                height: '16px',
                borderRadius: 'var(--radius-sm)',
                border: `2px solid ${opt.is_default ? 'var(--color-primary)' : 'var(--color-border)'}`,
                backgroundColor: opt.is_default ? 'var(--color-primary)' : 'transparent',
                flexShrink: 0,
              }}
            />
          )}
          <span>{opt.name || '—'}</span>
          {opt.price_delta !== 0 && (
            <span style={{ color: 'var(--color-text-muted)', marginLeft: 'auto' }}>
              {opt.price_delta > 0 ? '+' : ''}${opt.price_delta.toFixed(2)}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export function ModifierGroupForm({
  index,
  data,
  errors,
  onChange,
  onRemove,
}: ModifierGroupFormProps): JSX.Element {
  const idPrefix = `mg-${index}`;

  function updateField<K extends keyof ModifierGroupFormData>(
    field: K,
    value: ModifierGroupFormData[K]
  ): void {
    onChange({ ...data, [field]: value });
  }

  function addOption(): void {
    const newOpt: ModifierOptionFormData = {
      name: '',
      price_delta: 0,
      is_default: false,
    };
    onChange({ ...data, options: [...data.options, newOpt] });
  }

  function updateOption(i: number, updated: ModifierOptionFormData): void {
    const newOptions = data.options.map((opt, idx) => (idx === i ? updated : opt));
    onChange({ ...data, options: newOptions });
  }

  function removeOption(i: number): void {
    onChange({ ...data, options: data.options.filter((_, idx) => idx !== i) });
  }

  function moveOption(from: number, to: number): void {
    const newOptions = [...data.options];
    const [item] = newOptions.splice(from, 1);
    newOptions.splice(to, 0, item);
    onChange({ ...data, options: newOptions });
  }

  return (
    <div style={groupCardStyle}>
      <div style={groupHeaderStyle}>
        {/* Drag handle */}
        <span
          title="Arrastrar para reordenar"
          style={{ cursor: 'grab', color: 'var(--color-text-muted)', fontSize: '14px' }}
        >
          ⠿
        </span>

        <span
          style={{
            flex: 1,
            fontFamily: 'var(--font-heading)',
            fontSize: 'var(--text-sm)',
            fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
            color: 'var(--color-text)',
          }}
        >
          Grupo de modificadores {index + 1}
        </span>

        <button
          type="button"
          title="Eliminar grupo"
          onClick={onRemove}
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: 'var(--color-error)',
            fontSize: '14px',
            padding: 'var(--space-1)',
          }}
        >
          🗑
        </button>
      </div>

      <div style={groupBodyStyle}>
        {/* Group name */}
        <Input
          label="Nombre del grupo *"
          id={`${idPrefix}-name`}
          value={data.name}
          onChange={(e) => updateField('name', e.target.value)}
          error={errors?.name}
          placeholder="Ej. Tamaño, Extras, Salsas…"
        />

        {/* Type selector */}
        <div>
          <p style={sectionLabelStyle}>Tipo de selección</p>
          <TypeSelector
            value={data.type}
            onChange={(v) => {
              const updated: ModifierGroupFormData = {
                ...data,
                type: v,
                min_selections: v === 'single' ? 1 : 0,
                max_selections: v === 'single' ? 1 : data.options.length || 1,
              };
              onChange(updated);
            }}
          />
        </div>

        {/* Required + min/max for multi */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
          <Toggle
            id={`${idPrefix}-required`}
            checked={data.is_required}
            onChange={(v) => updateField('is_required', v)}
            label="Selección obligatoria"
          />

          {data.type === 'multi' && (
            <div style={rowStyle}>
              <div style={{ flex: 1 }}>
                <Input
                  label="Mínimo de selecciones"
                  id={`${idPrefix}-min`}
                  type="number"
                  min={0}
                  value={data.min_selections}
                  onChange={(e) =>
                    updateField('min_selections', Math.max(0, parseInt(e.target.value, 10) || 0))
                  }
                />
              </div>
              <div style={{ flex: 1 }}>
                <Input
                  label="Máximo de selecciones"
                  id={`${idPrefix}-max`}
                  type="number"
                  min={1}
                  value={data.max_selections}
                  onChange={(e) =>
                    updateField('max_selections', Math.max(1, parseInt(e.target.value, 10) || 1))
                  }
                  error={errors?.max_selections}
                />
              </div>
            </div>
          )}
        </div>

        {/* Options list */}
        <div>
          <p style={sectionLabelStyle}>Opciones</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
            {data.options.length === 0 && (
              <p
                style={{
                  fontSize: 'var(--text-xs)',
                  color: 'var(--color-text-muted)',
                  fontFamily: 'var(--font-body)',
                  fontStyle: 'italic',
                }}
              >
                Sin opciones todavía. Agrega al menos una opción.
              </p>
            )}

            {data.options.map((opt, oi) => (
              <div key={oi} style={optionRowStyle} draggable>
                {/* Drag handle */}
                <span
                  title="Arrastrar"
                  style={{ cursor: 'grab', color: 'var(--color-text-muted)', fontSize: '12px', flexShrink: 0 }}
                >
                  ⠿
                </span>

                {/* Up/Down buttons for reorder */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', flexShrink: 0 }}>
                  <button
                    type="button"
                    disabled={oi === 0}
                    onClick={() => moveOption(oi, oi - 1)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: oi === 0 ? 'not-allowed' : 'pointer',
                      fontSize: '10px',
                      color: oi === 0 ? 'var(--color-border)' : 'var(--color-text-muted)',
                      lineHeight: 1,
                      padding: 0,
                    }}
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    disabled={oi === data.options.length - 1}
                    onClick={() => moveOption(oi, oi + 1)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: oi === data.options.length - 1 ? 'not-allowed' : 'pointer',
                      fontSize: '10px',
                      color: oi === data.options.length - 1 ? 'var(--color-border)' : 'var(--color-text-muted)',
                      lineHeight: 1,
                      padding: 0,
                    }}
                  >
                    ▼
                  </button>
                </div>

                {/* Option name */}
                <div style={{ flex: 2 }}>
                  <input
                    type="text"
                    value={opt.name}
                    onChange={(e) => updateOption(oi, { ...opt, name: e.target.value })}
                    placeholder="Nombre de la opción"
                    style={{
                      width: '100%',
                      padding: 'var(--space-1) var(--space-2)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 'var(--text-sm)',
                      color: 'var(--color-text)',
                      border: errors?.options?.[oi]?.name
                        ? '1.5px solid var(--color-error)'
                        : '1.5px solid var(--color-border)',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'var(--color-bg-card)',
                      outline: 'none',
                    }}
                    aria-label={`Nombre opción ${oi + 1}`}
                  />
                  {errors?.options?.[oi]?.name && (
                    <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-error)' }}>
                      {errors.options[oi]?.name}
                    </span>
                  )}
                </div>

                {/* Price delta */}
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      border: '1.5px solid var(--color-border)',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'var(--color-bg-card)',
                      overflow: 'hidden',
                    }}
                  >
                    <span
                      style={{
                        padding: '0 var(--space-2)',
                        color: 'var(--color-text-muted)',
                        fontSize: 'var(--text-sm)',
                        backgroundColor: 'var(--color-bg-secondary)',
                        borderRight: '1px solid var(--color-border)',
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      $
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      value={opt.price_delta}
                      onChange={(e) =>
                        updateOption(oi, {
                          ...opt,
                          price_delta: parseFloat(e.target.value) || 0,
                        })
                      }
                      style={{
                        flex: 1,
                        padding: 'var(--space-1) var(--space-2)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 'var(--text-sm)',
                        color: 'var(--color-text)',
                        border: 'none',
                        outline: 'none',
                        backgroundColor: 'transparent',
                        width: '70px',
                      }}
                      aria-label={`Precio adicional opción ${oi + 1}`}
                    />
                  </div>
                </div>

                {/* Is default */}
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '2px',
                    flexShrink: 0,
                  }}
                >
                  <span style={{ ...labelSmStyle, fontSize: '10px' }}>Por def.</span>
                  <input
                    type="checkbox"
                    checked={opt.is_default}
                    onChange={(e) => updateOption(oi, { ...opt, is_default: e.target.checked })}
                    style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: 'var(--color-primary)' }}
                    aria-label={`Opción ${oi + 1} por defecto`}
                  />
                </div>

                {/* Remove option */}
                <button
                  type="button"
                  title="Eliminar opción"
                  onClick={() => removeOption(oi)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--color-error)',
                    fontSize: '14px',
                    padding: 'var(--space-1)',
                    flexShrink: 0,
                  }}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addOption}
            style={{
              marginTop: 'var(--space-3)',
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--space-1)',
              background: 'none',
              border: `1.5px dashed var(--color-border)`,
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
              width: '100%',
              padding: 'var(--space-2) var(--space-3)',
              fontFamily: 'var(--font-body)',
              fontSize: 'var(--text-sm)',
              color: 'var(--color-primary)',
              justifyContent: 'center',
              transition: 'border-color var(--transition-fast)',
            }}
          >
            + Agregar opción
          </button>
        </div>

        {/* Preview */}
        {data.options.length > 0 && <OptionPreview type={data.type} options={data.options} />}
      </div>
    </div>
  );
}
