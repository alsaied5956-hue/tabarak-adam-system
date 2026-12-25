/**
 * src/lib/supabase.ts
 * Re-exports the single authoritative Supabase client from src/utils/supabaseClient.ts.
 * (Prevents duplicate GoTrueClient instances and split auth sessions.)
 */

import { supabase } from "../utils/supabaseClient";

export { supabase };
export default supabase;
