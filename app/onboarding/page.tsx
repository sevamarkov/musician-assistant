"use client"

import { FormEvent, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import type { User } from "@supabase/supabase-js"
import { BadgeCheck, Camera, MapPin, Music2, Sparkles, UserRound } from "lucide-react"
import { ARTIST_TYPES, GENRE_GROUPS, buildAvatarPath } from "@/lib/artists"
import { supabase } from "@/lib/supabase"
import { validateImageUpload } from "@/lib/uploads"
import { ArtistType } from "@/types/artist"

export default function OnboardingPage() {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [loadingAuth, setLoadingAuth] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [savingArtist, setSavingArtist] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [successMessage, setSuccessMessage] = useState("")

  const [artistType, setArtistType] = useState<ArtistType>("singer/songwriter")
  const [artistName, setArtistName] = useState("")
  const [genres, setGenres] = useState<string[]>([])
  const [hometownCity, setHometownCity] = useState("")
  const [hometownCountry, setHometownCountry] = useState("")
  const [currentlyBasedCity, setCurrentlyBasedCity] = useState("")
  const [currentlyBasedCountry, setCurrentlyBasedCountry] = useState("")
  const [shortBio, setShortBio] = useState("")
  const [avatarFile, setAvatarFile] = useState<File | null>(null)

  useEffect(() => {
    let active = true

    const checkUser = async () => {
      const { data, error } = await supabase.auth.getUser()

      if (!active) return

      if (error || !data.user) {
        router.replace("/login")
        return
      }

      setUser(data.user)
      setLoadingAuth(false)
    }

    checkUser()

    return () => {
      active = false
    }
  }, [router])

  const toggleGenre = (genre: string) => {
    setGenres((prev) =>
      prev.includes(genre)
        ? prev.filter((item) => item !== genre)
        : [...prev, genre]
    )
  }

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage("")
    setSuccessMessage("")

    if (!user) {
      setErrorMessage("You must be signed in.")
      return
    }

    const trimmedArtistName = artistName.trim()
    const trimmedHometownCity = hometownCity.trim()
    const trimmedHometownCountry = hometownCountry.trim()
    const trimmedCurrentlyBasedCity = currentlyBasedCity.trim()
    const trimmedCurrentlyBasedCountry = currentlyBasedCountry.trim()
    const trimmedShortBio = shortBio.trim()

    if (!trimmedArtistName) {
      setErrorMessage("Artist name is required.")
      return
    }

    if (genres.length === 0) {
      setErrorMessage("Please select at least one genre.")
      return
    }

    setSubmitting(true)

    let avatarUrl: string | null = null

    if (avatarFile) {
      const avatarValidationMessage = validateImageUpload(avatarFile)
      if (avatarValidationMessage) {
        setErrorMessage(avatarValidationMessage)
        setSubmitting(false)
        return
      }

      setUploadingAvatar(true)
      const avatarPath = buildAvatarPath(user.id, avatarFile)

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(avatarPath, avatarFile, {
          upsert: true,
          contentType: avatarFile.type || undefined,
        })

      if (uploadError) {
        setErrorMessage(`Avatar upload failed: ${uploadError.message}`)
        setUploadingAvatar(false)
        setSubmitting(false)
        return
      }

      const { data: publicUrlData } = supabase.storage
        .from("avatars")
        .getPublicUrl(avatarPath)

      avatarUrl = publicUrlData.publicUrl
      setUploadingAvatar(false)
    }

    // Safe payload: only expected fields are sent.
    // `user_id` is the ownership key and conflict target.
    // `avatar_url` is added only when a new file was uploaded, so existing
    // avatars are not overwritten with null on repeated onboarding submits.
    const payload = {
      user_id: user.id,
      artist_type: artistType,
      artist_name: trimmedArtistName,
      genres,
      country: trimmedHometownCountry || null,
      hometown_city: trimmedHometownCity || null,
      hometown_country: trimmedHometownCountry || null,
      currently_based_city: trimmedCurrentlyBasedCity || null,
      currently_based_country: trimmedCurrentlyBasedCountry || null,
      short_bio: trimmedShortBio || null,
    }

    const upsertPayload = avatarUrl ? { ...payload, avatar_url: avatarUrl } : payload

    setSavingArtist(true)
    const { error } = await supabase.from("artists").upsert(upsertPayload, {
      onConflict: "user_id",
    })
    setSavingArtist(false)

    if (error) {
      setErrorMessage(`Could not save your profile: ${error.message}`)
      setSubmitting(false)
      return
    }

    setSuccessMessage("Onboarding complete. Redirecting to your dashboard...")
    router.push("/dashboard")
  }

  if (loadingAuth) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#070A12] px-5 text-slate-100">
        <p className="rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-4 text-sm text-slate-300">Checking authentication...</p>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#070A12] text-slate-100">
      <section className="relative px-5 py-8 sm:px-8 lg:px-10">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_16%_8%,rgba(0,245,255,0.22),transparent_28%),radial-gradient(circle_at_84%_18%,rgba(255,216,77,0.14),transparent_28%),linear-gradient(135deg,#07111F_0%,#0A0D17_54%,#140A18_100%)]" />
        <div className="relative z-10 mx-auto grid max-w-6xl gap-8 lg:grid-cols-[0.86fr_1.14fr] lg:items-start">
          <aside className="lg:sticky lg:top-8">
            <div className="inline-flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-200/25 bg-cyan-300/12 text-cyan-200 shadow-[0_0_28px_rgba(0,245,255,0.18)]">
                <Music2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-xl font-semibold tracking-tight text-white">ReleaseBud</span>
            </div>
            <p className="mt-10 inline-flex rounded-full border border-cyan-200/25 bg-cyan-300/10 px-4 py-2 text-sm font-semibold text-cyan-100">Artist setup</p>
            <h1 className="mt-6 text-4xl font-semibold leading-tight tracking-tight text-white sm:text-5xl">Tell ReleaseBud who you are as an artist.</h1>
            <p className="mt-5 text-lg leading-8 text-slate-300">This profile becomes the context for release planning, song descriptions, visual direction, playlist pitching, and campaign ideas.</p>
          </aside>

          <form onSubmit={onSubmit} className="rounded-[2rem] border border-white/12 bg-slate-950/72 p-4 shadow-[0_40px_110px_rgba(0,0,0,0.55)] backdrop-blur-xl">
            <div className="space-y-5 rounded-[1.5rem] border border-white/10 bg-[#0B1020] p-5 sm:p-7">
              <ProfileSection icon={<UserRound className="h-6 w-6" aria-hidden="true" />} title="Artist basics" description="Start with the name and type you release music under.">
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Artist Type">
                    <select value={artistType} onChange={(e) => setArtistType(e.target.value as ArtistType)} className={fieldClass}>
                      {ARTIST_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                    </select>
                  </FormField>
                  <FormField label="Artist Name">
                    <input value={artistName} onChange={(e) => setArtistName(e.target.value)} placeholder="Enter your artist name" className={fieldClass} required />
                  </FormField>
                </div>
              </ProfileSection>

              <ProfileSection icon={<Sparkles className="h-6 w-6" aria-hidden="true" />} title="Genres" description="Pick the styles that best describe your sound.">
                <div className="grid gap-4">
                  {GENRE_GROUPS.map((group) => (
                    <div key={group.label} className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
                      <p className="font-semibold text-white">{group.label}</p>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {group.options.map((genre) => (
                          <label key={genre} className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/45 px-3 py-2 text-sm text-slate-300">
                            <input type="checkbox" checked={genres.includes(genre)} onChange={() => toggleGenre(genre)} className="accent-cyan-200" />
                            {genre}
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </ProfileSection>

              <ProfileSection icon={<MapPin className="h-6 w-6" aria-hidden="true" />} title="Location" description="These details help with Spotify editorial pitching and local release context.">
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Hometown city"><input value={hometownCity} onChange={(e) => setHometownCity(e.target.value)} placeholder="City" className={fieldClass} /></FormField>
                  <FormField label="Hometown country"><input value={hometownCountry} onChange={(e) => setHometownCountry(e.target.value)} placeholder="Country" className={fieldClass} /></FormField>
                  <FormField label="Currently based city"><input value={currentlyBasedCity} onChange={(e) => setCurrentlyBasedCity(e.target.value)} placeholder="City" className={fieldClass} /></FormField>
                  <FormField label="Currently based country"><input value={currentlyBasedCountry} onChange={(e) => setCurrentlyBasedCountry(e.target.value)} placeholder="Country" className={fieldClass} /></FormField>
                </div>
              </ProfileSection>

              <ProfileSection icon={<BadgeCheck className="h-6 w-6" aria-hidden="true" />} title="Bio" description="A short intro gives ReleaseBud a better feel for your story.">
                <textarea value={shortBio} onChange={(e) => setShortBio(e.target.value)} placeholder="A short intro about your music" rows={4} className={`${fieldClass} resize-y`} />
              </ProfileSection>

              <ProfileSection icon={<Camera className="h-6 w-6" aria-hidden="true" />} title="Artist image" description="Optional. This can be used across your profile and creative tools.">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null
                    const validationMessage = file ? validateImageUpload(file) : null
                    setErrorMessage(validationMessage ?? "")
                    setAvatarFile(validationMessage ? null : file)
                    if (validationMessage) event.target.value = ""
                  }}
                  className="block w-full cursor-pointer rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm text-slate-300 file:mr-4 file:rounded-lg file:border-0 file:bg-cyan-200 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-slate-950"
                />
              </ProfileSection>

              {(uploadingAvatar || savingArtist || submitting) && (
                <p className="rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm text-slate-300">
                  {uploadingAvatar && "Uploading avatar..."}
                  {!uploadingAvatar && savingArtist && "Saving artist profile..."}
                  {!uploadingAvatar && !savingArtist && submitting && "Submitting onboarding..."}
                </p>
              )}
              {errorMessage && <p className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">{errorMessage}</p>}
              {successMessage && <p className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{successMessage}</p>}

              <button type="submit" disabled={submitting} className="w-full rounded-xl bg-cyan-200 px-5 py-3 text-sm font-bold text-slate-950 shadow-[0_18px_45px_rgba(0,245,255,0.18)] transition hover:scale-[1.01] hover:bg-white disabled:cursor-not-allowed disabled:opacity-60">
                {submitting ? "Saving..." : "Save and Continue"}
              </button>
            </div>
          </form>
        </div>
      </section>
    </main>
  )
}

const fieldClass = "w-full rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-200/65"

function ProfileSection({ icon, title, description, children }: { icon: React.ReactNode; title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-white/10 bg-slate-950/55 p-5">
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-200/25 bg-cyan-200/10 text-cyan-100">{icon}</span>
        <div>
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <p className="mt-1 text-sm leading-6 text-slate-400">{description}</p>
        </div>
      </div>
      {children}
    </section>
  )
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-semibold text-slate-300">{label}</span>
      {children}
    </label>
  )
}
