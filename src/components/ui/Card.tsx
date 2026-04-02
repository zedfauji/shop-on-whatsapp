import type { ReactNode, CSSProperties, HTMLAttributes } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  shadow?: 'none' | 'sm' | 'md' | 'lg';
}

const paddingMap: Record<NonNullable<CardProps['padding']>, string> = {
  none: '0',
  sm: 'var(--space-3)',
  md: 'var(--space-5)',
  lg: 'var(--space-8)',
};

const shadowMap: Record<NonNullable<CardProps['shadow']>, string> = {
  none: 'none',
  sm: 'var(--shadow-sm)',
  md: 'var(--shadow-md)',
  lg: 'var(--shadow-lg)',
};

export function Card({
  children,
  className,
  padding = 'md',
  shadow = 'sm',
  style,
  ...rest
}: CardProps): JSX.Element {
  const cardStyle: CSSProperties = {
    backgroundColor: 'var(--color-bg-card)',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--color-border)',
    padding: paddingMap[padding],
    boxShadow: shadowMap[shadow],
    ...style,
  };

  return (
    <div className={className} style={cardStyle} {...rest}>
      {children}
    </div>
  );
}
