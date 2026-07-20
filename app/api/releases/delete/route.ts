import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase-admin"

const RELEASE_BUCKETS = ["release-audio", "release-artwork", "release-canvas", "release-content-mockups"] as const

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const releaseId = typeof body?.releaseId === "string" ? body.releaseId.trim() : ""
  if (!releaseId) return NextResponse.json({ success: false, error: "Missing release id." }, { status: 400 })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { cookies: { getAll: () => request.cookies.getAll(), setAll: () => undefined } }
  )
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ success: false, error: "Unauthorized." }, { status: 401 })

  const { data: release, error: releaseError } = await supabaseAdmin
    .from("releases")
    .select("id")
    .eq("id", releaseId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (releaseError || !release) {
    return NextResponse.json({ success: false, error: releaseError ? "Could not verify release ownership." : "Release not found." }, { status: releaseError ? 500 : 404 })
  }

  const { error: deleteError } = await supabaseAdmin
    .from("releases")
    .delete()
    .eq("id", releaseId)
    .eq("user_id", user.id)

  if (deleteError) {
    return NextResponse.json({ success: false, error: "Could not delete the release." }, { status: 500 })
  }

  const prefix = `${user.id}/${releaseId}`
  const cleanupErrors: string[] = []

  await Promise.all(RELEASE_BUCKETS.map(async (bucket) => {
    try {
      const paths = await listStorageFiles(bucket, prefix)
      for (let index = 0; index < paths.length; index += 100) {
        const { error } = await supabaseAdmin.storage.from(bucket).remove(paths.slice(index, index + 100))
        if (error) throw error
      }
    } catch (error) {
      console.error(`Release storage cleanup failed for ${bucket}:`, error)
      cleanupErrors.push(bucket)
    }
  }))

  return NextResponse.json({ success: true, cleanupPending: cleanupErrors.length > 0 })
}

async function listStorageFiles(bucket: string, prefix: string): Promise<string[]> {
  const files: string[] = []
  const folders = [prefix]

  while (folders.length > 0) {
    const folder = folders.pop()!
    const { data, error } = await supabaseAdmin.storage.from(bucket).list(folder, { limit: 1000 })
    if (error) throw error

    for (const item of data ?? []) {
      const path = `${folder}/${item.name}`
      if (item.id) files.push(path)
      else folders.push(path)
    }
  }

  return files
}
