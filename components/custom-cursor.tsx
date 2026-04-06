"use client"

import { useEffect, useRef, useState } from "react"

export function CustomCursor() {
  const outerRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const positionRef = useRef({ x: -100, y: -100 })
  const targetPositionRef = useRef({ x: -100, y: -100 })
  const isPointerRef = useRef(false)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    let animationFrameId: number

    const lerp = (start: number, end: number, factor: number) =>
      start + (end - start) * factor

    const updateCursor = () => {
      positionRef.current.x = lerp(positionRef.current.x, targetPositionRef.current.x, 0.15)
      positionRef.current.y = lerp(positionRef.current.y, targetPositionRef.current.y, 0.15)

      if (outerRef.current && innerRef.current) {
        const scale = isPointerRef.current ? 1.5 : 1
        const innerScale = isPointerRef.current ? 0.5 : 1
        outerRef.current.style.transform = `translate3d(${positionRef.current.x}px, ${positionRef.current.y}px, 0) translate(-50%, -50%) scale(${scale})`
        innerRef.current.style.transform = `translate3d(${positionRef.current.x}px, ${positionRef.current.y}px, 0) translate(-50%, -50%) scale(${innerScale})`
      }

      animationFrameId = requestAnimationFrame(updateCursor)
    }

    const handleMouseMove = (e: MouseEvent) => {
      targetPositionRef.current = { x: e.clientX, y: e.clientY }
      setVisible(true)

      const target = e.target as HTMLElement
      isPointerRef.current =
        window.getComputedStyle(target).cursor === "pointer" ||
        target.tagName === "BUTTON" ||
        target.tagName === "A"
    }

    window.addEventListener("mousemove", handleMouseMove, { passive: true })
    animationFrameId = requestAnimationFrame(updateCursor)

    return () => {
      window.removeEventListener("mousemove", handleMouseMove)
      cancelAnimationFrame(animationFrameId)
    }
  }, [])

  return (
    <>
      {/* Outer ring — white with dark shadow so it's always visible on any background */}
      <div
        ref={outerRef}
        className="pointer-events-none fixed left-0 top-0 z-[9999] will-change-transform"
        style={{
          contain: "layout style paint",
          opacity: visible ? 1 : 0,
          transition: "opacity 0.15s",
        }}
      >
        <div
          className="h-5 w-5 rounded-full border-2 border-white"
          style={{ boxShadow: "0 0 0 1px rgba(0,0,0,0.6), 0 0 6px rgba(0,0,0,0.4)" }}
        />
      </div>

      {/* Inner dot — white with dark outline */}
      <div
        ref={innerRef}
        className="pointer-events-none fixed left-0 top-0 z-[9999] will-change-transform"
        style={{
          contain: "layout style paint",
          opacity: visible ? 1 : 0,
          transition: "opacity 0.15s",
        }}
      >
        <div
          className="h-2 w-2 rounded-full bg-white"
          style={{ boxShadow: "0 0 0 1px rgba(0,0,0,0.7)" }}
        />
      </div>
    </>
  )
}
