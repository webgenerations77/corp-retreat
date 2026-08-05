// trellis-beacon.ts — the canonical shared beacon for Vite / Next / React Native
// apps. COPY this file into the adopting app's own src/ (do not import across
// repos). Zero dependencies, plain fetch.
//
// ── NOTHING IS HARDCODED ANY MORE (2026-08-05) ─────────────────────────────
//
// This file used to carry the Trellis Firebase web API key as a constant, and
// the install job pasted each project's beacon token inline beside it. Rolling
// that into sixteen repos set off GitHub secret scanning in every one. Two
// things changed, and the first is the interesting one:
//
//   1. THE API KEY WAS NEVER NEEDED. Measured, not assumed: a POST to this
//      endpoint with NO `?key=` at all returns 200 and creates the document.
//      The key was cargo-culted from the Node reporter, and removing it removes
//      the only string the scanner ever objected to.
//
//   2. The project id and token now come from BUILD-TIME ENV VARS, so nothing
//      identifying is committed either. They are not really secrets — the token
//      is a spam guard on a create-only path and ends up in the built bundle
//      whatever we do — but keeping them out of the REPO keeps the scanner
//      quiet and lets a token be rotated without a code change.
//
// ── IT NO-OPS WHEN UNCONFIGURED, ON PURPOSE ────────────────────────────────
// A project that has not set its env vars simply never reports. It does not
// warn, throw or log. That is what makes this safe to merge everywhere and
// switch on per project afterwards — the alternative is sixteen apps printing
// console errors because a variable is missing.
//
// Wiring (one line, after render):
//   Vite:  initTrellisBeacon()                   // reads import.meta.env
//   Next:  initTrellisBeacon()                   // reads process.env, from a "use client" component
//   RN:    initTrellisBeacon({ project, token }) // pass explicitly from your own config
//
// Env vars — set these in the host (Vercel → Settings → Environment Variables),
// never in a committed file:
//   Vite   VITE_TRELLIS_PROJECT          VITE_TRELLIS_TOKEN
//   Next   NEXT_PUBLIC_TRELLIS_PROJECT   NEXT_PUBLIC_TRELLIS_TOKEN

const TRELLIS_FB_PROJECT = 'trellis-d8b55' // an address, not a credential

const HEARTBEAT_MS = 6 * 3600 * 1000
const TTL_MS = 90 * 24 * 3600 * 1000

type PingFn = (event?: string, status?: string, meta?: Record<string, string>) => void

// In-memory guard fallback for environments without localStorage (React Native).
let lastLaunchPing = 0

/**
 * Read one build-time variable across the three bundlers without assuming any
 * of them exists. `import.meta` is reached inside a try/catch because merely
 * referencing it is a syntax error once some toolchains transpile to CommonJS.
 */
function envVar(name: string): string {
  try {
    const meta = (import.meta as unknown as { env?: Record<string, string> })?.env
    if (meta && meta[`VITE_${name}`]) return meta[`VITE_${name}`]
  } catch {
    /* not an ESM/Vite build */
  }
  try {
    if (typeof process !== 'undefined' && process.env) {
      return process.env[`NEXT_PUBLIC_${name}`] || process.env[`VITE_${name}`] || ''
    }
  } catch {
    /* no process */
  }
  return ''
}

export function initTrellisBeacon(cfg?: {
  project?: string
  token?: string
  version?: string
}): { ping: PingFn } {
  const project = cfg?.project || envVar('TRELLIS_PROJECT')
  const token = cfg?.token || envVar('TRELLIS_TOKEN')

  const s = (v: string) => ({ stringValue: String(v) })
  const noop: PingFn = () => {}

  // Unconfigured → do nothing, silently. See the header: this is the normal
  // state of a project whose env vars have not been set yet, and an app must
  // never be noisier because of telemetry.
  if (!project || !token) return { ping: noop }

  const ping: PingFn = (event = 'heartbeat', status = 'ok', meta) => {
    try {
      const now = new Date()
      const exp = new Date(now.getTime() + TTL_MS)
      const fields: Record<string, unknown> = {
        project: s(project),
        token: s(token),
        event: s(event),
        status: s(status),
        version: s(cfg?.version || envVar('TRELLIS_VERSION') || 'v1'),
        at: { timestampValue: now.toISOString() },
        expireAt: { timestampValue: exp.toISOString() },
      }
      if (typeof location !== 'undefined') fields.url = s(location.href)
      if (meta) {
        fields.meta = {
          mapValue: {
            fields: Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, s(v)])),
          },
        }
      }
      // No `?key=` — proven unnecessary. The security rules authorise this
      // write, and they check the token against the target project, so an API
      // key adds nothing except a scanner alert in every adopting repo.
      fetch(
        `https://firestore.googleapis.com/v1/projects/${TRELLIS_FB_PROJECT}` +
          `/databases/(default)/documents/beacon_reports`,
        {
          method: 'POST',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fields }),
        },
      ).catch(() => {})
    } catch {
      /* never disturb the host app */
    }
  }

  // Heartbeat, throttled to once per 6h per device.
  try {
    const key = 'trellis_last_ping_' + project
    if (typeof localStorage !== 'undefined') {
      const last = Number(localStorage.getItem(key)) || 0
      if (Date.now() - last > HEARTBEAT_MS) {
        localStorage.setItem(key, String(Date.now()))
        ping('heartbeat', 'ok')
      }
    } else if (Date.now() - lastLaunchPing > HEARTBEAT_MS) {
      lastLaunchPing = Date.now()
      ping('heartbeat', 'ok')
    }
  } catch {
    /* ignore */
  }

  return { ping }
}
