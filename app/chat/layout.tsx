import type { ReactNode } from "react"

export const dynamic = "force-dynamic"

export default function ChatLayout({ children }: { children: ReactNode }) {
  return <>{children}</>
}
