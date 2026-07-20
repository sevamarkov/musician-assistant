import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const artistId = typeof body?.artistId === "string" ? body.artistId.trim() : ""
    const logoId = typeof body?.logoId === "string" ? body.logoId.trim() : ""

    if (!artistId || !logoId) {
      return NextResponse.json(
        { success: false, error: "Missing artistId or logoId." },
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

    const { data: artist, error: artistError } = await supabaseAdmin
      .from("artists")
      .select("id")
      .eq("id", artistId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (artistError || !artist) {
      return NextResponse.json(
        { success: false, error: artistError?.message ?? "Artist not found." },
        { status: artistError ? 500 : 404 }
      )
    }

    const { data: logo, error: logoError } = await supabaseAdmin
      .from("artist_logos")
      .select("id, artist_id, image_url, prompt")
      .eq("id", logoId)
      .eq("artist_id", artistId)
      .maybeSingle()

    if (logoError || !logo) {
      return NextResponse.json(
        { success: false, error: logoError?.message ?? "Logo not found." },
        { status: logoError ? 500 : 404 }
      )
    }

    const { error: brandingError } = await supabaseAdmin
      .from("artist_branding")
      .upsert(
        {
          artist_id: artistId,
          selected_logo_id: logoId,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "artist_id",
        }
      )

    if (brandingError) {
      return NextResponse.json(
        { success: false, error: `Could not save selected logo: ${brandingError.message}` },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      logo,
    })
  } catch (error) {
    console.error("Artist logo selection failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not save selected artist logo." },
      { status: 500 }
    )
  }
}
