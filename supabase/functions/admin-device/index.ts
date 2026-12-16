// Edge Function `admin-device` — casca Deno. A lógica está em ../_shared/admin-device.ts.
import { handleAdminDevice } from '../_shared/admin-device.ts'
import { serveJson } from '../_shared/http.ts'
import { createSupabaseBackend } from '../_shared/supabase-backend.deno.ts'

const backend = createSupabaseBackend()

Deno.serve((request) => serveJson(request, (jwt, body) => handleAdminDevice(backend, jwt, body)))
