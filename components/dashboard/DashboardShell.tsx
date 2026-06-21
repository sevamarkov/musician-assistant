import { ReactNode } from "react"

type DashboardShellProps = {
  children: ReactNode
}

export default function DashboardShell({ children }: DashboardShellProps) {
  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_color-mix(in_srgb,var(--brand-primary,#00F5FF)_34%,#1f2a44)_0%,_#0b1020_45%,_#060912_100%)] text-slate-100 transition-colors duration-500">
      <div className="mx-auto w-full max-w-7xl px-4 pb-10 pt-0 sm:px-6 lg:px-8">
        {children}
      </div>
    </main>
  )
}
