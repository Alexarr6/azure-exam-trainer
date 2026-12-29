import { UploadForm } from '@/components/upload-form';
import { Banks } from '@/components/banks';
import { Library } from '@/components/library';
import { librarySummary } from '@/lib/catalog';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const { documents, banks, archived } = await librarySummary();
  return (
    <div className={documents.length ? 'populated' : undefined}>
      <UploadForm groups={banks.map(bank => bank.name)} />
      <Banks banks={banks} />
      <Library documents={documents} archived={archived} />
    </div>
  );
}
