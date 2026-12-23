import VillageStatic from '@/components/village/village-static';
import VillageExperience from '@/components/village/village-experience';
import { loadExperiences } from '@/components/village/load-experiences';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'The North Pole Village' };

export default async function VillagePage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const experiences = await loadExperiences();
  const { view } = await searchParams;
  if (view === 'static') return <VillageStatic experiences={experiences} />;
  return <VillageExperience experiences={experiences} />;
}
