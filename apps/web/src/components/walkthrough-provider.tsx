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
  const cardRef = useRef<HTMLDivElement>(null);
  const step = steps[stepIdx];

  /* locate the target element */
  const updateRect = useCallback(() => {
    if (!step) return;
    const el = document.querySelector(`[data-tour="${step.target}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      setRect(r);
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      setRect(null);
    }
  }, [step]);

  useEffect(() => {
    updateRect();
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);
    return () => {
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [updateRect]);

  function finish() {
    markTourSeen(tourKey);
    onFinish();
  }

  function next() {
    if (stepIdx < steps.length - 1) {
      setStepIdx(stepIdx + 1);
    } else {
      finish();
    }
  }

  function back() {
    if (stepIdx > 0) setStepIdx(stepIdx - 1);
  }

  /* Compute card position */
  const cardStyle = useMemo<React.CSSProperties>(() => {
    if (!rect) {
      return {
        position: "fixed",
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
      };
    }
    const padding = 12;
    const cardWidth = 340;
    const pos = step?.position ?? "bottom";

    let top: number;
    let left: number;

    if (pos === "top") {
      top = rect.top + window.scrollY - padding - 10;
      left = rect.left + rect.width / 2 - cardWidth / 2;
    } else if (pos === "left") {
      top = rect.top + window.scrollY + rect.height / 2;
      left = rect.left - cardWidth - padding;
    } else if (pos === "right") {
      top = rect.top + window.scrollY + rect.height / 2;
      left = rect.right + padding;
    } else {
      /* bottom (default) */
      top = rect.bottom + window.scrollY + padding;
      left = rect.left + rect.width / 2 - cardWidth / 2;
    }

    /* Keep the card within viewport */
    left = Math.max(16, Math.min(left, window.innerWidth - cardWidth - 16));
    top = Math.max(16, top);

    return {
      position: "absolute" as const,
      top,
      left,
      width: cardWidth,
    };
  }, [rect, step?.position]);

  return (
    <>
      {/* Backdrop */}
      <div
        className="tour-backdrop"
        onClick={finish}
        aria-hidden
      />

      {/* Spotlight cutout */}
      {rect && (
        <div
          className="tour-spotlight"
          style={{
            position: "fixed",
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
            borderRadius: 6,
          }}
        />
      )}

      {/* Step card */}
      <div
        ref={cardRef}
        className="tour-card"
        style={cardStyle}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-emerald-500">
              Step {stepIdx + 1} of {steps.length}
            </div>
            <h3 className="mt-1 text-sm font-semibold text-slate-100">
              {step?.title}
            </h3>
          </div>
          <button
            onClick={finish}
            className="rounded p-0.5 text-slate-500 hover:text-slate-300"
            aria-label="Close tour"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          {step?.description}
        </p>

        <div className="mt-4 flex items-center justify-between">
          <button
            onClick={finish}
            className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-300"
          >
            <SkipForward className="h-3 w-3" />
            Skip tour
          </button>
          <div className="flex gap-1.5">
            {stepIdx > 0 && (
              <button
                onClick={back}
                className="flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-slate-700"
              >
                <ChevronLeft className="h-3 w-3" />
                Back
              </button>
            )}
            <button
              onClick={next}
              className="flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-500"
            >
              {stepIdx < steps.length - 1 ? (
                <>
                  Next
                  <ChevronRight className="h-3 w-3" />
                </>
              ) : (
                "Finish"
              )}
            </button>
          </div>
        </div>
      </div>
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
