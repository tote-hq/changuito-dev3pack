import { WatchRunner } from '../../../../components/game/Runner';

export const dynamic = 'force-dynamic';

export default async function WatchPage({ params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  return <WatchRunner gameId={gameId} />;
}
