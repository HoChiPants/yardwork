import { plannerProviderSchema, type PlannerProvider } from "./plannerConnectionSchema";

const storageKey = "yardwork.planner-provider";
const event = "yardwork-planner-provider";

export function plannerPreference(): PlannerProvider | null {
  try {
    const stored = plannerProviderSchema.safeParse(window.localStorage.getItem(storageKey));
    return stored.success ? stored.data : null;
  } catch {
    return null;
  }
}

export function savePlannerPreference(provider: PlannerProvider | null) {
  try {
    if (provider) window.localStorage.setItem(storageKey, provider);
    else window.localStorage.removeItem(storageKey);
  } catch {
    // Storage can be disabled in the browser.
  }
  window.dispatchEvent(new Event(event));
}

export function subscribePlannerPreference(listener: () => void) {
  window.addEventListener(event, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(event, listener);
    window.removeEventListener("storage", listener);
  };
}
