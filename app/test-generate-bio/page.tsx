"use client"

import { useEffect, useState } from "react"
import PageContainer from "@/components/layout/PageContainer"
import { supabase } from "@/lib/supabase"

type ArtistRecord = {
  id: string
  artist_name: string
}

type GenerateBioResponse = {
  success?: boolean
  shortBio?: string
  error?: string
  details?: string
}

export default function TestGenerateBioPage() {
  const [artist, setArtist] = useState<ArtistRecord | null>(null)
  const [loadingArtist, setLoadingArtist] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [bio, setBio] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    let active = true

    const loadArtist = async () => {
      setLoadingArtist(true)
      setError("")

      const { data: userData, error: userError } = await supabase.auth.getUser()

      if (!active) return

      if (userError || !userData.user) {
        setError(userError?.message ?? "Please log in before testing biography generation.")
        setLoadingArtist(false)
        return
      }

      const { data: artistRow, error: artistError } = await supabase
        .from("artists")
        .select("id, artist_name")
        .eq("user_id", userData.user.id)
        .maybeSingle()

      if (!active) return

      if (artistError) {
        setError(`Could not load artist: ${artistError.message}`)
        setLoadingArtist(false)
        return
      }

      if (!artistRow) {
        setError("No artist profile found for the logged-in user.")
        setLoadingArtist(false)
        return
      }

      setArtist(artistRow as ArtistRecord)
      setLoadingArtist(false)
    }

    loadArtist()

    return () => {
      active = false
    }
  }, [])

  const generateShortBio = async () => {
    if (!artist) return

    setGenerating(true)
    setBio("")
    setError("")

    try {
      const response = await fetch("/api/generate-bio", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          artistId: artist.id,
          type: "short",
          dryRun: true,
        }),
      })

      const result = (await response.json().catch(() => null)) as GenerateBioResponse | null

      if (!response.ok || !result?.success) {
        setError(result?.details || result?.error || "Biography generation failed.")
        return
      }

      setBio(result.shortBio || "")
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Unexpected error while generating biography.")
    } finally {
      setGenerating(false)
    }
  }

  return (
    <PageContainer maxWidth={760}>
      <h1 style={{ marginBottom: 8 }}>Test Biography Generation</h1>
      <p style={{ color: "#555", marginBottom: 24 }}>
        Temporary test page. This calls <code>/api/generate-bio</code> with <code>type: &quot;short&quot;</code> and <code>dryRun: true</code>, so it does not save the generated bio.
      </p>

      {loadingArtist ? (
        <p>Loading logged-in artist...</p>
      ) : (
        <div style={{ display: "grid", gap: 16 }}>
          {artist && (
            <p>
              <strong>Artist:</strong> {artist.artist_name}
            </p>
          )}

          <button
            type="button"
            onClick={generateShortBio}
            disabled={!artist || generating}
            style={{ width: "fit-content", padding: "10px 16px" }}
          >
            {generating ? "Generating..." : "Generate Short Bio"}
          </button>

          {generating && <p>Generating short biography...</p>}

          {error && (
            <div style={{ border: "1px solid #f2b8b5", background: "#fff5f5", color: "#8a1f17", padding: 12 }}>
              {error}
            </div>
          )}

          {bio && (
            <section>
              <h2 style={{ fontSize: 18, marginBottom: 8 }}>Returned Biography</h2>
              <div style={{ whiteSpace: "pre-wrap", border: "1px solid #ddd", padding: 16, lineHeight: 1.6 }}>
                {bio}
              </div>
            </section>
          )}
        </div>
      )}
    </PageContainer>
  )
}
