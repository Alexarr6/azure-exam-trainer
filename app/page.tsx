import { UploadForm } from '@/components/upload-form';
import { Library } from '@/components/library';
import { listDocuments } from '@/lib/documents';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const documents = await listDocuments();

  return (
    <>
      <UploadForm />
      <Library documents={documents} />
    </>
  );
}
