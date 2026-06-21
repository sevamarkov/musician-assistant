"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { ArrowLeft, Info, LogIn, LogOut, Mail, Music2 } from "lucide-react"
import type { User } from "@supabase/supabase-js"
import { supabase } from "@/lib/supabase"

export default function SiteTopBar() {
  const router = useRouter()
  const pathname = usePathname()
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const showBackToDashboard = pathname.startsWith("/dashboard/releases/")
  const showAuthAction = pathname !== "/"
  const showLandingLinks = pathname === "/"

  useEffect(() => {
    let active = true

    supabase.auth.getUser().then(({ data }) => {
      if (!active) return
      setUser(data.user)
      setAuthLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setAuthLoading(false)
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  const handleLogOut = async () => {
    setAuthLoading(true)
    await supabase.auth.signOut()
    setUser(null)
    setAuthLoading(false)
    router.push("/")
    router.refresh()
  }

  return (
    <header className="sticky top-0 z-[100] border-b border-white/10 bg-[#070A12]/92 text-slate-100 shadow-[0_10px_30px_rgba(0,0,0,0.22)] backdrop-blur-xl">
      <div className="flex h-11 w-full items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" className="flex items-center gap-2 text-sm font-extrabold tracking-wide text-white transition hover:text-cyan-100">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-cyan-200/25 bg-cyan-300/10 text-cyan-100">
              <Music2 className="h-4 w-4" aria-hidden="true" />
            </span>
            ReleaseBud
          </Link>
          {showBackToDashboard && (
            <Link href="/dashboard" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.035] px-2.5 text-xs font-semibold text-slate-300 transition hover:border-cyan-200/35 hover:bg-white/[0.06] hover:text-white">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Back to Dashboard</span>
            </Link>
          )}
        </div>

        <nav className="flex items-center gap-1 text-sm font-semibold text-slate-300">
          {showLandingLinks && (
            <>
              <a href="#workflow" className="hidden h-8 items-center rounded-lg px-2.5 transition hover:bg-white/[0.06] hover:text-white md:inline-flex">
                How it works
              </a>
              <a href="#features" className="hidden h-8 items-center rounded-lg px-2.5 transition hover:bg-white/[0.06] hover:text-white md:inline-flex">
                Features
              </a>
              <a href="#early-access" className="inline-flex h-8 items-center rounded-lg px-2.5 transition hover:bg-white/[0.06] hover:text-white">
                Early Access
              </a>
            </>
          )}
          {showAuthAction && user ? (
            <button
              type="button"
              onClick={handleLogOut}
              disabled={authLoading}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 transition hover:bg-white/[0.06] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
              aria-label="Log out"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{authLoading ? "Logging out..." : "Log out"}</span>
            </button>
          ) : showAuthAction ? (
            <Link href="/auth" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 transition hover:bg-white/[0.06] hover:text-white" aria-label="Log in">
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Log in</span>
            </Link>
          ) : null}
          <Link href="/about" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 transition hover:bg-white/[0.06] hover:text-white" aria-label="About">
            <Info className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">About</span>
          </Link>
          <Link href="/contact" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 transition hover:bg-white/[0.06] hover:text-white" aria-label="Contact">
            <Mail className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Contact</span>
          </Link>
        </nav>
      </div>
    </header>
  )
}
