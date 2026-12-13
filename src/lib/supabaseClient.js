import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('VITE_SUPABASE_URL atau VITE_SUPABASE_ANON_KEY belum diatur di .env');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
export const BUCKET_NAME = 'natanael-vault';
export const MAX_STORAGE_BYTES = 500 * 1024 * 1024 * 1024; // 500 GB