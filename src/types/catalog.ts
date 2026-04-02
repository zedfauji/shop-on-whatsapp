import type { TenantTheme } from './theme';

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  logo_url?: string;
  theme?: TenantTheme;
}

export interface Category {
  id: string;
  tenant_id: string;
  parent_id: string | null;
  name: string;
  description?: string;
  image_url?: string;
  sort_order: number;
  is_active: boolean;
  subcategories?: Category[];
}

export interface ModifierOption {
  id: string;
  modifier_group_id: string;
  name: string;
  price_delta: number;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface ModifierGroup {
  id: string;
  product_id: string;
  name: string;
  type: 'single' | 'multi';
  is_required: boolean;
  min_selections: number;
  max_selections: number;
  sort_order: number;
  options: ModifierOption[];
}

export interface Product {
  id: string;
  tenant_id: string;
  category_id: string;
  name: string;
  description?: string;
  base_price: number;
  original_price?: number;
  image_url?: string;
  stock_qty?: number;
  is_active: boolean;
  sort_order: number;
  modifier_groups: ModifierGroup[];
}

export interface CartItem {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price_mxn: number;
  modifier_options: Array<{
    id: string;
    name: string;
    price_delta: number;
  }>;
  notes?: string;
}

export interface CartState {
  items: CartItem[];
  total_mxn: number;
  item_count: number;
}
