import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { generateReleaseTasks } from "@/lib/release-tasks/generateReleaseTasks"

export const runtime = "nodejs"

type ReleaseRow = {
  id: string
  user_id: string
  release_date: string | null
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const releaseId = typeof body?.releaseId === "string" ? body.releaseId : ""

    if (!releaseId) {
      return NextResponse.json(
        { success: false, error: "Missing releaseId." },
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
        { success: false, error: authError?.message ?? "Unauthorized" },
        { status: 401 }
      )
    }

    const { data: release, error: releaseError } = await supabase
      .from("releases")
      .select("id, user_id, release_date")
      .eq("id", releaseId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError) {
      return NextResponse.json(
        { success: false, error: releaseError.message },
        { status: 500 }
      )
    }

    const releaseRow = release as ReleaseRow | null

    if (!releaseRow) {
      return NextResponse.json(
        { success: false, error: "Release not found for the authenticated user." },
        { status: 404 }
      )
    }

    if (!releaseRow.release_date) {
      return NextResponse.json(
        { success: false, error: "Set a release date before generating release tasks." },
        { status: 400 }
      )
    }

    console.log("Generating release tasks", {
      releaseId: releaseRow.id,
      userId: user.id,
      releaseDate: releaseRow.release_date,
    })

    const result = await generateReleaseTasks({
      client: supabase,
      releaseId: releaseRow.id,
      userId: user.id,
      releaseDate: releaseRow.release_date,
    })

    return NextResponse.json({
      success: result.generated,
      ...result,
    })
  } catch (error) {
    console.error("Could not generate release tasks", {
      error: error instanceof Error ? error.message : "Unknown error",
      stack: error instanceof Error ? error.stack : null,
    })

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Could not generate release tasks.",
      },
      { status: 500 }
    )
  }
}
