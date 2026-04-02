export interface OnboardTenantRequest {
  slug: string;           // 3-40 chars, lowercase alphanumeric + hyphens
  business_name: string;  // 2-100 chars
  owner_email: string;    // valid email
  owner_password: string; // min 8 chars
  owner_phone: string;    // +52XXXXXXXXXX format
  plan: 'starter';        // only plan available in MVP
}

export interface OnboardTenantResponse {
  tenant_id: string;
  user_id: string;
  slug: string;
  access_token: string;  // Supabase JWT
  refresh_token: string;
}

export interface TenantProvisionResult {
  tenant_id: string;
}
