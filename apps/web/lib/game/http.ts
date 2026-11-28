import { NextResponse } from 'next/server';

import { GAME_CORS } from './cors.ts';

export function gameJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: GAME_CORS });
}

export function gameOptions(): NextResponse {
  return new NextResponse(null, { status: 204, headers: GAME_CORS });
}

export async function readBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return {};
  }
}
