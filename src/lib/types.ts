export type Role = "admin" | "auditor" | "technician";

export interface User {
  id: number;
  username: string;
  role: Role;
  is_active: boolean;
  is_protected_demo: boolean;
  date_joined: string;
}

export interface LoginResponse {
  token: string;
  user: User;
}

export interface Pallet {
  id: number;
  pallet_number: string;
  barcode: string;
  item_name: string;
  quantity: number;
  status: "IN_STOCK" | "UNLOADED";
  location_code: string | null;
  loaded_at: string;
  loaded_by: string | null;
}

export interface StorageLocation {
  code: string;
  column: string;
  row: number;
  is_transfer_point: boolean;
  is_occupied: boolean;
  pallet: Pallet | null;
}

export interface WarehouseMapResponse {
  capacity: number;
  occupied_count: number;
  free_count: number;
  locations: StorageLocation[];
}

export interface LoadPalletInput {
  pallet_number: string;
  barcode: string;
  item_name: string;
  quantity: number;
  location_code: string;
}

export interface LoadPalletResponse {
  detail: string;
  location_code: string;
  pallet: Pallet;
}

export interface UnloadPalletInput {
  location_code: string;
  expected_pallet_id: number;
}

export interface UnloadPalletResponse {
  detail: string;
  location_code: string;
  pallet: Pallet;
}

export interface Shuttle {
  identifier: string;
  status: string;
  battery_percentage: number;
  updated_at: string;
}

export interface HistoryPoint {
  date: string;
  occupied: number;
  free: number;
  is_today: boolean;
}

export interface StockMovement {
  id: number;
  movement_type: "LOAD" | "UNLOAD";
  occurred_at: string;
  performed_by: string | null;
  pallet_number: string;
  barcode: string;
  item_name: string;
  quantity: number;
  location_code: string;
}

export interface DashboardResponse {
  capacity: number;
  occupied_count: number;
  free_count: number;
  utilization_pct: number;
  timezone: string;
  window_definition: string;
  history: HistoryPoint[];
  pallets: Pallet[];
  recent_movements: StockMovement[];
}
