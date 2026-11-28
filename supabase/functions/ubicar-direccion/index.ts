// Busca una dirección en Google y devuelve el mapa de un punto, para marcar en el mapa un lugar de atención.
//
// La clave de Google queda acá, nunca en la app. Dos pedidos (POST, con sesión):
//   { accion: "buscar", direccion }  → { ok: true, resultados: [{ direccion, latitud, longitud }] }  (hasta 3, en Argentina)
//   { accion: "mapa", latitud, longitud } → { ok: true, imagen: "data:image/jpeg;base64,..." }  (sin marcador: el pin lo
//     dibuja la app en el centro, así se puede mover tocando el mapa)
// Secreto del proyecto: GOOGLE_MAPS_API_KEY, con Geocoding API y Maps Static API habilitadas.
// Si falta responde { ok: false, error: "sin_configurar" }.
//
// Se despliega con verify_jwt activado:  supabase functions deploy ubicar-direccion
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const responder = (status: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...CORS, "Content-Type": "application/json" } });

/** El mapa: 640x360 puntos (el doble de píxeles), zoom de calle. La app usa los mismos números para mover el pin. */
const ANCHO = 640;
const ALTO = 360;
const ZOOM = 17;

const esCoordenada = (v: unknown, max: number): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return responder(405, { ok: false, error: "metodo" });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: sesion } = await admin.auth.getUser(token);
  if (!sesion?.user) return responder(401, { ok: false, error: "sin_sesion" });

  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = await req.json();
  } catch {
    return responder(400, { ok: false, error: "datos" });
  }

  const clave = Deno.env.get("GOOGLE_MAPS_API_KEY");
  if (!clave) return responder(200, { ok: false, error: "sin_configurar" });

  if (cuerpo.accion === "buscar") {
    const direccion = typeof cuerpo.direccion === "string" ? cuerpo.direccion.trim() : "";
    if (direccion.length < 4 || direccion.length > 200) return responder(400, { ok: false, error: "datos" });
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("address", direccion);
    url.searchParams.set("region", "ar");
    url.searchParams.set("components", "country:AR");
    url.searchParams.set("language", "es");
    url.searchParams.set("key", clave);
    const r = await fetch(url);
    if (!r.ok) return responder(502, { ok: false, error: "google" });
    // deno-lint-ignore no-explicit-any
    const datos: any = await r.json();
    if (datos.status === "ZERO_RESULTS") return responder(200, { ok: true, resultados: [] });
    if (datos.status !== "OK") {
      // REQUEST_DENIED suele ser la clave, la API sin habilitar o la facturación; el mensaje de Google no trae la clave
      console.error("geocoding", datos.status, datos.error_message ?? "");
      return responder(502, { ok: false, error: "google", estado: String(datos.status ?? ""), detalle: String(datos.error_message ?? "") });
    }
    // deno-lint-ignore no-explicit-any
    const resultados = (datos.results ?? []).slice(0, 3).map((x: any) => ({
      direccion: String(x.formatted_address ?? ""),
      latitud: Number(x.geometry?.location?.lat),
      longitud: Number(x.geometry?.location?.lng),
    })).filter((x: { latitud: number; longitud: number }) => esCoordenada(x.latitud, 90) && esCoordenada(x.longitud, 180));
    return responder(200, { ok: true, resultados });
  }

  if (cuerpo.accion === "mapa") {
    if (!esCoordenada(cuerpo.latitud, 90) || !esCoordenada(cuerpo.longitud, 180)) return responder(400, { ok: false, error: "datos" });
    const url = new URL("https://maps.googleapis.com/maps/api/staticmap");
    url.searchParams.set("center", `${cuerpo.latitud},${cuerpo.longitud}`);
    url.searchParams.set("zoom", String(ZOOM));
    url.searchParams.set("size", `${ANCHO}x${ALTO}`);
    url.searchParams.set("scale", "2");
    url.searchParams.set("format", "jpg-baseline");
    url.searchParams.set("language", "es");
    url.searchParams.set("key", clave);
    const r = await fetch(url);
    if (!r.ok) {
      console.error("staticmap", r.status, (await r.text()).slice(0, 200));
      return responder(502, { ok: false, error: "google", estado: String(r.status) });
    }
    const bytes = new Uint8Array(await r.arrayBuffer());
    return responder(200, { ok: true, imagen: `data:image/jpeg;base64,${encodeBase64(bytes)}` });
  }

  return responder(400, { ok: false, error: "datos" });
});
