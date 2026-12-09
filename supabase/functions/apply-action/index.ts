// Edge Function `apply-action` — casca Deno. A lógica está em ../_shared/apply-action.ts.
import { handleApplyAction } from '../_shared/apply-action.ts'
import { serveJson } from '../_shared/http.ts'
import { createSupabaseBackend } from '../_shared/supabase-backend.deno.ts'

const backend = createSupabaseBackend()

Deno.serve((request) => serveJson(request, (jwt, body) => handleApplyAction(backend, jwt, body)))
