"use client"

import { FormEvent, useMemo, useState } from "react"
import { CheckCircle2, Loader2, Send } from "lucide-react"
import { supabase } from "@/lib/supabase"

type FormState = "idle" | "submitting" | "success" | "duplicate" | "error"

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function EarlyAccessForm() {
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [socialProfileUrl, setSocialProfileUrl] = useState("")
  const [state, setState] = useState<FormState>("idle")
  const [fieldError, setFieldError] = useState("")

  const isSubmitting = state === "submitting"
  const message = useMemo(() => {
    if (state === "success") {
      return "You’re on the whitelist! We’ll reach out with priority beta access."
    }

    if (state === "duplicate") {
      return "Looks like you’re already on the list."
    }

    if (state === "error") {
      return "Something went wrong while joining the list. Please try again in a moment."
    }

    return ""
  }, [state])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFieldError("")
    setState("idle")

    const trimmedName = name.trim()
    const trimmedEmail = email.trim().toLowerCase()
    const trimmedSocialProfileUrl = socialProfileUrl.trim()

    if (!trimmedName) {
      setFieldError("Please add your name.")
      return
    }

    if (!trimmedEmail || !emailPattern.test(trimmedEmail)) {
      setFieldError("Please add a valid email address.")
      return
    }

    setState("submitting")

    const { error } = await supabase.from("beta_signups").insert({
      name: trimmedName,
      email: trimmedEmail,
      social_profile_url: trimmedSocialProfileUrl || null,
      source: "homepage",
    })

    if (error) {
      if (error.code === "23505") {
        setState("duplicate")
        return
      }

      console.error("Early access signup error:", error)
      setState("error")
      return
    }

    setState("success")
    setName("")
    setEmail("")
    setSocialProfileUrl("")
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-[1.75rem] border border-white/10 bg-slate-950/72 p-5 shadow-[0_30px_90px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:p-6">
      <div className="grid gap-4">
        <label className="grid gap-2">
          <span className="text-sm font-semibold text-slate-200">Name</span>
          <input
            name="name"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={isSubmitting}
            required
            className="h-12 rounded-2xl border border-white/10 bg-white/[0.055] px-4 text-white outline-none transition placeholder:text-slate-500 focus:border-cyan-200/55 focus:bg-white/[0.075] disabled:cursor-not-allowed disabled:opacity-70"
            placeholder="Your name or artist name"
          />
        </label>

        <label className="grid gap-2">
          <span className="text-sm font-semibold text-slate-200">Email</span>
          <input
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={isSubmitting}
            required
            className="h-12 rounded-2xl border border-white/10 bg-white/[0.055] px-4 text-white outline-none transition placeholder:text-slate-500 focus:border-cyan-200/55 focus:bg-white/[0.075] disabled:cursor-not-allowed disabled:opacity-70"
            placeholder="you@example.com"
          />
        </label>

        <label className="grid gap-2">
          <span className="text-sm font-semibold text-slate-200">Social profile or artist link</span>
          <input
            name="social_profile_url"
            type="text"
            inputMode="url"
            autoComplete="url"
            value={socialProfileUrl}
            onChange={(event) => setSocialProfileUrl(event.target.value)}
            disabled={isSubmitting}
            className="h-12 rounded-2xl border border-white/10 bg-white/[0.055] px-4 text-white outline-none transition placeholder:text-slate-500 focus:border-cyan-200/55 focus:bg-white/[0.075] disabled:cursor-not-allowed disabled:opacity-70"
            placeholder="Spotify, Instagram, YouTube, TikTok, SoundCloud, or website"
          />
        </label>
      </div>

      {fieldError && (
        <p className="mt-4 rounded-2xl border border-amber-200/20 bg-amber-200/10 px-4 py-3 text-sm font-semibold text-amber-100">
          {fieldError}
        </p>
      )}

      {message && (
        <p className={`mt-4 flex items-start gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold ${
          state === "error"
            ? "border-rose-200/20 bg-rose-200/10 text-rose-100"
            : "border-emerald-200/20 bg-emerald-200/10 text-emerald-100"
        }`}
        >
          {state === "error" ? null : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-cyan-200 px-6 text-sm font-extrabold text-slate-950 shadow-[0_18px_45px_rgba(0,245,255,0.22)] transition hover:scale-[1.01] hover:bg-white disabled:cursor-not-allowed disabled:scale-100 disabled:opacity-70"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Joining...
          </>
        ) : (
          <>
            <Send className="h-4 w-4" aria-hidden="true" />
            Join Early Access
          </>
        )}
      </button>

      <p className="mt-4 text-center text-xs leading-5 text-slate-500">
        No login required. We’ll only use this to contact you about ReleaseBud early access.
      </p>
    </form>
  )
}
