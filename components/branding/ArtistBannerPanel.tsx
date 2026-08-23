"use client"

import { useEffect, useMemo, useState } from "react"
import { supabase } from "@/lib/supabase"

const MAX_GENERATION_ATTEMPTS = 5
const SECONDARY_BUTTON_CLASS =
  "inline-flex items-center rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-slate-100 transition hover:border-white/25 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"

const BANNER_CHIPS = [
  { label: "Include artist name", prompt: "Include the artist name clearly and tastefully." },
  { label: "Cinematic", prompt: "Make the banner cinematic with dramatic lighting and depth." },
  { label: "Minimal", prompt: "Use a minimal, spacious composition with refined details." },
  { label: "Bold typography", prompt: "Use bold, large, readable typography as a design element." },
  { label: "Abstract background", prompt: "Use an abstract background with memorable shapes and atmosphere." },
  { label: "Album-cover style", prompt: "Make it feel like an expanded album-cover world." },
  { label: "Press-kit style", prompt: "Make it professional and suitable for an EPK or press kit." },
  { label: "Social media ready", prompt: "Optimize for a social media profile header with safe cropping space." },
  { label: "Dark mood", prompt: "Use a darker, moodier visual tone." },
  { label: "Bright and energetic", prompt: "Use a bright, energetic, high-impact visual tone." },
  { label: "No text", prompt: "No text, letters, words, logos, or typography." },
]

export type ArtistBanner = {
  id: string
  user_id: string
  artist_id: string
  storage_path: string
  public_url: string
  prompt: string | null
  chip_values: string[] | null
  generation_batch_id: string | null
  created_at?: string | null
}

type ArtistBannerPanelProps = {
  artistId?: string | null
  userId: string
  selectedBannerId: string | null
  onBack: () => void
  onSaved: (banner: ArtistBanner) => void
}

export default function ArtistBannerPanel({
  artistId,
  userId,
  selectedBannerId: savedSelectedBannerId,
  onBack,
  onSaved,
}: ArtistBannerPanelProps) {
  const [banners, setBanners] = useState<ArtistBanner[]>([])
  const [selectedBannerId, setSelectedBannerId] = useState<string | null>(null)
  const [promptText, setPromptText] = useState("")
  const [selectedChips, setSelectedChips] = useState<string[]>([])
  const [loadingBanners, setLoadingBanners] = useState(false)
  const [suggestingPrompt, setSuggestingPrompt] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [downloadingBannerId, setDownloadingBannerId] = useState<string | null>(null)
  const [expandedBanner, setExpandedBanner] = useState<ArtistBanner | null>(null)
  const [errorMessage, setErrorMessage] = useState("")
  const [successMessage, setSuccessMessage] = useState("")

  const attemptsUsed = useMemo(() => {
    return new Set(
      banners
        .map((banner) => banner.generation_batch_id)
        .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    ).size
  }, [banners])
  const canGenerate = attemptsUsed < MAX_GENERATION_ATTEMPTS

  useEffect(() => {
    if (!artistId) return

    let active = true

    const loadBanners = async () => {
      setLoadingBanners(true)
      setErrorMessage("")

      const { data, error } = await supabase
        .from("artist_banners")
        .select("id, user_id, artist_id, storage_path, public_url, prompt, chip_values, generation_batch_id, created_at")
        .eq("artist_id", artistId)
        .eq("user_id", userId)
        .order("created_at", { ascending: false })

      if (!active) return

      setLoadingBanners(false)

      if (error) {
        setErrorMessage(`Could not load banners: ${error.message}`)
        console.error("Error loading artist banners:", error)
        return
      }

      const nextBanners = (data ?? []) as ArtistBanner[]
      setBanners(nextBanners)
      setSelectedBannerId(savedSelectedBannerId)
    }

    loadBanners()

    return () => {
      active = false
    }
  }, [artistId, savedSelectedBannerId, userId])

  const toggleChip = (label: string, prompt: string) => {
    const promptPattern = new RegExp(`(?:^|\\s)${escapeRegExp(prompt)}(?=\\s|$)`)

    setSelectedChips((currentChips) => currentChips.includes(label)
      ? currentChips.filter((chip) => chip !== label)
      : [...currentChips, label]
    )
    setPromptText((currentPrompt) => {
      if (promptPattern.test(currentPrompt)) {
        return currentPrompt.replace(promptPattern, " ").replace(/\s+/g, " ").trim()
      }

      return [currentPrompt.trim(), prompt].filter(Boolean).join(" ")
    })
  }

  const generateBanners = async () => {
    if (!artistId) {
      setErrorMessage("Could not generate banners: missing artist id.")
      return
    }

    if (!canGenerate) {
      setErrorMessage("You have reached the maximum of 5 banner generation attempts.")
      return
    }

    setGenerating(true)
    setErrorMessage("")
    setSuccessMessage("")

    try {
      const response = await fetch("/api/artist-banners/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          artistId,
          promptText,
          chipValues: selectedChips,
        }),
      })
      const result = await readJsonResponse(response)

      if (!response.ok || !result?.success) {
        const message = stringifyError(result?.details || result?.error || result?.parseError || `Banner generation failed with HTTP ${response.status}.`)
        setErrorMessage(`Could not generate banners: ${message}`)
        console.error("Error generating artist banners:", result)
        return
      }

      const generatedBanners = Array.isArray(result.banners) ? (result.banners as ArtistBanner[]) : []
      setBanners((currentBanners) => [...generatedBanners, ...currentBanners])
      setSelectedBannerId(generatedBanners[0]?.id ?? selectedBannerId)
      setSuccessMessage("Generated 2 banner options. Pick one and save it when it feels right.")
    } catch (error) {
      setErrorMessage(error instanceof Error ? `Could not generate banners: ${error.message}` : "Could not generate banners.")
      console.error("Error generating artist banners:", error)
    } finally {
      setGenerating(false)
    }
  }

  const suggestPromptFromBio = async () => {
    if (!artistId) {
      setErrorMessage("Could not generate prompt: missing artist id.")
      return
    }

    setSuggestingPrompt(true)
    setErrorMessage("")
    setSuccessMessage("")

    try {
      const response = await fetch("/api/artist-banners/suggest-prompt", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ artistId }),
      })
      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.success) {
        const message = stringifyError(result?.error || result?.details || "Prompt suggestion failed.")
        setErrorMessage(`Could not generate prompt: ${message}`)
        console.error("Error suggesting artist banner prompt:", result)
        return
      }

      setPromptText(typeof result.prompt === "string" ? result.prompt : "")
      setSuccessMessage("Generated a banner prompt from your bio, genre, assessment, and saved brand colors. You can edit it before generating images.")
    } catch (error) {
      setErrorMessage(error instanceof Error ? `Could not generate prompt: ${error.message}` : "Could not generate prompt.")
      console.error("Error suggesting artist banner prompt:", error)
    } finally {
      setSuggestingPrompt(false)
    }
  }

  const saveSelection = async () => {
    if (!artistId) {
      setErrorMessage("Could not save banner: missing artist id.")
      return
    }

    if (!selectedBannerId) {
      setErrorMessage("Choose a banner before saving.")
      return
    }

    setSaving(true)
    setErrorMessage("")
    setSuccessMessage("")

    try {
      const response = await fetch("/api/artist-banners/select", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          artistId,
          bannerId: selectedBannerId,
        }),
      })
      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.success) {
        const message = stringifyError(result?.error || "Banner selection failed.")
        setErrorMessage(`Could not save banner: ${message}`)
        console.error("Error saving artist banner:", result)
        return
      }

      const selectedBanner = result.banner as ArtistBanner
      setSuccessMessage("Banner saved to your dashboard.")
      onSaved(selectedBanner)
    } catch (error) {
      setErrorMessage(error instanceof Error ? `Could not save banner: ${error.message}` : "Could not save banner.")
      console.error("Error saving artist banner:", error)
    } finally {
      setSaving(false)
    }
  }

  const downloadBanner = async (banner: ArtistBanner) => {
    setDownloadingBannerId(banner.id)
    setErrorMessage("")

    try {
      const response = await fetch(banner.public_url)
      if (!response.ok) {
        setErrorMessage("Could not download banner.")
        return
      }

      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = objectUrl
      link.download = `artist-banner-${banner.id}.${getExtensionFromUrl(banner.public_url)}`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(objectUrl)
    } catch (error) {
      setErrorMessage(error instanceof Error ? `Could not download banner: ${error.message}` : "Could not download banner.")
      console.error("Error downloading artist banner:", error)
    } finally {
      setDownloadingBannerId(null)
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur md:p-7">
        <button type="button" onClick={onBack} className={`mb-5 ${SECONDARY_BUTTON_CLASS}`}>
          Back to Branding
        </button>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--brand-accent)]">Branding</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">Banner</h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300">
          Generate a wide artist header for your dashboard, press kit, and social profiles. Add chips, edit the prompt, then generate 2 options.
        </p>
        {errorMessage && <p className="mt-4 text-sm text-amber-300">{errorMessage}</p>}
        {successMessage && <p className="mt-4 text-sm text-emerald-300">{successMessage}</p>}
      </div>

      <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-400">Creative Direction</p>
            <h3 className="mt-2 text-lg font-semibold text-white">Shape your banner prompt</h3>
          </div>
          <p className="rounded-full border border-white/10 bg-slate-950/35 px-3 py-1 text-xs text-slate-300">
            Attempts used: {attemptsUsed} / {MAX_GENERATION_ATTEMPTS}
          </p>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {BANNER_CHIPS.map((chip) => {
            const selected = selectedChips.includes(chip.label)
            return (
              <button
                key={chip.label}
                type="button"
                onClick={() => toggleChip(chip.label, chip.prompt)}
                className={`rounded-full border px-3 py-2 text-xs font-medium transition ${
                  selected
                    ? "border-[var(--brand-accent)] bg-[var(--brand-accent)] text-[var(--brand-accent-foreground)]"
                    : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                }`}
              >
                {chip.label}
              </button>
            )
          })}
        </div>

        <label className="mt-5 block">
          <span className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium text-slate-100">Editable prompt</span>
            <button
              type="button"
              onClick={suggestPromptFromBio}
              disabled={suggestingPrompt || generating || saving}
              className={SECONDARY_BUTTON_CLASS}
            >
              {suggestingPrompt ? "Generating prompt..." : "Generate Prompt from Bio"}
            </button>
          </span>
          <textarea
            value={promptText}
            onChange={(event) => setPromptText(event.target.value)}
            rows={5}
            placeholder="Describe the mood, visual world, composition, text treatment, or social-platform use case you want..."
            className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/55 px-4 py-3 text-sm leading-relaxed text-white outline-none transition placeholder:text-slate-500 focus:border-[var(--brand-accent)]"
          />
        </label>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={generateBanners}
            disabled={!canGenerate || generating || saving}
            className="rounded-2xl bg-[var(--brand-accent)] px-5 py-3 text-sm font-semibold text-[var(--brand-accent-foreground)] shadow-[0_16px_35px_rgba(0,0,0,0.3)] transition hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {generating ? "Generating banners..." : "Generate 2 Banner Options"}
          </button>
          {!canGenerate && <p className="text-sm text-amber-300">Generation limit reached for this artist.</p>}
        </div>
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xl font-semibold text-white">Banner Options</h3>
            <p className="mt-1 text-sm text-slate-300">{loadingBanners ? "Loading saved banners..." : "Select one banner, then save it when you are ready."}</p>
          </div>
          <button
            type="button"
            onClick={saveSelection}
            disabled={!selectedBannerId || saving || generating}
            className="rounded-2xl bg-[var(--brand-accent)] px-5 py-3 text-sm font-semibold text-[var(--brand-accent-foreground)] shadow-[0_16px_35px_rgba(0,0,0,0.3)] transition hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Selection"}
          </button>
        </div>

        {banners.length === 0 && !loadingBanners ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-white/5 p-8 text-center text-sm text-slate-300">
            No banner options yet. Add a direction above and generate your first 2 options.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {banners.map((banner) => (
              <div
                key={banner.id}
                className={`group relative rounded-2xl border bg-white/5 p-3 shadow-[0_18px_45px_rgba(0,0,0,0.22)] transition-all duration-300 hover:-translate-y-1 hover:bg-white/10 ${
                  selectedBannerId === banner.id
                    ? "border-[var(--brand-accent)] ring-2 ring-[var(--brand-accent)]/45"
                    : "border-white/10 hover:border-white/25"
                }`}
              >
                <div className="absolute right-5 top-5 z-10 flex gap-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                  <button
                    type="button"
                    onClick={() => setExpandedBanner(banner)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-slate-950/85 text-white shadow-lg backdrop-blur transition hover:bg-slate-800"
                    aria-label="Expand banner preview"
                    title="Expand banner"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M8 3H3v5" />
                      <path d="M3 3l7 7" />
                      <path d="M16 3h5v5" />
                      <path d="M21 3l-7 7" />
                      <path d="M8 21H3v-5" />
                      <path d="M3 21l7-7" />
                      <path d="M16 21h5v-5" />
                      <path d="M21 21l-7-7" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadBanner(banner)}
                    disabled={downloadingBannerId === banner.id}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-slate-950/85 text-white shadow-lg backdrop-blur transition hover:bg-slate-800 disabled:opacity-50"
                    aria-label="Download banner"
                    title="Download banner"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 3v12" />
                      <path d="m7 10 5 5 5-5" />
                      <path d="M5 21h14" />
                    </svg>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedBannerId(banner.id)}
                  aria-pressed={selectedBannerId === banner.id}
                  className="block w-full text-left focus:outline-none"
                >
                  <div className="aspect-[3/1] overflow-hidden rounded-xl border border-white/10 bg-slate-950">
                    <img src={banner.public_url} alt="Artist banner option" className="h-full w-full object-cover" />
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="truncate text-xs text-slate-300">AI generated banner</span>
                    {selectedBannerId === banner.id && (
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

      {expandedBanner && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur"
          role="dialog"
          aria-modal="true"
          aria-label="Expanded banner preview"
          onClick={() => setExpandedBanner(null)}
        >
          <div className="w-full max-w-6xl rounded-3xl border border-white/10 bg-slate-950 p-4 shadow-[0_30px_90px_rgba(0,0,0,0.55)]" onClick={(event) => event.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-slate-100">Expanded banner preview</p>
              <button type="button" onClick={() => setExpandedBanner(null)} className={SECONDARY_BUTTON_CLASS}>
                Close
              </button>
            </div>
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-black">
              <img src={expandedBanner.public_url} alt="Expanded artist banner preview" className="h-auto w-full" />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function stringifyError(value: unknown): string {
  if (typeof value === "string") return value

  try {
    return JSON.stringify(value)
  } catch {
    return "Unexpected error."
  }
}

function getExtensionFromUrl(url: string): string {
  try {
    const pathname = new URL(url).pathname
    return pathname.split(".").pop()?.toLowerCase() || "png"
  } catch {
    return "png"
  }
}

async function readJsonResponse(response: Response): Promise<Record<string, unknown> | null> {
  const text = await response.text().catch(() => "")
  if (!text) return null

  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : { parseError: text.slice(0, 240) }
  } catch {
    return { parseError: text.slice(0, 240) }
  }
}
