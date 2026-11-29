/**
 * The spend limits behind /api/chat, kept in the shared counter.
 *
 * Runs after the guest or signed-in turn gate, so only a request that is about
 * to reach the model is counted. Two ceilings: turns per address per hour, and
 * turns for everyone per day. The day counts in Argentina time (UTC-3) so it
 * resets at local midnight.
 */
import { CHAT_GLOBAL_PER_DAY, CHAT_PER_IP_PER_HOUR, clientAddress } from './api-limits.ts';
import { guestTurnCounter, limiterUnavailableResponse, takeQuota, type TurnCounter } from './login-gate.ts';

const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 27 * 60 * 60;

export function chatDayKey(now: number = Date.now()): string {
  const local = new Date(now - 3 * 60 * 60 * 1000);
  return `changuito:chat-day:${local.toISOString().slice(0, 10)}`;
}

export function chatIpKey(ip: string): string {
  return `changuito:chat-ip-hour:${ip}`;
}

function limited(message: string, error: string, retryAfter: number): Response {
  return Response.json({ error, message }, { status: 429, headers: { 'retry-after': String(retryAfter) } });
}

export async function chargeChatBudget(
  req: Request,
  now: number = Date.now(),
  store: TurnCounter = guestTurnCounter(),
): Promise<Response | null> {
  const ip = clientAddress(req);
  if (ip !== 'unknown') {
    const hour = await takeQuota(chatIpKey(ip), CHAT_PER_IP_PER_HOUR, HOUR_SECONDS, store);
    if (hour === 'unavailable') return limiterUnavailableResponse();
    if (hour === 'limited') {
      return limited('Llegaste al límite de consultas por hora desde tu conexión. Probá de nuevo en un rato.', 'rate_limited', 600);
    }
  }
  const day = await takeQuota(chatDayKey(now), CHAT_GLOBAL_PER_DAY, DAY_SECONDS, store);
  if (day === 'unavailable') return limiterUnavailableResponse();
  if (day === 'limited') {
    return limited('Hoy se usó todo el cupo de consultas del asistente. Volvé mañana.', 'daily_limit', 3600);
  }
  return null;
}
