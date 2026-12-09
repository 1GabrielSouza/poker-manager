// Edge Function `create-tournament` — casca Deno. A lógica está em ../_shared/create-tournament.ts.
import { handleCreateTournament } from '../_shared/create-tournament.ts'
import { serveJson } from '../_shared/http.ts'
import { createSupabaseBackend } from '../_shared/supabase-backend.deno.ts'

const backend = createSupabaseBackend()

Deno.serve((request) =>
  serveJson(request, (jwt, body) => handleCreateTournament(backend, jwt, body)),
)
