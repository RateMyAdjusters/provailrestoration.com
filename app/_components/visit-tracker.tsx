'use client'

// First-party visit log for provailrestoration.com (2026-11-26).
// Logs each page view and every tap on a tel: link to /api/track, which writes
// covr's lp_events with props.site = 'provail'. No cookie: a random per-tab id
// in sessionStorage. The referrer and utm_source say where the visit came from
// (ChatGPT adds utm_source=chatgpt.com; Gemini and Google AI arrive as google).

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

const ENDPOINT = '/api/track'
const SID_KEY = 'pv:sid'
const CLICK_KEY = 'pv:click'
const PARAMS = ['gclid', 'gbraid', 'wbraid', 'fbclid', 'msclkid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const
const REF_KEY = 'pv:ref'

function sessionId(): string {
  try {
    const s = sessionStorage.getItem(SID_KEY)
    if (s && s.length >= 8) return s
  } catch {}
  const fresh =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 24)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`
  try {
    sessionStorage.setItem(SID_KEY, fresh)
  } catch {}
  return fresh
}

function clickParams(): Record<string, string> {
  const q = new URLSearchParams(window.location.search)
  const now: Record<string, string> = {}
  for (const k of PARAMS) {
    const v = q.get(k)
    if (v) now[k] = v.slice(0, 200)
  }
  try {
    if (Object.keys(now).length) {
      sessionStorage.setItem(CLICK_KEY, JSON.stringify(now))
      return now
    }
    const saved = sessionStorage.getItem(CLICK_KEY)
    if (saved) return JSON.parse(saved)
  } catch {}
  return now
}

// The referrer the visit ARRIVED with, kept for the whole tab.
function entryReferrer(): string | undefined {
  try {
    const saved = sessionStorage.getItem(REF_KEY)
    if (saved !== null) return saved || undefined
    const r = document.referrer && !document.referrer.includes(window.location.host) ? document.referrer.slice(0, 200) : ''
    sessionStorage.setItem(REF_KEY, r)
    return r || undefined
  } catch {
    return document.referrer ? document.referrer.slice(0, 200) : undefined
  }
}

function send(event: string, extra: Record<string, unknown> = {}) {
  try {
    const c = clickParams()
    const w = window.innerWidth
    const body = JSON.stringify({
      session_id: sessionId(),
      event,
      page: window.location.pathname,
      gclid: c.gclid,
      fbclid: c.fbclid,
      utm_source: c.utm_source,
      utm_campaign: c.utm_campaign,
      utm_term: c.utm_term,
      device: w < 640 ? 'mobile' : w < 1024 ? 'tablet' : 'desktop',
      referrer: entryReferrer(),
      props: {
        ...extra,
        ...(c.gbraid ? { gbraid: c.gbraid } : {}),
        ...(c.wbraid ? { wbraid: c.wbraid } : {}),
        ...(c.utm_medium ? { utm_medium: c.utm_medium } : {}),
        ...(c.utm_content ? { utm_content: c.utm_content } : {}),
      },
    })
    if (navigator.sendBeacon) {
      navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'text/plain' }))
    } else {
      fetch(ENDPOINT, { method: 'POST', body, keepalive: true }).catch(() => {})
    }
  } catch {}
}

export default function VisitTracker() {
  const pathname = usePathname()

  useEffect(() => {
    send('page_view', { title: document.title.slice(0, 120) })
  }, [pathname])

  useEffect(() => {
    let last = 0
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="tel:"]') as HTMLAnchorElement | null
      if (!a) return
      const now = Date.now()
      if (now - last < 1500) return
      last = now
      send('phone_tap', { tel: a.getAttribute('href')?.replace(/\D/g, '').slice(-10) ?? null, label: (a.textContent || '').trim().slice(0, 60) })
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  return null
}
