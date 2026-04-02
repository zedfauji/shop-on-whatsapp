export interface Location {
  id: string;
  tenant_id: string;
  name: string;
  address: string;
  phone: string;
  wasender_session_id: string | null;
  created_at: string;
  deleted_at: string | null;
}

export interface CreateLocationRequest {
  name: string;
  address: string;
  phone: string;
  wasender_session_id?: string;
}

export interface UpdateLocationRequest {
  name?: string;
  address?: string;
  phone?: string;
  wasender_session_id?: string | null;
}
