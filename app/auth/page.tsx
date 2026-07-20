"use client"

import Image from "next/image"
import Link from "next/link"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { User } from "@supabase/supabase-js"
import { CheckCircle2, LockKeyhole, Mail, Sparkles } from "lucide-react"
import { supabase } from "../../lib/supabase"

const CALLBACK_ERROR_MESSAGES: Record<string, string> = {
  verification_failed: "We couldn't verify that email link. It may have expired or already been used. Please sign in or create the account again.",
}

function getEmailRedirectTo(): string | null {
  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  const browserOrigin = typeof window === "undefined" ? null : window.location.origin
  const isLocalDevelopment =
    process.env.NODE_ENV !== "production" &&
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
  const siteUrl = isLocalDevelopment ? browserOrigin : configuredSiteUrl

  if (!siteUrl) return null

  try {
    const url = new URL(siteUrl)
    const isLocalhost = url.hostname === "localhost" || url.hostname === "127.0.0.1"

    if (process.env.NODE_ENV === "production" && (url.protocol !== "https:" || isLocalhost)) {
      return null
    }

    return new URL("/auth/callback", url.origin).toString()
  } catch {
    return null
  }
}

export default function AuthPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState("")
  const [user, setUser] = useState<User | null>(null)

  // ✅ Get current session user on page load
  useEffect(() => {
    const getUser = async () => {
      const callbackError = new URLSearchParams(window.location.search).get("authError")
      const { data } = await supabase.auth.getUser()
      setUser(data.user)

      if (callbackError && CALLBACK_ERROR_MESSAGES[callbackError]) {
        setMessage(CALLBACK_ERROR_MESSAGES[callbackError])
      }
    }

    getUser()
  }, [])

  // 🔐 Sign up
  async function signUp() {
    const trimmedEmail = email.trim()
    const trimmedPassword = password.trim()

    if (!trimmedEmail || !trimmedPassword) {
      setMessage("Enter your email and password before creating an account.")
      return
    }

    setLoading(true)
    setMessage("")

    const emailRedirectTo = getEmailRedirectTo()
    if (!emailRedirectTo) {
      setMessage("Account creation is temporarily unavailable. Please try again later.")
      setLoading(false)
      return
    }

    const { error } = await supabase.auth.signUp({
      email: trimmedEmail,
      password: trimmedPassword,
      options: {
        emailRedirectTo,
      },
    })

    if (error) {
      setMessage(error.message)
    } else {
      setMessage("Check your email to confirm signup")
    }

    setLoading(false)
  }

  // 🔑 Sign in
  async function signIn() {
    const trimmedEmail = email.trim()
    const trimmedPassword = password.trim()

    if (!trimmedEmail || !trimmedPassword) {
      setMessage("Enter your email and password before signing in.")
      return
    }

    setLoading(true)
    setMessage("")

    const { error } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password: trimmedPassword,
    })

    if (error) {
      setMessage(error.message)
    } else {
      setMessage("Logged in successfully")

      // refresh user after login
      const { data } = await supabase.auth.getUser()
      setUser(data.user)
      router.push("/dashboard")
    }

    setLoading(false)
  }

  return (
    <main className="min-h-screen overflow-hidden bg-[#070A12] text-slate-100">
      <section className="relative flex min-h-screen items-center px-5 py-6 sm:px-8 lg:px-10">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_12%,rgba(0,245,255,0.24),transparent_30%),radial-gradient(circle_at_85%_20%,rgba(255,216,77,0.16),transparent_28%),linear-gradient(135deg,#07111F_0%,#0A0D17_54%,#140A18_100%)]" />
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/10 opacity-40" />

        <div className="relative z-10 mx-auto grid w-full max-w-6xl gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div className="max-w-2xl">
            <Link href="/" className="inline-flex items-center transition hover:opacity-90" aria-label="ReleaseBud home">
              <Image
                src="/releasebud-logo.png"
                alt="ReleaseBud"
                width={180}
                height={42}
                priority
                className="h-11 w-auto"
              />
            </Link>

            <p className="mt-10 inline-flex rounded-full border border-cyan-200/25 bg-cyan-300/10 px-4 py-2 text-sm font-semibold text-cyan-100">
              Your release promo assistant
            </p>
            <h1 className="mt-6 text-4xl font-semibold leading-tight tracking-tight text-white sm:text-6xl">
              Spend less time preparing releases and more time making music.
            </h1>
            <p className="mt-5 text-lg leading-8 text-slate-300">
              Sign in to build your artist profile, upload tracks, generate release assets, plan launch tasks, and keep every release moving without the usual overwhelm.
            </p>

            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {[
                "Guided release timelines",
                "AI copy and artwork support",
                "Audio analysis and pitch prep",
                "Social and playlist planning",
              ].map((item) => (
                <div key={item} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3 text-sm text-slate-300">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-cyan-200" aria-hidden="true" />
                  {item}
                </div>
              ))}
            </div>
          </div>

          <section className="rounded-[2rem] border border-white/12 bg-slate-950/72 p-4 shadow-[0_40px_110px_rgba(0,0,0,0.55)] backdrop-blur-xl">
            <div className="rounded-[1.5rem] border border-white/10 bg-[#0B1020] p-6 sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-200">Welcome back</p>
                  <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">Sign in to ReleaseBud</h2>
                  <p className="mt-2 text-sm leading-6 text-slate-400">Use your email and password to continue building your next release.</p>
                </div>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-amber-200/25 bg-amber-200/10 text-amber-100">
                  <Sparkles className="h-6 w-6" aria-hidden="true" />
                </span>
              </div>

              <div className="mt-8 space-y-4">
                <label className="block">
                  <span className="text-sm font-semibold text-slate-300">Email</span>
                  <span className="mt-2 flex items-center gap-3 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 transition focus-within:border-cyan-200/65">
                    <Mail className="h-5 w-5 text-slate-500" aria-hidden="true" />
                    <input
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-600"
                    />
                  </span>
                </label>

                <label className="block">
                  <span className="text-sm font-semibold text-slate-300">Password</span>
                  <span className="mt-2 flex items-center gap-3 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 transition focus-within:border-cyan-200/65">
                    <LockKeyhole className="h-5 w-5 text-slate-500" aria-hidden="true" />
                    <input
                      placeholder="Your password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-600"
                    />
                  </span>
                </label>
              </div>

              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={signIn}
                  disabled={loading}
                  className="rounded-xl bg-cyan-200 px-5 py-3 text-sm font-bold text-slate-950 shadow-[0_18px_45px_rgba(0,245,255,0.18)] transition hover:scale-[1.01] hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? "Working..." : "Sign in"}
                </button>
                <button
                  type="button"
                  onClick={signUp}
                  disabled={loading}
                  className="rounded-xl border border-white/15 bg-white/[0.04] px-5 py-3 text-sm font-bold text-white transition hover:border-amber-200/45 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Create account
                </button>
              </div>

              {message && (
                <p className="mt-5 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm leading-6 text-slate-300">
                  {message}
                </p>
              )}

              {user && (
                <div className="mt-5 rounded-xl border border-emerald-300/25 bg-emerald-400/10 px-4 py-3">
                  <h3 className="text-sm font-semibold text-emerald-100">Signed in</h3>
                  <p className="mt-1 text-sm text-emerald-200/80">{user.email}</p>
                  <Link href="/dashboard" className="mt-3 inline-flex text-sm font-semibold text-emerald-100 hover:underline">
                    Go to dashboard
                  </Link>
                </div>
              )}

              <p className="mt-6 text-center text-xs leading-5 text-slate-500">
                ReleaseBud helps musicians delegate release prep without losing the creative thread.
              </p>
            </div>
          </section>
        </div>
      </section>
    </main>
  )
}
