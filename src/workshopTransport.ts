import { browserWorkshopRequest } from "./browserWorkshop";
import { plannerPreference } from "./plannerPreference";

export const browserWorkshop = import.meta.env?.MODE === "pages";
export function workshopRequest(url: string, options?: RequestInit) {
  if (browserWorkshop) return browserWorkshopRequest(url, options);
  const provider = /^\/api\/(?:planner(?:\/connection)?|assistant|workspace-command)$/.test(url)
    ? plannerPreference() : null;
  if (!provider) return fetch(url, options);
  const headers = new Headers(options?.headers);
  headers.set("x-yardwork-planner", provider);
  return fetch(url, { ...options, headers });
}

export function workshopAsset(path: string) {
  return `${import.meta.env?.BASE_URL ?? "/"}${path.replace(/^\//, "")}`;
}
