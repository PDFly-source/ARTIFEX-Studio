/**
 * First-launch onboarding state. Stored in localStorage only — no account, no
 * server, and nothing is uploaded. A dismissal is permanent for this browser
 * until the user clears site data, and the gallery can always be reopened from
 * the workspace tools.
 */

export const ONBOARDING_KEY = 'artifex.onboarding.v1';

export interface OnboardingState {
  completed: boolean;
  completedAt: number | null;
  visits: number;
}

const DEFAULT_STATE: OnboardingState = { completed: false, completedAt: null, visits: 0 };

export function readOnboarding(): OnboardingState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(ONBOARDING_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<OnboardingState>;
    return {
      completed: parsed.completed === true,
      completedAt: typeof parsed.completedAt === 'number' ? parsed.completedAt : null,
      visits: typeof parsed.visits === 'number' ? parsed.visits : 0,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

function write(state: OnboardingState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ONBOARDING_KEY, JSON.stringify(state));
  } catch {
    // Storage may be unavailable (private mode); onboarding simply repeats.
  }
}

export function markOnboardingSeen(): OnboardingState {
  const state = readOnboarding();
  const next: OnboardingState = { ...state, visits: state.visits + 1 };
  write(next);
  return next;
}

export function completeOnboarding(): OnboardingState {
  const next: OnboardingState = {
    completed: true,
    completedAt: Date.now(),
    visits: readOnboarding().visits,
  };
  write(next);
  return next;
}

export function resetOnboarding(): OnboardingState {
  write(DEFAULT_STATE);
  return DEFAULT_STATE;
}
