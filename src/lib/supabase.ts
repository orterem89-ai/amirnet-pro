import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configured = !!url && !!key;

export const supabase = createClient(url ?? 'http://localhost:54321', key ?? 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
});

export const googleEnabled = import.meta.env.VITE_ENABLE_GOOGLE === 'true';

/** Absolute URL of the app (origin + deploy base path, no trailing slash), for email links and reminders. */
export const appUrl = (path = '') => `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`;
