// Public settings for the hoop's shared leaderboard: the Supabase project SessionTV uses (session-tv/public/js/config.js).
// Both values are public by design; the database's own rules (session-tv/supabase/migrations/*_hoop_leaderboard.sql)
// decide what anyone may do with them. The deploy can override them with its repository variables.
const env = import.meta.env ?? {};
const DEFAULT = {url: 'https://tghzpzecxwerhwxoljkd.supabase.co', key: 'sb_publishable_5Mhqzdy9P1ezF5TsVEQpuA_Za7Q-dkR'};
const publishable = key => typeof key === 'string' && (key.startsWith('sb_publishable_') || /^eyJ/.test(key) && !/service_role/.test(atobSafe(key)));
function atobSafe(jwt) { try { return atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')); } catch { return 'service_role'; } }

export const SUPABASE = {
  url: env.SESSION_TV_SUPABASE_URL || DEFAULT.url,
  key: publishable(env.SESSION_TV_SUPABASE_PUBLISHABLE_KEY) ? env.SESSION_TV_SUPABASE_PUBLISHABLE_KEY : DEFAULT.key,
};
