export type ReleaseStatus = "draft" | "planning" | "ready" | "released"

export type ReleaseProject = {
  id: string
  user_id: string
  artist_id: string | null
  title: string
  slug: string
  status: ReleaseStatus | string
  release_date: string | null
  audio_storage_path: string | null
  audio_original_filename: string | null
  audio_file_size: number | null
  duration_seconds?: number | null
  bpm?: number | null
  musical_key?: string | null
  energy?: number | null
  danceability?: number | null
  mood?: string | null
  genre_guess?: string | null
  created_at: string | null
  updated_at: string | null
}

export type ReleaseInsert = {
  user_id: string
  artist_id?: string | null
  title: string
  slug: string
  status: ReleaseStatus
  audio_original_filename?: string | null
  audio_file_size?: number | null
}

export type ReleaseTaskType = "automatic" | "manual" | "triggered"
export type ReleaseTaskStatus = "pending" | "completed"

export type ReleaseTask = {
  id: string
  release_id: string
  user_id: string
  title: string
  description: string | null
  task_type: ReleaseTaskType | string
  status: ReleaseTaskStatus | string
  due_date: string
  completed_at: string | null
  sort_order: number
  task_code: string | null
  milestone_number: number | null
  milestone_name: string | null
  priority: string | null
  depends_on_task_code: string | null
  content_pool_type: string | null
  icon_name: string | null
  user_input: string | null
  ai_output: string | null
  generation_attempt_log: unknown
  created_at: string | null
  updated_at: string | null
}

export type CyaniteAnalysisJobStatus =
  | "uploading"
  | "processing"
  | "cyanite_received"
  | "normalizing"
  | "normalized"
  | "completed"
  | "failed"

export type CyaniteAnalysisJob = {
  id: string
  release_id: string
  task_id: string
  status: CyaniteAnalysisJobStatus
  error_message: string | null
  started_at: string
  finished_at: string | null
  updated_at: string
}
