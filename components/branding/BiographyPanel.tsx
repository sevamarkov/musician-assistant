"use client"

import { useEffect, useMemo, useState } from "react"
import type React from "react"
import { BIO_INTERVIEW_SECTIONS, BioInterviewQuestion } from "@/lib/bioInterviewQuestions"
import { supabase } from "@/lib/supabase"
import { ArtistProfile } from "@/types/artist"
import { MusicianAssessmentData } from "@/types/assessment"

type BiographyPanelProps = {
  artistId: string
  profile: ArtistProfile
  genres: string[]
  assessmentData: Partial<MusicianAssessmentData> | null
  savedShortBio: string
  savedLongBio: string
  savedInterview: BioInterviewData | null
  savedGenerationLog: BioGenerationLog
  onBack: () => void
  onSaved: (payload: { shortBio?: string; longBio?: string; interview?: BioInterviewData; generationLog?: BioGenerationLog }) => void
  onShortBioAccepted?: (shortBio: string) => void
}

type BioMode = "choice" | "existing" | "interview" | "complete"

type StructuredLink = {
  title: string
  link: string
}

export type BioGenerationLog = {
  short: string[]
  long: string[]
}

export type BioInterviewData = {
  mode: "interview"
  artistBasics: {
    artistName: string
    artistType: string
    musicDescription: string
    bandMembers: string[]
  }
  musicalBackground: {
    startingInspiration: string[]
    startingInspirationText: string
    musicHeroes: string
    musicCreated: string[]
    yearsInMusic: string
    previousNamesOrGroups: boolean
    previousNamesOrGroupsDetails: string
    musicLifeRole: string
  }
  creativeIdentity: {
    knownThemes: string[]
    whyThemesPrevail: string
    personalStoryBehindThemes: string
    listenerFeelings: string[]
    listenerFeelingsText: string
  }
  creativeProcess: {
    processDescription: string
    currentGoals: string[]
    currentGoalsText: string
  }
  achievements: {
    selected: string[]
    livePerformancesDetails: string
    festivalsDetails: string
    radioPlayDetails: string
    pressCoverageDetails: StructuredLink[]
    awardsDetails: StructuredLink[]
    syncPlacementsDetails: string
    collaborationsDetails: string
    streamingMilestonesDetails: string
    musicEducationDetails: string
    communityProjectsDetails: string
  }
  audienceConnection: {
    audienceRelationship: string[]
    audienceRelationshipText: string
    beyondMusic: string
  }
}

type SectionId = keyof Omit<BioInterviewData, "mode">

const SECONDARY_BUTTON_CLASS =
  "inline-flex items-center rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-slate-100 transition hover:border-white/25 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"

const DEFAULT_INTERVIEW: BioInterviewData = {
  mode: "interview",
  artistBasics: {
    artistName: "",
    artistType: "",
    musicDescription: "",
    bandMembers: [],
  },
  musicalBackground: {
    startingInspiration: [],
    startingInspirationText: "",
    musicHeroes: "",
    musicCreated: [],
    yearsInMusic: "",
    previousNamesOrGroups: false,
    previousNamesOrGroupsDetails: "",
    musicLifeRole: "",
  },
  creativeIdentity: {
    knownThemes: [],
    whyThemesPrevail: "",
    personalStoryBehindThemes: "",
    listenerFeelings: [],
    listenerFeelingsText: "",
  },
  creativeProcess: {
    processDescription: "",
    currentGoals: [],
    currentGoalsText: "",
  },
  achievements: {
    selected: [],
    livePerformancesDetails: "",
    festivalsDetails: "",
    radioPlayDetails: "",
    pressCoverageDetails: emptyStructuredLinks(),
    awardsDetails: emptyStructuredLinks(),
    syncPlacementsDetails: "",
    collaborationsDetails: "",
    streamingMilestonesDetails: "",
    musicEducationDetails: "",
    communityProjectsDetails: "",
  },
  audienceConnection: {
    audienceRelationship: [],
    audienceRelationshipText: "",
    beyondMusic: "",
  },
}

export function hasMeaningfulText(value: string | null | undefined) {
  return Boolean(value?.trim() && value.trim().length >= 2)
}

export function hasMeaningfulInterviewData(value: unknown): boolean {
  if (!value || typeof value !== "object") return false

  const visit = (item: unknown): boolean => {
    if (typeof item === "string") return hasMeaningfulText(item)
    if (typeof item === "boolean") return item
    if (Array.isArray(item)) return item.some(visit)
    if (item && typeof item === "object") {
      return Object.entries(item).some(([key, nested]) => key !== "mode" && visit(nested))
    }
    return false
  }

  return visit(value)
}

export default function BiographyPanel({
  artistId,
  profile,
  genres,
  assessmentData,
  savedShortBio,
  savedLongBio,
  savedInterview,
  savedGenerationLog,
  onBack,
  onSaved,
  onShortBioAccepted,
}: BiographyPanelProps) {
  const [mode, setMode] = useState<BioMode>(() => hasMeaningfulText(savedShortBio) || hasMeaningfulText(savedLongBio) ? "complete" : "choice")
  const [shortBio, setShortBio] = useState(savedShortBio)
  const [longBio, setLongBio] = useState(savedLongBio)
  const [interview, setInterview] = useState<BioInterviewData>(() =>
    applyPrefills(mergeInterview(savedInterview), profile, genres, assessmentData)
  )
  const [questionIndex, setQuestionIndex] = useState(0)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")
  const [generationLog, setGenerationLog] = useState<BioGenerationLog>(() => normalizeGenerationLog(savedGenerationLog))
  const [generatingType, setGeneratingType] = useState<"short" | "long" | "both" | null>(null)
  const [shortAccepted, setShortAccepted] = useState(() => hasMeaningfulText(savedShortBio))
  const [longAccepted, setLongAccepted] = useState(() => hasMeaningfulText(savedLongBio))

  const questions = useMemo(
    () => BIO_INTERVIEW_SECTIONS.flatMap((section) => section.questions).filter((question) => shouldShowQuestion(question, interview)),
    [interview]
  )
  const safeQuestionIndex = Math.min(questionIndex, Math.max(questions.length - 1, 0))
  const activeQuestion = questions[safeQuestionIndex]
  const answeredCount = questions.slice(0, safeQuestionIndex).filter((question) => isQuestionAnswered(question, interview)).length
  const progressPercent = questions.length === 0 ? 0 : Math.round((answeredCount / questions.length) * 100)
  const shortRemaining = getRemainingRegenerations(generationLog.short)
  const longRemaining = getRemainingRegenerations(generationLog.long)
  const isGenerating = Boolean(generatingType)

  const saveExistingBio = async () => {
    setSaving(true)
    setMessage("")
    const { error } = await supabase.from("artist_branding").upsert(
      {
        artist_id: artistId,
        short_bio: shortBio.trim() || null,
        long_bio: longBio.trim() || null,
        biography_status: "edited_by_user",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "artist_id" }
    )
    setSaving(false)

    if (error) {
      setMessage(`Could not save bio: ${error.message}`)
      return
    }

    onSaved({ shortBio, longBio })
    onBack()
  }

  const saveInterview = async (nextInterview = interview, stay = true) => {
    setSaving(true)
    setMessage("")
    const { error } = await supabase.from("artist_branding").upsert(
      {
        artist_id: artistId,
        bio_interview: nextInterview,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "artist_id" }
    )
    setSaving(false)

    if (error) {
      setMessage(`Could not save interview: ${error.message}`)
      return false
    }

    onSaved({ interview: nextInterview })
    if (stay) setMessage("Progress saved.")
    return true
  }

  const nextQuestion = async () => {
    if (!activeQuestion) return
    if (activeQuestion.required && !isQuestionAnswered(activeQuestion, interview)) {
      setMessage("Please answer this required question before continuing.")
      return
    }

    setMessage("")
    await saveInterview(interview, false)

    if (safeQuestionIndex >= questions.length - 1) {
      const saved = await saveInterview(interview, false)
      if (saved) {
        setMode("complete")
        await generateBiography("both", false)
      }
      return
    }

    setQuestionIndex((current) => Math.min(current + 1, questions.length - 1))
  }

  const generateBiography = async (type: "short" | "long" | "both", isRegeneration: boolean) => {
    setGeneratingType(type)
    setMessage(type === "both" ? "Writing your short and long bios..." : `Regenerating your ${type} bio...`)

    try {
      const response = await fetch("/api/generate-bio", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          artistId,
          type,
          isRegeneration,
        }),
      })
      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.success) {
        setMessage(result?.details || result?.error || "Biography generation failed. Your existing bios are still safe.")
        return false
      }

      const nextShortBio = typeof result.shortBio === "string" ? result.shortBio : shortBio
      const nextLongBio = typeof result.longBio === "string" ? result.longBio : longBio
      const nextGenerationLog = result.generationLog ? normalizeGenerationLog(result.generationLog) : generationLog

      setShortBio(nextShortBio)
      setLongBio(nextLongBio)
      setGenerationLog(nextGenerationLog)
      if (type === "short" || type === "both") setShortAccepted(false)
      if (type === "long" || type === "both") setLongAccepted(false)
      onSaved({ shortBio: nextShortBio, longBio: nextLongBio, generationLog: nextGenerationLog })
      setMessage(isRegeneration ? "Bio regenerated. You can edit it before saving any manual changes." : "Your bios are ready. You can edit them below.")
      return true
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Biography generation failed. Your existing bios are still safe.")
      return false
    } finally {
      setGeneratingType(null)
    }
  }

  const saveBioEdits = async () => {
    setSaving(true)
    setMessage("")

    const { error } = await supabase
      .from("artist_branding")
      .update({
        short_bio: shortBio.trim() || null,
        long_bio: longBio.trim() || null,
        biography_status: "edited_by_user",
        updated_at: new Date().toISOString(),
      })
      .eq("artist_id", artistId)

    setSaving(false)

    if (error) {
      setMessage(`Could not save bio edits: ${error.message}`)
      return
    }

    onSaved({ shortBio, longBio })
    setMessage("Bio edits saved.")
    onBack()
  }

  const acceptShortBio = async () => {
    const nextShortBio = shortBio.trim()
    if (!nextShortBio) return

    setShortAccepted(true)
    onShortBioAccepted?.(nextShortBio)

    const { error } = await supabase
      .from("artists")
      .update({
        short_bio: nextShortBio,
      })
      .eq("id", artistId)

    if (error) {
      setMessage(`Short bio accepted here, but the profile card could not be saved permanently: ${error.message}`)
    }
  }

  if (mode === "choice") {
    return (
      <section className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur md:p-7">
        <button type="button" onClick={onBack} className={`mb-5 ${SECONDARY_BUTTON_CLASS}`}>
          Back to Branding
        </button>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--brand-accent)]">Biography</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">Build the story behind your sound.</h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300">
          Start from an existing bio or answer a few guided questions. You can edit anything we prefill.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <ChoiceCard
            title="I already have a bio"
            description="Paste your existing artist bio and save it to your profile."
            onClick={() => setMode("existing")}
          />
          <ChoiceCard
            title="Create my bio with ReleaseBud"
            description="Answer a few guided questions and we'll help you create a short streaming bio and a longer website bio."
            onClick={() => setMode("interview")}
          />
        </div>
      </section>
    )
  }

  if (mode === "existing") {
    return (
      <section className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur md:p-7">
        <button type="button" onClick={() => setMode("choice")} className={`mb-5 ${SECONDARY_BUTTON_CLASS}`}>
          Back
        </button>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--brand-accent)]">Biography</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">Save your artist bio.</h2>
        <div className="mt-6 space-y-5">
          <TextAreaField
            label="Short Streaming Bio"
            helper="A short version for Spotify, Apple Music, social profiles, and quick introductions."
            value={shortBio}
            onChange={setShortBio}
            rows={5}
          />
          <TextAreaField
            label="Long Website Bio"
            helper="A longer version for your website, EPK, press kit, and About page."
            value={longBio}
            onChange={setLongBio}
            rows={8}
          />
        </div>
        {message && <p className="mt-4 text-sm text-amber-300">{message}</p>}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
          <button type="button" onClick={onBack} disabled={saving} className={SECONDARY_BUTTON_CLASS}>
            Back to Branding
          </button>
          <button type="button" onClick={saveExistingBio} disabled={saving} className="rounded-xl bg-[var(--brand-accent)] px-4 py-2 text-sm font-medium text-[var(--brand-accent-foreground)] disabled:opacity-50">
            {saving ? "Saving..." : "Save Bio"}
          </button>
        </div>
      </section>
    )
  }

  if (mode === "complete") {
    return (
      <section className="rounded-3xl border border-[var(--brand-accent)]/20 bg-[var(--brand-accent)]/10 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur md:p-7">
        <div className="mb-5 flex flex-wrap gap-2">
          <button type="button" onClick={onBack} disabled={isGenerating || saving} className={SECONDARY_BUTTON_CLASS}>
            Back to Branding
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("interview")
              setQuestionIndex(0)
            }}
            disabled={isGenerating || saving}
            className={SECONDARY_BUTTON_CLASS}
          >
            Rework Interview Answers
          </button>
        </div>
        <p className="text-xs font-medium uppercase tracking-[0.2em] text-[var(--brand-accent)]">Biography</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">Your biography drafts</h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300">
          Review the generated bios, make any edits you want, and save the final wording to your artist profile.
        </p>

        {message && (
          <p className={`mt-4 rounded-2xl border p-4 text-sm ${isGenerating ? "border-[var(--brand-accent)]/25 bg-[var(--brand-accent)]/10 text-slate-100" : "border-white/10 bg-white/5 text-slate-100"}`}>
            {message}
          </p>
        )}

        <div className="mt-6 space-y-5">
          <BioDraftField
            label="Short Streaming Bio"
            helper="Use this for Spotify, Apple Music, social profiles, and quick introductions."
            value={shortBio}
            onChange={setShortBio}
            rows={6}
            accepted={shortAccepted}
            loading={generatingType === "short" || generatingType === "both"}
            saving={saving}
            attemptsRemaining={shortRemaining}
            onAccept={acceptShortBio}
            onEdit={() => setShortAccepted(false)}
            onRegenerate={() => generateBiography("short", true)}
          />
          <BioDraftField
            label="Long Website Bio"
            helper="Use this for your website, EPK, press kit, and About page."
            value={longBio}
            onChange={setLongBio}
            rows={12}
            accepted={longAccepted}
            loading={generatingType === "long" || generatingType === "both"}
            saving={saving}
            attemptsRemaining={longRemaining}
            onAccept={() => setLongAccepted(true)}
            onEdit={() => setLongAccepted(false)}
            onRegenerate={() => generateBiography("long", true)}
          />
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--brand-accent)]/15 pt-4">
          <span className="text-sm text-slate-300">Save your final wording when both drafts look right.</span>
          <button type="button" onClick={saveBioEdits} disabled={isGenerating || saving} className="rounded-xl bg-[var(--brand-accent)] px-4 py-2 text-sm font-medium text-[var(--brand-accent-foreground)] disabled:opacity-50">
            {saving ? "Saving..." : "Save Edits"}
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="rounded-3xl border border-white/10 bg-white/5 p-5 shadow-[0_20px_60px_rgba(0,0,0,0.3)] backdrop-blur md:p-7">
      <div className="mb-5">
        <button type="button" onClick={onBack} className={`mb-5 ${SECONDARY_BUTTON_CLASS}`}>
          Back to Branding
        </button>
        <div className="mb-2 flex items-center justify-between text-xs uppercase tracking-wider text-slate-300">
          <span>{activeQuestion?.sectionTitle ?? "Biography Interview"}</span>
          <span>
            Question {Math.min(safeQuestionIndex + 1, questions.length)} of {questions.length}
          </span>
        </div>
        <div className="h-2 rounded-full bg-white/10">
          <div className="h-2 rounded-full bg-gradient-to-r from-[var(--brand-primary)] via-[var(--brand-secondary)] to-[var(--brand-accent)] transition-all duration-300" style={{ width: `${progressPercent}%` }} />
        </div>
      </div>

      {activeQuestion && (
        <div key={`${activeQuestion.sectionId}-${activeQuestion.id}`} className="space-y-5">
          <div>
            <TypewriterQuestion text={activeQuestion.label} />
            {activeQuestion.helperText && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-300">{activeQuestion.helperText}</p>}
          </div>
          <QuestionInput
            question={activeQuestion}
            interview={interview}
            setInterview={setInterview}
          />
        </div>
      )}

      {message && <p className="mt-4 text-sm text-amber-300">{message}</p>}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
        <button
          type="button"
          onClick={() => setQuestionIndex((current) => Math.max(current - 1, 0))}
          disabled={safeQuestionIndex === 0 || saving}
          className="rounded-xl border border-white/15 px-4 py-2 text-sm text-slate-200 disabled:opacity-40"
        >
          Back
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => saveInterview(interview)} disabled={saving} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-300 hover:bg-white/10 disabled:opacity-40">
            {saving ? "Saving..." : "Save Progress"}
          </button>
          <button type="button" onClick={nextQuestion} disabled={saving} className="rounded-xl bg-[var(--brand-accent)] px-4 py-2 text-sm font-medium text-[var(--brand-accent-foreground)] disabled:opacity-50">
            {safeQuestionIndex >= questions.length - 1 ? "Finish Interview" : "Next"}
          </button>
        </div>
      </div>
    </section>
  )
}

function QuestionInput({
  question,
  interview,
  setInterview,
}: {
  question: BioInterviewQuestion
  interview: BioInterviewData
  setInterview: React.Dispatch<React.SetStateAction<BioInterviewData>>
}) {
  const value = getQuestionValue(interview, question)

  if (question.inputType === "text") {
    return (
      <input
        value={typeof value === "string" ? value : ""}
        onChange={(event) => setQuestionValue(setInterview, question, event.target.value)}
        className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-sm text-white outline-none focus:border-[var(--brand-accent)]"
      />
    )
  }

  if (question.inputType === "textarea") {
    return (
      <div className="space-y-4">
        {question.showAssessmentThemes && <AssessmentThemesBlock themes={interview.creativeIdentity.knownThemes} />}
        <TextAreaField
          label=""
          value={typeof value === "string" ? value : ""}
          onChange={(nextValue) => setQuestionValue(setInterview, question, nextValue)}
          rows={6}
        />
      </div>
    )
  }

  if (question.inputType === "boolean") {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
          {[
            ["Yes", true],
            ["No", false],
          ].map(([label, optionValue]) => (
            <SelectableButton
              key={String(label)}
              label={String(label)}
              selected={value === optionValue}
              onClick={() => setQuestionValue(setInterview, question, optionValue)}
            />
          ))}
        </div>
        {question.inlineFollowUp && value === question.inlineFollowUp.showWhenValue && (
          <TextAreaField
            label={question.inlineFollowUp.label}
            value={getInlineFollowUpValue(interview, question)}
            onChange={(nextValue) => setInlineFollowUpValue(setInterview, question, nextValue)}
            rows={5}
          />
        )}
      </div>
    )
  }

  if (question.inputType === "slider_select") {
    const options = question.options ?? []
    const selectedIndex = Math.max(options.indexOf(typeof value === "string" ? value : ""), 0)
    const selectedLabel = options[selectedIndex] ?? ""

    return (
      <div className="rounded-xl border border-white/15 bg-white/5 p-4">
        <div className="relative mb-4 h-7">
          <div
            className="absolute top-0 -translate-x-1/2 rounded-lg bg-[var(--brand-accent)] px-2 py-1 text-xs font-medium text-[var(--brand-accent-foreground)]"
            style={{ left: options.length > 1 ? `${(selectedIndex / (options.length - 1)) * 100}%` : "0%" }}
          >
            {selectedLabel || "Select one"}
          </div>
        </div>
        <input
          type="range"
          min={0}
          max={Math.max(options.length - 1, 0)}
          step={1}
          value={selectedIndex}
          onChange={(event) => setQuestionValue(setInterview, question, options[Number(event.target.value)] ?? "")}
          className="w-full accent-[var(--brand-accent)]"
        />
        <div className="mt-3 flex justify-between gap-2 text-[11px] text-slate-400">
          <span>{options[0]}</span>
          <span className="text-right">{options[options.length - 1]}</span>
        </div>
      </div>
    )
  }

  if (question.inputType === "single_select") {
    return (
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {(question.options ?? []).map((option) => (
          <SelectableButton
            key={option}
            label={option}
            selected={value === option}
            onClick={() => setQuestionValue(setInterview, question, option)}
          />
        ))}
      </div>
    )
  }

  if (question.inputType === "multi_select" || question.inputType === "multi_select_with_other_text") {
    const selectedValues = Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {(question.options ?? []).map((option) => (
            <SelectableButton
              key={option}
              label={option}
              selected={selectedValues.includes(option)}
              onClick={() => toggleArrayValue(setInterview, question, option)}
            />
          ))}
        </div>
        {question.id === "selected" && selectedValues.includes("None yet") && (
          <p className="rounded-2xl border border-[var(--brand-accent)]/20 bg-[var(--brand-accent)]/10 p-4 text-sm text-slate-100">
            That&apos;s completely fine. A strong bio can focus on your story, sound, goals, and creative identity.
          </p>
        )}
        {question.sectionId === "achievements" && question.id === "selected" && (
          <AchievementInlineDetails
            selectedValues={selectedValues}
            interview={interview}
            setInterview={setInterview}
          />
        )}
        {question.additionalTextQuestion && (
          !question.additionalTextQuestion.showWhenOptionSelected ||
          selectedValues.includes(question.additionalTextQuestion.showWhenOptionSelected)
        ) && (
            <TextAreaField
              label={question.additionalTextQuestion.label}
              value={getAdditionalTextValue(interview, question)}
              onChange={(nextValue) => setAdditionalTextValue(setInterview, question, nextValue)}
              rows={4}
            />
        )}
      </div>
    )
  }

  if (question.inputType === "structured_links") {
    return (
      <StructuredLinksField
        value={normalizeStructuredLinks(value, question.structuredFields?.rows ?? 3)}
        rows={question.structuredFields?.rows ?? 3}
        titlePlaceholderPrefix={question.structuredFields?.titlePlaceholderPrefix ?? "Title"}
        linkPlaceholderPrefix={question.structuredFields?.linkPlaceholderPrefix ?? "Link"}
        onChange={(nextValue) => setQuestionValue(setInterview, question, nextValue)}
      />
    )
  }

  if (question.inputType === "repeater") {
    const values = Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []
    return (
      <div className="space-y-3">
        {[...values, ""].map((item, index) => (
          <div key={index} className="flex gap-2">
            <input
              value={item}
              onChange={(event) => {
                const nextValues = [...values]
                nextValues[index] = event.target.value
                setQuestionValue(setInterview, question, nextValues.filter((entry) => entry.trim()))
              }}
              placeholder={index === 0 ? "Name - role" : "Add another member"}
              className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-sm text-white outline-none focus:border-[var(--brand-accent)]"
            />
            {index < values.length && (
              <button
                type="button"
                onClick={() => setQuestionValue(setInterview, question, values.filter((_, valueIndex) => valueIndex !== index))}
                className="rounded-xl border border-white/15 px-3 py-2 text-sm text-slate-200"
              >
                Remove
              </button>
            )}
          </div>
        ))}
      </div>
    )
  }

  return null
}

function ChoiceCard({ title, description, onClick }: { title: string; description: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-2xl border border-white/10 bg-white/5 p-5 text-left transition hover:border-[var(--brand-accent)]/50 hover:bg-white/10"
    >
      <h3 className="text-lg font-semibold text-white">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-slate-300">{description}</p>
      <span className="mt-5 inline-flex text-xs font-medium uppercase tracking-[0.18em] text-[var(--brand-accent)]">Open</span>
    </button>
  )
}

function AchievementInlineDetails({
  selectedValues,
  interview,
  setInterview,
}: {
  selectedValues: string[]
  interview: BioInterviewData
  setInterview: React.Dispatch<React.SetStateAction<BioInterviewData>>
}) {
  return (
    <div className="space-y-5">
      {selectedValues.includes("Press coverage") && (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <p className="text-sm font-semibold text-white">Share a publication name, article title, or link.</p>
          <div className="mt-3">
            <StructuredLinksField
              value={normalizeStructuredLinks(interview.achievements.pressCoverageDetails, 3)}
              rows={3}
              titlePlaceholderPrefix="Title"
              linkPlaceholderPrefix="Link"
              onChange={(nextValue) => setAchievementField(setInterview, "pressCoverageDetails", nextValue)}
            />
          </div>
        </div>
      )}
      {selectedValues.includes("Awards") && (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <p className="text-sm font-semibold text-white">Which award or recognition would you like to mention?</p>
          <div className="mt-3">
            <StructuredLinksField
              value={normalizeStructuredLinks(interview.achievements.awardsDetails, 3)}
              rows={3}
              titlePlaceholderPrefix="Award Title"
              linkPlaceholderPrefix="Link"
              onChange={(nextValue) => setAchievementField(setInterview, "awardsDetails", nextValue)}
            />
          </div>
        </div>
      )}
    </div>
  )
}

function BioDraftField({
  label,
  helper,
  value,
  onChange,
  rows,
  accepted,
  loading,
  saving,
  attemptsRemaining,
  onAccept,
  onEdit,
  onRegenerate,
}: {
  label: string
  helper: string
  value: string
  onChange: (value: string) => void
  rows: number
  accepted: boolean
  loading: boolean
  saving: boolean
  attemptsRemaining: number
  onAccept: () => void
  onEdit: () => void
  onRegenerate: () => void
}) {
  const canRegenerate = attemptsRemaining > 0 && !loading && !saving
  const [copied, setCopied] = useState(false)

  const copyToClipboard = async () => {
    if (!value.trim()) return

    await navigator.clipboard.writeText(value)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-sm font-semibold text-white">{label}</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">{helper}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          {!accepted && <span className="text-xs text-slate-300">Attempts: {attemptsRemaining}/5</span>}
          {!accepted && attemptsRemaining <= 0 && (
            <p className="mt-1 text-xs text-amber-200">Daily regeneration limit reached. You can try again later.</p>
          )}
          {accepted ? (
            <>
              <button
                type="button"
                onClick={copyToClipboard}
                disabled={loading || saving || !value.trim()}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--brand-accent)]/30 bg-[var(--brand-accent)]/10 px-3 py-2 text-sm font-medium text-slate-100 hover:bg-[var(--brand-accent)]/20 disabled:opacity-45"
              >
                <ClipboardIcon />
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={onEdit}
                disabled={loading || saving}
                className="rounded-xl border border-[var(--brand-accent)]/30 bg-[var(--brand-accent)]/10 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-[var(--brand-accent)]/20 disabled:opacity-45"
              >
                Edit
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onRegenerate}
                disabled={!canRegenerate}
                className="rounded-xl border border-[var(--brand-accent)]/30 bg-[var(--brand-accent)]/10 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-[var(--brand-accent)]/20 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {loading ? "Regenerating..." : "Regenerate"}
              </button>
              <button
                type="button"
                onClick={onAccept}
                disabled={loading || saving || !value.trim()}
                className="rounded-xl bg-[var(--brand-accent)] px-4 py-2 text-sm font-medium text-[var(--brand-accent-foreground)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                Accept
              </button>
            </>
          )}
        </div>
      </div>
      <div className="relative mt-3">
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={rows}
          disabled={accepted || loading || saving}
          className="w-full resize-y rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-sm text-white outline-none focus:border-[var(--brand-accent)] disabled:opacity-70"
        />
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-950/55 backdrop-blur-[1px]">
            <div className="flex items-center gap-3 rounded-2xl border border-[var(--brand-accent)]/20 bg-slate-950/80 px-4 py-3 text-sm text-slate-100">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--brand-accent)]/30 border-t-[var(--brand-accent)]" />
              Writing...
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function ClipboardIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </svg>
  )
}

function TextAreaField({
  label,
  helper,
  value,
  onChange,
  rows,
}: {
  label: string
  helper?: string
  value: string
  onChange: (value: string) => void
  rows: number
}) {
  return (
    <label className="block">
      {label && <span className="text-sm font-medium text-slate-100">{label}</span>}
      {helper && <span className="mt-1 block text-xs leading-relaxed text-slate-400">{helper}</span>}
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        className="mt-2 w-full resize-y rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-sm text-white outline-none focus:border-[var(--brand-accent)]"
      />
    </label>
  )
}

function AssessmentThemesBlock({ themes }: { themes: string[] }) {
  const visibleThemes = themes.filter((theme) => theme.trim())

  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <p className="mb-3 text-xs font-medium uppercase tracking-[0.16em] text-slate-300">
        During your Artist Assessment, you selected these recurring themes:
      </p>
      {visibleThemes.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {visibleThemes.map((theme) => (
            <span key={theme} className="rounded-full border border-[var(--brand-accent)]/30 bg-[var(--brand-accent)]/10 px-3 py-1 text-sm text-slate-100">
              {theme}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-300">No recurring themes are saved yet. You can continue without them.</p>
      )}
    </div>
  )
}

function StructuredLinksField({
  value,
  rows,
  titlePlaceholderPrefix,
  linkPlaceholderPrefix,
  onChange,
}: {
  value: StructuredLink[]
  rows: number
  titlePlaceholderPrefix: string
  linkPlaceholderPrefix: string
  onChange: (value: StructuredLink[]) => void
}) {
  const entries = normalizeStructuredLinks(value, rows)

  return (
    <div className="space-y-3">
      {entries.map((entry, index) => (
        <div key={index} className="grid gap-3 md:grid-cols-2">
          <label className="block">
            <span className="text-xs font-medium text-slate-300">{titlePlaceholderPrefix} {index + 1}</span>
            <input
              value={entry.title}
              onChange={(event) => {
                const nextEntries = entries.map((item, itemIndex) =>
                  itemIndex === index ? { ...item, title: event.target.value } : item
                )
                onChange(nextEntries)
              }}
              placeholder={`${titlePlaceholderPrefix} ${index + 1}`}
              className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-sm text-white outline-none focus:border-[var(--brand-accent)]"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-300">{linkPlaceholderPrefix} {index + 1}</span>
            <input
              value={entry.link}
              onChange={(event) => {
                const nextEntries = entries.map((item, itemIndex) =>
                  itemIndex === index ? { ...item, link: event.target.value } : item
                )
                onChange(nextEntries)
              }}
              placeholder={`${linkPlaceholderPrefix} ${index + 1}`}
              className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-sm text-white outline-none focus:border-[var(--brand-accent)]"
            />
          </label>
        </div>
      ))}
    </div>
  )
}

function SelectableButton({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`rounded-xl border px-3 py-3 text-left text-sm transition ${
        selected
          ? "border-[var(--brand-accent)] bg-[var(--brand-accent)]/15 text-slate-100 shadow-[0_0_0_1px_rgba(103,232,249,0.25)]"
          : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
      }`}
    >
      {label}
    </button>
  )
}

function TypewriterQuestion({ text }: { text: string }) {
  const [displayed, setDisplayed] = useState("")

  useEffect(() => {
    let index = 0
    const intervalId = window.setInterval(() => {
      index += 1
      setDisplayed(text.slice(0, index))
      if (index >= text.length) window.clearInterval(intervalId)
    }, 18)

    return () => window.clearInterval(intervalId)
  }, [text])

  return (
    <h3 className="mt-2 min-h-[2rem] text-xl font-semibold tracking-tight text-white md:text-2xl" aria-label={text}>
      {displayed}
      <span className="ml-1 inline-block h-5 w-px translate-y-1 animate-pulse bg-[var(--brand-accent)]" aria-hidden="true" />
    </h3>
  )
}

function mergeInterview(savedInterview: BioInterviewData | null): BioInterviewData {
  if (!savedInterview || typeof savedInterview !== "object") return structuredClone(DEFAULT_INTERVIEW)

  const savedAchievements = savedInterview.achievements ?? DEFAULT_INTERVIEW.achievements

  return {
    ...structuredClone(DEFAULT_INTERVIEW),
    ...savedInterview,
    artistBasics: { ...DEFAULT_INTERVIEW.artistBasics, ...savedInterview.artistBasics },
    musicalBackground: { ...DEFAULT_INTERVIEW.musicalBackground, ...savedInterview.musicalBackground },
    creativeIdentity: { ...DEFAULT_INTERVIEW.creativeIdentity, ...savedInterview.creativeIdentity },
    creativeProcess: { ...DEFAULT_INTERVIEW.creativeProcess, ...savedInterview.creativeProcess },
    achievements: {
      ...DEFAULT_INTERVIEW.achievements,
      ...savedAchievements,
      pressCoverageDetails: normalizeStructuredLinks(savedAchievements.pressCoverageDetails, 3),
      awardsDetails: normalizeStructuredLinks(savedAchievements.awardsDetails, 3),
    },
    audienceConnection: { ...DEFAULT_INTERVIEW.audienceConnection, ...savedInterview.audienceConnection },
  }
}

function applyPrefills(
  data: BioInterviewData,
  profile: ArtistProfile,
  genres: string[],
  assessmentData: Partial<MusicianAssessmentData> | null
): BioInterviewData {
  const next = structuredClone(data)
  const themes = assessmentData?.musicThemes ?? []

  if (!next.artistBasics.artistName.trim()) next.artistBasics.artistName = profile.artist_name
  if (!next.artistBasics.artistType.trim()) next.artistBasics.artistType = normalizeArtistType(profile.artist_type)
  if (!next.artistBasics.musicDescription.trim()) {
    next.artistBasics.musicDescription = profile.short_bio?.trim() || genres.join(", ")
  }
  if (themes.length > 0) next.creativeIdentity.knownThemes = themes

  return next
}

function normalizeArtistType(artistType: string) {
  const lower = artistType.toLowerCase()
  if (lower.includes("band")) return "Band"
  if (lower.includes("duo")) return "Duo"
  if (lower.includes("collective")) return "Collective"
  return "Solo artist"
}

function shouldShowQuestion(question: BioInterviewQuestion, interview: BioInterviewData) {
  if (!question.conditionalDisplay) return true

  const condition = question.conditionalDisplay
  const value = getValue(interview, condition.sectionId as SectionId, condition.questionId)

  if (condition.operator === "equals") return value === condition.value
  if (condition.operator === "includes") return Array.isArray(value) && value.includes(String(condition.value))
  if (condition.operator === "one_of") return Array.isArray(condition.value) && condition.value.includes(String(value))
  return true
}

function isQuestionAnswered(question: BioInterviewQuestion, interview: BioInterviewData) {
  const value = getQuestionValue(interview, question)
  if (typeof value === "string") return hasMeaningfulText(value)
  if (typeof value === "boolean") return true
  if (Array.isArray(value)) {
    return value.some((item) => {
      if (typeof item === "string") return hasMeaningfulText(item)
      if (item && typeof item === "object") return hasMeaningfulInterviewData(item)
      return false
    })
  }
  return false
}

function getQuestionValue(interview: BioInterviewData, question: BioInterviewQuestion) {
  return getValue(interview, question.sectionId as SectionId, question.id)
}

function getValue(interview: BioInterviewData, sectionId: SectionId, questionId: string) {
  return (interview[sectionId] as Record<string, unknown>)[questionId]
}

function setQuestionValue(
  setInterview: React.Dispatch<React.SetStateAction<BioInterviewData>>,
  question: BioInterviewQuestion,
  value: unknown
) {
  setInterview((current) => ({
    ...current,
    [question.sectionId]: {
      ...current[question.sectionId as SectionId],
      [question.id]: value,
    },
  }))
}

function setAchievementField(
  setInterview: React.Dispatch<React.SetStateAction<BioInterviewData>>,
  field: "pressCoverageDetails" | "awardsDetails",
  value: StructuredLink[]
) {
  setInterview((current) => ({
    ...current,
    achievements: {
      ...current.achievements,
      [field]: value,
    },
  }))
}

function toggleArrayValue(
  setInterview: React.Dispatch<React.SetStateAction<BioInterviewData>>,
  question: BioInterviewQuestion,
  value: string
) {
  setInterview((current) => {
    const section = current[question.sectionId as SectionId] as Record<string, unknown>
    const currentValues = Array.isArray(section[question.id]) ? (section[question.id] as string[]) : []
    const nextValues = currentValues.includes(value)
      ? currentValues.filter((item) => item !== value)
      : value === "None yet"
        ? ["None yet"]
        : [...currentValues.filter((item) => item !== "None yet"), value]

    return {
      ...current,
      [question.sectionId]: {
        ...section,
        [question.id]: nextValues,
      },
    }
  })
}

function getAdditionalTextValue(interview: BioInterviewData, question: BioInterviewQuestion) {
  if (!question.additionalTextQuestion) return ""
  const section = interview[question.sectionId as SectionId] as Record<string, unknown>
  const value = section[question.additionalTextQuestion.id]
  return typeof value === "string" ? value : ""
}

function setAdditionalTextValue(
  setInterview: React.Dispatch<React.SetStateAction<BioInterviewData>>,
  question: BioInterviewQuestion,
  value: string
) {
  if (!question.additionalTextQuestion) return
  setInterview((current) => ({
    ...current,
    [question.sectionId]: {
      ...current[question.sectionId as SectionId],
      [question.additionalTextQuestion!.id]: value,
    },
  }))
}

function emptyStructuredLinks(rows = 3): StructuredLink[] {
  return Array.from({ length: rows }, () => ({ title: "", link: "" }))
}

function normalizeStructuredLinks(value: unknown, rows = 3): StructuredLink[] {
  if (Array.isArray(value)) {
    const normalized = value.slice(0, rows).map((item) => {
      if (item && typeof item === "object") {
        const entry = item as Record<string, unknown>
        return {
          title: typeof entry.title === "string" ? entry.title : "",
          link: typeof entry.link === "string" ? entry.link : "",
        }
      }

      if (typeof item === "string") {
        return { title: item, link: "" }
      }

      return { title: "", link: "" }
    })

    return [...normalized, ...emptyStructuredLinks(rows - normalized.length)].slice(0, rows)
  }

  if (typeof value === "string" && value.trim()) {
    return [{ title: value, link: "" }, ...emptyStructuredLinks(rows - 1)].slice(0, rows)
  }

  return emptyStructuredLinks(rows)
}

function getInlineFollowUpValue(interview: BioInterviewData, question: BioInterviewQuestion) {
  if (!question.inlineFollowUp) return ""
  const section = interview[question.sectionId as SectionId] as Record<string, unknown>
  const value = section[question.inlineFollowUp.id]
  return typeof value === "string" ? value : ""
}

function setInlineFollowUpValue(
  setInterview: React.Dispatch<React.SetStateAction<BioInterviewData>>,
  question: BioInterviewQuestion,
  value: string
) {
  if (!question.inlineFollowUp) return
  setInterview((current) => ({
    ...current,
    [question.sectionId]: {
      ...current[question.sectionId as SectionId],
      [question.inlineFollowUp!.id]: value,
    },
  }))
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

function getRemainingRegenerations(entries: string[]) {
  return Math.max(5 - normalizeTimestampList(entries, Date.now() - 24 * 60 * 60 * 1000).length, 0)
}
