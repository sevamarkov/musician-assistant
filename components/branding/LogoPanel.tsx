"use client"

import { ChangeEvent, useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { validateImageUpload } from "@/lib/uploads"

const MAX_GENERATION_ATTEMPTS = 5
const UPLOADED_LOGO_PROMPT = "User uploaded logo"

type ArtistLogo = {
  id: string
  artist_id: string
  image_url: string
  prompt: string | null
  is_selected: boolean | null
}

type LogoPanelProps = {
  artistId?: string | null
  selectedLogoId: string | null
  onBack: () => void
  onSaved: (logo: ArtistLogo) => void
  onSelectedLogoDeleted: () => void
}

export default function LogoPanel({ artistId, selectedLogoId, onBack, onSaved, onSelectedLogoDeleted }: LogoPanelProps) {
  const [logos, setLogos] = useState<ArtistLogo[]>([])
  const [chosenLogoId, setChosenLogoId] = useState<string | null>(() => selectedLogoId)
  const [loadingLogos, setLoadingLogos] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [downloadingLogoId, setDownloadingLogoId] = useState<string | null>(null)
  const [deletingLogoId, setDeletingLogoId] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState("")

  const generationAttempts = Math.min(
    MAX_GENERATION_ATTEMPTS,
    Math.ceil(logos.filter((logo) => logo.prompt !== UPLOADED_LOGO_PROMPT).length / 4)
  )
  const canGenerate = generationAttempts < MAX_GENERATION_ATTEMPTS

  useEffect(() => {
    if (!artistId) {
      return
    }

    let active = true

    const loadLogos = async () => {
      setLoadingLogos(true)
      setErrorMessage("")

      const { data, error } = await supabase
        .from("artist_logos")
        .select("id, artist_id, image_url, prompt, is_selected")
        .eq("artist_id", artistId)
        .order("created_at", { ascending: false })

      if (!active) return

      setLoadingLogos(false)

      if (error) {
        setErrorMessage(`Could not load logos: ${error.message}`)
        console.error("Error loading artist logos:", error)
        return
      }

      const nextLogos = (data ?? []) as ArtistLogo[]
      setLogos(nextLogos)
      setChosenLogoId(selectedLogoId ?? nextLogos.find((logo) => logo.is_selected)?.id ?? null)
    }

    loadLogos()

    return () => {
      active = false
    }
  }, [artistId, selectedLogoId])

  const generateLogos = async () => {
    if (!artistId) {
      setErrorMessage("Could not generate logos: missing artist id.")
      return
    }

    if (!canGenerate) {
      setErrorMessage("You have reached the maximum of 5 logo generation attempts.")
      return
    }

    setGenerating(true)
    setErrorMessage("")

    try {
      const response = await fetch("/api/artist-logos/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ artistId }),
      })

      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.success) {
        const message = result?.details || result?.error || "Logo generation failed."
        setErrorMessage(`Could not generate logos: ${message}`)
        console.error("Error generating artist logos:", result)
        return
      }

      const generatedLogos = Array.isArray(result.logos) ? (result.logos as ArtistLogo[]) : []
      setLogos((prev) => [...generatedLogos, ...prev])
      setChosenLogoId(generatedLogos[0]?.id ?? chosenLogoId)
    } catch (error) {
      setErrorMessage(error instanceof Error ? `Could not generate logos: ${error.message}` : "Could not generate logos.")
      console.error("Error generating artist logos:", error)
    } finally {
      setGenerating(false)
    }
  }

  const uploadLogo = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    if (!artistId) {
      setErrorMessage("Could not upload logo: missing artist id.")
      event.target.value = ""
      return
    }

    const validationMessage = validateImageUpload(file)
    if (validationMessage) {
      setErrorMessage(validationMessage)
      event.target.value = ""
      return
    }

    setUploading(true)
    setErrorMessage("")

    const extension = getFileExtension(file)
    const timestamp = Date.now()
    const storagePath = `${artistId}/uploaded-logo-${timestamp}.${extension}`

    const { error: uploadError } = await supabase.storage
      .from("artist-logos")
      .upload(storagePath, file, {
        contentType: file.type || undefined,
        upsert: false,
      })

    if (uploadError) {
      setErrorMessage(`Could not upload logo: ${uploadError.message}`)
      console.error("Error uploading artist logo:", uploadError)
      setUploading(false)
      event.target.value = ""
      return
    }

    const { data: publicUrlData } = supabase.storage
      .from("artist-logos")
      .getPublicUrl(storagePath)

    const { data: savedLogo, error: insertError } = await supabase
      .from("artist_logos")
      .insert({
        artist_id: artistId,
        image_url: publicUrlData.publicUrl,
        prompt: UPLOADED_LOGO_PROMPT,
        is_selected: false,
      })
      .select("id, artist_id, image_url, prompt, is_selected")
      .single()

    setUploading(false)
    event.target.value = ""

    if (insertError) {
      setErrorMessage(`Could not save uploaded logo: ${insertError.message}`)
      console.error("Error saving uploaded artist logo:", insertError)
      return
    }

    const nextLogo = savedLogo as ArtistLogo
    setLogos((prev) => [nextLogo, ...prev])
    setChosenLogoId(nextLogo.id)
  }

  const downloadLogo = async (logo: ArtistLogo) => {
    setDownloadingLogoId(logo.id)
    setErrorMessage("")

    try {
      const response = await fetch(logo.image_url)
      if (!response.ok) {
        setErrorMessage("Could not download logo.")
        return
      }

      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = objectUrl
      link.download = `artist-logo-${logo.id}.${getExtensionFromUrl(logo.image_url)}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(objectUrl)
    } catch (error) {
      setErrorMessage(error instanceof Error ? `Could not download logo: ${error.message}` : "Could not download logo.")
      console.error("Error downloading artist logo:", error)
    } finally {
      setDownloadingLogoId(null)
    }
  }

  const deleteLogo = async (logo: ArtistLogo) => {
    if (!artistId) {
      setErrorMessage("Could not delete logo: missing artist id.")
      return
    }

    setDeletingLogoId(logo.id)
    setErrorMessage("")

    const storagePath = getStoragePathFromPublicUrl(logo.image_url)

    if (storagePath) {
      const { error: storageError } = await supabase.storage
        .from("artist-logos")
        .remove([storagePath])

      if (storageError) {
        setDeletingLogoId(null)
        setErrorMessage(`Could not delete logo file: ${storageError.message}`)
        console.error("Error deleting artist logo file:", storageError)
        return
      }
    }

    const { error: deleteError } = await supabase
      .from("artist_logos")
      .delete()
      .eq("id", logo.id)
      .eq("artist_id", artistId)

    if (deleteError) {
      setDeletingLogoId(null)
      setErrorMessage(`Could not delete logo: ${deleteError.message}`)
      console.error("Error deleting artist logo:", deleteError)
      return
    }

    if (selectedLogoId === logo.id) {
      const { error: brandingError } = await supabase
        .from("artist_branding")
        .update({
          selected_logo_id: null,
          updated_at: new Date().toISOString(),
        })
        .eq("artist_id", artistId)

      if (brandingError) {
        setDeletingLogoId(null)
        setErrorMessage(`Logo deleted, but saved logo status could not be cleared: ${brandingError.message}`)
        console.error("Error clearing selected logo from artist branding:", brandingError)
        return
      }
    }

    const nextLogos = logos.filter((item) => item.id !== logo.id)
    setLogos(nextLogos)
    if (chosenLogoId === logo.id) {
      setChosenLogoId(nextLogos[0]?.id ?? null)
    }

    if (selectedLogoId === logo.id) {
      onSelectedLogoDeleted()
    }

    setDeletingLogoId(null)
  }

  const saveLogo = async () => {
    if (!artistId) {
      setErrorMessage("Could not save logo: missing artist id.")
      return
    }

    if (!chosenLogoId) {
      setErrorMessage("Choose a logo before saving.")
      return
    }

    setSaving(true)
    setErrorMessage("")

    const { error: clearError } = await supabase
      .from("artist_logos")
      .update({ is_selected: false })
      .eq("artist_id", artistId)

    if (clearError) {
      setSaving(false)
      setErrorMessage(`Could not save logo: ${clearError.message}`)
      console.error("Error clearing selected artist logos:", clearError)
      return
    }

    const { error: selectError } = await supabase
      .from("artist_logos")
      .update({ is_selected: true })
      .eq("id", chosenLogoId)
      .eq("artist_id", artistId)

    if (selectError) {
      setSaving(false)
      setErrorMessage(`Could not save logo: ${selectError.message}`)
      console.error("Error selecting artist logo:", selectError)
      return
    }

    const { error: brandingError } = await supabase.from("artist_branding").upsert(
      {
        artist_id: artistId,
        selected_logo_id: chosenLogoId,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: "artist_id",
      }
    )

    setSaving(false)

    if (brandingError) {
      setErrorMessage(`Could not save logo branding: ${brandingError.message}`)
      console.error("Error saving selected logo to artist branding:", brandingError)
      return
    }

    const chosenLogo = logos.find((logo) => logo.id === chosenLogoId)
    setLogos((prev) => prev.map((logo) => ({ ...logo, is_selected: logo.id === chosenLogoId })))
    if (chosenLogo) onSaved({ ...chosenLogo, is_selected: true })
  }

  return (
    <section className="space-y-6">
      <div className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur md:p-7">
        <button type="button" onClick={onBack} className="mb-5 text-sm text-slate-300 hover:text-white">
          Back to Branding
        </button>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--brand-accent)]">Branding</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">Logo</h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300">
          Generate 4 logo options based on your artist name, genre, and selected color scheme, or upload your own logo.
        </p>
        {errorMessage && <p className="mt-4 text-sm text-amber-300">{errorMessage}</p>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-400">Option A</p>
          <h3 className="mt-2 text-lg font-semibold text-white">Generate AI Logos</h3>
          <button
            type="button"
            onClick={generateLogos}
            disabled={!canGenerate || generating || uploading || saving}
            className="mt-4 rounded-2xl bg-[var(--brand-accent)] px-5 py-3 text-sm font-semibold text-[var(--brand-accent-foreground)] shadow-[0_16px_35px_rgba(0,0,0,0.3)] transition hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {generating ? "Generating logos..." : "Generate 4 Logo Options"}
          </button>
          <p className="mt-3 text-xs text-slate-400">
            {generationAttempts} of {MAX_GENERATION_ATTEMPTS} generation attempts used
          </p>
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
          <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-400">Option B</p>
          <h3 className="mt-2 text-lg font-semibold text-white">Upload My Own Logo</h3>
          <label className="mt-4 inline-flex cursor-pointer rounded-2xl border border-[var(--brand-accent)]/35 bg-white/5 px-5 py-3 text-sm font-semibold text-slate-100 transition hover:bg-white/10">
            {uploading ? "Uploading logo..." : "Choose Image"}
            <input type="file" accept="image/*" onChange={uploadLogo} disabled={uploading || generating || saving} className="sr-only" />
          </label>
        </section>
      </div>

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xl font-semibold text-white">Logo Options</h3>
            <p className="mt-1 text-sm text-slate-300">{loadingLogos ? "Loading saved logos..." : "Select one logo, then save it when you are ready."}</p>
          </div>
          <button
            type="button"
            onClick={saveLogo}
            disabled={!chosenLogoId || saving || generating || uploading}
            className="rounded-2xl bg-[var(--brand-accent)] px-5 py-3 text-sm font-semibold text-[var(--brand-accent-foreground)] shadow-[0_16px_35px_rgba(0,0,0,0.3)] transition hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Logo"}
          </button>
        </div>

        {logos.length === 0 && !loadingLogos ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-white/5 p-8 text-center text-sm text-slate-300">
            No logo options yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {logos.map((logo) => (
              <div
                key={logo.id}
                className={`group relative rounded-2xl border bg-white/5 p-3 text-left shadow-[0_18px_45px_rgba(0,0,0,0.22)] transition-all duration-300 hover:-translate-y-1 hover:bg-white/10 ${
                  chosenLogoId === logo.id
                    ? "border-[var(--brand-accent)] ring-2 ring-[var(--brand-accent)]/45"
                    : "border-white/10 hover:border-white/25"
                }`}
              >
                <div className="absolute right-5 top-5 z-10 flex gap-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
                  <button
                    type="button"
                    onClick={() => downloadLogo(logo)}
                    disabled={downloadingLogoId === logo.id || deletingLogoId === logo.id}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-slate-950/85 text-white shadow-lg backdrop-blur transition hover:bg-slate-800 disabled:opacity-50"
                    aria-label="Download logo"
                    title="Download logo"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 3v12" />
                      <path d="m7 10 5 5 5-5" />
                      <path d="M5 21h14" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteLogo(logo)}
                    disabled={deletingLogoId === logo.id || downloadingLogoId === logo.id}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-300/25 bg-rose-950/85 text-rose-100 shadow-lg backdrop-blur transition hover:bg-rose-900 disabled:opacity-50"
                    aria-label="Delete logo"
                    title="Delete logo"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M3 6h18" />
                      <path d="M8 6V4h8v2" />
                      <path d="M19 6l-1 14H6L5 6" />
                      <path d="M10 11v5" />
                      <path d="M14 11v5" />
                    </svg>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setChosenLogoId(logo.id)}
                  aria-pressed={chosenLogoId === logo.id}
                  className="block w-full text-left focus:outline-none"
                >
                  <div className="aspect-square overflow-hidden rounded-xl border border-white/10 bg-slate-950">
                    <img src={logo.image_url} alt="Artist logo option" className="h-full w-full object-cover" />
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="truncate text-xs text-slate-300">{logo.prompt === UPLOADED_LOGO_PROMPT ? "Uploaded logo" : "AI generated logo"}</span>
                    {chosenLogoId === logo.id && (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--brand-accent)] text-[var(--brand-accent-foreground)]">
                        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <path d="m5 12 4 4L19 6" />
                        </svg>
                      </span>
                    )}
                  </div>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </section>
  )
}

function getFileExtension(file: File): string {
  const extensionFromName = file.name.split(".").pop()?.toLowerCase()
  const extensionFromType = file.type.split("/")[1]?.toLowerCase()
  return extensionFromName || extensionFromType || "png"
}

function getExtensionFromUrl(url: string): string {
  try {
    const pathname = new URL(url).pathname
    return pathname.split(".").pop()?.toLowerCase() || "png"
  } catch {
    return "png"
  }
}

function getStoragePathFromPublicUrl(url: string): string | null {
  try {
    const pathname = new URL(url).pathname
    const bucketPrefix = "/artist-logos/"
    const bucketIndex = pathname.indexOf(bucketPrefix)
    if (bucketIndex === -1) return null
    return decodeURIComponent(pathname.slice(bucketIndex + bucketPrefix.length))
  } catch {
    return null
  }
}
