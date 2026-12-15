import { NextResponse } from "next/server";

/** Version actuellement en ligne (comparée par l'application pour proposer la mise à jour). */
export function GET() {
  return NextResponse.json(
    {
      version: process.env.NEXT_PUBLIC_APP_VERSION,
      builtAt: process.env.NEXT_PUBLIC_APP_BUILT_AT,
      commit: process.env.NEXT_PUBLIC_APP_COMMIT,
    },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
