// Edge Function `manage-entry` — casca Deno. A lógica está em ../_shared/manage-entry.ts.
import { serveJson } from '../_shared/http.ts'
import { handleManageEntry } from '../_shared/manage-entry.ts'
import { createSupabaseBackend } from '../_shared/supabase-backend.deno.ts'

const backend = createSupabaseBackend()

Deno.serve((request) => serveJson(request, (jwt, body) => handleManageEntry(backend, jwt, body)))
