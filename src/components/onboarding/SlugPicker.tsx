import type { ChangeEvent } from 'react';
import { Input } from '@/components/ui/Input';

interface Props {
  value: string;
  onChange: (v: string) => void;
}

export function SlugPicker({ value, onChange }: Props) {
  const sanitized = value.toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '');
  const previewUrl = sanitized ? `tapatiocloud.mx/${sanitized}` : 'tapatiocloud.mx/su-tienda';

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    onChange(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
      <label style={{ fontWeight: 600, color: 'var(--color-text)', fontSize: '0.875rem' }}>
        Nombre de su tienda (URL)
      </label>
      <Input
        value={value}
        onChange={handleChange}
        placeholder="mi-restaurante"
        aria-label="Nombre de tienda en URL"
      />
      <div style={{ fontSize: '0.75rem', color: '#6B7280' }}>
        Su tienda estará disponible en:{' '}
        <strong style={{ color: 'var(--color-primary)' }}>{previewUrl}</strong>
      </div>
    </div>
  );
}
