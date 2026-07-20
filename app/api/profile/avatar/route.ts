import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { buildAvatarPath } from "@/lib/artists"
import { validateImageUpload } from "@/lib/uploads"

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json({ error: "Image uploads are temporarily unavailable." }, { status: 503 })
  }

  const cookieStore = await cookies()
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookieStore.set(name, value, options)
        })
      },
    },
  })

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: "Please sign in again before uploading an image." }, { status: 401 })
  }

  const formData = await request.formData().catch(() => null)
  const avatar = formData?.get("avatar")

  if (!(avatar instanceof File)) {
    return NextResponse.json({ error: "Choose an image to upload." }, { status: 400 })
  }

  const validationMessage = validateImageUpload(avatar)
  if (validationMessage) {
    return NextResponse.json({ error: validationMessage }, { status: 400 })
  }

  const avatarPath = buildAvatarPath(user.id, avatar)
  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(avatarPath, avatar, {
      upsert: true,
      contentType: avatar.type,
      cacheControl: "3600",
    })

  if (uploadError) {
    console.error("Artist avatar upload failed:", uploadError.message)
    const bucketMissing = uploadError.message.toLowerCase().includes("bucket")
    return NextResponse.json(
      { error: bucketMissing ? "Artist image storage is not configured yet." : "Could not upload the artist image. Please try again." },
      { status: 500 }
    )
  }

  const { data } = supabase.storage.from("avatars").getPublicUrl(avatarPath)
  return NextResponse.json({ avatarUrl: data.publicUrl })
}
