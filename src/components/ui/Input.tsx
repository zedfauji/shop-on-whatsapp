import type { InputHTMLAttributes, CSSProperties } from 'react';
import { useId } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  containerStyle?: CSSProperties;
}

export function Input({
  label,
  helperText,
  error,
  id: externalId,
  containerStyle,
  style,
  disabled,
  ...rest
}: InputProps): JSX.Element {
  const generatedId = useId();
  const inputId = externalId ?? generatedId;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;

  const hasError = Boolean(error);

  const containerBaseStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-1)',
    ...containerStyle,
  };

  const labelStyle: CSSProperties = {
    fontFamily: 'var(--font-body)',
    fontSize: 'var(--text-sm)',
    fontWeight: 'var(--font-medium)' as CSSProperties['fontWeight'],
    color: hasError ? 'var(--color-error)' : 'var(--color-text)',
    lineHeight: 'var(--leading-normal)',
  };

  const inputStyle: CSSProperties = {
    width: '100%',
    padding: 'var(--space-2) var(--space-3)',
    fontFamily: 'var(--font-body)',
    fontSize: 'var(--text-base)',
    color: 'var(--color-text)',
    backgroundColor: disabled ? 'var(--color-bg-secondary)' : 'var(--color-bg-card)',
    border: `1.5px solid ${hasError ? 'var(--color-error)' : 'var(--color-border)'}`,
    borderRadius: 'var(--radius-md)',
    outline: 'none',
    transition: 'border-color var(--transition-base), box-shadow var(--transition-base)',
    cursor: disabled ? 'not-allowed' : 'text',
    opacity: disabled ? 0.6 : 1,
    ...style,
  };

  const helperStyle: CSSProperties = {
    fontFamily: 'var(--font-body)',
    fontSize: 'var(--text-xs)',
    color: hasError ? 'var(--color-error)' : 'var(--color-text-muted)',
    lineHeight: 'var(--leading-normal)',
  };

  const describedBy = [
    helperText ? helperId : '',
    error ? errorId : '',
  ]
    .filter(Boolean)
    .join(' ') || undefined;

  return (
    <div style={containerBaseStyle}>
      {label && (
        <label htmlFor={inputId} style={labelStyle}>
          {label}
        </label>
      )}

      <input
        {...rest}
        id={inputId}
        disabled={disabled}
        aria-invalid={hasError}
        aria-describedby={describedBy}
        style={inputStyle}
        onFocus={(e) => {
          e.currentTarget.style.borderColor = hasError
            ? 'var(--color-error)'
            : 'var(--color-border-focus)';
          e.currentTarget.style.boxShadow = hasError
            ? '0 0 0 3px var(--color-error-light)'
            : '0 0 0 3px var(--color-primary-light)';
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          e.currentTarget.style.borderColor = hasError
            ? 'var(--color-error)'
            : 'var(--color-border)';
          e.currentTarget.style.boxShadow = 'none';
          rest.onBlur?.(e);
        }}
      />

      {helperText && !error && (
        <span id={helperId} style={helperStyle}>
          {helperText}
        </span>
      )}

      {error && (
        <span id={errorId} role="alert" style={helperStyle}>
          {error}
        </span>
      )}
    </div>
  );
}
