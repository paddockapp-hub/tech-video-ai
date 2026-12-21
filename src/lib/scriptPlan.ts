export type FieldId = 'mech' | 'aero' | 'civil' | 'energy' | 'mfg' | 'semi' | 'any';

export interface PlanAct {
  label: string;
  title: string;
  narration: string;
}

export interface ScriptPlan {
  topic: string;
  title: string;
  acts: PlanAct[];
}

export interface PlanResult {
  plan: ScriptPlan;
  source: 'llm';
}

export const FIELDS: { id: FieldId; label: string }[] = [
  { id: 'mech', label: '기계·자동차' },
  { id: 'aero', label: '항공우주' },
  { id: 'civil', label: '토목·구조' },
  { id: 'energy', label: '에너지·발전' },
  { id: 'mfg', label: '제조·소재' },
  { id: 'semi', label: '반도체·전자' },
];

/** The deployed site that serves the plan route for other origins (Lovable). */
const PLATFORM = (
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_API_URL) ||
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_STUDIO_API_URL ||
  'https://tech-video-ai.vercel.app'
).replace(/\/$/, '');

/** fetch에 상한을 둔다. 서버가 멈춘 채 응답하지 않으면 다음 엔드포인트로 넘어간다. */
async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 58_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks this site's own API, then the deployed site, for a Korean 5-act script.
 * 5막이 아닌 응답은 받지 않는다 (서버가 5막만 보장하도록 바꾼 뒤의 마지막 방어선).
 */
async function requestSitePlan(field: FieldId, avoid: string[] = []): Promise<PlanResult | null> {
  const endpoints = ['/api/studio/plan', `${PLATFORM}/api/studio/plan`];
  for (const endpoint of endpoints) {
    try {
      const res = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ field: field === 'any' ? undefined : field, avoid: avoid.slice(0, 24) }),
      });
      if (!res.ok) continue;
      const payload = await res.json();
      const plan = payload?.plan as ScriptPlan | undefined;
      if (!plan || !Array.isArray(plan.acts) || plan.acts.length !== 5) continue;
      return { plan, source: 'llm' };
    } catch {
      // try the next endpoint
    }
  }
  return null;
}

/**
 * Asks the site API first, then the `script-gen` edge function, for a Korean
 * topic + 5-act script. Returns null when both are unavailable, so the caller
 * falls back to the local template writer.
 */
export async function requestPlan(field: FieldId, avoid: string[] = []): Promise<PlanResult | null> {
  const site = await requestSitePlan(field, avoid);
  if (site) return site;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL as string | undefined;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string | undefined;
  if (!url || !anonKey) return null;

  try {
    const res = await fetchWithTimeout(`${url}/functions/v1/script-gen`, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ field: field === 'any' ? undefined : field, avoid: avoid.slice(0, 24) }),
      });

    if (!res.ok) return null;
    const payload = await res.json();
    const plan = payload?.plan as ScriptPlan | undefined;
    if (!plan || !Array.isArray(plan.acts) || plan.acts.length !== 5) return null;
    return { plan, source: 'llm' };
  } catch {
    return null;
  }
}
