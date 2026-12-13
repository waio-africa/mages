/** Thin fetch wrapper for the FastAPI backend under /api. */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Configurable backend origin (empty = same-origin /api). */
export const API_ORIGIN: string = ((import.meta.env.VITE_API_URL as string | undefined) || '').replace(/\/$/, '');

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_ORIGIN}/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { detail?: string }).detail ?? res.statusText);
  return data as T;
}

export type ApplicationType = 'member' | 'guest';
export interface AccreditationRequest {
  type: ApplicationType;
  country_code: string;
  organisation: string;
  organisation_type: 'ioi' | 'ministry' | 'university' | 'ngo' | 'other';
  website: string;
  contact_name: string;
  contact_role: string;
  email: string;
  phone: string;
  national_selection: 'existing' | 'planned' | 'none';
  expected_contestants: number;
  message: string;
  locale: string;
  /** Honeypot: must stay empty. */
  company: string;
}
