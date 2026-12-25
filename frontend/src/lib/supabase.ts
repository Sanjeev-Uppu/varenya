
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const authConfigured = Boolean(url && key);

if (!authConfigured) {
  throw new Error(
    "Supabase configuration is missing. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your frontend .env file."
  );
}

// Public anon/publishable key only.
// Never expose the service-role key in frontend code.
export const supabase = createClient(url!, key!);
