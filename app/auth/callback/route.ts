import { createServerClient } from "@supabase/ssr"
import { NextRequest, NextResponse } from "next/server"

const LOGIN_ERROR_PATH = "/login?authError=verification_failed"

function getCallbackErrorPath(request: NextRequest): string | null {
  const providerError = request.nextUrl.searchParams.get("error")

  if (!providerError) return null

  return providerError === "access_denied"
    ? "/login?authError=oauth_cancelled"
    : "/login?authError=oauth_failed"
}

export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/dashboard", request.url))
  const callbackErrorPath = getCallbackErrorPath(request)
  const code = request.nextUrl.searchParams.get("code")?.trim()

  if (callbackErrorPath) {
    response.headers.set("Location", new URL(callbackErrorPath, request.url).toString())
    return response
  }

  if (!code) {
    response.headers.set("Location", new URL(LOGIN_ERROR_PATH, request.url).toString())
    return response
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    response.headers.set("Location", new URL(LOGIN_ERROR_PATH, request.url).toString())
    return response
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options)
        })
      },
    },
  })

  const { data, error } = await supabase.auth.exchangeCodeForSession(code)

  if (error || !data.user) {
    response.headers.set("Location", new URL(LOGIN_ERROR_PATH, request.url).toString())
    return response
  }

  const { data: artist, error: artistError } = await supabase
    .from("artists")
    .select("id")
    .eq("user_id", data.user.id)
    .maybeSingle()

  if (!artistError && !artist) {
    response.headers.set("Location", new URL("/onboarding", request.url).toString())
  }

  return response
}
