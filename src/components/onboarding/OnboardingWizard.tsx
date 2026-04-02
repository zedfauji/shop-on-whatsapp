import type { CSSProperties } from 'react';
import { useOnboarding } from '@/hooks/useOnboarding';
import { PlanSelector } from './PlanSelector';
import { SlugPicker } from './SlugPicker';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';

export function OnboardingWizard() {
  const { state, setField, nextStep, submit, retry } = useOnboarding();

  const containerStyle: CSSProperties = {
    maxWidth: 520,
    margin: '0 auto',
    padding: 'var(--space-6)',
    fontFamily: 'Inter, sans-serif',
  };

  if (state.step === 'submitting') {
    return (
      <div style={{ ...containerStyle, textAlign: 'center', paddingTop: 80 }}>
        <Spinner size="lg" />
        <p style={{ marginTop: 'var(--space-4)', color: '#6B7280' }}>Creando su cuenta...</p>
      </div>
    );
  }

  if (state.step === 'success' && state.result) {
    return (
      <div style={{ ...containerStyle, textAlign: 'center', paddingTop: 80 }}>
        <div style={{ fontSize: '3rem' }}>🎉</div>
        <h2 style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--color-text)' }}>
          ¡Bienvenido a Tapatío Cloud!
        </h2>
        <p style={{ color: '#6B7280', marginBottom: 'var(--space-4)' }}>
          Su tienda <strong>{state.result.slug}</strong> ha sido creada exitosamente.
        </p>
        <a
          href={`/${state.result.slug}/admin`}
          style={{
            display: 'inline-block',
            background: 'var(--color-primary)',
            color: '#fff',
            padding: 'var(--space-3) var(--space-6)',
            borderRadius: 'var(--radius-md)',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          Ir a mi panel →
        </a>
      </div>
    );
  }

  if (state.step === 'error') {
    return (
      <div style={{ ...containerStyle, textAlign: 'center', paddingTop: 80 }}>
        <div style={{ fontSize: '3rem' }}>❌</div>
        <h2 style={{ fontFamily: 'Outfit, sans-serif' }}>Error al crear la cuenta</h2>
        <p style={{ color: '#6B7280', marginBottom: 'var(--space-4)' }}>{state.error}</p>
        <Button variant="primary" onClick={retry}>Intentar de nuevo</Button>
      </div>
    );
  }

  if (state.step === 'plan') {
    return (
      <div style={containerStyle}>
        <h1 style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--color-primary)', marginBottom: 'var(--space-6)' }}>
          Registrar mi restaurante
        </h1>
        <PlanSelector onSelect={nextStep} />
      </div>
    );
  }

  // 'details' step
  return (
    <div style={containerStyle}>
      <h1 style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--color-primary)', marginBottom: 'var(--space-6)' }}>
        Datos de su restaurante
      </h1>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        <SlugPicker
          value={state.slug}
          onChange={v => setField('slug', v)}
        />
        <div>
          <label style={{ display: 'block', fontWeight: 600, fontSize: '0.875rem', marginBottom: 'var(--space-1)' }}>
            Nombre del restaurante
          </label>
          <Input
            value={state.business_name}
            onChange={e => setField('business_name', e.target.value)}
            placeholder="Tacos El Güero"
          />
        </div>
        <div>
          <label style={{ display: 'block', fontWeight: 600, fontSize: '0.875rem', marginBottom: 'var(--space-1)' }}>
            Correo electrónico
          </label>
          <Input
            type="email"
            value={state.owner_email}
            onChange={e => setField('owner_email', e.target.value)}
            placeholder="dueno@mirestaurante.mx"
          />
        </div>
        <div>
          <label style={{ display: 'block', fontWeight: 600, fontSize: '0.875rem', marginBottom: 'var(--space-1)' }}>
            Contraseña
          </label>
          <Input
            type="password"
            value={state.owner_password}
            onChange={e => setField('owner_password', e.target.value)}
            placeholder="Mínimo 8 caracteres"
          />
        </div>
        <div>
          <label style={{ display: 'block', fontWeight: 600, fontSize: '0.875rem', marginBottom: 'var(--space-1)' }}>
            Teléfono (+52XXXXXXXXXX)
          </label>
          <Input
            type="tel"
            value={state.owner_phone}
            onChange={e => setField('owner_phone', e.target.value)}
            placeholder="+5215512345678"
          />
        </div>
        <Button
          variant="primary"
          onClick={submit}
          isLoading={state.step === 'submitting'}
        >
          Crear mi cuenta
        </Button>
      </div>
    </div>
  );
}
