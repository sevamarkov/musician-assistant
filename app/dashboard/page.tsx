"use client"

import Link from "next/link"
import { CSSProperties, useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import ArtistBannerPanel from "@/components/branding/ArtistBannerPanel"
import BrandingChecklist from "@/components/branding/BrandingChecklist"
import BiographyPanel, { BioGenerationLog, BioInterviewData, hasMeaningfulInterviewData, hasMeaningfulText } from "@/components/branding/BiographyPanel"
import ColorSchemePicker from "@/components/branding/ColorSchemePicker"
import LogoPanel from "@/components/branding/LogoPanel"
import MusicianAssessmentFlow from "@/components/assessment/MusicianAssessmentFlow"
import ArtistProfileCard from "@/components/dashboard/ArtistProfileCard"
import DashboardHeader from "@/components/dashboard/DashboardHeader"
import DashboardShell from "@/components/dashboard/DashboardShell"
import ReleaseProjects from "@/components/releases/ReleaseProjects"
import { findBrandPalette, findBrandPaletteByDetails } from "@/lib/brandPalettes"
import { normalizeGenres } from "@/lib/artists"
import { RELEASE_SELECT_COLUMNS } from "@/lib/releases"
import { supabase } from "@/lib/supabase"
import { ArtistProfile } from "@/types/artist"
import { MusicianAssessmentData } from "@/types/assessment"
import { BrandPalette } from "@/types/branding"
import { ReleaseProject } from "@/types/release"

type MainView = "dashboard" | "colors" | "logo" | "biography" | "banner"

function getContrastTextColor(hex: string): string {
  const normalized = hex.replace("#", "")
  const red = parseInt(normalized.slice(0, 2), 16)
  const green = parseInt(normalized.slice(2, 4), 16)
  const blue = parseInt(normalized.slice(4, 6), 16)
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255
  return luminance > 0.58 ? "#0F172A" : "#F8FAFC"
}

function normalizeGenerationLog(value: unknown): BioGenerationLog {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000
  const record = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

  return {
    short: normalizeTimestampList(record.short, cutoff),
    long: normalizeTimestampList(record.long, cutoff),
  }
}

function normalizeTimestampList(value: unknown, cutoff: number): string[] {
  if (!Array.isArray(value)) return []

  return value.filter((item): item is string => {
    if (typeof item !== "string") return false
    const time = new Date(item).getTime()
    return Number.isFinite(time) && time >= cutoff
  })
}

export default function DashboardPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState<ArtistProfile | null>(null)
  const [authChecked, setAuthChecked] = useState(false)
  const [assessmentCompleted, setAssessmentCompleted] = useState(false)
  const [mainView, setMainView] = useState<MainView>("dashboard")
  const [brandingExpanded, setBrandingExpanded] = useState(false)
  const [selectedPalette, setSelectedPalette] = useState<BrandPalette | null>(null)
  const [colorsCompleted, setColorsCompleted] = useState(false)
  const [colorsError, setColorsError] = useState("")
  const [savingColors, setSavingColors] = useState(false)
  const [selectedLogoId, setSelectedLogoId] = useState<string | null>(null)
  const [selectedLogoUrl, setSelectedLogoUrl] = useState<string | null>(null)
  const [selectedBannerId, setSelectedBannerId] = useState<string | null>(null)
  const [selectedBannerUrl, setSelectedBannerUrl] = useState<string | null>(null)
  const [profileImageMode, setProfileImageMode] = useState<"logo" | "avatar">("logo")
  const [brandingShortBio, setBrandingShortBio] = useState("")
  const [brandingLongBio, setBrandingLongBio] = useState("")
  const [bioInterview, setBioInterview] = useState<BioInterviewData | null>(null)
  const [biographyGenerationLog, setBiographyGenerationLog] = useState<BioGenerationLog>({ short: [], long: [] })
  const [biographyCompleted, setBiographyCompleted] = useState(false)
  const [assessmentData, setAssessmentData] = useState<Partial<MusicianAssessmentData> | null>(null)
  const [releases, setReleases] = useState<ReleaseProject[]>([])
  const [releasesLoading, setReleasesLoading] = useState(false)
  const [releasesError, setReleasesError] = useState("")

  useEffect(() => {
    let active = true

    const loadProfile = async () => {
      const { data: userData, error: userError } = await supabase.auth.getUser()

      if (!active) return

      if (userError || !userData.user) {
        setAuthChecked(true)
        setLoading(false)
        return
      }

      const { data: artist, error: artistError } = await supabase
        .from("artists")
        .select("id, user_id, user_role, artist_type, artist_name, genres, country, short_bio, avatar_url")
        .eq("user_id", userData.user.id)
        .maybeSingle()

      if (!active) return

      if (artistError) {
        setLoading(false)
        return
      }

      if (!artist) {
        router.replace("/onboarding")
        return
      }

      setProfile(artist as ArtistProfile)
      setAuthChecked(true)
      setLoading(false)
    }

    loadProfile()

    return () => {
      active = false
    }
  }, [router])

  useEffect(() => {
    if (!profile) return
    let active = true

    const loadBranding = async () => {
      const paletteId = localStorage.getItem(`artist-branding-palette:${profile.user_id}`)
      const colorsDone = localStorage.getItem(`artist-branding-colors-complete:${profile.user_id}`)
      setSelectedPalette(findBrandPalette(paletteId))
      setColorsCompleted(colorsDone === "true")

      if (!profile.id) return

      const { data: branding, error } = await supabase
        .from("artist_branding")
        .select("color_scheme_name, color_scheme_mood, color_scheme_colors, selected_logo_id, selected_banner_id, short_bio, long_bio, bio_interview, biography_generation_log")
        .eq("artist_id", profile.id)
        .maybeSingle()

      if (!active) return

      if (error) {
        console.error("Error loading artist branding:", error)
        setColorsError(`Could not load saved colors: ${error.message}`)
        return
      }

      const savedPalette = findBrandPaletteByDetails(
        branding?.color_scheme_name,
        branding?.color_scheme_mood,
        branding?.color_scheme_colors
      )

      if (savedPalette) {
        setSelectedPalette(savedPalette)
        setColorsCompleted(true)
        localStorage.setItem(`artist-branding-palette:${profile.user_id}`, savedPalette.id)
        localStorage.setItem(`artist-branding-colors-complete:${profile.user_id}`, "true")
      }

      const nextSelectedLogoId = typeof branding?.selected_logo_id === "string" ? branding.selected_logo_id : null
      const nextSelectedBannerId = typeof branding?.selected_banner_id === "string" ? branding.selected_banner_id : null
      setSelectedLogoId(nextSelectedLogoId)
      setSelectedBannerId(nextSelectedBannerId)
      const nextShortBio = typeof branding?.short_bio === "string" ? branding.short_bio : ""
      const nextLongBio = typeof branding?.long_bio === "string" ? branding.long_bio : ""
      const nextBioInterview = branding?.bio_interview && typeof branding.bio_interview === "object"
        ? (branding.bio_interview as BioInterviewData)
        : null
      const nextGenerationLog = normalizeGenerationLog(branding?.biography_generation_log)

      setBrandingShortBio(nextShortBio)
      setBrandingLongBio(nextLongBio)
      setBioInterview(nextBioInterview)
      setBiographyGenerationLog(nextGenerationLog)
      setBiographyCompleted(
        hasMeaningfulText(nextShortBio) ||
        hasMeaningfulText(nextLongBio) ||
        hasMeaningfulInterviewData(nextBioInterview)
      )

      const [
        { data: selectedLogo, error: logoError },
        { data: selectedBanner, error: bannerError },
      ] = await Promise.all([
        nextSelectedLogoId
          ? supabase
              .from("artist_logos")
              .select("image_url")
              .eq("id", nextSelectedLogoId)
              .eq("artist_id", profile.id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        nextSelectedBannerId
          ? supabase
              .from("artist_banners")
              .select("public_url")
              .eq("id", nextSelectedBannerId)
              .eq("artist_id", profile.id)
              .eq("user_id", profile.user_id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ])

      if (!active) return

      if (logoError) {
        console.error("Error loading selected artist logo:", logoError)
      }

      if (bannerError) {
        console.error("Error loading selected artist banner:", bannerError)
      }

      setSelectedLogoUrl(typeof selectedLogo?.image_url === "string" ? selectedLogo.image_url : null)
      setProfileImageMode(selectedLogo?.image_url ? "logo" : "avatar")
      setSelectedBannerUrl(typeof selectedBanner?.public_url === "string" ? selectedBanner.public_url : null)
    }

    loadBranding()

    return () => {
      active = false
    }
  }, [profile])

  useEffect(() => {
    if (!profile) return
    let active = true

    const loadReleases = async () => {
      setReleasesLoading(true)
      setReleasesError("")

      const { data, error } = await supabase
        .from("releases")
        .select(RELEASE_SELECT_COLUMNS)
        .eq("user_id", profile.user_id)
        .order("created_at", { ascending: false })

      if (!active) return

      setReleasesLoading(false)

      if (error) {
        console.warn("Could not load releases:", error.message)
        setReleasesError(`Could not load releases: ${error.message}`)
        return
      }

      setReleases((data ?? []) as unknown as ReleaseProject[])
    }

    loadReleases()

    return () => {
      active = false
    }
  }, [profile])

  useEffect(() => {
    if (!profile) return
    let active = true

    const loadAssessment = async () => {
      const { data: remoteRow, error } = await supabase
        .from("artist_assessments")
        .select("assessment_data")
        .eq("user_id", profile.user_id)
        .maybeSingle()

      if (!active) return

      if (error) {
        console.error("Error loading artist assessment for biography:", error)
        return
      }

      setAssessmentData(
        remoteRow?.assessment_data && typeof remoteRow.assessment_data === "object"
          ? (remoteRow.assessment_data as Partial<MusicianAssessmentData>)
          : null
      )
    }

    loadAssessment()

    return () => {
      active = false
    }
  }, [profile])

  const handleAssessmentCompletionChange = useCallback((completed: boolean) => {
    setAssessmentCompleted(completed)
  }, [])

  const handleReleaseCreated = useCallback((release: ReleaseProject) => {
    setReleases((currentReleases) => [release, ...currentReleases.filter((item) => item.id !== release.id)])
  }, [])

  const handleReleaseDeleted = useCallback((releaseId: string) => {
    setReleases((currentReleases) => currentReleases.filter((release) => release.id !== releaseId))
  }, [])

  if (loading) {
    return (
      <DashboardShell>
        <p>Loading dashboard...</p>
      </DashboardShell>
    )
  }

  if (authChecked && !profile) {
    return (
      <DashboardShell>
        <h1 style={{ marginBottom: 12 }}>Please log in</h1>
        <p>Sign in to view your dashboard.</p>
      </DashboardShell>
    )
  }

  if (!profile) return null

  const genres = normalizeGenres(profile.genres)
  const releaseProjectsUnlocked =
    assessmentCompleted &&
    colorsCompleted &&
    Boolean(selectedLogoId) &&
    biographyCompleted
  const themeStyle = {
    "--brand-primary": selectedPalette?.colors[0] ?? "#00F5FF",
    "--brand-secondary": selectedPalette?.colors[1] ?? "#6C63FF",
    "--brand-accent": selectedPalette?.colors[2] ?? "#FFD84D",
    "--brand-primary-foreground": getContrastTextColor(selectedPalette?.colors[0] ?? "#00F5FF"),
    "--brand-secondary-foreground": getContrastTextColor(selectedPalette?.colors[1] ?? "#6C63FF"),
    "--brand-accent-foreground": getContrastTextColor(selectedPalette?.colors[2] ?? "#FFD84D"),
  } as CSSProperties & Record<string, string>

  const savePaletteSelection = async (palette: BrandPalette) => {
    if (!profile.id) {
      const message = "Could not save colors: missing artist id."
      setColorsError(message)
      console.error(message)
      return false
    }

    setSavingColors(true)
    setColorsError("")

    const { error } = await supabase.from("artist_branding").upsert(
      {
        artist_id: profile.id,
        color_scheme_name: palette.name,
        color_scheme_mood: palette.mood,
        color_scheme_colors: palette.colors,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: "artist_id",
      }
    )

    setSavingColors(false)

    if (error) {
      setColorsError(`Could not save colors: ${error.message}`)
      console.error("Error saving artist branding:", error)
      return false
    }

    localStorage.setItem(`artist-branding-palette:${profile.user_id}`, palette.id)
    localStorage.setItem(`artist-branding-colors-complete:${profile.user_id}`, "true")
    setColorsCompleted(true)
    return true
  }

  const previewPalette = async (palette: BrandPalette) => {
    setSelectedPalette(palette)
    await savePaletteSelection(palette)
  }

  const saveColors = async () => {
    if (!selectedPalette) return
    const saved = await savePaletteSelection(selectedPalette)
    if (saved) setMainView("dashboard")
  }

  const returnToBranding = () => {
    setBrandingExpanded(true)
    setMainView("dashboard")
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push("/login")
  }

  return (
    <div style={themeStyle}>
      <DashboardShell>
      <div className="-mx-4 sm:-mx-6 lg:-mx-8">
        <DashboardHeader bannerUrl={selectedBannerUrl} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:mt-0 lg:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="-mt-24 space-y-4 rounded-2xl bg-gradient-to-b from-transparent via-slate-900/35 to-slate-900/70 p-3 pt-10 lg:-mt-28">
          <ArtistProfileCard
            profile={profile}
            genres={genres}
            selectedLogoUrl={selectedLogoUrl}
            imageMode={profileImageMode}
            onSwapImage={() => setProfileImageMode((prev) => prev === "logo" ? "avatar" : "logo")}
            actions={
              <div className="flex items-center gap-2">
                <Link
                  href="/profile/edit"
                  aria-label="Edit Profile"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--brand-accent)]/25 bg-white/5 text-slate-100 transition hover:bg-white/10"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Log Out"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--brand-accent)]/25 bg-white/5 text-slate-100 transition hover:bg-white/10"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <path d="m16 17 5-5-5-5" />
                    <path d="M21 12H9" />
                  </svg>
                </button>
              </div>
            }
          />
        </aside>

        <section className="mt-8 pt-4">
          <div className="space-y-5">
            {mainView === "dashboard" && (
              <MusicianAssessmentFlow
                userId={profile.user_id}
                artistName={profile.artist_name}
                onCompletionChange={handleAssessmentCompletionChange}
              />
            )}

            {assessmentCompleted && mainView === "dashboard" && (
              <BrandingChecklist
                colorsCompleted={colorsCompleted}
                logoCompleted={Boolean(selectedLogoId)}
                biographyCompleted={biographyCompleted}
                bannerCompleted={Boolean(selectedBannerUrl)}
                onOpenColors={() => setMainView("colors")}
                onOpenLogo={() => setMainView("logo")}
                onOpenBiography={() => setMainView("biography")}
                onOpenBanner={() => setMainView("banner")}
                expanded={brandingExpanded}
                onExpandedChange={setBrandingExpanded}
              />
            )}

            {mainView === "dashboard" && (
              <ReleaseProjects
                userId={profile.user_id}
                artistId={profile.id ?? null}
                userRole={profile.user_role ?? null}
                locked={!releaseProjectsUnlocked}
                releases={releases}
                loading={releasesLoading}
                errorMessage={releasesError}
                onCreated={handleReleaseCreated}
                onDeleted={handleReleaseDeleted}
              />
            )}

            {assessmentCompleted && mainView === "colors" && (
              <ColorSchemePicker
                genres={genres}
                selectedPaletteId={selectedPalette?.id ?? null}
                onPreviewPalette={previewPalette}
                onSave={saveColors}
                onBack={returnToBranding}
                saving={savingColors}
                errorMessage={colorsError}
              />
            )}

            {assessmentCompleted && mainView === "logo" && (
              <LogoPanel
                artistId={profile.id}
                selectedLogoId={selectedLogoId}
                onBack={returnToBranding}
                onSaved={(logo) => {
                  setSelectedLogoId(logo.id)
                  setSelectedLogoUrl(logo.image_url)
                  setProfileImageMode("logo")
                  setMainView("dashboard")
                }}
                onSelectedLogoDeleted={() => {
                  setSelectedLogoId(null)
                  setSelectedLogoUrl(null)
                  setProfileImageMode(profile.avatar_url ? "avatar" : "logo")
                }}
              />
            )}

            {assessmentCompleted && mainView === "biography" && profile.id && (
              <BiographyPanel
                artistId={profile.id}
                profile={profile}
                genres={genres}
                assessmentData={assessmentData}
                savedShortBio={brandingShortBio}
                savedLongBio={brandingLongBio}
                savedInterview={bioInterview}
                savedGenerationLog={biographyGenerationLog}
                onBack={returnToBranding}
                onSaved={({ shortBio, longBio, interview, generationLog }) => {
                  const nextShortBio = shortBio ?? brandingShortBio
                  const nextLongBio = longBio ?? brandingLongBio
                  const nextInterview = interview ?? bioInterview

                  if (shortBio !== undefined) setBrandingShortBio(shortBio)
                  if (longBio !== undefined) setBrandingLongBio(longBio)
                  if (interview !== undefined) setBioInterview(interview)
                  if (generationLog !== undefined) setBiographyGenerationLog(generationLog)

                  setBiographyCompleted(
                    hasMeaningfulText(nextShortBio) ||
                    hasMeaningfulText(nextLongBio) ||
                    hasMeaningfulInterviewData(nextInterview)
                  )
                }}
                onShortBioAccepted={(shortBio) => {
                  setProfile((currentProfile) => currentProfile ? { ...currentProfile, short_bio: shortBio } : currentProfile)
                }}
              />
            )}

            {assessmentCompleted && mainView === "banner" && profile.id && (
              <ArtistBannerPanel
                artistId={profile.id}
                userId={profile.user_id}
                selectedBannerId={selectedBannerId}
                onBack={returnToBranding}
                onSaved={(banner) => {
                  setSelectedBannerId(banner.id)
                  setSelectedBannerUrl(banner.public_url)
                  setMainView("dashboard")
                }}
              />
            )}
          </div>
        </section>
      </div>
      </DashboardShell>
    </div>
  )
}
