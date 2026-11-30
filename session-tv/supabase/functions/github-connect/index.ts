import { createGitHubConnect } from './handler.mjs';

Deno.serve(createGitHubConnect({
  origin: Deno.env.get('SESSIONTV_ALLOWED_ORIGIN') || 'https://tannermayfield.dev',
  supabaseUrl: Deno.env.get('SUPABASE_URL'),
  supabaseKey: Deno.env.get('SUPABASE_ANON_KEY'),
  clientId: Deno.env.get('SESSIONTV_GITHUB_CLIENT_ID'),
  clientSecret: Deno.env.get('SESSIONTV_GITHUB_CLIENT_SECRET'),
  appSlug: Deno.env.get('SESSIONTV_GITHUB_APP_SLUG'),
}));
