import { PlayRunner } from '../../components/game/Runner';

export const dynamic = 'force-dynamic';

export default async function GamePage({
  searchParams,
}: {
  searchParams: Promise<{ seed?: string; embed?: string }>;
}) {
  const params = await searchParams;
  return <PlayRunner seed={params.seed} embed={params.embed === '1'} />;
}
