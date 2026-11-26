import { NextRequest, NextResponse } from 'next/server'

// =============================================================================
// /api/track: first-party visit and phone-tap beacon -> covr `lp_events`
// =============================================================================
// Built 2026-11-26. A Birmingham caller (Robert, LEAD-26-000385) dialed
// (586) 327-5015 after finding "Provail Restoration of Bloomfield", and nothing
// recorded which page or answer sent him. This site had no analytics at all.
//
// Same table and same insert-only anon key as primerestorationllc.com's
// /api/track. Every row is stamped props.site = 'provail' so covr's attribution
// engine can tell a Provail visit from a Prime visit (page paths overlap).
// The key can ONLY insert into lp_events (RLS insert-only, no select).
// =============================================================================

export const runtime = 'nodejs'

const SUPABASE_URL = 'https://ovyifmypesmljcagtfkp.supabase.co'
const ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im92eWlmbXlwZXNtbGpjYWd0ZmtwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgwODUyODQsImV4cCI6MjA4MzY2MTI4NH0.i31-2D4u6n5hBArpgH_UrRei_N-mZiMOq-O_6iQXy50'

const EVENTS = new Set(['page_view', 'phone_tap', 'page_exit', 'cta_click'])

const rate = new Map<string, { n: number; reset: number }>()
function limited(ip: string): boolean {
  const now = Date.now()
  const e = rate.get(ip)
  if (!e || now > e.reset) {
    rate.set(ip, { n: 1, reset: now + 60_000 })
    return false
  }
  e.n++
  return e.n > 120
}

const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  if (limited(ip)) return new NextResponse(null, { status: 204 })

  let body: Record<string, unknown>
  try {
    body = JSON.parse(await req.text())
  } catch {
    return new NextResponse(null, { status: 204 })
  }

  const session_id = str(body.session_id, 64)
  const event = str(body.event, 40)
  const page = str(body.page, 300)
  if (!session_id || session_id.length < 8 || !event || !EVENTS.has(event) || !page) {
    return new NextResponse(null, { status: 204 })
  }

  const raw =
    body.props && typeof body.props === 'object' && !Array.isArray(body.props)
      ? (body.props as Record<string, unknown>)
      : {}
  const props: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (/name|phone|email|address/i.test(k)) continue
    props[k] = v
  }
  props.site = 'provail'

  const row = {
    session_id,
    event,
    page,
    slug: null,
    gclid: str(body.gclid, 200),
    fbclid: str(body.fbclid, 200),
    utm_source: str(body.utm_source, 80),
    utm_campaign: str(body.utm_campaign, 120),
    utm_term: str(body.utm_term, 120),
    device: str(body.device, 12),
    referrer: str(body.referrer, 200),
    props: JSON.parse(JSON.stringify(props).slice(0, 2000)),
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/lp_events`, {
      method: 'POST',
      headers: {
        apikey: ANON_KEY,
        Authorization: `Bearer ${ANON_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(row),
    })
    if (!res.ok) console.error('[TRACK] insert failed', res.status, (await res.text()).slice(0, 300))
  } catch (err) {
    console.error('[TRACK] insert threw', err)
  }
  return new NextResponse(null, { status: 204 })
}
