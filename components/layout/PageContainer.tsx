import { ReactNode } from "react"

type PageContainerProps = {
  children: ReactNode
  maxWidth?: number
}

export default function PageContainer({ children, maxWidth = 640 }: PageContainerProps) {
  return (
    <main style={{ maxWidth, margin: "40px auto", fontFamily: "Arial, sans-serif" }}>
      {children}
    </main>
  )
}
