import { useId, type CSSProperties } from 'react';
import type { ModifierGroup as ModifierGroupType, ModifierOption } from '../../types/catalog';

interface ModifierGroupProps {
  group: ModifierGroupType;
  selectedOptionIds: string[];
  hasError: boolean;
  onToggle: (option: ModifierOption, groupType: 'single' | 'multi') => void;
}

function formatDelta(delta: number): string {
  if (delta === 0) return '';
  const sign = delta > 0 ? '+' : '';
  return (
    sign +
    new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
      minimumFractionDigits: 2,
    }).format(delta)
  );
}

export function ModifierGroup({ group, selectedOptionIds, hasError, onToggle }: ModifierGroupProps): JSX.Element {
  const groupId = useId();

  const containerStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
    padding: 'var(--space-4)',
    borderRadius: 'var(--radius-md)',
    border: `1.5px solid ${hasError ? 'var(--color-error)' : 'var(--color-border)'}`,
    backgroundColor: hasError ? 'var(--color-error-light)' : 'var(--color-bg)',
    transition: 'border-color var(--transition-base)',
  };

  const headerStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 'var(--space-2)',
  };

  const nameStyle: CSSProperties = {
    fontFamily: 'var(--font-heading)',
    fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
    fontSize: 'var(--text-base)',
    color: 'var(--color-text)',
  };

  const metaStyle: CSSProperties = {
    display: 'flex',
    gap: 'var(--space-2)',
    flexWrap: 'wrap',
    alignItems: 'center',
  };

  const requiredBadgeStyle: CSSProperties = {
    fontSize: 'var(--text-xs)',
    color: 'var(--color-error)',
    fontStyle: 'italic',
  };

  const rangeBadgeStyle: CSSProperties = {
    fontSize: 'var(--text-xs)',
    color: 'var(--color-text-muted)',
  };

  const optionsListStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
  };

  const errorMsgStyle: CSSProperties = {
    fontSize: 'var(--text-xs)',
    color: 'var(--color-error)',
    fontWeight: 'var(--font-medium)' as CSSProperties['fontWeight'],
    marginTop: 'var(--space-1)',
  };

  const getSelectionHint = (): string => {
    if (group.type === 'single') return 'Elegir 1';
    if (group.min_selections === group.max_selections) return `Elegir exactamente ${group.min_selections}`;
    if (group.min_selections > 0 && group.max_selections > 0)
      return `Elegir entre ${group.min_selections} y ${group.max_selections}`;
    if (group.min_selections > 0) return `Mínimo ${group.min_selections}`;
    if (group.max_selections > 0) return `Máximo ${group.max_selections}`;
    return '';
  };

  const getErrorMessage = (): string => {
    if (!hasError) return '';
    const count = selectedOptionIds.length;
    if (group.type === 'single' && count === 0) return 'Por favor seleccione una opción.';
    if (group.type === 'multi') {
      if (count < group.min_selections)
        return `Por favor seleccione al menos ${group.min_selections} opción(es).`;
      if (group.max_selections > 0 && count > group.max_selections)
        return `Por favor seleccione máximo ${group.max_selections} opción(es).`;
    }
    return 'Selección inválida.';
  };

  const selectionHint = getSelectionHint();
  const inputType = group.type === 'single' ? 'radio' : 'checkbox';

  return (
    <fieldset style={containerStyle} aria-invalid={hasError}>
      <div style={headerStyle}>
        <legend style={nameStyle}>{group.name}</legend>
        <div style={metaStyle}>
          {group.is_required && <span style={requiredBadgeStyle}>(requerido)</span>}
          {selectionHint && <span style={rangeBadgeStyle}>{selectionHint}</span>}
        </div>
      </div>

      <div style={optionsListStyle} role="group" aria-labelledby={`${groupId}-label`}>
        {group.options.map((option) => {
          const isChecked = selectedOptionIds.includes(option.id);
          const inputId = `${groupId}-${option.id}`;
          const delta = formatDelta(option.price_delta);

          const optionStyle: CSSProperties = {
            display: 'flex',
            alignItems: 'center',
            gap: 'var(--space-3)',
            padding: 'var(--space-2) var(--space-3)',
            borderRadius: 'var(--radius-md)',
            backgroundColor: isChecked ? 'var(--color-primary-light)' : 'var(--color-bg-card)',
            border: `1px solid ${isChecked ? 'var(--color-primary)' : 'var(--color-border)'}`,
            cursor: 'pointer',
            transition: 'background-color var(--transition-fast), border-color var(--transition-fast)',
          };

          const labelStyle: CSSProperties = {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            width: '100%',
            cursor: 'pointer',
            fontSize: 'var(--text-sm)',
            color: 'var(--color-text)',
          };

          const deltaStyle: CSSProperties = {
            fontSize: 'var(--text-xs)',
            fontWeight: 'var(--font-medium)' as CSSProperties['fontWeight'],
            color: option.price_delta > 0
              ? 'var(--color-primary)'
              : option.price_delta < 0
              ? 'var(--color-success)'
              : 'var(--color-text-muted)',
            whiteSpace: 'nowrap',
          };

          return (
            <div key={option.id} style={optionStyle}>
              <input
                type={inputType}
                id={inputId}
                name={group.id}
                checked={isChecked}
                onChange={() => onToggle(option, group.type)}
                style={{ flexShrink: 0, accentColor: 'var(--color-primary)', width: '16px', height: '16px' }}
                aria-label={`${option.name}${delta ? ` ${delta}` : ''}`}
              />
              <label htmlFor={inputId} style={labelStyle}>
                <span>{option.name}</span>
                {delta && <span style={deltaStyle}>{delta}</span>}
              </label>
            </div>
          );
        })}
      </div>

      {hasError && <p role="alert" style={errorMsgStyle}>{getErrorMessage()}</p>}
    </fieldset>
  );
}
