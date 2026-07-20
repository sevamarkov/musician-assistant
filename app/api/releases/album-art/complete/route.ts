import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const runtime = "nodejs"

const ALBUM_ART_TASK_CODE = "create_album_art"
const RELEASE_ARTWORK_BUCKET = "release-artwork"

type AlbumArtTaskRow = {
  id: string
  release_id: string
  user_id: string
  task_code: string | null
  ai_output: string | null
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const taskId = typeof body?.taskId === "string" ? body.taskId.trim() : ""
    const promptText = typeof body?.promptText === "string" ? body.promptText.trim() : ""
    const selectedStoragePath = typeof body?.selectedStoragePath === "string" ? body.selectedStoragePath.trim() : ""
    const tempStoragePaths: string[] = Array.isArray(body?.tempStoragePaths)
      ? body.tempStoragePaths.filter((path: unknown): path is string => typeof path === "string")
      : []

    if (!taskId || !selectedStoragePath) {
      return NextResponse.json(
        { success: false, error: "Missing taskId or selected artwork path." },
        { status: 400 }
      )
    }

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll()
          },
          setAll() {
            return
          },
        },
      }
    )

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: authError?.message ?? "Unauthorized." },
        { status: 401 }
      )
    }

    const { data: task, error: taskError } = await supabaseAdmin
      .from("release_tasks")
      .select("id, release_id, user_id, task_code, ai_output")
      .eq("id", taskId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (taskError) {
      return NextResponse.json(
        { success: false, error: taskError.message },
        { status: 500 }
      )
    }

    const albumArtTask = task as AlbumArtTaskRow | null

    if (!albumArtTask || albumArtTask.task_code !== ALBUM_ART_TASK_CODE) {
      return NextResponse.json(
        { success: false, error: "Album art task not found." },
        { status: 404 }
      )
    }

    const userReleasePrefix = `${user.id}/${albumArtTask.release_id}/artwork/`

    if (!selectedStoragePath.startsWith(userReleasePrefix)) {
      return NextResponse.json(
        { success: false, error: "Selected artwork path is not valid for this release." },
        { status: 400 }
      )
    }

    const finalStoragePath = `${user.id}/${albumArtTask.release_id}/artwork/final-${crypto.randomUUID()}.webp`

    const { error: copyError } = await supabaseAdmin.storage
      .from(RELEASE_ARTWORK_BUCKET)
      .copy(selectedStoragePath, finalStoragePath)

    if (copyError) {
      return NextResponse.json(
        { success: false, error: `Could not finalize artwork: ${copyError.message}` },
        { status: 500 }
      )
    }

    const now = new Date().toISOString()
    const { data: updatedTask, error: updateError } = await supabaseAdmin
      .from("release_tasks")
      .update({
        user_input: promptText || null,
        ai_output: finalStoragePath,
        status: "completed",
        completed_at: now,
        updated_at: now,
      })
      .eq("id", albumArtTask.id)
      .eq("user_id", user.id)
      .select("id, release_id, user_id, title, description, task_type, status, due_date, completed_at, sort_order, task_code, milestone_number, milestone_name, priority, depends_on_task_code, content_pool_type, icon_name, user_input, ai_output, generation_attempt_log, created_at, updated_at")
      .single()

    if (updateError || !updatedTask) {
      await supabaseAdmin.storage.from(RELEASE_ARTWORK_BUCKET).remove([finalStoragePath])
      return NextResponse.json(
        { success: false, error: updateError?.message ?? "Could not update album art task." },
        { status: 500 }
      )
    }

    const cleanupPaths = tempStoragePaths
      .filter((path: string) => path.startsWith(`${userReleasePrefix}temp/`))
    if (albumArtTask.ai_output?.startsWith(userReleasePrefix) && albumArtTask.ai_output !== finalStoragePath) {
      cleanupPaths.push(albumArtTask.ai_output)
    }

    if (cleanupPaths.length > 0) {
      await supabaseAdmin.storage.from(RELEASE_ARTWORK_BUCKET).remove(cleanupPaths)
    }

    const { data: signedUrlData } = await supabaseAdmin.storage
      .from(RELEASE_ARTWORK_BUCKET)
      .createSignedUrl(finalStoragePath, 60 * 60)

    return NextResponse.json({
      success: true,
      task: updatedTask,
      finalStoragePath,
      signedUrl: signedUrlData?.signedUrl ?? null,
    })
  } catch (error) {
    console.error("Album art completion failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not complete album art task." },
      { status: 500 }
    )
  }
}
