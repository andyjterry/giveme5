// src/pages/Home.tsx
//
// GiveMe5 Movies
// Swipe-deck UI (mobile-first):
// - Cards stacked like a physical pile
// - Swipe left to discard, right to keep
// - Buttons for accessibility (no swipe needed)
// - Review kept picks in a modal
// - Tap poster to open detail modal for the current top card
//
// Uses TMDB:
// - /configuration
// - /genre/movie/list
// - /discover/movie
//
// Env required:
// VITE_TMDB_TOKEN=YOUR_TMDB_API_READ_ACCESS_TOKEN

import { useEffect, useMemo, useRef, useState } from 'react'

type Mood =
  | 'Easy watch'
  | 'Funny'
  | 'Family'
  | 'Scary'
  | 'Gritty'
  | 'Who dunnit'

type TMDBConfig = {
  images: {
    secure_base_url: string
    poster_sizes: string[]
    backdrop_sizes: string[]
  }
}

type TMDBGenre = { id: number; name: string }

type DiscoverMovie = {
  id: number
  title: string
  release_date?: string
  poster_path?: string | null
  vote_average?: number
  vote_count?: number
  overview?: string
  original_language?: string
}

type DiscoverResponse = {
  page: number
  results: DiscoverMovie[]
  total_pages: number
  total_results: number
}

type Pick = {
  id: number
  title: string
  year: string
  posterUrl?: string
  rating?: number
  overview?: string
  originalLanguage?: string
}

const MOODS: Mood[] = ['Easy watch', 'Funny', 'Family', 'Scary', 'Gritty', 'Who dunnit']

const moodRules: Record<
  Mood,
  {
    includeGenres?: string[]
    excludeGenres?: string[]
    minRating?: number
    minVotes?: number
    sortBy?: string
  }
> = {
  'Easy watch': {
    minRating: 6.5,
    minVotes: 800,
    sortBy: 'popularity.desc',
    excludeGenres: ['Horror'],
  },
  Funny: {
    includeGenres: ['Comedy'],
    minRating: 6.0,
    minVotes: 300,
    sortBy: 'popularity.desc',
  },
  Family: {
    includeGenres: ['Family', 'Animation'],
    minRating: 6.0,
    minVotes: 200,
    sortBy: 'popularity.desc',
  },
  Scary: {
    includeGenres: ['Horror', 'Thriller'],
    minRating: 5.8,
    minVotes: 200,
    sortBy: 'popularity.desc',
  },
  Gritty: {
    includeGenres: ['Crime', 'Drama', 'Thriller'],
    minRating: 6.8,
    minVotes: 1200,
    sortBy: 'vote_average.desc',
  },
  'Who dunnit': {
    includeGenres: ['Mystery', 'Crime', 'Thriller'],
    minRating: 6.5,
    minVotes: 500,
    sortBy: 'popularity.desc',
  },
}

function getTmdbToken(): string {
  const token = import.meta.env.VITE_TMDB_TOKEN as string | undefined
  return token ?? ''
}

async function tmdbGet<T>(
  path: string,
  params?: Record<string, string | number | undefined>,
) {
  const token = getTmdbToken()
  if (!token) throw new Error('Missing VITE_TMDB_TOKEN in .env')

  const url = new URL(`https://api.themoviedb.org/3${path}`)
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined) continue
      url.searchParams.set(k, String(v))
    }
  }

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json;charset=utf-8',
    },
  })

  if (!res.ok) throw new Error(`TMDB request failed (${res.status})`)
  return (await res.json()) as T
}

function pickPosterSize(sizes: string[]) {
  return sizes.includes('w500')
    ? 'w500'
    : sizes.includes('w342')
      ? 'w342'
      : sizes[0] ?? 'original'
}

function sampleUnique<T>(arr: T[], n: number) {
  const copy = arr.slice()
  const out: T[] = []
  while (copy.length && out.length < n) {
    const i = Math.floor(Math.random() * copy.length)
    out.push(copy[i])
    copy.splice(i, 1)
  }
  return out
}

export default function Home() {
  const [activeMood, setActiveMood] = useState<Mood>('Easy watch')

  // Full list of 5 for the round
  const [picks, setPicks] = useState<Pick[]>([])

  // Index of the top card in the stack (0..4). When it reaches 5, round is done.
  const [topIndex, setTopIndex] = useState(0)

  // Kept picks
  const [kept, setKept] = useState<Pick[]>([])

  // Modals
  const [selected, setSelected] = useState<Pick | null>(null) // detail modal
  const [showKept, setShowKept] = useState(false) // review kept modal

  // Async state
  const [loading, setLoading] = useState(false)
  const [booting, setBooting] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // TMDB setup
  const [config, setConfig] = useState<TMDBConfig | null>(null)
  const [genres, setGenres] = useState<TMDBGenre[]>([])

  const genreIdByName = useMemo(() => {
    const map = new Map<string, number>()
    for (const g of genres) map.set(g.name.toLowerCase(), g.id)
    return map
  }, [genres])

  const posterBase = useMemo(() => {
    if (!config) return null
    const size = pickPosterSize(config.images.poster_sizes)
    return `${config.images.secure_base_url}${size}`
  }, [config])

  // Swipe/drag state (only for the top card)
  const [drag, setDrag] = useState({ x: 0, y: 0, isDragging: false })
  const pointerStart = useRef<{ x: number; y: number } | null>(null)

  // Boot: config + genres
  useEffect(() => {
    let cancelled = false

    async function boot() {
      try {
        setBooting(true)
        setError(null)

        const [cfg, genreRes] = await Promise.all([
          tmdbGet<TMDBConfig>('/configuration'),
          tmdbGet<{ genres: TMDBGenre[] }>('/genre/movie/list', { language: 'en-GB' }),
        ])

        if (cancelled) return
        setConfig(cfg)
        setGenres(genreRes.genres)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Something went wrong')
      } finally {
        if (!cancelled) setBooting(false)
      }
    }

    boot()
    return () => {
      cancelled = true
    }
  }, [])

  function buildDiscoverParams(mood: Mood) {
    const rules = moodRules[mood]

    const includeIds =
      rules.includeGenres
        ?.map((name) => genreIdByName.get(name.toLowerCase()))
        .filter((id): id is number => typeof id === 'number') ?? []

    const excludeIds =
      rules.excludeGenres
        ?.map((name) => genreIdByName.get(name.toLowerCase()))
        .filter((id): id is number => typeof id === 'number') ?? []

    return {
      language: 'en-GB',
      sort_by: rules.sortBy ?? 'popularity.desc',
      include_adult: 'false',
      'vote_average.gte': rules.minRating ?? 0,
      'vote_count.gte': rules.minVotes ?? 0,
      with_genres: includeIds.length ? includeIds.join(',') : undefined,
      without_genres: excludeIds.length ? excludeIds.join(',') : undefined,
      page: Math.floor(Math.random() * 5) + 1,
    } as const
  }

  async function getFive(mood: Mood) {
    try {
      setLoading(true)
      setError(null)

      const params = buildDiscoverParams(mood)
      const data = await tmdbGet<DiscoverResponse>('/discover/movie', params)

      const cleaned = data.results.filter((m) => m.title)
      const chosen = sampleUnique(cleaned, 5)

      const mapped: Pick[] = chosen.map((m) => {
        const year = m.release_date ? m.release_date.slice(0, 4) : 'Unknown'
        const posterUrl =
          posterBase && m.poster_path ? `${posterBase}${m.poster_path}` : undefined

        return {
          id: m.id,
          title: m.title,
          year,
          posterUrl,
          rating:
            typeof m.vote_average === 'number'
              ? Math.round(m.vote_average * 10) / 10
              : undefined,
          overview: m.overview ?? undefined,
          originalLanguage: m.original_language,
        }
      })

      setPicks(mapped)
      setTopIndex(0)
      setKept([])
      setSelected(null)
      setShowKept(false)
      setDrag({ x: 0, y: 0, isDragging: false })
      pointerStart.current = null
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (booting) return
    if (!config || genres.length === 0) return
    void getFive(activeMood)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booting, config, genres.length])

  const current = picks[topIndex] ?? null
  const remaining = Math.max(0, picks.length - topIndex)

  // Decide swipe threshold based on screen width
  const swipeThreshold = 110

  function keepCurrent() {
    if (!current) return
    setKept((prev) => (prev.some((p) => p.id === current.id) ? prev : [...prev, current]))
    nextCard()
  }

  function discardCurrent() {
    nextCard()
  }

  function nextCard() {
    setSelected(null)
    setDrag({ x: 0, y: 0, isDragging: false })
    pointerStart.current = null
    setTopIndex((i) => Math.min(i + 1, picks.length))
  }

  // Pointer handlers for swiping the top card
  function onPointerDown(e: React.PointerEvent) {
    if (!current) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    pointerStart.current = { x: e.clientX, y: e.clientY }
    setDrag({ x: 0, y: 0, isDragging: true })
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!drag.isDragging) return
    if (!pointerStart.current) return
    const dx = e.clientX - pointerStart.current.x
    const dy = e.clientY - pointerStart.current.y
    setDrag({ x: dx, y: dy, isDragging: true })
  }

  function onPointerUp() {
    if (!drag.isDragging) return

    // If they barely moved, treat as a tap (open details)
    const moved = Math.abs(drag.x) + Math.abs(drag.y)
    if (moved < 10) {
      if (current) setSelected(current)
      setDrag({ x: 0, y: 0, isDragging: false })
      pointerStart.current = null
      return
    }

    // Decide outcome based on dx
    if (drag.x > swipeThreshold) {
      keepCurrent()
      return
    }
    if (drag.x < -swipeThreshold) {
      discardCurrent()
      return
    }

    // Not far enough: snap back
    setDrag({ x: 0, y: 0, isDragging: false })
    pointerStart.current = null
  }

  // Card rotation based on drag x
  const rotation = Math.max(-12, Math.min(12, drag.x / 18))

  return (
    <main className="min-h-screen bg-zinc-950 text-white">
      <div className="mx-auto max-w-md px-4 py-6">
        <header className="mb-5">
          <h1 className="text-2xl font-bold">GiveMe5 : Movies</h1>
          <p className="mt-1 text-zinc-400">Swipe right to keep, left to bin.</p>
        </header>

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {/* Mood */}
        <section className="mb-4">
          <h2 className="text-sm font-semibold text-zinc-300">Mood</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {MOODS.map((mood) => {
              const isActive = mood === activeMood
              return (
                <button
                  key={mood}
                  type="button"
                  onClick={() => {
                    setActiveMood(mood)
                    void getFive(mood)
                  }}
                  className={[
                    'rounded-full px-3 py-2 text-sm',
                    isActive
                      ? 'bg-red-600 text-white'
                      : 'bg-zinc-900 text-zinc-200 hover:bg-zinc-800',
                  ].join(' ')}
                >
                  {mood}
                </button>
              )
            })}
          </div>
        </section>

        {/* Give me 5 */}
        <section className="mb-5">
          <button
            type="button"
            onClick={() => void getFive(activeMood)}
            disabled={booting || loading}
            className="w-full rounded-lg bg-white px-4 py-3 text-lg font-semibold text-zinc-950 disabled:opacity-60"
          >
            {booting ? 'Setting up…' : loading ? 'Picking 5…' : `Give me 5 (${activeMood})`}
          </button>

          <div className="mt-2 flex items-center justify-between text-xs text-zinc-500">
            <span>{remaining ? `${remaining} left in this round` : 'Round finished'}</span>
            <button
              type="button"
              onClick={() => setShowKept(true)}
              disabled={kept.length === 0}
              className="rounded-md bg-zinc-900 px-3 py-2 text-zinc-200 disabled:opacity-40"
            >
              Review kept ({kept.length})
            </button>
          </div>
        </section>

        {/* Swipe Deck */}
        <section aria-label="Swipe deck">
          <div className="relative mx-auto w-full">
            {/* Deck area with fixed aspect ratio so it feels like a full poster */}
            <div className="relative w-full overflow-visible rounded-3xl">
              <div className="aspect-[2/3]" />

              {/* Background stacked cards (visual only) */}
              {picks
                .slice(topIndex + 1, topIndex + 4) // show up to 3 behind
                .map((card, i) => {
                  const depth = i + 1
                  const rotate = depth === 1 ? -2 : depth === 2 ? 2 : -1
                  const scale = depth === 1 ? 0.98 : depth === 2 ? 0.96 : 0.94
                  const translateY = depth * 10

                  return (
                    <div
                      key={card.id}
                      className="absolute inset-0 rounded-3xl bg-zinc-900 border border-zinc-800 overflow-hidden"
                      style={{
                        transform: `translateY(${translateY}px) scale(${scale}) rotate(${rotate}deg)`,
                        zIndex: 10 - depth,
                        opacity: 0.9,
                      }}
                    >
                      <div className="h-full w-full bg-zinc-900" />
                    </div>
                  )
                })}

              {/* Top interactive card */}
              {current ? (
                <div
                  className="absolute inset-0 rounded-3xl bg-zinc-900 border border-zinc-800 overflow-hidden touch-none"
                  style={{
                    zIndex: 50,
                    transform: `translate(${drag.x}px, ${drag.y}px) rotate(${rotation}deg)`,
                    transition: drag.isDragging ? 'none' : 'transform 180ms ease',
                  }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                >
                  {/* Poster */}
                  <div className="h-full w-full bg-zinc-800">
                    {current.posterUrl ? (
                      <img
                        src={current.posterUrl}
                        alt={`${current.title} poster`}
                        className="h-full w-full object-cover"
                        loading="lazy"
                        draggable={false}
                      />
                    ) : null}
                  </div>

                  {/* Like / Nope overlays while swiping */}
                  <div className="pointer-events-none absolute inset-0">
                    {/* KEEP */}
                    <div
                      className="absolute left-4 top-4 rounded-lg border-2 px-3 py-2 text-sm font-bold"
                      style={{
                        opacity: Math.max(0, Math.min(1, drag.x / 120)),
                        borderColor: 'rgba(34,197,94,0.9)',
                        color: 'rgba(34,197,94,0.95)',
                        transform: 'rotate(-12deg)',
                      }}
                    >
                      KEEP
                    </div>

                    {/* BIN */}
                    <div
                      className="absolute right-4 top-4 rounded-lg border-2 px-3 py-2 text-sm font-bold"
                      style={{
                        opacity: Math.max(0, Math.min(1, -drag.x / 120)),
                        borderColor: 'rgba(239,68,68,0.9)',
                        color: 'rgba(239,68,68,0.95)',
                        transform: 'rotate(12deg)',
                      }}
                    >
                      BIN
                    </div>
                  </div>

                  {/* Bottom info overlay */}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-30% to-transparent p-4">
                    <h3 className="text-base font-semibold leading-tight line-clamp-2 text-white">
                      {current.title}
                    </h3>
                    <p className="mt-1 text-sm text-white/80">
                      {current.year}
                      {typeof current.rating === 'number' ? ` · ★ ${current.rating}` : ''}
                    </p>
                    <p className="mt-1 text-xs text-white/60">
                      Tap to view details, or swipe.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="absolute inset-0 rounded-3xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                  <div className="text-center">
                    <p className="text-lg font-semibold">That’s your 5.</p>
                    <p className="mt-1 text-sm text-zinc-400">
                      Review kept picks, or re-roll a new 5.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Action buttons */}
            <div className="mt-4 flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={discardCurrent}
                disabled={!current}
                className="h-14 w-14 rounded-full bg-zinc-900 border border-zinc-800 text-xl disabled:opacity-40"
                aria-label="Discard"
              >
                ✕
              </button>

              <button
                type="button"
                onClick={() => current && setSelected(current)}
                disabled={!current}
                className="h-14 w-14 rounded-full bg-zinc-900 border border-zinc-800 text-xl disabled:opacity-40"
                aria-label="Details"
              >
                i
              </button>

              <button
                type="button"
                onClick={keepCurrent}
                disabled={!current}
                className="h-14 w-14 rounded-full bg-zinc-900 border border-zinc-800 text-xl disabled:opacity-40"
                aria-label="Keep"
              >
                ❤
              </button>
            </div>

            <p className="mt-4 text-xs text-zinc-500">
              Data from TMDB (posters + metadata). Attribution required by TMDB terms.
            </p>
          </div>
        </section>
      </div>

      {/* Detail Modal (current pick) */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/70 p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="mx-auto max-w-md rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {selected.posterUrl ? (
              <img
                src={selected.posterUrl}
                alt={`${selected.title} poster`}
                className="w-full h-64 object-cover"
                loading="lazy"
              />
            ) : (
              <div className="w-full h-64 bg-zinc-800" />
            )}

            <div className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold">{selected.title}</h2>
                  <p className="mt-1 text-sm text-zinc-400">
                    {selected.year}
                    {typeof selected.rating === 'number' ? ` · ★ ${selected.rating}` : ''}
                    {selected.originalLanguage ? ` · ${selected.originalLanguage.toUpperCase()}` : ''}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="rounded-lg bg-zinc-900 px-3 py-2 text-sm text-zinc-200"
                >
                  Close
                </button>
              </div>

              {selected.overview ? (
                <p className="mt-3 text-sm text-zinc-200 leading-relaxed">
                  {selected.overview}
                </p>
              ) : (
                <p className="mt-3 text-sm text-zinc-400">No overview available.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Review Kept Modal */}
      {showKept && (
        <div
          className="fixed inset-0 z-50 bg-black/70 p-4"
          onClick={() => setShowKept(false)}
        >
          <div
            className="mx-auto max-w-md rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold">Kept picks</h2>
                <p className="mt-1 text-sm text-zinc-400">{kept.length} saved</p>
              </div>

              <button
                type="button"
                onClick={() => setShowKept(false)}
                className="rounded-lg bg-zinc-900 px-3 py-2 text-sm text-zinc-200"
              >
                Close
              </button>
            </div>

            <div className="px-4 pb-4 space-y-3">
              {kept.length === 0 ? (
                <p className="text-sm text-zinc-400">Nothing kept yet.</p>
              ) : (
                kept.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelected(m)}
                    className="w-full text-left flex gap-3 rounded-xl bg-zinc-900 p-3 active:bg-zinc-800"
                  >
                    <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-zinc-800">
                      {m.posterUrl ? (
                        <img
                          src={m.posterUrl}
                          alt={`${m.title} poster`}
                          className="h-full w-full object-cover"
                          loading="lazy"
                          draggable={false}
                        />
                      ) : null}
                    </div>

                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold">{m.title}</h3>
                      <p className="mt-1 text-xs text-zinc-400">
                        {m.year}
                        {typeof m.rating === 'number' ? ` · ★ ${m.rating}` : ''}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
