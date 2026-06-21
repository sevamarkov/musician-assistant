"use client"

import { ReactNode, useMemo, useState } from "react"
import { ArtistProfile } from "@/types/artist"

type ArtistProfileCardProps = {
  profile: ArtistProfile
  genres: string[]
  actions?: ReactNode
  selectedLogoUrl?: string | null
  imageMode?: "logo" | "avatar"
  onSwapImage?: () => void
}

export default function ArtistProfileCard({ profile, genres, actions, selectedLogoUrl, imageMode = "logo", onSwapImage }: ArtistProfileCardProps) {
  const [bioExpanded, setBioExpanded] = useState(false)
  const countryFlag = useMemo(() => getCountryFlag(profile.country), [profile.country])
  const bio = profile.short_bio || "No bio added yet."
  const collapsedBio = getCollapsedBio(bio)
  const canExpandBio = collapsedBio !== bio

  return (
    <section className="rounded-2xl border border-[var(--brand-accent,#FFD84D)]/25 bg-slate-950/70 p-5 shadow-[0_20px_55px_rgba(0,0,0,0.45)] backdrop-blur transition-colors duration-500">
      <div className="mb-4 flex justify-center">
        <Avatar
          profile={profile}
          selectedLogoUrl={selectedLogoUrl}
          imageMode={imageMode}
          onSwapImage={onSwapImage}
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-white md:text-2xl">
          <span>{profile.artist_name}</span>
          {countryFlag && <span className="text-lg md:text-xl" title={profile.country ?? undefined}>{countryFlag}</span>}
        </h1>
        {actions}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <span className="rounded-full border border-[var(--brand-accent,#FFD84D)]/40 bg-[color:var(--brand-accent,#FFD84D)]/10 px-3 py-1 text-xs font-medium uppercase tracking-wide text-[var(--brand-accent,#FFD84D)]">
          {profile.artist_type}
        </span>
        {genres.slice(0, 4).map((genre) => (
          <span
            key={genre}
            className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-slate-200"
          >
            {genre}
          </span>
        ))}
      </div>

      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300">
        {bioExpanded ? bio : collapsedBio}
      </p>
      {canExpandBio && (
        <button
          type="button"
          onClick={() => setBioExpanded((expanded) => !expanded)}
          className="mt-2 text-sm font-medium text-[var(--brand-accent,#FFD84D)] hover:text-white"
        >
          {bioExpanded ? "Show Less" : "Read More"}
        </button>
      )}
    </section>
  )
}

function getCollapsedBio(value: string): string {
  const sentences = value.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)?.map((sentence) => sentence.trim()).filter(Boolean) ?? []

  if (sentences.length > 3) return `${sentences.slice(0, 3).join(" ")}`
  if (value.length <= 260) return value

  const trimmed = value.slice(0, 260).trim()
  return `${trimmed.replace(/\s+\S*$/, "")}...`
}

function getCountryFlag(country: string | null): string | null {
  if (!country) return null

  const normalized = country.trim().toLowerCase()
  const countryCodes: Record<string, string> = {
    "united states": "US",
    "usa": "US",
    "us": "US",
    "united kingdom": "GB",
    "uk": "GB",
    "great britain": "GB",
    "england": "GB",
    "hungary": "HU",
    "germany": "DE",
    "france": "FR",
    "italy": "IT",
    "spain": "ES",
    "canada": "CA",
    "australia": "AU",
    "netherlands": "NL",
    "belgium": "BE",
    "sweden": "SE",
    "norway": "NO",
    "denmark": "DK",
    "finland": "FI",
    "ireland": "IE",
    "poland": "PL",
    "portugal": "PT",
    "brazil": "BR",
    "mexico": "MX",
    "japan": "JP",
    "south korea": "KR",
  }
  const code = countryCodes[normalized]

  if (!code) return null

  return code
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)))
}

function Avatar({
  profile,
  selectedLogoUrl,
  imageMode,
  onSwapImage,
}: {
  profile: ArtistProfile
  selectedLogoUrl?: string | null
  imageMode: "logo" | "avatar"
  onSwapImage?: () => void
}) {
  const hasAvatar = Boolean(profile.avatar_url)
  const showSelectedLogo = Boolean(selectedLogoUrl)
  const mainImageUrl = showSelectedLogo && imageMode === "logo" ? selectedLogoUrl : profile.avatar_url
  const smallImageUrl = showSelectedLogo && hasAvatar ? (imageMode === "logo" ? profile.avatar_url : selectedLogoUrl) : null
  const mainAlt = showSelectedLogo && imageMode === "logo" ? `${profile.artist_name} logo` : `${profile.artist_name} avatar`
  const smallAlt = imageMode === "logo" ? `${profile.artist_name} avatar` : `${profile.artist_name} logo`

  return (
    <div className="relative h-40 w-40 md:h-52 md:w-52">
      <div className="h-full w-full overflow-hidden rounded-full border border-white/15 bg-slate-900 shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
        {mainImageUrl ? (
          <img
            src={mainImageUrl}
            alt={mainAlt}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-5xl text-slate-500">&#128100;</div>
        )}
      </div>

      {smallImageUrl && (
        <button
          type="button"
          onClick={onSwapImage}
          className="absolute bottom-0 right-0 h-14 w-14 overflow-hidden rounded-full border-2 border-slate-950 bg-slate-900 shadow-[0_12px_30px_rgba(0,0,0,0.45)] transition hover:scale-105 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)] md:h-16 md:w-16"
          aria-label="Swap profile image"
          title="Swap profile image"
        >
        <img
          src={smallImageUrl}
          alt={smallAlt}
          className="h-full w-full object-cover"
        />
        </button>
      )}
    </div>
  )
}
