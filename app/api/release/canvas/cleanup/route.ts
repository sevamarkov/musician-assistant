import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const runtime = "nodejs"

const RELEASE_CANVAS_BUCKET = "release-canvas"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const releaseId = typeof body?.releaseId === "string" ? body.releaseId.trim() : ""
    const storagePaths: string[] = Array.isArray(body?.storagePaths)
      ? body.storagePaths.filter((path: unknown): path is string => typeof path === "string" && path.trim().length > 0)
      : []

    if (!releaseId) {
      return NextResponse.json(
        { success: false, error: "Missing releaseId." },
        { status: 400 }
      )
    }

    if (storagePaths.length === 0) {
      return NextResponse.json({ success: true, removed: 0 })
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

    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("id, user_id")
      .eq("id", releaseId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError) {
      console.error("[Canvas cleanup] Release validation failed:", releaseError.message)
      return NextResponse.json(
        { success: false, error: "Could not validate release ownership." },
        { status: 500 }
      )
    }

    if (!release) {
      return NextResponse.json(
        { success: false, error: "Release not found." },
        { status: 404 }
      )
    }

    const allowedPrefix = `${user.id}/${releaseId}/canvas/`
    const safePaths = [...new Set(storagePaths)]
      .map((path) => path.trim())
      .filter((path) => path.startsWith(allowedPrefix))

    if (safePaths.length === 0) {
      return NextResponse.json({ success: true, removed: 0 })
    }

    const { error } = await supabaseAdmin.storage
      .from(RELEASE_CANVAS_BUCKET)
      .remove(safePaths)

    if (error) {
      console.error("[Canvas cleanup] Storage remove failed:", error.message)
      return NextResponse.json(
        { success: false, error: "Could not remove unused Canvas files." },
        { status: 500 }
      )
    }

    return NextResponse.json({ success: true, removed: safePaths.length })
  } catch (error) {
    console.error("[Canvas cleanup] Unexpected error:", error)

    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not clean up Canvas files." },
      { status: 500 }
    )
  }
}
