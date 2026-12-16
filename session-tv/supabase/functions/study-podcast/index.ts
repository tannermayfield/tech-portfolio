import { createPodcastHandler } from './handler.mjs';

Deno.serve(createPodcastHandler({
  origin: Deno.env.get('SESSIONTV_ALLOWED_ORIGIN') || 'https://tannermayfield.dev',
  supabaseUrl: Deno.env.get('SUPABASE_URL'),
  supabaseKey: Deno.env.get('SUPABASE_ANON_KEY'),
  ownerId: Deno.env.get('SESSIONTV_PODCAST_OWNER_ID'),
  rendererUrl: Deno.env.get('SESSIONTV_PODCAST_RENDERER_URL'),
  rendererToken: Deno.env.get('SESSIONTV_PODCAST_RENDERER_TOKEN'),
}));
