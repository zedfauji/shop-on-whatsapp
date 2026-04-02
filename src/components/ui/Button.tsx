import type { ButtonHTMLAttributes, ReactNode, CSSProperties } from 'react';
import { Spinner } from './Spinner';

type ButtonVariant = 'primary' | 'secondary' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  children: ReactNode;
}

const baseStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 'var(--space-2)',
  fontFamily: 'var(--font-body)',
  fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
  borderRadius: 'var(--radius-md)',
  border: '2px solid transparent',
  cursor: 'pointer',
  transition: 'background-color var(--transition-base), color var(--transition-base), border-color var(--transition-base), opacity var(--transition-base)',
  textDecoration: 'none',
  userSelect: 'none',
  whiteSpace: 'nowrap',
};

const variantStyles: Record<ButtonVariant, CSSProperties> = {
  primary: {
    backgroundColor: 'var(--color-primary)',
    color: 'var(--color-text-inverse)',
    borderColor: 'var(--color-primary)',
  },
  secondary: {
    backgroundColor: 'transparent',
    color: 'var(--color-primary)',
    borderColor: 'var(--color-primary)',
  },
  ghost: {
    backgroundColor: 'transparent',
    color: 'var(--color-text)',
    borderColor: 'transparent',
  },
};

const sizeStyles: Record<ButtonSize, CSSProperties> = {
  sm: {
    fontSize: 'var(--text-sm)',
    padding: 'var(--space-1) var(--space-3)',
    minHeight: '32px',
  },
  md: {
    fontSize: 'var(--text-base)',
    padding: 'var(--space-2) var(--space-5)',
    minHeight: '40px',
  },
  lg: {
    fontSize: 'var(--text-lg)',
    padding: 'var(--space-3) var(--space-6)',
    minHeight: '48px',
  },
};

export function Button({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled = false,
  children,
  style,
  ...rest
}: ButtonProps): JSX.Element {
  const isDisabled = disabled || isLoading;

  const combinedStyle: CSSProperties = {
    ...baseStyle,
    ...variantStyles[variant],
    ...sizeStyles[size],
    ...(isDisabled ? { opacity: 0.6, cursor: 'not-allowed', pointerEvents: 'none' } : {}),
    ...style,
  };

  const spinnerColor =
    variant === 'primary' ? 'var(--color-text-inverse)' : 'var(--color-primary)';
  const spinnerSize = size === 'lg' ? 'md' : 'sm';

  return (
    <button
      {...rest}
      disabled={isDisabled}
      aria-busy={isLoading}
      style={combinedStyle}
    >
      {isLoading && <Spinner size={spinnerSize} color={spinnerColor} label="Cargando…" />}
      {children}
    </button>
  );
}
