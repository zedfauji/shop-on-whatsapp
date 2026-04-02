import { useState } from 'react';
import type { OnboardTenantRequest, OnboardTenantResponse } from '@/types/tenant';

type OnboardingStep = 'plan' | 'details' | 'submitting' | 'success' | 'error';

interface OnboardingState {
  step: OnboardingStep;
  plan: 'starter';
  slug: string;
  business_name: string;
  owner_email: string;
  owner_password: string;
  owner_phone: string;
  result: OnboardTenantResponse | null;
  error: string | null;
}

export function useOnboarding() {
  const [state, setState] = useState<OnboardingState>({
    step: 'plan',
    plan: 'starter',
    slug: '',
    business_name: '',
    owner_email: '',
    owner_password: '',
    owner_phone: '',
    result: null,
    error: null,
  });

  function setField<K extends keyof OnboardingState>(key: K, value: OnboardingState[K]) {
    setState(prev => ({ ...prev, [key]: value }));
  }

  function nextStep() {
    setState(prev => ({
      ...prev,
      step: prev.step === 'plan' ? 'details' : prev.step,
    }));
  }

  async function submit() {
    setState(prev => ({ ...prev, step: 'submitting', error: null }));
    try {
      const body: OnboardTenantRequest = {
        slug: state.slug,
        business_name: state.business_name,
        owner_email: state.owner_email,
        owner_password: state.owner_password,
        owner_phone: state.owner_phone,
        plan: state.plan,
      };
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/onboard-tenant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.error === 'slug_taken'
          ? 'Ese nombre de tienda ya está en uso. Por favor elige otro.'
          : json.error === 'email_taken'
          ? 'Ese correo ya está registrado.'
          : 'Ocurrió un error. Por favor intente de nuevo.';
        setState(prev => ({ ...prev, step: 'error', error: msg }));
      } else {
        setState(prev => ({ ...prev, step: 'success', result: json as OnboardTenantResponse }));
      }
    } catch {
      setState(prev => ({ ...prev, step: 'error', error: 'Error de conexión. Por favor intente de nuevo.' }));
    }
  }

  function retry() {
    setState(prev => ({ ...prev, step: 'details', error: null }));
  }

  return { state, setField, nextStep, submit, retry };
}
