import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const runtime = "nodejs"

const RELEASE_ARTWORK_BUCKET = "release-artwork"

export async function GET(request: NextRequest) {
  try {
    const releaseId = request.nextUrl.searchParams.get("releaseId")?.trim() ?? ""
    const storagePath = request.nextUrl.searchParams.get("path")?.trim() ?? ""
    const filename = sanitizeFilename(request.nextUrl.searchParams.get("filename") ?? "release-artwork.webp")

    if (!releaseId || !storagePath) {
      return NextResponse.json(
        { success: false, error: "Missing releaseId or artwork path." },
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

    const { data: release, error: releaseError } = await supabaseAdmin
      .from("releases")
      .select("id")
      .eq("id", releaseId)
      .eq("user_id", user.id)
      .maybeSingle()

    if (releaseError) {
      return NextResponse.json(
        { success: false, error: releaseError.message },
        { status: 500 }
      )
    }

    if (!release) {
      return NextResponse.json(
        { success: false, error: "Release not found." },
        { status: 404 }
      )
    }

    const expectedPrefix = `${user.id}/${releaseId}/`

    if (!storagePath.startsWith(expectedPrefix) || storagePath.includes("..")) {
      return NextResponse.json(
        { success: false, error: "Artwork path is not valid for this release." },
        { status: 400 }
      )
    }

    const { data: file, error: downloadError } = await supabaseAdmin.storage
      .from(RELEASE_ARTWORK_BUCKET)
      .download(storagePath)

    if (downloadError || !file) {
      return NextResponse.json(
        { success: false, error: downloadError?.message ?? "Artwork file not found." },
        { status: 404 }
      )
    }

    return new Response(file, {
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, max-age=60",
      },
    })
  } catch (error) {
    console.error("Artwork download failed:", error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Could not download artwork." },
      { status: 500 }
    )
  }
}

function sanitizeFilename(value: string): string {
  const safeName = value
    .trim()
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, "-")

  return safeName || "release-artwork.webp"
}
