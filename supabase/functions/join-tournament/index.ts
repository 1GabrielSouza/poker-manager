// Edge Function `join-tournament` — casca Deno. A lógica está em ../_shared/join-tournament.ts.
import { handleJoinTournament } from '../_shared/join-tournament.ts'
import { serveJson } from '../_shared/http.ts'
import { createSupabaseBackend } from '../_shared/supabase-backend.deno.ts'

const backend = createSupabaseBackend()

Deno.serve((request) => serveJson(request, (jwt, body) => handleJoinTournament(backend, jwt, body)))
