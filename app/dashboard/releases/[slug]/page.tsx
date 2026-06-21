"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { useEffect, useState } from "react"
import ReleaseWorkspace from "@/components/releases/ReleaseWorkspace"
import { RELEASE_SELECT_COLUMNS } from "@/lib/releases"
import { supabase } from "@/lib/supabase"
import { ReleaseProject } from "@/types/release"

export default function ReleaseDetailPage() {
  const params = useParams<{ slug: string }>()
  const slug = params.slug
  const [loading, setLoading] = useState(true)
  const [release, setRelease] = useState<ReleaseProject | null>(null)
  const [brandColors, setBrandColors] = useState<string[] | null>(null)
  const [errorMessage, setErrorMessage] = useState("")
  const [authChecked, setAuthChecked] = useState(false)

  useEffect(() => {
    let active = true

    const loadRelease = async () => {
      const { data: userData, error: userError } = await supabase.auth.getUser()

      if (!active) return

      if (userError || !userData.user) {
        setAuthChecked(true)
        setLoading(false)
        return
      }

      const { data, error } = await supabase
        .from("releases")
        .select(RELEASE_SELECT_COLUMNS)
        .eq("user_id", userData.user.id)
        .eq("slug", slug)
        .maybeSingle()

      if (!active) return

      if (error) {
        setErrorMessage(`Could not load release: ${error.message}`)
        setLoading(false)
        setAuthChecked(true)
        return
      }

      const nextRelease = data as ReleaseProject | null
      setRelease(nextRelease)

      if (nextRelease?.artist_id) {
        const { data: branding, error: brandingError } = await supabase
          .from("artist_branding")
          .select("color_scheme_colors")
          .eq("artist_id", nextRelease.artist_id)
          .maybeSingle()

        if (!active) return

        if (!brandingError && Array.isArray(branding?.color_scheme_colors)) {
          setBrandColors(branding.color_scheme_colors.filter((color): color is string => typeof color === "string"))
        }
      }

      setAuthChecked(true)
      setLoading(false)
    }

    loadRelease()

    return () => {
      active = false
    }
  }, [slug])

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-100">
        <p>Loading release workspace...</p>
      </main>
    )
  }

  if (authChecked && !release) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-slate-100">
        <section className="w-full max-w-lg rounded-2xl border border-white/12 bg-white/[0.04] p-6 text-center">
          <h1 className="text-2xl font-semibold text-white">Release not found</h1>
          <p className="mt-3 text-sm leading-6 text-slate-300">
            {errorMessage || "This release project could not be found for your account."}
          </p>
          <Link
            href="/dashboard"
            className="mt-5 inline-flex rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-slate-200"
          >
            Back to dashboard
          </Link>
        </section>
      </main>
    )
  }

  if (!release) return null

  return <ReleaseWorkspace initialRelease={release} brandColors={brandColors} />
}
