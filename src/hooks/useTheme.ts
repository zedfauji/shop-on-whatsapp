import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabaseClient';
import { DEFAULT_THEME } from '../types/theme';
import type { TenantTheme } from '../types/theme';

// ---------------------------------------------------------------------------
// Row shape returned from Supabase
// ---------------------------------------------------------------------------
interface TenantThemeRow {
  theme: TenantTheme | null;
  logo_url: string | null;
}

// ---------------------------------------------------------------------------
// Fetcher
// ---------------------------------------------------------------------------
async function fetchTenantTheme(tenantId: string): Promise<TenantThemeRow> {
  const { data, error } = await supabase
    .from('tenants')
    .select('theme, logo_url')
    .eq('id', tenantId)
    .single();

  if (error) {
    throw new Error(`Error al obtener el tema: ${error.message}`);
  }

  return data as TenantThemeRow;
}

// ---------------------------------------------------------------------------
// Mutators
// ---------------------------------------------------------------------------
async function patchTheme(tenantId: string, theme: TenantTheme): Promise<void> {
  const { error } = await supabase
    .from('tenants')
    .update({ theme })
    .eq('id', tenantId);

  if (error) {
    throw new Error(`Error al guardar el tema: ${error.message}`);
  }
}

async function patchLogoUrl(tenantId: string, logoUrl: string): Promise<void> {
  const { error } = await supabase
    .from('tenants')
    .update({ logo_url: logoUrl })
    .eq('id', tenantId);

  if (error) {
    throw new Error(`Error al guardar el logo: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------
export interface UseTenantThemeResult {
  theme: TenantTheme;
  logoUrl: string | null;
  updateTheme: (theme: TenantTheme) => Promise<void>;
  updateLogo: (logoUrl: string) => Promise<void>;
  isLoading: boolean;
}

export function useTenantTheme(tenantId: string): UseTenantThemeResult {
  const queryClient = useQueryClient();
  const queryKey = ['tenantTheme', tenantId];

  const { data, isLoading } = useQuery<TenantThemeRow, Error>({
    queryKey,
    queryFn: () => fetchTenantTheme(tenantId),
    staleTime: 60_000,
    enabled: Boolean(tenantId),
  });

  const themeMutation = useMutation<void, Error, TenantTheme>({
    mutationFn: (newTheme: TenantTheme) => patchTheme(tenantId, newTheme),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const logoMutation = useMutation<void, Error, string>({
    mutationFn: (newLogoUrl: string) => patchLogoUrl(tenantId, newLogoUrl),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  return {
    theme: data?.theme ?? DEFAULT_THEME,
    logoUrl: data?.logo_url ?? null,
    updateTheme: (newTheme: TenantTheme) => themeMutation.mutateAsync(newTheme),
    updateLogo: (newLogoUrl: string) => logoMutation.mutateAsync(newLogoUrl),
    isLoading,
  };
}
