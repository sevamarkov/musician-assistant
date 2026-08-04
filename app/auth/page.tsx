"use client"

import Image from "next/image"
import Link from "next/link"
import { FormEvent, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { User } from "@supabase/supabase-js"
import { CheckCircle2, LockKeyhole, Mail, Sparkles } from "lucide-react"
import { supabase } from "../../lib/supabase"

const CALLBACK_ERROR_MESSAGES: Record<string, string> = {
  verification_failed: "We couldn't verify that email link. It may have expired or already been used. Please sign in or create the account again.",
  oauth_cancelled: "Google sign-in was cancelled. You can try again whenever you're ready.",
  oauth_failed: "We couldn't complete Google sign-in. Please try again or use your email and password.",
}

type AuthAction = "google" | "sign-in" | "sign-up"
type EmailAuthMode = "sign-in" | "sign-up"

function getSafeCallbackUrl(siteUrl: string, allowLocalhost: boolean): string | null {
  try {
    const url = new URL(siteUrl)
    const isLocalhost = url.hostname === "localhost" || url.hostname === "127.0.0.1"

    if (isLocalhost) {
      if (!allowLocalhost || url.protocol !== "http:") return null
    } else if (url.protocol !== "https:") {
      return null
    }

    return new URL("/auth/callback", url.origin).toString()
  } catch {
    return null
  }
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

  return getSafeCallbackUrl(siteUrl, process.env.NODE_ENV !== "production")
}

function getOAuthRedirectTo(): string | null {
  if (typeof window === "undefined") return null

  // OAuth must return to the origin that created Supabase's PKCE verifier cookie.
  // HTTPS origins also cover explicitly allowlisted preview deployments.
  return getSafeCallbackUrl(window.location.origin, true)
}

export default function AuthPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [emailAuthMode, setEmailAuthMode] = useState<EmailAuthMode>("sign-in")
  const [pendingAction, setPendingAction] = useState<AuthAction | null>(null)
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
    if (pendingAction) return

    const trimmedEmail = email.trim()
    const trimmedPassword = password.trim()
    const trimmedConfirmation = confirmPassword.trim()

    if (!trimmedEmail || !trimmedPassword || !trimmedConfirmation) {
      setMessage("Enter your email, password, and password confirmation.")
      return
    }

    if (trimmedPassword !== trimmedConfirmation) {
      setMessage("Passwords do not match.")
      return
    }

    setPendingAction("sign-up")
    setMessage("")

    const emailRedirectTo = getEmailRedirectTo()
    if (!emailRedirectTo) {
      setMessage("Account creation is temporarily unavailable. Please try again later.")
      setPendingAction(null)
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

    setPendingAction(null)
  }

  async function signInWithGoogle() {
    if (pendingAction) return

    setPendingAction("google")
    setMessage("")

    const redirectTo = getOAuthRedirectTo()
    if (!redirectTo) {
      setMessage("Google sign-in is temporarily unavailable. Please try again later.")
      setPendingAction(null)
      return
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
      },
    })

    if (error) {
      setMessage("We couldn't start Google sign-in. Please try again or use your email and password.")
      setPendingAction(null)
    }
  }

  // 🔑 Sign in
  async function signIn() {
    if (pendingAction) return

    const trimmedEmail = email.trim()
    const trimmedPassword = password.trim()

    if (!trimmedEmail || !trimmedPassword) {
      setMessage("Enter your email and password before signing in.")
      return
    }

    setPendingAction("sign-in")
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

    setPendingAction(null)
  }

  function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pendingAction) return

    if (emailAuthMode === "sign-up") {
      void signUp()
    } else {
      void signIn()
    }
  }

  function switchEmailAuthMode(nextMode: EmailAuthMode) {
    if (pendingAction || nextMode === emailAuthMode) return

    setEmailAuthMode(nextMode)
    setConfirmPassword("")
    setMessage("")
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

              <form className="mt-8" onSubmit={handleEmailSubmit} noValidate>
                <div className="space-y-4">
                <label className="block">
                  <span className="text-sm font-semibold text-slate-300">Email</span>
                  <span className="mt-2 flex items-center gap-3 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 transition focus-within:border-cyan-200/65">
                    <Mail className="h-5 w-5 text-slate-500" aria-hidden="true" />
                    <input
                      type="email"
                      name="email"
                      autoComplete="email"
                      required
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
                      name="password"
                      autoComplete={emailAuthMode === "sign-up" ? "new-password" : "current-password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-600"
                    />
                  </span>
                </label>

                {emailAuthMode === "sign-up" && (
                  <label className="block">
                    <span className="text-sm font-semibold text-slate-300">Confirm password</span>
                    <span className="mt-2 flex items-center gap-3 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 transition focus-within:border-cyan-200/65">
                      <LockKeyhole className="h-5 w-5 text-slate-500" aria-hidden="true" />
                      <input
                        placeholder="Confirm your password"
                        type="password"
                        name="password-confirmation"
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-600"
                      />
                    </span>
                  </label>
                )}
                </div>

                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                <button
                  type="submit"
                  disabled={pendingAction !== null}
                  className="rounded-xl bg-cyan-200 px-5 py-3 text-sm font-bold text-slate-950 shadow-[0_18px_45px_rgba(0,245,255,0.18)] transition hover:scale-[1.01] hover:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {emailAuthMode === "sign-up"
                    ? pendingAction === "sign-up" ? "Creating account…" : "Create account"
                    : pendingAction === "sign-in" ? "Signing in…" : "Sign in"}
                </button>
                <button
                  type="button"
                  onClick={() => switchEmailAuthMode(emailAuthMode === "sign-in" ? "sign-up" : "sign-in")}
                  disabled={pendingAction !== null}
                  className="rounded-xl border border-white/15 bg-white/[0.04] px-5 py-3 text-sm font-bold text-white transition hover:border-amber-200/45 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {emailAuthMode === "sign-in" ? "Create account" : "Back to sign in"}
                </button>
                </div>
              </form>

              {message && (
                <p className="mt-5 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3 text-sm leading-6 text-slate-300" role="status">
                  {message}
                </p>
              )}

              <div className="my-6 flex items-center gap-3" aria-hidden="true">
                <span className="h-px flex-1 bg-white/10" />
                <span className="text-xs font-medium uppercase tracking-[0.16em] text-slate-500">or continue with</span>
                <span className="h-px flex-1 bg-white/10" />
              </div>

              <button
                type="button"
                onClick={signInWithGoogle}
                disabled={pendingAction !== null}
                className="flex w-full items-center justify-center gap-3 rounded-xl border border-white/15 bg-white px-5 py-3 text-sm font-bold text-slate-900 shadow-[0_18px_45px_rgba(0,0,0,0.18)] transition hover:scale-[1.01] hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1020] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
                aria-label="Continue with Google"
              >
                <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.4-.18-2.07H12v3.91h5.38a4.6 4.6 0 0 1-2 3.02v2.54h3.24c1.9-1.75 2.98-4.33 2.98-7.4Z" />
                  <path fill="#34A853" d="M12 22c2.7 0 4.98-.9 6.63-2.42l-3.24-2.54c-.9.6-2.05.96-3.39.96-2.61 0-4.82-1.76-5.61-4.13H3.04v2.62A10 10 0 0 0 12 22Z" />
                  <path fill="#FBBC05" d="M6.39 13.87A6.02 6.02 0 0 1 6.07 12c0-.65.11-1.28.32-1.87V7.51H3.04A10 10 0 0 0 2 12c0 1.61.39 3.14 1.04 4.49l3.35-2.62Z" />
                  <path fill="#EA4335" d="M12 6c1.47 0 2.79.51 3.83 1.5l2.87-2.87A9.63 9.63 0 0 0 12 2a10 10 0 0 0-8.96 5.51l3.35 2.62C7.18 7.76 9.39 6 12 6Z" />
                </svg>
                {pendingAction === "google" ? "Starting Google sign-in…" : "Continue with Google"}
              </button>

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
