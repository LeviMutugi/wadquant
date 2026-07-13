"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { TOURS } from "@/lib/tour-definitions";
import type { TourStep } from "@/lib/tour-definitions";
import { X, ChevronLeft, ChevronRight, SkipForward } from "lucide-react";

/* ─── Storage key ─── */
const STORAGE_KEY = "wadquant-tours-seen";

function getSeenTours(): string[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch {
    return [];
  }
}

function markTourSeen(key: string) {
  const seen = getSeenTours();
  if (!seen.includes(key)) {
    seen.push(key);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seen));
  }
}

/* ─── Context ─── */
type WalkthroughCtx = {
  startTour: (pathname: string) => void;
  resetTours: () => void;
  isTourActive: boolean;
};

const WalkthroughContext = createContext<WalkthroughCtx>({
  startTour: () => {},
  resetTours: () => {},
  isTourActive: false,
});

export function useWalkthrough() {
  return useContext(WalkthroughContext);
}

/* ─── Helpers to elevate/restore target element ─── */
const ELEVATED_ATTR = "data-tour-elevated";

function elevateElement(el: Element) {
  const htmlEl = el as HTMLElement;
  /* Save original styles so we can restore them */
  htmlEl.setAttribute(ELEVATED_ATTR, "true");
  htmlEl.style.setProperty("--tour-orig-position", htmlEl.style.position || "");
  htmlEl.style.setProperty("--tour-orig-zindex", htmlEl.style.zIndex || "");
  htmlEl.style.setProperty("--tour-orig-pointer", htmlEl.style.pointerEvents || "");

  /* Elevate above the overlay (z-index 9998) */
  const computed = getComputedStyle(htmlEl);
  if (computed.position === "static") {
    htmlEl.style.position = "relative";
  }
  htmlEl.style.zIndex = "9999";
  htmlEl.style.pointerEvents = "auto";
  htmlEl.classList.add("tour-target-elevated");
}

function restoreElement(el: Element) {
  const htmlEl = el as HTMLElement;
  if (!htmlEl.hasAttribute(ELEVATED_ATTR)) return;

  htmlEl.style.position = htmlEl.style.getPropertyValue("--tour-orig-position");
  htmlEl.style.zIndex = htmlEl.style.getPropertyValue("--tour-orig-zindex");
  htmlEl.style.pointerEvents = htmlEl.style.getPropertyValue("--tour-orig-pointer");

  htmlEl.style.removeProperty("--tour-orig-position");
  htmlEl.style.removeProperty("--tour-orig-zindex");
  htmlEl.style.removeProperty("--tour-orig-pointer");
  htmlEl.removeAttribute(ELEVATED_ATTR);
  htmlEl.classList.remove("tour-target-elevated");
}

function restoreAllElevated() {
  document.querySelectorAll(`[${ELEVATED_ATTR}]`).forEach(restoreElement);
}

/* ─── Spotlight overlay + step card ─── */
function TourOverlay({
  steps,
  tourKey,
  onFinish,
}: {
  steps: TourStep[];
  tourKey: string;
  onFinish: () => void;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [transitioning, setTransitioning] = useState(false);
  const prevTargetRef = useRef<Element | null>(null);
  const step = steps[stepIdx];

  /* locate + elevate the target element */
  const updateRect = useCallback(() => {
    if (!step) return;
    const el = document.querySelector(`[data-tour="${step.target}"]`);
    if (el) {
      /* Restore previously elevated element */
      if (prevTargetRef.current && prevTargetRef.current !== el) {
        restoreElement(prevTargetRef.current);
      }
      /* Elevate new target */
      elevateElement(el);
      prevTargetRef.current = el;

      const r = el.getBoundingClientRect();
      setRect(r);
    } else {
      setRect(null);
    }
  }, [step]);

  /* Scroll target into view, then measure */
  useEffect(() => {
    if (!step) return;
    const el = document.querySelector(`[data-tour="${step.target}"]`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      /* Wait for scroll to finish before measuring */
      const timer = setTimeout(updateRect, 350);
      return () => clearTimeout(timer);
    } else {
      setRect(null);
    }
  }, [step, updateRect]);

  useEffect(() => {
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);
    return () => {
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [updateRect]);

  /* Cleanup on unmount */
  useEffect(() => {
    return () => restoreAllElevated();
  }, []);

  function finish() {
    restoreAllElevated();
    markTourSeen(tourKey);
    onFinish();
  }

  function goToStep(idx: number) {
    setTransitioning(true);
    /* Brief transition delay for smooth animation */
    setTimeout(() => {
      setStepIdx(idx);
      setTransitioning(false);
    }, 150);
  }

  function next() {
    if (stepIdx < steps.length - 1) {
      goToStep(stepIdx + 1);
    } else {
      finish();
    }
  }

  function back() {
    if (stepIdx > 0) goToStep(stepIdx - 1);
  }

  /* Compute card position relative to viewport (fixed) */
  const cardStyle = useMemo<React.CSSProperties>(() => {
    if (!rect) {
      return {
        position: "fixed" as const,
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
        width: 360,
      };
    }

    const pad = 16;
    const cardWidth = 360;
    const cardEstHeight = 180;
    const pos = step?.position ?? "auto";

    let top: number;
    let left: number;

    /* Auto-detect best position based on available space */
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const spaceRight = window.innerWidth - rect.right;
    const spaceLeft = rect.left;

    let resolvedPos = pos;
    if (pos === "auto" || !pos) {
      if (spaceBelow >= cardEstHeight + pad) resolvedPos = "bottom";
      else if (spaceAbove >= cardEstHeight + pad) resolvedPos = "top";
      else if (spaceRight >= cardWidth + pad) resolvedPos = "right";
      else if (spaceLeft >= cardWidth + pad) resolvedPos = "left";
      else resolvedPos = "bottom";
    }

    if (resolvedPos === "top") {
      top = rect.top - cardEstHeight - pad;
      left = rect.left + rect.width / 2 - cardWidth / 2;
    } else if (resolvedPos === "left") {
      top = rect.top + rect.height / 2 - cardEstHeight / 2;
      left = rect.left - cardWidth - pad;
    } else if (resolvedPos === "right") {
      top = rect.top + rect.height / 2 - cardEstHeight / 2;
      left = rect.right + pad;
    } else {
      /* bottom (default) */
      top = rect.bottom + pad;
      left = rect.left + rect.width / 2 - cardWidth / 2;
    }

    /* Clamp within viewport */
    left = Math.max(12, Math.min(left, window.innerWidth - cardWidth - 12));
    top = Math.max(12, Math.min(top, window.innerHeight - cardEstHeight - 12));

    return {
      position: "fixed" as const,
      top,
      left,
      width: cardWidth,
    };
  }, [rect, step?.position]);

  /* Progress dots */
  const dots = steps.map((_, i) => (
    <button
      key={i}
      onClick={() => goToStep(i)}
      className={`h-1.5 rounded-full transition-all duration-200 ${
        i === stepIdx
          ? "w-4 bg-emerald-400"
          : i < stepIdx
            ? "w-1.5 bg-emerald-600"
            : "w-1.5 bg-slate-600"
      }`}
      aria-label={`Go to step ${i + 1}`}
    />
  ));

  return (
    <>
      {/* Single overlay — click to dismiss */}
      <div
        className="tour-overlay"
        onClick={finish}
        aria-hidden
      />

      {/* Spotlight ring around the target */}
      {rect && !transitioning && (
        <div
          className="tour-spotlight"
          style={{
            position: "fixed",
            top: rect.top - 8,
            left: rect.left - 8,
            width: rect.width + 16,
            height: rect.height + 16,
            borderRadius: 8,
          }}
        />
      )}

      {/* Step card */}
      {!transitioning && (
        <div
          className="tour-card"
          style={cardStyle}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  {stepIdx + 1}/{steps.length}
                </span>
                <div className="flex items-center gap-1">
                  {dots}
                </div>
              </div>
              <h3 className="mt-2 text-[13px] font-semibold text-slate-100">
                {step?.title}
              </h3>
            </div>
            <button
              onClick={finish}
              className="rounded-full p-1 text-slate-500 transition-colors hover:bg-slate-700 hover:text-slate-300"
              aria-label="Close tour"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Description */}
          <p className="mt-2 text-[12px] leading-relaxed text-slate-400">
            {step?.description}
          </p>

          {/* Actions */}
          <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3">
            <button
              onClick={finish}
              className="flex items-center gap-1 text-[11px] text-slate-500 transition-colors hover:text-slate-300"
            >
              <SkipForward className="h-3 w-3" />
              Skip tour
            </button>
            <div className="flex gap-2">
              {stepIdx > 0 && (
                <button
                  onClick={back}
                  className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-700"
                >
                  <ChevronLeft className="h-3 w-3" />
                  Back
                </button>
              )}
              <button
                onClick={next}
                className="flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-[11px] font-medium text-white shadow-lg shadow-emerald-900/30 transition-colors hover:bg-emerald-500"
              >
                {stepIdx < steps.length - 1 ? (
                  <>
                    Next
                    <ChevronRight className="h-3 w-3" />
                  </>
                ) : (
                  "Finish ✓"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ─── Provider ─── */
export function WalkthroughProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [activeTourKey, setActiveTourKey] = useState<string | null>(null);
  const [activeTourSteps, setActiveTourSteps] = useState<TourStep[]>([]);
  const autoStartedRef = useRef<Set<string>>(new Set());

  const startTour = useCallback((path: string) => {
    const tour = TOURS[path];
    if (!tour || tour.steps.length === 0) return;
    setActiveTourKey(tour.key);
    setActiveTourSteps(tour.steps);
  }, []);

  const resetTours = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    autoStartedRef.current.clear();
  }, []);

  /* Auto-start tour for current page if not seen */
  useEffect(() => {
    /* Normalize pathname: strip trailing slash */
    const path = pathname.replace(/\/$/, "") || "/dashboard";

    /* Don't auto-start if already active or already auto-started this session */
    if (activeTourKey) return;
    if (autoStartedRef.current.has(path)) return;

    const tour = TOURS[path];
    if (!tour) return;

    const seen = getSeenTours();
    if (seen.includes(tour.key)) return;

    /* Small delay so the page has time to render data-tour elements */
    const timer = setTimeout(() => {
      autoStartedRef.current.add(path);
      startTour(path);
    }, 800);

    return () => clearTimeout(timer);
  }, [pathname, activeTourKey, startTour]);

  const ctx = useMemo<WalkthroughCtx>(
    () => ({
      startTour,
      resetTours,
      isTourActive: !!activeTourKey,
    }),
    [startTour, resetTours, activeTourKey]
  );

  return (
    <WalkthroughContext.Provider value={ctx}>
      {children}
      {activeTourKey && activeTourSteps.length > 0 && (
        <TourOverlay
          steps={activeTourSteps}
          tourKey={activeTourKey}
          onFinish={() => {
            setActiveTourKey(null);
            setActiveTourSteps([]);
          }}
        />
      )}
    </WalkthroughContext.Provider>
  );
}
