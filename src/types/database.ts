export interface SareeImage {
  id: string;
  owner_id: string;
  serial: string;
  colour: string;
  design_name: string | null;
  storage_path: string;
  created_at: string;
}

export interface StockUpload {
  id: string;
  owner_id: string;
  file_path: string;
  created_at: string;
}

export interface ExtractedRow {
  id: string;
  owner_id: string;
  upload_id: string | null;
  serial: string | null;
  colour: string | null;
  design: string | null;
  pcs: string | null;
  created_at: string;
}

export type TabType = 'library' | 'stocksheet' | 'catalogues';
