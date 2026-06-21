import { SupabaseClient } from "@supabase/supabase-js"

type GenerateReleaseTasksInput = {
  client: SupabaseClient
  releaseId: string
  userId: string
  releaseDate: string
}

type ReleaseTaskTemplate = {
  task_code: string
  title: string
  description: string | null
  recommended_day: number
  sort_order: number
  priority: "critical" | "important" | "optional" | string | null
  is_active: boolean | null
  is_auto_generated: boolean | null
  milestone_number: number | null
  milestone_name: string | null
  depends_on_task_code: string | null
  content_pool_type: "prerelease" | "release_day" | "postrelease" | string | null
  icon_name: string | null
}

type ExistingGeneratedTask = {
  task_code: string | null
  status: string
  completed_at: string | null
}

type ReleaseForGeneration = {
  id: string
  audio_storage_path: string | null
}

type GeneratedTaskInsert = {
  release_id: string
  user_id: string
  title: string
  description: string | null
  task_type: "automatic" | "manual"
  status: "pending" | "completed"
  due_date: string
  completed_at?: string | null
  sort_order: number
  task_code: string
  milestone_number: number | null
  milestone_name: string | null
  priority: string | null
  depends_on_task_code: string | null
  content_pool_type: string | null
  icon_name: string | null
  updated_at: string
}

export type GenerateReleaseTasksResult = {
  generated: boolean
  daysUntilRelease: number
  insertedCount: number
  message: string
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

export async function generateReleaseTasks({
  client,
  releaseId,
  userId,
  releaseDate,
}: GenerateReleaseTasksInput): Promise<GenerateReleaseTasksResult> {
  const today = startOfLocalDay(new Date())
  const releaseDay = parseLocalDate(releaseDate)

  if (!releaseDay) {
    throw new Error("A valid release_date is required to generate release tasks.")
  }

  const daysUntilRelease = Math.ceil((releaseDay.getTime() - today.getTime()) / MS_PER_DAY)

  if (daysUntilRelease < 3) {
    return {
      generated: false,
      daysUntilRelease,
      insertedCount: 0,
      message: "Release date must be at least 3 days away to generate a timeline.",
    }
  }

  const { data: release, error: releaseError } = await client
    .from("releases")
    .select("id, audio_storage_path")
    .eq("id", releaseId)
    .eq("user_id", userId)
    .maybeSingle()

  if (releaseError) {
    throw new Error(releaseError.message)
  }

  if (!release) {
    throw new Error("Release not found for the authenticated user.")
  }

  const { data: templates, error: templatesError } = await client
    .from("release_task_templates")
    .select("task_code, title, description, recommended_day, sort_order, priority, is_active, is_auto_generated, milestone_number, milestone_name, depends_on_task_code, content_pool_type, icon_name")
    .eq("is_active", true)
    .order("sort_order", { ascending: true })

  if (templatesError) {
    throw new Error(templatesError.message)
  }

  const selectedTemplates = selectTemplatesForCampaign(
    (templates ?? []) as unknown as ReleaseTaskTemplate[],
    daysUntilRelease
  )

  await backfillLegacyTaskCodes(client, releaseId, userId)

  const { data: existingTasks, error: existingError } = await client
    .from("release_tasks")
    .select("task_code, status, completed_at")
    .eq("release_id", releaseId)
    .eq("user_id", userId)
    .not("task_code", "is", null)

  if (existingError) {
    throw new Error(existingError.message)
  }

  const completedByTaskCode = new Map<string, ExistingGeneratedTask>()
  ;((existingTasks ?? []) as unknown as ExistingGeneratedTask[]).forEach((task) => {
    if (task.task_code && task.status === "completed") {
      completedByTaskCode.set(task.task_code, task)
    }
  })

  const { error: deleteError } = await client
    .from("release_tasks")
    .delete()
    .eq("release_id", releaseId)
    .eq("user_id", userId)
    .not("task_code", "is", null)

  if (deleteError) {
    throw new Error(deleteError.message)
  }

  const releaseRow = release as unknown as ReleaseForGeneration
  const insertedTasks = selectedTemplates.map((template, index) => {
    const preservedCompletedTask = completedByTaskCode.get(template.task_code)
    const uploadAlreadyComplete = template.task_code === "upload_track" && Boolean(releaseRow.audio_storage_path)
    const completed = Boolean(preservedCompletedTask) || uploadAlreadyComplete

    return {
      release_id: releaseId,
      user_id: userId,
      title: template.title,
      description: template.description,
      task_type: template.is_auto_generated ? "automatic" : "manual",
      status: completed ? "completed" : "pending",
      due_date: calculateDueDate(releaseDay, today, template.recommended_day),
      completed_at: completed ? preservedCompletedTask?.completed_at ?? new Date().toISOString() : null,
      sort_order: template.sort_order ?? index + 1,
      task_code: template.task_code,
      milestone_number: template.milestone_number,
      milestone_name: template.milestone_name,
      priority: template.priority,
      depends_on_task_code: template.depends_on_task_code,
      content_pool_type: template.content_pool_type,
      icon_name: template.icon_name,
      updated_at: new Date().toISOString(),
    } satisfies GeneratedTaskInsert
  })

  if (insertedTasks.length === 0) {
    return {
      generated: true,
      daysUntilRelease,
      insertedCount: 0,
      message: "No active release task templates matched this campaign window.",
    }
  }

  const { error: insertError } = await client
    .from("release_tasks")
    .insert(insertedTasks)

  if (insertError) {
    throw new Error(insertError.message)
  }

  return {
    generated: true,
    daysUntilRelease,
    insertedCount: insertedTasks.length,
    message: `Generated ${insertedTasks.length} release tasks.`,
  }
}

async function backfillLegacyTaskCodes(client: SupabaseClient, releaseId: string, userId: string) {
  const legacyTasks = [
    {
      title: "Upload release",
      task_code: "upload_track",
      milestone_number: 0,
      milestone_name: "Setup",
      priority: "critical",
      depends_on_task_code: null,
      content_pool_type: null,
      icon_name: "Upload",
    },
    {
      title: "Retrieve track data",
      task_code: "retrieve_track_data",
      milestone_number: 0,
      milestone_name: "Setup",
      priority: "critical",
      depends_on_task_code: "upload_track",
      content_pool_type: null,
      icon_name: "AudioLines",
    },
  ]

  for (const task of legacyTasks) {
    const { error } = await client
      .from("release_tasks")
      .update({
        task_code: task.task_code,
        milestone_number: task.milestone_number,
        milestone_name: task.milestone_name,
        priority: task.priority,
        depends_on_task_code: task.depends_on_task_code,
        content_pool_type: task.content_pool_type,
        icon_name: task.icon_name,
      })
      .eq("release_id", releaseId)
      .eq("user_id", userId)
      .eq("title", task.title)
      .is("task_code", null)

    if (error) {
      throw new Error(error.message)
    }
  }
}

function selectTemplatesForCampaign(templates: ReleaseTaskTemplate[], daysUntilRelease: number): ReleaseTaskTemplate[] {
  const config = getCampaignConfig(daysUntilRelease)
  const nonContentTemplates = templates.filter((template) => !template.content_pool_type)
  const contentTemplates = templates.filter((template) => Boolean(template.content_pool_type))

  const selectedNonContent = nonContentTemplates.filter((template) => {
    if (template.priority === "critical") return true
    if (template.priority === "important") return config.includeImportant
    if (template.priority === "optional") return config.includeOptional
    return false
  })

  return [
    ...selectedNonContent,
    ...selectContentPool(contentTemplates, "prerelease", config.prereleaseContentCount),
    ...selectContentPool(contentTemplates, "release_day", config.releaseDayContentCount),
    ...selectContentPool(contentTemplates, "postrelease", config.postreleaseContentCount),
  ].sort((first, second) => first.sort_order - second.sort_order)
}

function getCampaignConfig(daysUntilRelease: number) {
  if (daysUntilRelease >= 21) {
    return {
      includeImportant: true,
      includeOptional: true,
      prereleaseContentCount: 6,
      releaseDayContentCount: 1,
      postreleaseContentCount: 3,
    }
  }

  if (daysUntilRelease >= 14) {
    return {
      includeImportant: true,
      includeOptional: false,
      prereleaseContentCount: 4,
      releaseDayContentCount: 1,
      postreleaseContentCount: 2,
    }
  }

  if (daysUntilRelease >= 7) {
    return {
      includeImportant: true,
      includeOptional: false,
      prereleaseContentCount: 3,
      releaseDayContentCount: 1,
      postreleaseContentCount: 1,
    }
  }

  return {
    includeImportant: false,
    includeOptional: false,
    prereleaseContentCount: 2,
    releaseDayContentCount: 1,
    postreleaseContentCount: 1,
  }
}

function selectContentPool(
  templates: ReleaseTaskTemplate[],
  contentPoolType: "prerelease" | "release_day" | "postrelease",
  count: number
): ReleaseTaskTemplate[] {
  return templates
    .filter((template) => template.content_pool_type === contentPoolType)
    .slice(0, count)
}

function calculateDueDate(releaseDay: Date, today: Date, recommendedDay: number): string {
  const dueDate = new Date(releaseDay)
  dueDate.setDate(dueDate.getDate() + recommendedDay)

  if (dueDate < today) {
    return formatLocalDate(today)
  }

  return formatLocalDate(dueDate)
}

function parseLocalDate(value: string): Date | null {
  const [year, month, day] = value.split("-").map(Number)

  if (!year || !month || !day) {
    return null
  }

  return new Date(year, month - 1, day)
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function formatLocalDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")

  return `${year}-${month}-${day}`
}
