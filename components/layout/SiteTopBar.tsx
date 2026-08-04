"use client"

import Image from "next/image"
import Link from "next/link"
import { useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { ArrowLeft, Info, LogIn, LogOut, Mail } from "lucide-react"
import type { User } from "@supabase/supabase-js"
import { supabase } from "@/lib/supabase"

export default function SiteTopBar() {
  const router = useRouter()
  const pathname = usePathname()
  const [user, setUser] = useState<User | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const showBackToDashboard = pathname.startsWith("/dashboard/releases/")
  const showAuthAction = pathname !== "/"
  const showLandingLinks = pathname === "/"
  const navLinkClass = (href: string) =>
    `inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 transition hover:bg-white/[0.06] hover:text-white ${
      pathname === href ? "bg-white/[0.07] text-white" : ""
    }`

  useEffect(() => {
    let active = true

    const loadAvatar = async (userId: string) => {
      const { data } = await supabase
        .from("artists")
        .select("avatar_url")
        .eq("user_id", userId)
        .maybeSingle()

      if (active) {
        setAvatarUrl(typeof data?.avatar_url === "string" ? data.avatar_url : null)
      }
    }

    supabase.auth.getUser().then(({ data }) => {
      if (!active) return
      setUser(data.user)
      setAuthLoading(false)
      if (data.user) {
        loadAvatar(data.user.id)
      }
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setAuthLoading(false)
      if (session?.user) {
        loadAvatar(session.user.id)
      } else {
        setAvatarUrl(null)
      }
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
    setAvatarUrl(null)
    setAuthLoading(false)
    router.push("/")
    router.refresh()
  }

  return (
    <header className="sticky top-0 z-[100] border-b border-white/10 bg-[#070A12]/92 text-slate-100 shadow-[0_10px_30px_rgba(0,0,0,0.22)] backdrop-blur-xl">
      <div className="flex h-11 w-full items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" className="flex items-center transition hover:opacity-90" aria-label="ReleaseBud home">
            <Image
              src="/releasebud-logo.png"
              alt="ReleaseBud"
              width={138}
              height={32}
              priority
              className="h-8 w-auto"
            />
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
            <>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-gradient-to-br from-cyan-300 via-violet-300 to-amber-200 text-[11px] font-black uppercase text-slate-950 shadow-[0_0_14px_rgba(0,245,255,0.18)]" aria-label="Current user avatar">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  user.email?.slice(0, 1) || "U"
                )}
              </span>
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
            </>
          ) : showAuthAction ? (
            <Link href="/auth" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 transition hover:bg-white/[0.06] hover:text-white" aria-label="Log in">
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Log in</span>
            </Link>
          ) : null}
          <Link href="/about" className={navLinkClass("/about")} aria-label="About" aria-current={pathname === "/about" ? "page" : undefined}>
            <Info className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">About</span>
          </Link>
          <Link href="/contact" className={navLinkClass("/contact")} aria-label="Contact" aria-current={pathname === "/contact" ? "page" : undefined}>
            <Mail className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Contact</span>
          </Link>
        </nav>
      </div>
    </header>
  )
}
