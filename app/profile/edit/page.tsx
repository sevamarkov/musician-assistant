"use client"

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { BadgeCheck, Camera, MapPin, Music2, Sparkles, UserRound } from "lucide-react"
import ArtistAvatar from "@/components/artist/ArtistAvatar"
import { ARTIST_TYPES, GENRE_GROUPS, buildAvatarPath, normalizeGenres } from "@/lib/artists"
import { supabase } from "@/lib/supabase"
import { validateImageUpload } from "@/lib/uploads"
import { ArtistProfile, ArtistType } from "@/types/artist"

export default function EditProfilePage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState<ArtistProfile | null>(null)
  const [message, setMessage] = useState("")
  const [saving, setSaving] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [artistType, setArtistType] = useState<ArtistType>("singer/songwriter")
  const [artistName, setArtistName] = useState("")
  const [genres, setGenres] = useState<string[]>([])
  const [hometownCity, setHometownCity] = useState("")
  const [hometownCountry, setHometownCountry] = useState("")
  const [currentlyBasedCity, setCurrentlyBasedCity] = useState("")
  const [currentlyBasedCountry, setCurrentlyBasedCountry] = useState("")
  const [shortBio, setShortBio] = useState("")

  useEffect(() => {
    let active = true

    const loadProfile = async () => {
      const { data: userData, error: userError } = await supabase.auth.getUser()
      if (!active) return

      if (userError || !userData.user) {
        router.replace("/login")
        return
      }

      const { data: artist, error: artistError } = await supabase
        .from("artists")
        .select("user_id, artist_type, artist_name, genres, country, hometown_city, hometown_country, currently_based_city, currently_based_country, short_bio, avatar_url")
        .eq("user_id", userData.user.id)
        .maybeSingle()

      if (!active) return

      if (artistError) {
        setMessage(artistError.message)
        setLoading(false)
        return
      }

      if (!artist) {
        router.replace("/onboarding")
        return
      }

      const typedArtist = artist as ArtistProfile
      setProfile(typedArtist)
      setArtistType((typedArtist.artist_type as ArtistType) || "singer/songwriter")
      setArtistName(typedArtist.artist_name || "")
      setGenres(normalizeGenres(typedArtist.genres))
      setHometownCity(typedArtist.hometown_city || "")
      setHometownCountry(typedArtist.hometown_country || typedArtist.country || "")
      setCurrentlyBasedCity(typedArtist.currently_based_city || "")
      setCurrentlyBasedCountry(typedArtist.currently_based_country || "")
      setShortBio(typedArtist.short_bio || "")
      setLoading(false)
    }

    loadProfile()

    return () => {
      active = false
    }
  }, [router])

  const handleAvatarClick = () => {
    fileInputRef.current?.click()
  }

  const toggleGenre = (genre: string) => {
    setGenres((prev) =>
      prev.includes(genre)
        ? prev.filter((item) => item !== genre)
        : [...prev, genre]
    )
  }

  const handleAvatarUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file || !profile) return

    const validationMessage = validateImageUpload(file)
    if (validationMessage) {
      setMessage(validationMessage)
      event.target.value = ""
      return
    }

    setUploadingAvatar(true)
    setMessage("")

    const avatarPath = buildAvatarPath(profile.user_id, file)

    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(avatarPath, file, {
        upsert: true,
        contentType: file.type || undefined,
      })

    if (uploadError) {
      setMessage(uploadError.message)
      setUploadingAvatar(false)
      event.target.value = ""
      return
    }

    const { data: publicUrlData } = supabase.storage
      .from("avatars")
      .getPublicUrl(avatarPath)

    const avatarUrl = publicUrlData.publicUrl

    const { error: updateError } = await supabase
      .from("artists")
      .update({ avatar_url: avatarUrl })
      .eq("user_id", profile.user_id)

    if (updateError) {
      setMessage(updateError.message)
      setUploadingAvatar(false)
      event.target.value = ""
      return
    }

    setProfile((prev) => (prev ? { ...prev, avatar_url: avatarUrl } : prev))
    setMessage("Avatar updated.")
    setUploadingAvatar(false)
    event.target.value = ""
  }

  const handleSaveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!profile) return

    setMessage("")

    const trimmedArtistName = artistName.trim()

    if (!trimmedArtistName) {
      setMessage("Artist name is required.")
      return
    }

    if (genres.length === 0) {
      setMessage("Add at least one genre.")
      return
    }

    setSaving(true)

    const trimmedHometownCountry = hometownCountry.trim()

    const payload = {
      artist_type: artistType,
      artist_name: trimmedArtistName,
      genres,
      country: trimmedHometownCountry || null,
      hometown_city: hometownCity.trim() || null,
      hometown_country: trimmedHometownCountry || null,
      currently_based_city: currentlyBasedCity.trim() || null,
      currently_based_country: currentlyBasedCountry.trim() || null,
      short_bio: shortBio.trim() || null,
    }

    const { error } = await supabase
      .from("artists")
      .update(payload)
      .eq("user_id", profile.user_id)

    if (error) {
      setMessage(error.message)
      setSaving(false)
      return
    }

    setProfile((prev) => (prev ? { ...prev, ...payload } : prev))
    setMessage("Profile updated.")
    setSaving(false)
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#070A12] px-5 text-slate-100">
        <p className="rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-4 text-sm text-slate-300">Loading profile editor...</p>
      </main>
    )
  }

  if (!profile) return null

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
            <p className="mt-10 inline-flex rounded-full border border-cyan-200/25 bg-cyan-300/10 px-4 py-2 text-sm font-semibold text-cyan-100">Artist profile</p>
            <h1 className="mt-6 text-4xl font-semibold leading-tight tracking-tight text-white sm:text-5xl">Keep your artist context current.</h1>
            <p className="mt-5 text-lg leading-8 text-slate-300">This is the same information ReleaseBud uses during onboarding, release planning, song copy, visuals, and playlist pitching.</p>
          </aside>

          <form onSubmit={handleSaveProfile} className="rounded-[2rem] border border-white/12 bg-slate-950/72 p-4 shadow-[0_40px_110px_rgba(0,0,0,0.55)] backdrop-blur-xl">
            <div className="space-y-5 rounded-[1.5rem] border border-white/10 bg-[#0B1020] p-5 sm:p-7">
              <ProfileSection icon={<Camera className="h-6 w-6" aria-hidden="true" />} title="Artist image" description={uploadingAvatar ? "Uploading avatar..." : "Click the avatar to upload or replace your artist image."}>
                <div className="flex items-center gap-4">
                  <ArtistAvatar artistName={profile.artist_name} avatarUrl={profile.avatar_url} clickable onClick={handleAvatarClick} disabled={uploadingAvatar} />
                  <p className="text-sm leading-6 text-slate-400">This image appears across your artist profile and can support future creative tools.</p>
                </div>
                <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
              </ProfileSection>

              <ProfileSection icon={<UserRound className="h-6 w-6" aria-hidden="true" />} title="Artist basics" description="Update the name and type you release music under.">
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Artist Type">
                    <select value={artistType} onChange={(e) => setArtistType(e.target.value as ArtistType)} className={fieldClass}>
                      {ARTIST_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                    </select>
                  </FormField>
                  <FormField label="Artist Name">
                    <input value={artistName} onChange={(e) => setArtistName(e.target.value)} className={fieldClass} required />
                  </FormField>
                </div>
              </ProfileSection>

              <ProfileSection icon={<Sparkles className="h-6 w-6" aria-hidden="true" />} title="Genres" description="Keep your sound profile accurate for release recommendations.">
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
                <textarea value={shortBio} onChange={(e) => setShortBio(e.target.value)} rows={4} className={`${fieldClass} resize-y`} />
              </ProfileSection>

              {message && <p className="rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm text-slate-300">{message}</p>}

              <div className="flex flex-col gap-3 sm:flex-row">
                <button type="submit" disabled={saving} className="flex-1 rounded-xl bg-cyan-200 px-5 py-3 text-sm font-bold text-slate-950 shadow-[0_18px_45px_rgba(0,245,255,0.18)] transition hover:scale-[1.01] hover:bg-white disabled:cursor-not-allowed disabled:opacity-60">
                  {saving ? "Saving..." : "Save Profile"}
                </button>
                <Link href="/dashboard" className="inline-flex flex-1 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-5 py-3 text-sm font-bold text-white transition hover:border-cyan-200/45 hover:bg-white/[0.08]">
                  Back to Dashboard
                </Link>
              </div>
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
