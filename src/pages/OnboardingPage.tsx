import { OnboardingWizard } from '@/components/onboarding/OnboardingWizard';

export function OnboardingPage() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--color-bg)', paddingTop: 'var(--space-8)' }}>
      <OnboardingWizard />
    </div>
  );
}
