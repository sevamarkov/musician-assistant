import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const artistId = typeof body?.artistId === "string" ? body.artistId.trim() : ""
    const bannerId = typeof body?.bannerId === "string" ? body.bannerId.trim() : ""

    if (!artistId || !bannerId) {
      return NextResponse.json(
        { success: false, error: "Missing artistId or bannerId." },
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

    const { data: banner, error: bannerError } = await supabaseAdmin
      .from("artist_banners")
      .select("id, user_id, artist_id, storage_path, public_url, prompt, chip_values, generation_batch_id, created_at")
      .eq("id", bannerId)
      .eq("artist_id", artistId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (bannerError || !banner) {
      return NextResponse.json(
        { success: false, error: bannerError?.message ?? "Banner not found." },
        { status: bannerError ? 500 : 404 }
      )
    }

    const { error: brandingError } = await supabaseAdmin
      .from("artist_branding")
      .upsert(
        {
          artist_id: artistId,
          selected_banner_id: bannerId,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "artist_id",
        }
      )

    if (brandingError) {
      return NextResponse.json(
        { success: false, error: `Could not save selected banner: ${brandingError.message}` },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      banner,
    })
  } catch (error) {
    console.error("Artist banner selection failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not save selected artist banner." },
      { status: 500 }
    )
  }
}
