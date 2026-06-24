import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Check if environment variables are configured.
// For initialization or testing, we will fail gracefully with a log.
export const getSupabaseClient = () => {
  if (!supabaseUrl || !supabaseServiceKey || supabaseUrl.includes('your-project-id')) {
    console.warn('⚠️ Supabase environment variables are not fully configured. Database calls will fail.');
    return null;
  }
  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
};

export const supabase = getSupabaseClient();
