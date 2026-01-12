// src/pages/Home.tsx
//
// Movie picker (mobile-first) using TMDB.
//
// UI update:
// - Instead of a vertical list, show 5 full-size poster cards
// - Info sits in a gradient panel at the bottom of each poster
// - Tap a card to open the modal

import { useEffect, useMemo, useState } from 'react'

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
  const [picks, setPicks] = useState<Pick[]>([])
  
  const [selected, setSelected] = useState<Pick | null>(null)

//   const [englishOnly, setEnglishOnly] = useState(true)

  const [loading, setLoading] = useState(false)
  const [booting, setBooting] = useState(true)
  const [error, setError] = useState<string | null>(null)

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
        if (cancelled) return
        setError(e instanceof Error ? e.message : 'Something went wrong')
      } finally {
        if (cancelled) return
        setBooting(false)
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
    //   with_original_language: englishOnly ? 'en' : undefined,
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
      setSelected(null)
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

  return (
    <main className="min-h-screen bg-zinc-950 text-white">
      <div className="mx-auto max-w-md px-4 py-6">
        <header className="mb-5">
          <h1 className="text-2xl font-bold">Give Me 5 : Movies</h1>
          <p className="mt-1 text-zinc-400">Pick a mood. Get 5 films. Stop scrolling.</p>
        </header>

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">
            {error}
          </div>
        )}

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

        <section className="mb-4">
          <h2 className="text-sm font-semibold text-zinc-300">Filters</h2>

          {/* <button
            type="button"
            onClick={() => {
              setEnglishOnly((v) => !v)
              void getFive(activeMood)
            }}
            className="mt-2 w-full rounded-lg bg-zinc-900 px-4 py-3 text-left text-sm text-zinc-200 active:bg-zinc-800"
          >
            <span className="font-semibold">English only</span>
            <span className="ml-2 text-zinc-400">{englishOnly ? 'On' : 'Off'}</span>
          </button> */}
        </section>

        <section className="mb-5">
          <button
            type="button"
            onClick={() => void getFive(activeMood)}
            disabled={booting || loading}
            className="w-full rounded-lg bg-white px-4 py-3 text-lg font-semibold text-zinc-950 disabled:opacity-60"
          >
            {booting ? 'Setting up…' : loading ? 'Picking 5…' : `Give me 5 (${activeMood})`}
          </button>
          <p className="mt-2 text-xs text-zinc-500">Tip: hit it again to re-roll.</p>
        </section>

        {/* Poster Card Grid (mobile-first) */}
        <section>
          <h2 className="text-sm font-semibold text-zinc-300">Your 5 picks</h2>

          <div className="mt-3 grid grid-cols-2 gap-3">
            {picks.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelected(m)}
                className="relative overflow-hidden rounded-2xl bg-zinc-900 active:scale-[0.99] transition"
              >
                {/* Poster */}
                <div className="aspect-[2/3] bg-zinc-800">
                  {m.posterUrl ? (
                    <img
                      src={m.posterUrl}
                      alt={`${m.title} poster`}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : null}
                </div>

                {/* Bottom info overlay */}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-30% to-transparent p-3">
                  <h3 className="text-sm font-semibold leading-tight line-clamp-2 text-white">
                    {m.title}
                  </h3>
                  <p className="mt-1 text-xs text-white/80">
                    {m.year}
                    {typeof m.rating === 'number' ? ` · ★ ${m.rating}` : ''}
                  </p>
                </div>
              </button>
            ))}

            {!booting && !loading && picks.length === 0 && (
              <p className="col-span-2 text-sm text-zinc-400">No picks yet.</p>
            )}
          </div>

          <p className="mt-5 text-xs text-zinc-500">
            Data from TMDB (posters + metadata). Attribution required by TMDB terms.
          </p>
        </section>
      </div>

      {/* Detail Modal */}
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
    </main>
  )
}
