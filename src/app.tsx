import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StorefrontPage } from './pages/StorefrontPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { AdminPage } from './pages/AdminPage';
import { MenuBuilderPage } from './pages/MenuBuilderPage';
import { ThemeEditorPage } from './pages/ThemeEditorPage';
import { OrderTrackingPage } from './pages/OrderTrackingPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { OnboardingPage } from './pages/OnboardingPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60,      // 1 minute
      retry: 2,
    },
  },
});

export function App(): JSX.Element {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          {/* Tenant storefront routes — parameterised by :slug */}
          <Route path="/:slug" element={<StorefrontPage />} />
          <Route path="/:slug/checkout" element={<CheckoutPage />} />
          <Route path="/:slug/order/:orderId" element={<OrderTrackingPage />} />
          <Route path="/:slug/admin" element={<AdminPage />} />
          <Route path="/:slug/admin/menu" element={<MenuBuilderPage />} />
          <Route path="/:slug/admin/theme" element={<ThemeEditorPage />} />
          <Route path="/:slug/admin/analytics" element={<AnalyticsPage />} />

          {/* Tenant onboarding / signup */}
          <Route path="/signup" element={<OnboardingPage />} />

          {/* Root redirect to demo tenant */}
          <Route path="/" element={<Navigate to="/demo" replace />} />

          {/* Fallback */}
          <Route
            path="*"
            element={
              <main style={{ padding: 'var(--space-8)', fontFamily: 'var(--font-heading)' }}>
                <h1 style={{ color: 'var(--color-error)' }}>404 — Página no encontrada</h1>
              </main>
            }
          />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
