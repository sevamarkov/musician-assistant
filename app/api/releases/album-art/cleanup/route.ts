import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const releaseId = typeof body?.releaseId === "string" ? body.releaseId.trim() : ""
    const tempStoragePaths: string[] = Array.isArray(body?.tempStoragePaths)
      ? body.tempStoragePaths.filter((path: unknown): path is string => typeof path === "string")
      : []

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

    if (!releaseId || tempStoragePaths.length === 0) {
      return NextResponse.json({ success: true, removed: 0 })
    }

    const tempPrefix = `${user.id}/${releaseId}/artwork/temp/`
    const removablePaths = tempStoragePaths.filter((path: string) => path.startsWith(tempPrefix))

    if (removablePaths.length === 0) {
      return NextResponse.json({ success: true, removed: 0 })
    }

    const { error } = await supabaseAdmin.storage
      .from("release-artwork")
      .remove(removablePaths)

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      )
    }

    return NextResponse.json({ success: true, removed: removablePaths.length })
  } catch (error) {
    console.error("Album art cleanup failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not clean up album art options." },
      { status: 500 }
    )
  }
}
