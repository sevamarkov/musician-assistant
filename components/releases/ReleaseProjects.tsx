"use client"

import Link from "next/link"
import { FormEvent, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  RELEASE_AUDIO_BUCKET,
  buildReleaseSlugWithId,
  buildReleaseSlug,
  buildUniqueReleaseSlug,
  formatReleaseDate,
  getBetaReleaseProjectAllowance,
  isMp3File,
  mapReleaseInsertError,
  sanitizeStorageFilename,
} from "@/lib/releases"
import { supabase } from "@/lib/supabase"
import type { ArtistUserRole } from "@/lib/releases"
import { ReleaseProject } from "@/types/release"

type ReleaseTaskStatusContext = {
  release_id: string
  task_code: string | null
  task_type: string | null
  status: string | null
  sort_order: number | null
  due_date: string | null
  milestone_number: number | null
  milestone_name: string | null
  depends_on_task_code: string | null
}

type ReleaseProjectsProps = {
  userId: string
  artistId?: string | null
  userRole?: ArtistUserRole | string | null
  locked?: boolean
  releases: ReleaseProject[]
  loading: boolean
  errorMessage: string
  onCreated: (release: ReleaseProject) => void
  onDeleted: (releaseId: string) => void
}

export default function ReleaseProjects({
  userId,
  artistId,
  userRole,
  locked = false,
  releases,
  loading,
  errorMessage,
  onCreated,
  onDeleted,
}: ReleaseProjectsProps) {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [title, setTitle] = useState("")
  const [releaseDate, setReleaseDate] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState("")
  const [deleteError, setDeleteError] = useState("")
  const [deletingReleaseId, setDeletingReleaseId] = useState<string | null>(null)
  const [releaseStatusLabels, setReleaseStatusLabels] = useState<Record<string, string>>({})
  const betaAllowance = getBetaReleaseProjectAllowance(userRole, releases)
  const createDisabledReason = betaAllowance?.disabledReason ?? ""
  const createDisabled = Boolean(createDisabledReason)

  useEffect(() => {
    let active = true
    const releaseIds = releases.map((release) => release.id)

    if (releaseIds.length === 0) {
      const timer = window.setTimeout(() => {
        setReleaseStatusLabels({})
      }, 0)
      return () => {
        window.clearTimeout(timer)
        active = false
      }
    }

    const loadReleaseTaskStatuses = async () => {
      const { data, error } = await supabase
        .from("release_tasks")
        .select("release_id, task_code, task_type, status, sort_order, due_date, milestone_number, milestone_name, depends_on_task_code")
        .eq("user_id", userId)
        .in("release_id", releaseIds)
        .order("due_date", { ascending: true })
        .order("sort_order", { ascending: true })

      if (!active) return

      if (error) {
        console.warn("Could not load release task statuses:", error.message)
        setReleaseStatusLabels({})
        return
      }

      setReleaseStatusLabels(buildReleaseStatusLabels((data ?? []) as ReleaseTaskStatusContext[]))
    }

    loadReleaseTaskStatuses()

    return () => {
      active = false
    }
  }, [releases, userId])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError("")

    if (createDisabledReason) {
      setFormError(createDisabledReason)
      setShowForm(false)
      return
    }

    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setFormError("Add a release title.")
      return
    }

    if (!releaseDate) {
      setFormError("Choose a release date.")
      return
    }

    if (!file) {
      setFormError("Choose an MP3 file.")
      return
    }

    if (!isMp3File(file)) {
      setFormError("Choose a valid MP3 file no larger than 100 MB.")
      return
    }

    setSubmitting(true)

    const releaseId = crypto.randomUUID()
    const baseSlug = buildReleaseSlug(trimmedTitle)
    const { data: existingRelease, error: slugError } = await supabase
      .from("releases")
      .select("id")
      .eq("user_id", userId)
      .eq("slug", baseSlug)
      .maybeSingle()

    if (slugError) {
      setFormError(`Could not check release slug: ${slugError.message}`)
      setSubmitting(false)
      return
    }

    const slug = buildUniqueReleaseSlug(baseSlug, releaseId, Boolean(existingRelease))
    const { data: release, error: insertError } = await supabase
      .from("releases")
      .insert({
        id: releaseId,
        user_id: userId,
        artist_id: artistId ?? null,
        title: trimmedTitle,
        slug,
        status: "draft",
        release_date: releaseDate,
        audio_original_filename: file.name,
        audio_file_size: file.size,
      })
      .select("*")
      .single()

    if (insertError || !release) {
      const friendlyInsertError = mapReleaseInsertError(insertError)
      if (friendlyInsertError) {
        setFormError(friendlyInsertError)
        setShowForm(false)
        setSubmitting(false)
        return
      }

      if (insertError?.code !== "23505" || slug !== baseSlug) {
        setFormError(`Could not create release: ${insertError?.message ?? "No release returned."}`)
        setSubmitting(false)
        return
      }

      const fallbackSlug = buildReleaseSlugWithId(baseSlug, releaseId)
      const { data: fallbackRelease, error: fallbackInsertError } = await supabase
        .from("releases")
        .insert({
          id: releaseId,
          user_id: userId,
          artist_id: artistId ?? null,
          title: trimmedTitle,
          slug: fallbackSlug,
          status: "draft",
          release_date: releaseDate,
          audio_original_filename: file.name,
          audio_file_size: file.size,
        })
        .select("*")
        .single()

      if (fallbackInsertError || !fallbackRelease) {
        const friendlyFallbackInsertError = mapReleaseInsertError(fallbackInsertError)
        if (friendlyFallbackInsertError) {
          setFormError(friendlyFallbackInsertError)
          setShowForm(false)
          setSubmitting(false)
          return
        }

        setFormError(`Could not create release: ${fallbackInsertError?.message ?? "No release returned."}`)
        setSubmitting(false)
        return
      }

      await uploadReleaseAudio(fallbackRelease as ReleaseProject, file)
      return
    }

    await uploadReleaseAudio(release as ReleaseProject, file)
  }

  const uploadReleaseAudio = async (savedRelease: ReleaseProject, audioFile: File) => {
    const storagePath = `${userId}/${savedRelease.id}/${sanitizeStorageFilename(audioFile.name)}`
    const { error: uploadError } = await supabase.storage
      .from(RELEASE_AUDIO_BUCKET)
      .upload(storagePath, audioFile, {
        contentType: "audio/mpeg",
        upsert: false,
      })

    if (uploadError) {
      await supabase.from("releases").delete().eq("id", savedRelease.id).eq("user_id", userId)
      setFormError(`Audio upload failed: ${uploadError.message}`)
      setSubmitting(false)
      return
    }

    const { data: updatedRelease, error: updateError } = await supabase
      .from("releases")
      .update({
        audio_storage_path: storagePath,
        audio_original_filename: audioFile.name,
        audio_file_size: audioFile.size,
        updated_at: new Date().toISOString(),
      })
      .eq("id", savedRelease.id)
      .eq("user_id", userId)
      .select("*")
      .single()

    if (updateError || !updatedRelease) {
      await Promise.all([
        supabase.storage.from(RELEASE_AUDIO_BUCKET).remove([storagePath]),
        supabase.from("releases").delete().eq("id", savedRelease.id).eq("user_id", userId),
      ])
      setFormError(`Audio uploaded, but the release could not be saved: ${updateError?.message ?? "No release returned."}`)
      setSubmitting(false)
      return
    }

    const savedUpdatedRelease = updatedRelease as ReleaseProject
    const tasksCreated = await createInitialReleaseTasks(savedUpdatedRelease.id)

    if (!tasksCreated) {
      setSubmitting(false)
      return
    }

    if (savedUpdatedRelease.release_date) {
      const generated = await generateReleaseTasks(savedUpdatedRelease.id)

      if (!generated) {
        setSubmitting(false)
        return
      }
    }

    onCreated(savedUpdatedRelease)
    sessionStorage.setItem(`release-project-show-top:${savedUpdatedRelease.id}`, "true")
    router.push(`/dashboard/releases/${savedUpdatedRelease.slug}`)
  }

  const generateReleaseTasks = async (releaseId: string) => {
    const response = await fetch("/api/releases/generate-tasks", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ releaseId }),
    })
    const result = await response.json().catch(() => null)

    if (!response.ok || !result?.success) {
      setFormError(result?.error ?? result?.message ?? "Release created, but timeline tasks could not be generated.")
      return false
    }

    return true
  }

  const createInitialReleaseTasks = async (releaseId: string) => {
    const now = new Date()
    const uploadDate = formatLocalDate(now)
    const completedAt = now.toISOString()

    const { error } = await supabase.from("release_tasks").insert([
      {
        release_id: releaseId,
        user_id: userId,
        title: "Upload release",
        description: "Audio file uploaded to ReleaseBud.",
        task_type: "automatic",
        status: "completed",
        due_date: uploadDate,
        completed_at: completedAt,
        sort_order: 1,
        task_code: "upload_track",
        milestone_number: 0,
        milestone_name: "Setup",
        priority: "critical",
        depends_on_task_code: null,
        content_pool_type: null,
        icon_name: "Upload",
      },
      {
        release_id: releaseId,
        user_id: userId,
        title: "Retrieve track data",
        description: "Analyze the uploaded track and retrieve metadata such as BPM, key, mood, energy, and danceability.",
        task_type: "triggered",
        status: "pending",
        due_date: uploadDate,
        sort_order: 2,
        task_code: "retrieve_track_data",
        milestone_number: 0,
        milestone_name: "Setup",
        priority: "critical",
        depends_on_task_code: "upload_track",
        content_pool_type: null,
        icon_name: "AudioLines",
      },
    ])

    if (error) {
      setFormError(`Release created, but timeline tasks could not be created: ${error.message}`)
      return false
    }

    return true
  }

  const deleteRelease = async (release: ReleaseProject) => {
    const confirmed = window.confirm(`Delete "${release.title}" and all of its project data? This cannot be undone.`)
    if (!confirmed) return

    setDeleteError("")
    setDeletingReleaseId(release.id)

    const response = await fetch("/api/releases/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ releaseId: release.id }),
    })
    const result = await response.json().catch(() => null)

    setDeletingReleaseId(null)

    if (!response.ok || !result?.success) {
      setDeleteError(result?.error ?? "Could not delete release.")
      return
    }

    if (result.cleanupPending) {
      setDeleteError("Release deleted. Some old files are queued for manual cleanup.")
    }

    onDeleted(release.id)
  }

  const openCreateForm = () => {
    if (createDisabledReason) {
      setFormError(createDisabledReason)
      setShowForm(false)
      return
    }

    setFormError("")
    setShowForm(true)
  }

  if (locked) {
    return (
      <section
        aria-disabled="true"
        className="rounded-2xl border border-white/8 bg-slate-950/45 p-5 opacity-55 shadow-[0_18px_50px_rgba(0,0,0,0.25)] grayscale backdrop-blur"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Projects</p>
            <h2 className="mt-1 text-2xl font-semibold text-slate-300">Release Projects</h2>
          </div>
          <button
            type="button"
            disabled
            className="inline-flex cursor-not-allowed items-center justify-center rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-slate-500"
          >
            Create New Release
          </button>
        </div>

        <div className="mt-5 rounded-xl border border-dashed border-white/12 bg-white/[0.02] p-5">
          <p className="font-medium text-slate-400">Complete your artist foundation to unlock release projects.</p>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Finish Artist Assessment, Colors, Logo, and Biography first.
          </p>
        </div>
      </section>
    )
  }

  return (
    <section className="rounded-2xl border border-white/12 bg-slate-950/70 p-5 shadow-[0_18px_50px_rgba(0,0,0,0.35)] backdrop-blur">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--brand-accent,#FFD84D)]">Projects</p>
          <h2 className="mt-1 text-2xl font-semibold text-white">Release Projects</h2>
        </div>
        <button
          type="button"
          onClick={() => {
            if (showForm) {
              setShowForm(false)
              return
            }

            openCreateForm()
          }}
          disabled={createDisabled}
          title={createDisabledReason || undefined}
          className="inline-flex items-center justify-center rounded-lg border border-[var(--brand-accent,#FFD84D)]/35 bg-[var(--brand-accent,#FFD84D)] px-4 py-2 text-sm font-semibold text-[var(--brand-accent-foreground,#0F172A)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:brightness-100"
        >
          {showForm ? "Close Form" : "Create New Release"}
        </button>
      </div>

      {betaAllowance && (
        <div className="mt-4 rounded-lg border border-cyan-200/20 bg-cyan-300/10 px-4 py-3 text-sm text-cyan-50">
          <p className="font-semibold">{betaAllowance.statusText}</p>
          {betaAllowance.disabledReason && (
            <p className="mt-1 text-cyan-100/80">{betaAllowance.disabledReason}</p>
          )}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="mt-5 grid gap-4 rounded-xl border border-white/12 bg-white/[0.04] p-4 md:grid-cols-2 md:items-end xl:grid-cols-4">
          <label className="block">
            <span className="text-sm font-medium text-slate-200">Release / track title</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              disabled={submitting}
              className="mt-2 h-12 w-full rounded-lg border border-white/15 bg-slate-950/80 px-3 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-[var(--brand-accent,#FFD84D)]"
              placeholder="Midnight Demo"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-200">Release date</span>
            <input
              type="date"
              value={releaseDate}
              onChange={(event) => setReleaseDate(event.target.value)}
              disabled={submitting}
              required
              className="mt-2 h-12 w-full rounded-lg border border-white/15 bg-slate-950/80 px-3 text-sm text-white outline-none transition [color-scheme:dark] focus:border-[var(--brand-accent,#FFD84D)]"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-200">Audio file</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,audio/mpeg"
              disabled={submitting}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              className="mt-2 h-12 w-full rounded-lg border border-white/15 bg-slate-950/80 px-2 py-1.5 text-sm text-slate-200 file:mr-3 file:h-8 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:text-sm file:font-medium file:text-white"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-12 items-center justify-center rounded-lg border border-transparent bg-[linear-gradient(#080B16,#080B16)_padding-box,linear-gradient(90deg,var(--brand-primary,#00F5FF),var(--brand-secondary,#6C63FF),var(--brand-accent,#FFD84D))_border-box] px-4 text-sm font-bold text-white shadow-[0_0_24px_color-mix(in_srgb,var(--brand-primary,#00F5FF)_32%,transparent),0_12px_28px_rgba(0,0,0,0.35)] transition hover:-translate-y-0.5 hover:brightness-125 hover:shadow-[0_0_32px_color-mix(in_srgb,var(--brand-accent,#FFD84D)_42%,transparent),0_16px_34px_rgba(0,0,0,0.4)] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 md:col-span-2 xl:col-span-1"
          >
            {submitting ? "Creating..." : "Create Project"}
          </button>

          {formError && <p className="text-sm text-red-300 md:col-span-2 xl:col-span-4">{formError}</p>}
        </form>
      )}

      {errorMessage && <p className="mt-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{errorMessage}</p>}
      {deleteError && <p className="mt-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{deleteError}</p>}

      <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <button
          type="button"
          onClick={openCreateForm}
          disabled={createDisabled}
          title={createDisabledReason || undefined}
          className="min-h-44 rounded-xl border border-dashed border-[var(--brand-accent,#FFD84D)]/45 bg-white/[0.03] p-5 text-left transition hover:border-[var(--brand-accent,#FFD84D)] hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:border-[var(--brand-accent,#FFD84D)]/45 disabled:hover:bg-white/[0.03]"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--brand-accent,#FFD84D)] text-xl font-semibold text-[var(--brand-accent-foreground,#0F172A)]">+</span>
          <span className="mt-4 block text-lg font-semibold text-white">Create New Release</span>
          <span className="mt-2 block text-sm leading-6 text-slate-400">Start a dedicated workspace for a new track or release.</span>
        </button>

        {loading && (
          <div className="min-h-44 rounded-xl border border-white/12 bg-white/[0.04] p-5 text-sm text-slate-300">
            Loading releases...
          </div>
        )}

        {!loading && releases.map((release) => (
          <article
            key={release.id}
            className="relative min-h-44 rounded-xl border border-white/12 bg-white/[0.05] p-5 transition hover:-translate-y-0.5 hover:border-[var(--brand-accent,#FFD84D)]/55 hover:bg-white/[0.08]"
          >
            <div className="flex items-start justify-between gap-3">
              <Link href={`/dashboard/releases/${release.slug}`} className="min-w-0 flex-1">
                <h3 className="truncate text-lg font-semibold text-white">{release.title}</h3>
              </Link>
              <button
                type="button"
                onClick={() => deleteRelease(release)}
                disabled={deletingReleaseId === release.id}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-300/25 bg-red-500/10 text-red-200 transition hover:border-red-300/45 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                aria-label={`Delete ${release.title}`}
                title="Delete release project"
              >
                <TrashIcon />
              </button>
            </div>
            <dl className="mt-5 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Release date</dt>
                <dd className="text-right text-slate-100">{formatReleaseDate(release.release_date)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-400">Status</dt>
                <dd className="text-right">
                  <span className="rounded-full border border-white/15 bg-slate-950/70 px-2.5 py-1 text-xs font-medium capitalize text-slate-200">
                    {releaseStatusLabels[release.id] ?? formatReleaseStatusLabel(release.status)}
                  </span>
                </dd>
              </div>
            </dl>
            <Link href={`/dashboard/releases/${release.slug}`} className="mt-5 inline-flex text-xs font-semibold uppercase tracking-[0.18em] text-[var(--brand-accent,#FFD84D)]">
              Open project
            </Link>
            {deletingReleaseId === release.id && <p className="mt-3 text-xs text-slate-400">Deleting project...</p>}
          </article>
        ))}
      </div>
    </section>
  )
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M6 6l1 16h10l1-16" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  )
}

function buildReleaseStatusLabels(tasks: ReleaseTaskStatusContext[]): Record<string, string> {
  const tasksByRelease = tasks.reduce<Record<string, ReleaseTaskStatusContext[]>>((groups, task) => {
    const releaseTasks = groups[task.release_id] ?? []
    return {
      ...groups,
      [task.release_id]: [...releaseTasks, task],
    }
  }, {})

  return Object.fromEntries(
    Object.entries(tasksByRelease).flatMap(([releaseId, releaseTasks]) => {
      const nextTask = getNextAvailableTask(releaseTasks)
      const label = nextTask?.milestone_name?.trim()

      return label ? [[releaseId, stripMilestonePrefix(label)]] : []
    })
  )
}

function getNextAvailableTask(tasks: ReleaseTaskStatusContext[]): ReleaseTaskStatusContext | null {
  const taskByCode = new Map(
    tasks
      .filter((task) => task.task_code)
      .map((task) => [task.task_code as string, task])
  )

  return [...tasks]
    .filter((task) => task.status !== "completed")
    .filter((task) => task.task_type !== "automatic")
    .filter((task) => {
      if (!task.depends_on_task_code) return true
      return taskByCode.get(task.depends_on_task_code)?.status === "completed"
    })
    .sort(compareReleaseTasks)[0] ?? null
}

function compareReleaseTasks(a: ReleaseTaskStatusContext, b: ReleaseTaskStatusContext): number {
  return compareNullableDate(a.due_date, b.due_date) ||
    (a.milestone_number ?? Number.MAX_SAFE_INTEGER) - (b.milestone_number ?? Number.MAX_SAFE_INTEGER) ||
    (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER)
}

function compareNullableDate(a: string | null, b: string | null): number {
  if (a && b) return a.localeCompare(b)
  if (a) return -1
  if (b) return 1
  return 0
}

function stripMilestonePrefix(value: string): string {
  return value.replace(/^\s*\d+[\).\s-]+/, "").trim()
}

function formatReleaseStatusLabel(value: string | null | undefined): string {
  return stripMilestonePrefix(value || "draft")
}

function formatLocalDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")

  return `${year}-${month}-${day}`
}
