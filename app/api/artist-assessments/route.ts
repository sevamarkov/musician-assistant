import { NextRequest, NextResponse } from "next/server"
import { createServerClient } from "@supabase/ssr"

export async function POST(request: NextRequest) {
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
      { error: authError?.message ?? "Unauthorized" },
      { status: 401 }
    )
  }

  const body = await request.json().catch(() => null)
  const assessmentData = body?.assessmentData

  if (!assessmentData || typeof assessmentData !== "object") {
    return NextResponse.json(
      { error: "Invalid assessment payload" },
      { status: 400 }
    )
  }

  const payload = {
    user_id: user.id,
    assessment_data: assessmentData,
    current_step: assessmentData.currentStep,
    is_completed: assessmentData.completed,
    completed_at: assessmentData.completed ? new Date().toISOString() : null,
  }

  const { error } = await supabase
    .from("artist_assessments")
    .upsert(payload, { onConflict: "user_id" })

  if (error) {
    return NextResponse.json(
      { error: error.message ?? "Unable to save assessment", details: error.details },
      { status: 500 }
    )
  }

  return NextResponse.json({ ok: true })
}
