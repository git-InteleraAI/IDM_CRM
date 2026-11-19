import { useEffect, useRef } from "react";
import Lenis from "lenis";

/**
 * Optimized Lenis Smooth Scrolling Hook for Client Portal 2.0.
 *
 * Provides responsive, natural smooth scrolling on desktop viewports while strictly
 * preserving native scrolling on mobile touch devices, horizontal table scrollbars,
 * and accessibility modal overlays.
 */
export function useSmoothScroll(enabled = true) {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    // 1. Accessibility: Strictly respect reduced motion preferences
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (prefersReducedMotion) return;

    // 2. Mobile: Preserve native iOS/Android momentum scrolling on touch devices
    if (window.innerWidth < 768) return;

    let lenis: Lenis | null = null;
    let rafId: number | null = null;

    try {
      lenis = new Lenis({
        duration: 0.85, // Crisp, natural response without sluggish lag
        smoothWheel: true,
        wheelMultiplier: 1.0,
        touchMultiplier: 1.0,
        // Prevent Lenis hijacking on nested tables, dialogs, and sidebars
        prevent: (node) => {
          return (
            node.hasAttribute("data-lenis-prevent") ||
            node.tagName === "TABLE" ||
            node.closest("[role='dialog']") !== null ||
            node.closest(".overflow-x-auto") !== null ||
            node.closest("aside") !== null
          );
        },
      });

      lenisRef.current = lenis;

      // Coordinate single RAF loop
      const raf = (time: number) => {
        if (lenis) {
          lenis.raf(time);
          rafId = requestAnimationFrame(raf);
        }
      };

      rafId = requestAnimationFrame(raf);
    } catch (err) {
      console.warn("Smooth scroll initialization bypassed:", err);
    }

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      if (lenis) {
        lenis.destroy();
      }
      lenisRef.current = null;
    };
  }, [enabled]);

  return lenisRef;
}
