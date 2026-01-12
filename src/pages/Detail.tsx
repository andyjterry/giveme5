// src/pages/Detail.tsx
// Simple detail page that fetches the show by id from TVMaze.
// This avoids trying to “import popular” from Home (which doesn’t exist now).

import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

type ShowDetail = {
  id: number
  name: string
  premiered?: string | null
  summary?: string | null
  image?: { medium?: string; original?: string } | null
  genres?: string[]
  rating?: { average?: number | null }
}

export default function Detail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [show, setShow] = useState<ShowDetail | null>(null)

  useEffect(() => {
    if (!id) return

    let cancelled = false

    async function load() {
      try {
        setLoading(true)
        setError(null)

        const res = await fetch(`https://api.tvmaze.com/shows/${id}`)
        if (!res.ok) throw new Error(`Request failed (${res.status})`)

        const data: ShowDetail = await res.json()
        if (!cancelled) setShow(data)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Something went wrong')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()

    return () => {
      cancelled = true
    }
  }, [id])

  return (
    <main className="min-h-screen bg-zinc-950 text-white p-6">
      <div className="max-w-4xl mx-auto">
        <button
          onClick={() => navigate(-1)}
          className="mb-6 text-sm text-zinc-400 hover:text-white"
        >
          ← Back
        </button>

        {loading && <p className="text-zinc-400">Loading…</p>}
        {error && <p className="text-red-400">Error: {error}</p>}

        {!loading && !error && show && (
          <div className="flex gap-6">
            {show.image?.original || show.image?.medium ? (
              <img
                src={show.image?.original ?? show.image?.medium ?? ''}
                alt={`${show.name} poster`}
                className="w-[240px] h-[360px] object-cover rounded-xl bg-zinc-800"
              />
            ) : (
              <div className="w-[240px] h-[360px] bg-zinc-700 rounded-xl" />
            )}

            <div>
              <h1 className="text-3xl font-bold">{show.name}</h1>

              <p className="mt-2 text-zinc-400">
                {show.premiered ? show.premiered.slice(0, 4) : 'Unknown'}
                {show.rating?.average ? ` · ★ ${show.rating.average}` : ''}
              </p>

              {show.genres?.length ? (
                <p className="mt-3 text-sm text-zinc-400">
                  {show.genres.join(' · ')}
                </p>
              ) : null}

              {/* TVMaze summary is HTML, so we render it safely with dangerouslySetInnerHTML.
                  This is ok here because it comes from a known source, but in general be careful with HTML. */}
              {show.summary ? (
                <div
                  className="mt-4 text-zinc-200 leading-relaxed max-w-prose [&_p]:mb-3 [&_b]:text-white [&_i]:text-zinc-200"
                  dangerouslySetInnerHTML={{ __html: show.summary }}
                />
              ) : (
                <p className="mt-4 text-zinc-300">No summary available.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
