"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { supabase } from "@/lib/supabase"
import { MusicianAssessmentData } from "@/types/assessment"

const INTRO_STEP = 0
const FINAL_REVIEW_STEP = 11
const TOTAL_STEPS = 11

const INSTRUMENT_OPTIONS = [
  ["Vocals", "🎤"], ["Guitar", "🎸"], ["Bass", "🪕"], ["Piano", "🎹"], ["Synthesizer", "🎛️"],
  ["Drums", "🥁"], ["Violin", "🎻"], ["Cello", "🎻"], ["Saxophone", "🎷"], ["Trumpet", "🎺"],
  ["Flute", "🪈"], ["Ukulele", "🎸"], ["DJ / Turntables", "🎚️"], ["Music Production", "💻"],
  ["Beatmaking", "🧠"], ["Sampling", "🎞️"], ["Accordion", "🪗"], ["Harmonica", "🎼"],
  ["Banjo", "🪕"], ["Oud", "🎶"], ["Other", "✨"], ["None", "🚫"],
] as const

const BRANDING_OPTIONS = [
  ["EPK (Electronic Press Kit)", "Artist one-sheet for media and bookers."],
  ["Professional Bio", "A polished story for press and platforms."],
  ["Professional Photos", "High-quality press or promo images."],
  ["Artist Logo", "Consistent visual mark for brand recognition."],
  ["Website", "Home base for links, updates, and releases."],
  ["Visual Brand Style", "Color, fonts, and style direction."],
  ["Press Coverage", "Features or mentions in media outlets."],
  ["Merchandise", "Branded products for fans and live shows."],
  ["None Yet", "You are starting fresh, which is totally fine."],
] as const

const MUSIC_ACTIVITY_OPTIONS = [
  "Perform live",
  "Upload to social media",
  "Distribute to Streaming platforms",
  "Sell on stock music sites",
  "Sync Licensing",
  "Other",
] as const

const THEME_GROUPS = [
  ["Emotions", ["Love", "Heartbreak", "Loneliness", "Hope", "Anxiety", "Mental Health", "Romance"]],
  ["Life & Growth", ["Friendship", "Family", "Motivation", "Self-Discovery", "Success", "Failure", "Personal Growth"]],
  ["Imagination", ["Dreams", "Nostalgia", "Fantasy", "Sci-Fi", "Childhood", "Adventure", "Gaming"]],
  ["World & Culture", ["Social Issues", "Politics", "Spirituality", "Faith", "Nature", "Freedom", "Travel"]],
  ["Lifestyle", ["Nightlife", "Partying"]],
] as const

const PLACEMENT_OPTIONS = [
  ["Movies", "🎬"], ["TV Shows", "📺"], ["Netflix-style Drama", "🎞️"], ["Anime", "🌸"], ["Video Games", "🎮"],
  ["Podcasts", "🎙️"], ["YouTube Videos", "▶️"], ["Travel Vlogs", "🧳"], ["Cafes", "☕"], ["Restaurants", "🍽️"],
  ["Nightclubs", "🪩"], ["Lounges", "🛋️"], ["Fitness Videos", "🏋️"], ["Meditation Apps", "🧘"], ["Audiobooks", "📚"],
  ["Commercials", "📢"], ["Fashion Content", "👗"], ["Luxury Brands", "💎"], ["Trailers", "🎥"], ["Documentaries", "📽️"],
  ["Twitch Streams", "🟣"], ["Corporate Videos", "🏢"], ["Wedding Videos", "💍"], ["Kids Content", "🧸"], ["Educational Content", "🎓"],
  ["Sports Highlights", "🏟️"], ["Radio", "📻"], ["Live Events", "🎫"], ["Theater", "🎭"], ["TikTok / Reels", "📱"],
  ["Computer Games", "🕹️"], ["Gym", "🏋️"], ["Other", "✨"],
] as const

const DEFAULT_DATA: MusicianAssessmentData = {
  instruments: [],
  instrumentOther: "",
  releaseCount: 0,
  audienceSize: 0,
  audienceAges: [],
  musicActivities: [],
  musicActivityOther: "",
  brandingAssets: [],
  musicThemes: [],
  customThemes: [],
  placementFits: [],
  placementCustom: [],
  appGoals: [],
  appGoalOther: "",
  proudTracksWhy: "",
  proudTracks: [{ name: "", link: "" }, { name: "", link: "" }, { name: "", link: "" }],
  completed: false,
  currentStep: INTRO_STEP,
  updatedAt: new Date().toISOString(),
}

type Props = {
  userId: string
  artistName: string
  onCompletionChange?: (completed: boolean) => void
}

const RELEASE_LABELS = ["None yet", "1-5 songs", "6-20 songs", "21+ songs"]
const AUDIENCE_LABELS = ["No followers yet", "1-100 followers", "101-1,000 followers", "1,001-10,000 followers", "10,000+ followers"]

export default function MusicianAssessmentFlow({ userId, artistName, onCompletionChange }: Props) {
  const storageKey = `musician-assessment:${userId}`
  const [data, setData] = useState<MusicianAssessmentData>(DEFAULT_DATA)
  const [hydrated, setHydrated] = useState(false)
  const [search, setSearch] = useState("")
  const [customTopicInput, setCustomTopicInput] = useState("")
  const [customPlacementInput, setCustomPlacementInput] = useState("")
  const [softError, setSoftError] = useState("")
  const [saving, setSaving] = useState(false)
  const [completedReviewOpen, setCompletedReviewOpen] = useState(false)

  useEffect(() => {
    let active = true

    const hydrate = async () => {
      let localData: MusicianAssessmentData | null = null
      const raw = localStorage.getItem(storageKey)
      if (raw) {
        try {
          localData = { ...DEFAULT_DATA, ...(JSON.parse(raw) as MusicianAssessmentData) }
        } catch {
          localData = null
        }
      }

      const { data: remoteRow } = await supabase
        .from("artist_assessments")
        .select("assessment_data, current_step, is_completed")
        .eq("user_id", userId)
        .maybeSingle()

      if (!active) return

      const remoteData = remoteRow
        ? ({
            ...DEFAULT_DATA,
            ...(remoteRow.assessment_data as Partial<MusicianAssessmentData>),
            currentStep: remoteRow.current_step ?? 1,
            completed: remoteRow.is_completed ?? false,
          } as MusicianAssessmentData)
        : null

      if (localData && remoteData) {
        const nextData = new Date(localData.updatedAt).getTime() >= new Date(remoteData.updatedAt).getTime() ? localData : remoteData
        setData(nextData)
        onCompletionChange?.(nextData.completed)
      } else if (localData) {
        setData(localData)
        onCompletionChange?.(localData.completed)
      } else if (remoteData) {
        setData(remoteData)
        onCompletionChange?.(remoteData.completed)
      } else {
        onCompletionChange?.(false)
      }

      setHydrated(true)
    }

    hydrate()
    return () => {
      active = false
    }
  }, [storageKey, userId, onCompletionChange])

  useEffect(() => {
    if (!hydrated) return
    localStorage.setItem(storageKey, JSON.stringify({ ...data, updatedAt: new Date().toISOString() }))
  }, [data, storageKey, hydrated])

  const saveAssessment = useCallback(async (payload: MusicianAssessmentData) => {
    const now = new Date().toISOString()
    const values = {
      user_id: userId,
      assessment_data: payload,
      current_step: payload.currentStep,
      is_completed: payload.completed,
      completed_at: payload.completed ? now : null,
      updated_at: now,
    }

    const { error } = await supabase.from("artist_assessments").upsert(values, {
      onConflict: "user_id",
    })

    if (error) {
      setSoftError(error.message)
      console.error("Error saving artist assessment:", error)
      return false
    }

    setSoftError("")
    return true
  }, [userId])

  useEffect(() => {
    if (!hydrated) return
    const timeoutId = setTimeout(async () => {
      await saveAssessment({ ...data, updatedAt: new Date().toISOString() })
    }, 500)

    return () => clearTimeout(timeoutId)
  }, [data, hydrated, saveAssessment])

  const progressPercent = data.completed
    ? 100
    : Math.round((Math.min(Math.max(data.currentStep, 0), TOTAL_STEPS) / TOTAL_STEPS) * 100)
  const visibleThemes = useMemo(() => {
    const all = THEME_GROUPS.flatMap(([, items]) => items)
    if (!search.trim()) return all
    return all.filter((x) => x.toLowerCase().includes(search.toLowerCase()))
  }, [search])

  const next = () => {
    if (data.currentStep === 1 && data.instruments.length === 0) {
      setSoftError("Pick at least one instrument, or select None.")
      return
    }
    setSoftError("")
    setData((prev) => ({ ...prev, currentStep: Math.min(FINAL_REVIEW_STEP, prev.currentStep + 1) }))
  }
  const back = () => setData((prev) => ({ ...prev, currentStep: Math.max(INTRO_STEP, prev.currentStep - 1) }))
  const skip = () => next()

  const toggleFromList = (field: "instruments" | "brandingAssets" | "musicActivities" | "musicThemes" | "placementFits", value: string) => {
    setData((prev) => {
      const current = prev[field]
      const has = current.includes(value)
      const nextValues = has ? current.filter((x) => x !== value) : [...current, value]
      return { ...prev, [field]: nextValues }
    })
  }

  const toggleInstrument = (value: string) => {
    setData((prev) => {
      let nextValues = prev.instruments
      if (value === "None") {
        nextValues = prev.instruments.includes("None") ? [] : ["None"]
      } else {
        const clean = prev.instruments.filter((x) => x !== "None")
        nextValues = clean.includes(value) ? clean.filter((x) => x !== value) : [...clean, value]
      }
      return { ...prev, instruments: nextValues }
    })
  }

  const toggleBranding = (value: string) => {
    setData((prev) => {
      let nextValues = prev.brandingAssets
      if (value === "None Yet") {
        nextValues = prev.brandingAssets.includes("None Yet") ? [] : ["None Yet"]
      } else {
        const clean = prev.brandingAssets.filter((x) => x !== "None Yet")
        nextValues = clean.includes(value) ? clean.filter((x) => x !== value) : [...clean, value]
      }
      return { ...prev, brandingAssets: nextValues }
    })
  }

  const complete = async () => {
    const next = { ...data, completed: true, currentStep: TOTAL_STEPS }
    setSaving(true)
    const saved = await saveAssessment({ ...next, updatedAt: new Date().toISOString() })
    setSaving(false)
    if (saved) {
      setData(next)
      onCompletionChange?.(true)
    }
  }

  if (data.completed) {
    return (
      <AssessmentCompleteItem
        data={{ ...data, currentStep: FINAL_REVIEW_STEP }}
        artistName={artistName}
        expanded={completedReviewOpen}
        saving={saving}
        softError={softError}
        search={search}
        setSearch={setSearch}
        customTopicInput={customTopicInput}
        setCustomTopicInput={setCustomTopicInput}
        customPlacementInput={customPlacementInput}
        setCustomPlacementInput={setCustomPlacementInput}
        visibleThemes={visibleThemes}
        toggleFromList={toggleFromList}
        toggleInstrument={toggleInstrument}
        toggleBranding={toggleBranding}
        setData={setData}
        onExpandedChange={setCompletedReviewOpen}
        onBack={() => {
          setData((prev) => ({ ...prev, completed: false, currentStep: FINAL_REVIEW_STEP - 1 }))
          onCompletionChange?.(false)
        }}
        onFinish={complete}
      />
    )
  }

  return (
    <section className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.35)] backdrop-blur md:p-7">
      <div className="mb-5">
        <div className="mb-2 flex items-center justify-between text-xs uppercase tracking-wider text-slate-300">
          <span>Musician Assessment</span>
          <span>{data.currentStep === INTRO_STEP ? "Intro" : `Step ${Math.min(data.currentStep, TOTAL_STEPS)} of ${TOTAL_STEPS}`}</span>
        </div>
        <div className="h-2 rounded-full bg-white/10">
          <div className="h-2 rounded-full bg-gradient-to-r from-[var(--brand-primary)] via-[var(--brand-secondary)] to-[var(--brand-accent)] transition-all duration-300" style={{ width: `${progressPercent}%` }} />
        </div>
      </div>

      <div key={data.currentStep} className="transition-opacity duration-300">
        <StepContent
          data={data}
          artistName={artistName}
          search={search}
          setSearch={setSearch}
          customTopicInput={customTopicInput}
          setCustomTopicInput={setCustomTopicInput}
          customPlacementInput={customPlacementInput}
          setCustomPlacementInput={setCustomPlacementInput}
          toggleFromList={toggleFromList}
          toggleInstrument={toggleInstrument}
          toggleBranding={toggleBranding}
          setData={setData}
          visibleThemes={visibleThemes}
        />
      </div>

      <div className="mt-6 border-t border-white/10 pt-4">
        {softError && <p className="mb-3 text-sm text-amber-300">{softError}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button onClick={back} disabled={data.currentStep === INTRO_STEP || saving} className="rounded-xl border border-white/15 px-4 py-2 text-sm disabled:opacity-40">
            Back
          </button>
          <div className="flex items-center gap-2">
            {data.currentStep > INTRO_STEP && data.currentStep !== FINAL_REVIEW_STEP && (
              <button onClick={skip} disabled={saving} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-300 hover:bg-white/10 disabled:opacity-40">
                Skip for now
              </button>
            )}
            {data.currentStep === FINAL_REVIEW_STEP ? (
              <button onClick={complete} disabled={saving} className="rounded-xl bg-[var(--brand-accent)] px-4 py-2 text-sm font-medium text-[var(--brand-accent-foreground)] transition hover:scale-[1.02] disabled:opacity-50">
                {saving ? "Saving..." : "Finish"}
              </button>
            ) : (
              <button onClick={next} disabled={saving} className="rounded-xl bg-[var(--brand-accent)] px-4 py-2 text-sm font-medium text-[var(--brand-accent-foreground)] transition hover:scale-[1.02] disabled:opacity-50">
                {data.currentStep === INTRO_STEP ? "Start" : "Next"}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

function StepContent(props: {
  data: MusicianAssessmentData
  artistName: string
  search: string
  setSearch: (v: string) => void
  customTopicInput: string
  setCustomTopicInput: (v: string) => void
  customPlacementInput: string
  setCustomPlacementInput: (v: string) => void
  visibleThemes: string[]
  toggleFromList: (field: "instruments" | "brandingAssets" | "musicActivities" | "musicThemes" | "placementFits", value: string) => void
  toggleInstrument: (value: string) => void
  toggleBranding: (value: string) => void
  setData: React.Dispatch<React.SetStateAction<MusicianAssessmentData>>
}) {
  const { data, artistName, search, setSearch, customTopicInput, setCustomTopicInput, customPlacementInput, setCustomPlacementInput, visibleThemes, toggleFromList, toggleInstrument, toggleBranding, setData } = props

  if (data.currentStep === INTRO_STEP) {
    return (
      <div className="space-y-4 py-6">
        <TypewriterQuestion text={`Welcome, ${artistName}!`} />
        <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
          Let&apos;s get to know each other. Help us with a little info about yourself so ReleaseBud can serve you in the best way.
        </p>
        <p className="max-w-2xl text-sm leading-relaxed text-slate-400">
          We&apos;ll keep it light: one question at a time, with autosave as you go.
        </p>
      </div>
    )
  }

  if (data.currentStep === 1) {
    return (
      <div className="space-y-6">
        <StepIntro title="Tell us about your music journey" helper="This helps us personalize your experience, recommendations, branding, and growth tools." />
        <TypewriterQuestion text="What instruments do you play?" />
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
          {INSTRUMENT_OPTIONS.map(([label, icon]) => (
            <SelectableChip key={label} selected={data.instruments.includes(label)} onClick={() => toggleInstrument(label)} ariaLabel={label} label={`${icon} ${label}`} />
          ))}
        </div>
        {data.instruments.includes("Other") && (
          <input className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--brand-accent)]" placeholder="Add your instrument" value={data.instrumentOther} onChange={(e) => setData((p) => ({ ...p, instrumentOther: e.target.value }))} />
        )}
      </div>
    )
  }

  if (data.currentStep === 2) {
    return (
      <div className="space-y-6">
        <StepIntro title="Tell us about your music journey" />
        <TypewriterQuestion text="How many songs have you released on streaming platforms?" />
        <SliderField
          value={data.releaseCount}
          min={0}
          max={3}
          labels={RELEASE_LABELS}
          onChange={(value) => setData((p) => ({ ...p, releaseCount: value }))}
        />
      </div>
    )
  }

  if (data.currentStep === 3) {
    return (
      <div className="space-y-6">
        <StepIntro title="Your music today" />
        <TypewriterQuestion text="What do you currently do with your music?" />
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {MUSIC_ACTIVITY_OPTIONS.map((option) => (
            <SelectableChip
              key={option}
              selected={data.musicActivities.includes(option)}
              onClick={() => toggleFromList("musicActivities", option)}
              ariaLabel={option}
              label={option}
            />
          ))}
        </div>
        {data.musicActivities.includes("Other") && (
          <input
            value={data.musicActivityOther}
            onChange={(e) => setData((p) => ({ ...p, musicActivityOther: e.target.value }))}
            className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--brand-accent)]"
            placeholder="Tell us what else you do with your music"
          />
        )}
      </div>
    )
  }

  if (data.currentStep === 4) {
    return (
      <div className="space-y-6">
        <StepIntro title="Tell us about your music journey" helper="Across platforms like Instagram, TikTok, YouTube, Facebook, etc." />
        <TypewriterQuestion text="How large is your social media audience?" />
        <SliderField
          value={data.audienceSize}
          min={0}
          max={4}
          labels={AUDIENCE_LABELS}
          onChange={(value) => setData((p) => ({ ...p, audienceSize: value }))}
        />
      </div>
    )
  }

  if (data.currentStep === 5) {
    return (
      <div className="space-y-6">
        <StepIntro title="Who connects with your music?" />
        <TypewriterQuestion text="What age groups best represent your audience?" />
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {["I’m not sure yet", "Kids", "Teenagers", "Young Adults", "Adults", "Seniors", "All Ages"].map((option) => (
            <SelectableChip
              key={option}
              selected={data.audienceAges.includes(option)}
              onClick={() =>
                setData((p) => ({
                  ...p,
                  audienceAges: p.audienceAges.includes(option)
                    ? p.audienceAges.filter((x) => x !== option)
                    : [...p.audienceAges, option],
                }))
              }
              ariaLabel={option}
              label={option}
            />
          ))}
        </div>
      </div>
    )
  }

  if (data.currentStep === 6) {
    return (
      <div className="space-y-6">
        <StepIntro title="Let’s build your artist identity" />
        <TypewriterQuestion text="Which of these branding assets do you already have?" />
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {BRANDING_OPTIONS.map(([label, hint]) => (
            <button key={label} onClick={() => toggleBranding(label)} aria-pressed={data.brandingAssets.includes(label)} className={`rounded-xl border p-3 text-left transition ${data.brandingAssets.includes(label) ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/10" : "border-white/15 bg-white/5 hover:bg-white/10"}`}>
              <p className="text-sm font-medium">{label}</p>
              <p className="mt-1 text-xs text-slate-300">{hint}</p>
            </button>
          ))}
        </div>
      </div>
    )
  }

  if (data.currentStep === 7) {
    return (
      <div className="space-y-6">
        <StepIntro title="What themes inspire your music?" />
        <TypewriterQuestion text="What topics appear most often in your songs?" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search themes..." className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--brand-accent)]" />
        <div className="flex flex-wrap gap-2">
          {visibleThemes.map((theme) => (
            <SelectableChip key={theme} selected={data.musicThemes.includes(theme)} onClick={() => toggleFromList("musicThemes", theme)} ariaLabel={theme} label={theme} />
          ))}
          {data.customThemes.map((theme) => (
            <SelectableChip key={theme} selected={data.musicThemes.includes(theme)} onClick={() => toggleFromList("musicThemes", theme)} ariaLabel={theme} label={`${theme} ✨`} />
          ))}
        </div>
        <div className="flex gap-2">
          <input value={customTopicInput} onChange={(e) => setCustomTopicInput(e.target.value)} placeholder="Add custom topic" className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--brand-accent)]" />
          <button
            onClick={() => {
              const value = customTopicInput.trim()
              if (!value) return
              setData((p) => ({
                ...p,
                customThemes: p.customThemes.includes(value) ? p.customThemes : [...p.customThemes, value],
                musicThemes: p.musicThemes.includes(value) ? p.musicThemes : [...p.musicThemes, value],
              }))
              setCustomTopicInput("")
            }}
            className="rounded-xl border border-white/15 px-3 py-2 text-sm"
          >
            Add
          </button>
        </div>
      </div>
    )
  }

  if (data.currentStep === 8) {
    return (
      <div className="space-y-6">
        <StepIntro title="Where does your music belong?" />
        <TypewriterQuestion text="Where do you think your music would fit especially well?" />
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {PLACEMENT_OPTIONS.map(([label, icon]) => (
            <SelectableChip key={label} selected={data.placementFits.includes(label)} onClick={() => toggleFromList("placementFits", label)} ariaLabel={label} label={`${icon} ${label}`} />
          ))}
        </div>
        {data.placementFits.includes("Other") && (
          <div className="space-y-2">
            <div className="flex gap-2">
              <input value={customPlacementInput} onChange={(e) => setCustomPlacementInput(e.target.value)} placeholder="Add custom placement option" className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--brand-accent)]" />
              <button
                onClick={() => {
                  const value = customPlacementInput.trim()
                  if (!value) return
                  setData((p) => ({
                    ...p,
                    placementCustom: p.placementCustom.includes(value) ? p.placementCustom : [...p.placementCustom, value],
                    placementFits: p.placementFits.includes(value) ? p.placementFits : [...p.placementFits, value],
                  }))
                  setCustomPlacementInput("")
                }}
                className="rounded-xl border border-white/15 px-3 py-2 text-sm"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {data.placementCustom.map((option) => (
                <SelectableChip key={option} selected={data.placementFits.includes(option)} onClick={() => toggleFromList("placementFits", option)} ariaLabel={option} label={`${option} ✨`} />
              ))}
            </div>
          </div>
        )}
      </div>
    )
  }

  if (data.currentStep === 9) {
    return (
      <div className="space-y-6">
        <StepIntro title="Your creative goals" />
        <TypewriterQuestion text="What are your main goals with ReleaseBud?" />
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {["Build Artist Identity", "Create Visuals", "Plan New Releases", "Learn how to monetize my music", "Other"].map((goal) => (
            <SelectableChip
              key={goal}
              selected={data.appGoals.includes(goal)}
              onClick={() =>
                setData((p) => ({
                  ...p,
                  appGoals: p.appGoals.includes(goal) ? p.appGoals.filter((x) => x !== goal) : [...p.appGoals, goal],
                }))
              }
              ariaLabel={goal}
              label={goal}
            />
          ))}
        </div>
        {data.appGoals.includes("Other") && (
          <input
            value={data.appGoalOther}
            onChange={(e) => setData((p) => ({ ...p, appGoalOther: e.target.value }))}
            className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--brand-accent)]"
            placeholder="Tell us your custom goal"
          />
        )}
      </div>
    )
  }

  if (data.currentStep === 10) {
    const chars = data.proudTracksWhy.length
    return (
      <div className="space-y-6">
        <StepIntro title="Show us what makes your music special" />
        <TypewriterQuestion text="Which 2-3 tracks are you most proud of, and why?" />
        <textarea
          value={data.proudTracksWhy}
          onChange={(e) => {
            e.currentTarget.style.height = "auto"
            e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`
            setData((p) => ({ ...p, proudTracksWhy: e.target.value }))
          }}
          placeholder="Example: 'This song helped me process a difficult breakup and became my most emotional release...'"
          className="min-h-[140px] w-full resize-none rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-sm outline-none focus:border-[var(--brand-accent)]"
        />
        <p className="text-xs text-slate-400">{chars} characters</p>
        <div className="grid gap-3">
          {data.proudTracks.map((track, index) => (
            <div key={index} className="grid gap-2 md:grid-cols-2">
              <input value={track.name} onChange={(e) => setData((p) => ({ ...p, proudTracks: p.proudTracks.map((t, i) => i === index ? { ...t, name: e.target.value } : t) }))} placeholder={`Track ${index + 1} name (optional)`} className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--brand-accent)]" />
              <input value={track.link} onChange={(e) => setData((p) => ({ ...p, proudTracks: p.proudTracks.map((t, i) => i === index ? { ...t, link: e.target.value } : t) }))} placeholder="Streaming link (optional)" className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--brand-accent)]" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <StepIntro title="Final check-in" helper="You’ll be able to edit all this information later." />
      <div className="space-y-3 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-slate-200">
        <p><span className="text-slate-400">Instruments:</span> {data.instruments.join(", ") || "Not set"}</p>
        <p><span className="text-slate-400">Songs released:</span> {RELEASE_LABELS[data.releaseCount]}</p>
        <p><span className="text-slate-400">Current music activity:</span> {[...data.musicActivities, data.musicActivityOther].filter(Boolean).join(", ") || "Not set"}</p>
        <p><span className="text-slate-400">Audience size:</span> {AUDIENCE_LABELS[data.audienceSize]}</p>
        <p><span className="text-slate-400">Audience age groups:</span> {data.audienceAges.join(", ") || "Not set"}</p>
        <p><span className="text-slate-400">Branding assets:</span> {data.brandingAssets.join(", ") || "Not set"}</p>
        <p><span className="text-slate-400">Themes:</span> {data.musicThemes.join(", ") || "Not set"}</p>
        <p><span className="text-slate-400">Placements:</span> {data.placementFits.join(", ") || "Not set"}</p>
        <p><span className="text-slate-400">Main goals:</span> {data.appGoals.join(", ") || "Not set"}</p>
      </div>
    </div>
  )
}

function AssessmentCompleteItem({
  data,
  artistName,
  expanded,
  saving,
  softError,
  search,
  setSearch,
  customTopicInput,
  setCustomTopicInput,
  customPlacementInput,
  setCustomPlacementInput,
  visibleThemes,
  toggleFromList,
  toggleInstrument,
  toggleBranding,
  setData,
  onExpandedChange,
  onBack,
  onFinish,
}: {
  data: MusicianAssessmentData
  artistName: string
  expanded: boolean
  saving: boolean
  softError: string
  search: string
  setSearch: (v: string) => void
  customTopicInput: string
  setCustomTopicInput: (v: string) => void
  customPlacementInput: string
  setCustomPlacementInput: (v: string) => void
  visibleThemes: string[]
  toggleFromList: (field: "instruments" | "brandingAssets" | "musicActivities" | "musicThemes" | "placementFits", value: string) => void
  toggleInstrument: (value: string) => void
  toggleBranding: (value: string) => void
  setData: React.Dispatch<React.SetStateAction<MusicianAssessmentData>>
  onExpandedChange: (expanded: boolean) => void
  onBack: () => void
  onFinish: () => void
}) {
  return (
    <details
      open={expanded}
      onToggle={(event) => onExpandedChange(event.currentTarget.open)}
      className="group rounded-2xl border border-[var(--brand-accent)]/20 bg-white/5 shadow-[0_16px_45px_rgba(0,0,0,0.22)] backdrop-blur"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--brand-accent)] text-[var(--brand-accent-foreground)]">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="m5 12 4 4L19 6" />
            </svg>
          </span>
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--brand-accent)]">Artist Assessment completed</p>
            <h2 className="text-base font-semibold text-white">Your responses are ready</h2>
          </div>
        </div>
        <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition group-open:rotate-180" aria-hidden="true">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.25">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </summary>

      <div className="border-t border-white/10 px-5 pb-5 pt-5">
        <StepContent
          data={data}
          artistName={artistName}
          search={search}
          setSearch={setSearch}
          customTopicInput={customTopicInput}
          setCustomTopicInput={setCustomTopicInput}
          customPlacementInput={customPlacementInput}
          setCustomPlacementInput={setCustomPlacementInput}
          toggleFromList={toggleFromList}
          toggleInstrument={toggleInstrument}
          toggleBranding={toggleBranding}
          setData={setData}
          visibleThemes={visibleThemes}
        />

        <div className="mt-6 border-t border-white/10 pt-4">
          {softError && <p className="mb-3 text-sm text-amber-300">{softError}</p>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button onClick={onBack} disabled={saving} className="rounded-xl border border-white/15 px-4 py-2 text-sm disabled:opacity-40">
              Back
            </button>
            <button onClick={onFinish} disabled={saving} className="rounded-xl bg-[var(--brand-accent)] px-4 py-2 text-sm font-medium text-[var(--brand-accent-foreground)] transition hover:scale-[1.02] disabled:opacity-50">
              {saving ? "Saving..." : "Finish"}
            </button>
          </div>
        </div>
      </div>
    </details>
  )
}

function TypewriterQuestion({ text }: { text: string }) {
  const [displayed, setDisplayed] = useState(text.slice(0, 1))

  useEffect(() => {
    let index = 1
    const intervalId = window.setInterval(() => {
      index += 1
      setDisplayed(text.slice(0, index))
      if (index >= text.length) {
        window.clearInterval(intervalId)
      }
    }, 22)

    return () => window.clearInterval(intervalId)
  }, [text])

  return (
    <h3 className="min-h-[2rem] text-xl font-semibold tracking-tight text-white md:text-2xl" aria-label={text}>
      {displayed}
      <span className="ml-1 inline-block h-5 w-px translate-y-1 bg-[var(--brand-accent)] animate-pulse" aria-hidden="true" />
    </h3>
  )
}

function StepIntro({ title, helper }: { title: string; helper?: string }) {
  return (
    <div>
      <h2 className="text-sm font-medium uppercase tracking-[0.18em] text-[var(--brand-accent)]">{title}</h2>
      {helper && <p className="mt-2 text-sm text-slate-300">{helper}</p>}
    </div>
  )
}

function SelectableChip({
  label,
  selected,
  onClick,
  ariaLabel,
}: { label: string; selected: boolean; onClick: () => void; ariaLabel: string }) {
  return (
    <button
      aria-label={ariaLabel}
      aria-pressed={selected}
      onClick={onClick}
      className={`rounded-xl border px-3 py-2 text-sm transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]/60 ${
        selected
          ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/15 text-slate-100 shadow-[0_0_0_1px_var(--brand-accent)]"
          : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
      }`}
    >
      {label}
    </button>
  )
}

function SliderField({
  value,
  min,
  max,
  labels,
  onChange,
}: {
  value: number
  min: number
  max: number
  labels: string[]
  onChange: (v: number) => void
}) {
  const percent = ((value - min) / (max - min)) * 100
  return (
    <div className="rounded-xl border border-white/15 bg-white/5 p-4">
      <div className="relative mb-4 h-7">
        <div className="absolute top-0 -translate-x-1/2 rounded-lg bg-[var(--brand-accent)] px-2 py-1 text-xs font-medium text-[var(--brand-accent-foreground)]" style={{ left: `${percent}%` }}>
          {labels[value]}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--brand-accent)]"
      />
      <div className="mt-3 flex justify-between text-[11px] text-slate-400">
        <span>{labels[min]}</span>
        <span>{labels[max]}</span>
      </div>
    </div>
  )
}
