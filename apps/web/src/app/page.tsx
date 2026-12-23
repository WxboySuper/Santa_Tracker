import ClassicHome from '@/components/classic-home';
import VillageExperience from '@/components/village/village-experience';
import { loadExperiences } from '@/components/village/load-experiences';

export const dynamic = 'force-dynamic';

export default async function LandingPage() {
  return <VillageExperience experiences={await loadExperiences()} fallback={<ClassicHome path="/" />} />;
}
