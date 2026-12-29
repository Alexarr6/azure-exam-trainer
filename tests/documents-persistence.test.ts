import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { ParseDocumentPayload } from '@/lib/contracts';

type PersistParsedDocument = typeof import('@/lib/documents')['persistParsedDocument'];
type PersistParseFailure = typeof import('@/lib/documents')['persistParseFailure'];

let prisma: PrismaClient;
let persistParsedDocument: PersistParsedDocument;
let persistParseFailure: PersistParseFailure;
let tempDir: string;

function payload(questions: ParseDocumentPayload['questions']): ParseDocumentPayload {
  return {
    parserVersion: 'test-parser',
    metrics: {
      pageCount: 1,
      questionCount: questions.length,
      lowConfidenceCount: 0,
      warnings: [],
      ocrAvailable: false,
    },
    questions,
  };
}

function question(
  overrides: Partial<ParseDocumentPayload['questions'][number]>,
): ParseDocumentPayload['questions'][number] {
  return {
    sourcePage: 1,
    sourceOrdinal: 1,
    questionText: 'Which Azure service stores blobs?',
    options: [
      { label: 'A', text: 'Azure Functions', isCorrect: false, displayOrder: 1 },
      { label: 'B', text: 'Azure Blob Storage', isCorrect: true, displayOrder: 2 },
    ],
    finalAnswer: 'B',
    explanation: 'Blob Storage stores object data.',
    references: [],
    parseConfidence: 0.95,
    confidenceReasons: [],
    needsReview: false,
    topic: null,
    ...overrides,
  };
}

beforeAll(async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'azure-exam-persistence-'));
  const database = join(tempDir, 'test.db');
  writeFileSync(database, '', { flag: 'wx' });
  process.env.DATABASE_URL = `file:${database}`;

  execFileSync('pnpm', ['exec', 'prisma', 'db', 'push', '--skip-generate'], {
    cwd: process.cwd(),
    env: { ...process.env },
    stdio: 'pipe',
  });

  ({ prisma } = await import('@/lib/prisma'));
  ({ persistParsedDocument, persistParseFailure } = await import('@/lib/documents'));
});

afterAll(async () => {
  await prisma?.$disconnect();
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('persistParsedDocument', () => {
  it('replaces existing questions and options when reparsing the same document sha256', async () => {
    const documentInput = {
      title: 'AZ-900 snapshot test',
      examCode: 'AZ-900',
      fileName: 'az-900.pdf',
      filePath: 'var/uploads/az-900.pdf',
      sha256: 'same-document-sha256',
    };

    const firstDocument = await persistParsedDocument({
      ...documentInput,
      payload: payload([
        {
          sourcePage: 1,
          sourceOrdinal: 1,
          questionText: 'Which Azure service stores blobs?',
          options: [
            { label: 'A', text: 'Azure Functions', isCorrect: false, displayOrder: 1 },
            { label: 'B', text: 'Azure Blob Storage', isCorrect: true, displayOrder: 2 },
          ],
          finalAnswer: 'B',
          explanation: 'Blob Storage stores object data.',
          references: ['https://learn.microsoft.com/azure/storage/blobs/'],
          parseConfidence: 0.95,
          confidenceReasons: [],
          needsReview: false,
          topic: 'Storage',
        },
        {
          sourcePage: 1,
          sourceOrdinal: 2,
          questionText: 'Obsolete contaminated question from the previous parse',
          options: [
            { label: 'A', text: 'Stale option should disappear', isCorrect: true, displayOrder: 1 },
          ],
          finalAnswer: 'A',
          explanation: null,
          references: [],
          parseConfidence: 0.4,
          confidenceReasons: [],
          needsReview: true,
          topic: null,
        },
      ]),
    });

    await persistParsedDocument({
      ...documentInput,
      title: 'AZ-900 snapshot test reparsed',
      payload: payload([
        {
          sourcePage: 1,
          sourceOrdinal: 1,
          questionText: 'Which Azure service stores blobs?',
          options: [
            { label: 'A', text: 'Azure Blob Storage', isCorrect: true, displayOrder: 1 },
            { label: 'B', text: 'Azure Queue Storage', isCorrect: false, displayOrder: 2 },
          ],
          finalAnswer: 'A',
          explanation: 'The clean reparse has different options and answer ordering.',
          references: ['https://learn.microsoft.com/azure/storage/blobs/storage-blobs-introduction'],
          parseConfidence: 0.98,
          confidenceReasons: [],
          needsReview: false,
          topic: 'Storage',
        },
      ]),
    });

    const reparsed = await prisma.document.findUniqueOrThrow({
      where: { sha256: documentInput.sha256 },
      include: {
        questions: {
          include: { options: { orderBy: { displayOrder: 'asc' } } },
          orderBy: { sourceOrdinal: 'asc' },
        },
      },
    });

    expect(reparsed.id).toBe(firstDocument.id);
    expect(reparsed.title).toBe('AZ-900 snapshot test reparsed');
    expect(reparsed.questions).toHaveLength(1);
    expect(reparsed.questions[0].questionText).toBe('Which Azure service stores blobs?');
    expect(reparsed.questions[0].finalAnswer).toBe('A');
    expect(reparsed.questions[0].options.map((option) => option.text)).toEqual([
      'Azure Blob Storage',
      'Azure Queue Storage',
    ]);

    const allPersistedOptionText = reparsed.questions.flatMap((question) =>
      question.options.map((option) => option.text),
    );
    expect(allPersistedOptionText).not.toContain('Stale option should disappear');
    expect(allPersistedOptionText).not.toContain('Azure Functions');
  });

  it('persists parser confidence reasons for review diagnostics', async () => {
    const documentInput = {
      title: 'AZ-900 confidence reasons test',
      examCode: 'AZ-900',
      fileName: 'az-900-confidence.pdf',
      filePath: 'var/uploads/az-900-confidence.pdf',
      sha256: 'confidence-reasons-sha256',
    };

    await persistParsedDocument({
      ...documentInput,
      payload: payload([
        question({
          confidenceReasons: [
            {
              code: 'answer_inferred_from_block',
              message: 'Answer was inferred from a nearby answer block.',
              severity: 'warning',
              pageNumber: 1,
            },
          ],
          needsReview: true,
        }),
      ]),
    });

    const persisted = await prisma.question.findFirstOrThrow({
      where: { document: { sha256: documentInput.sha256 } },
    });

    expect(persisted.confidenceReasons).toEqual([
      {
        code: 'answer_inferred_from_block',
        message: 'Answer was inferred from a nearby answer block.',
        severity: 'warning',
        pageNumber: 1,
      },
    ]);
  });

  it('clears stale questions and options when reparsing fails for an existing document', async () => {
    const documentInput = {
      title: 'AZ-900 parse failure cleanup test',
      examCode: 'AZ-900',
      fileName: 'az-900-failure.pdf',
      filePath: 'var/uploads/az-900-failure.pdf',
      sha256: 'parse-failure-cleanup-sha256',
    };

    const parsed = await persistParsedDocument({
      ...documentInput,
      payload: payload([question({ sourceOrdinal: 1 })]),
    });

    await persistParseFailure({
      ...documentInput,
      title: 'AZ-900 parse failure cleanup test failed',
      notes: 'Parser crashed during extraction.',
    });

    const failed = await prisma.document.findUniqueOrThrow({
      where: { sha256: documentInput.sha256 },
      include: { questions: { include: { options: true } } },
    });

    expect(failed.id).toBe(parsed.id);
    expect(failed.status).toBe('parse_failed');
    expect(failed.detectedCount).toBe(0);
    expect(failed.lowConfidenceCount).toBe(0);
    expect(failed.parserVersion).toBeNull();
    expect(failed.questions).toHaveLength(0);
  });

  it('skips repeated low-value no-option questions with duplicate fingerprints', async () => {
    const documentInput = {
      title: 'AZ-104 footer duplicate test',
      examCode: 'AZ-104',
      fileName: 'az_104_sample_10p.pdf',
      filePath: 'var/uploads/az_104_sample_10p.pdf',
      sha256: 'duplicate-low-value-question-sha256',
    };

    await persistParsedDocument({
      ...documentInput,
      payload: payload([
        question({
          sourceOrdinal: 1,
          questionText: '/19/23, 8:47 AM',
          options: [],
          finalAnswer: null,
          explanation: null,
          parseConfidence: 0.2,
          needsReview: true,
        }),
        question({
          sourceOrdinal: 2,
          questionText: '/19/23, 8:47 AM',
          options: [],
          finalAnswer: null,
          explanation: null,
          parseConfidence: 0.2,
          needsReview: true,
        }),
        question({ sourceOrdinal: 3 }),
      ]),
    });

    const persisted = await prisma.document.findUniqueOrThrow({
      where: { sha256: documentInput.sha256 },
      include: { questions: { orderBy: { sourceOrdinal: 'asc' } } },
    });

    expect(persisted.detectedCount).toBe(1);
    expect(persisted.questions.map((persistedQuestion) => persistedQuestion.questionText)).toEqual([
      'Which Azure service stores blobs?',
    ]);
    expect(persisted.notes).toContain('Skipped duplicate low-value question at ordinal 1');
    expect(persisted.notes).toContain('Skipped duplicate low-value question at ordinal 2');
  });

  it('preserves non-low-value duplicate fingerprints with deterministic collision fingerprints', async () => {
    const documentInput = {
      title: 'AZ-104 fingerprint collision test',
      examCode: 'AZ-104',
      fileName: 'az-104.pdf',
      filePath: 'var/uploads/az-104.pdf',
      sha256: 'duplicate-non-low-value-question-sha256',
    };

    await persistParsedDocument({
      ...documentInput,
      payload: payload([
        question({ sourceOrdinal: 1, explanation: 'First explanation.' }),
        question({ sourceOrdinal: 2, explanation: 'Second explanation.' }),
      ]),
    });

    const persisted = await prisma.document.findUniqueOrThrow({
      where: { sha256: documentInput.sha256 },
      include: { questions: { orderBy: { sourceOrdinal: 'asc' } } },
    });

    expect(persisted.detectedCount).toBe(2);
    expect(persisted.questions).toHaveLength(2);
    expect(new Set(persisted.questions.map((persistedQuestion) => persistedQuestion.fingerprint)).size).toBe(2);
    expect(persisted.notes).toContain('Preserved fingerprint collision at ordinal 2');
  });

  it('preserves repeated no-option question text when it is not recognized as chrome', async () => {
    const documentInput = {
      title: 'AZ-104 repeated stem test',
      examCode: 'AZ-104',
      fileName: 'az-104-repeated-stem.pdf',
      filePath: 'var/uploads/az-104-repeated-stem.pdf',
      sha256: 'duplicate-real-no-option-question-sha256',
    };

    await persistParsedDocument({
      ...documentInput,
      payload: payload([
        question({
          sourceOrdinal: 1,
          questionText: 'Which Azure service should you use for this requirement?',
          options: [],
          finalAnswer: null,
          explanation: null,
          needsReview: true,
        }),
        question({
          sourceOrdinal: 2,
          questionText: 'Which Azure service should you use for this requirement?',
          options: [],
          finalAnswer: null,
          explanation: null,
          needsReview: true,
        }),
      ]),
    });

    const persisted = await prisma.document.findUniqueOrThrow({
      where: { sha256: documentInput.sha256 },
      include: { questions: { orderBy: { sourceOrdinal: 'asc' } } },
    });

    expect(persisted.detectedCount).toBe(2);
    expect(persisted.questions).toHaveLength(2);
    expect(persisted.notes).toContain('Preserved fingerprint collision at ordinal 2');
    expect(persisted.notes).not.toContain('Skipped duplicate low-value question');
  });
});

describe('cross-document review', () => {
  it('flags disagreement on exact prompts and choices without rewriting stored answers', async () => {
    const { getDocument, listDocuments, countDisputes } = await import('@/lib/documents');
    const add = (name: string, key: string, second = 'Monday', flagged = false) => persistParsedDocument({
      title: name,
      fileName: name + '.pdf',
      filePath: name + '.pdf',
      sha256: name,
      payload: payload([question({
        questionText: 'Which of these is a color?',
        finalAnswer: key,
        needsReview: flagged,
        options: [
          { label: 'A', text: 'Pink', isCorrect: key === 'A', displayOrder: 1 },
          { label: 'B', text: second, isCorrect: key === 'B', displayOrder: 2 },
        ],
      })]),
    });
    const first = await add('first', 'A');
    const agreeing = await add('matching', 'A');
    const otherChoices = await add('variant', 'B', 'Friday');
    await add('scan', 'B', 'Monday', true);
    expect(await countDisputes(first.id)).toBe(0);
    const different = await add('different', 'B');
    const library = await listDocuments();
    for (const id of [first.id, agreeing.id, different.id]) {
      const doc = await getDocument(id);
      expect(doc?.conflicts).toBe(1);
      expect(doc?.questions[0].needsReview).toBe(true);
      expect(doc?.questions[0].confidenceReasons).toContainEqual({ code: 'library-conflict', severity: 'warning' });
      expect(library.find(row => row.id === id)?.lowConfidenceCount).toBe(1);
      expect(await countDisputes(id)).toBe(1);
    }
    expect(await countDisputes(otherChoices.id)).toBe(0);
    expect((await getDocument(first.id))?.questions[0].finalAnswer).toBe('A');
    expect((await getDocument(different.id))?.questions[0].finalAnswer).toBe('B');
    const original = await prisma.question.findFirstOrThrow({ where: { documentId: first.id } });
    expect(original.needsReview).toBe(false);
  });
});

describe('private review', () => {
  it('keeps extracted fields and exhibit coordinates intact across edits, stale saves and undo', async () => {
    const { recordCorrection } = await import('@/lib/corrections');
    const { getDocument } = await import('@/lib/documents');
    const doc = await persistParsedDocument({
      title: 'Rocks', examCode: 'GEO', fileName: 'rocks.pdf', filePath: 'rocks.pdf', sha256: 'geology',
      payload: payload([question({
        questionText: 'How does the grain size change?',
        options: [], needsReview: true, finalAnswer: null,
        regions: [{ page: 1, top: 50, bottom: 150 }],
        confidenceReasons: [{ code:'options-missing', message:'Missing options', severity:'error' }],
      })]),
    });
    const read = async () => (await getDocument(doc.id))!.questions[0];
    const raw = await read();
    expect(raw.excerptCount).toBe(1);
    expect(raw.needsReview).toBe(true);
    const draft = {
      kind: 'table', prompt: 'Choose the grain size in each sample.',
      rows: ['Top', 'Bottom'], options: ['Large', 'Small'], keys: ['B','B'], url: '', evidence: '',
    };
    expect(await recordCorrection(raw.id, raw.version!, {...draft, keys: ['C']})).toBe(false);
    expect(await recordCorrection(raw.id, raw.version!, draft)).toBe(true);
    expect(await recordCorrection(raw.id, raw.version!, null)).toBe(false);
    const edited = await read();
    expect(edited.needsReview).toBe(false);
    expect(edited.excerptCount).toBe(1);
    expect(edited.finalAnswer).toBe('B,B');
    expect(edited.questionText).toBe(draft.prompt);
    expect((await prisma.question.findUniqueOrThrow({ where:{id:raw.id} })).questionText).toBe(raw.questionText);
    expect(await recordCorrection(raw.id, edited.version!, null)).toBe(true);
    const restored = await read();
    expect(restored).toEqual({ ...raw, version:restored.version });
  });

  it('scopes conflicts to the group and requires evidence to adjudicate one at the server', async () => {
    const { recordCorrection } = await import('@/lib/corrections');
    const { catalog } = await import('@/lib/catalog');
    const prompt = 'Which planet is marked by the ring?';
    const create = (title: string, examCode: string, key: string) => persistParsedDocument({
      title, examCode, fileName: title+'.pdf', filePath: title+'.pdf', sha256: title,
      payload: payload([question({questionText: prompt, finalAnswer:key, options:['Saturn','Mars'].map((text,index) =>
        ({ text, label: 'AB'[index], displayOrder: index+1, isCorrect:key==='AB'[index] }))})]),
    });
    const one = await create('Planet1','Astro', 'A');
    const two = await create('Planet2',' astro ', 'B');
    const three = await create('Planet3','Biology','A');
    const first = await catalog();
    expect(first.document(one.id)?.conflicts).toBe(1);
    expect(first.document(two.id)?.uniqueCount).toBe(0);
    expect(first.document(three.id)?.uniqueCount).toBe(1);
    const q = first.document(one.id)!.questions[0];
    const draft = { kind:'choice', prompt, options:['Saturn','Mars'], keys:['B'], rows:[], evidence:'', url:'' };
    expect(await recordCorrection(q.id,q.version!,draft)).toBe(false);
    expect(await recordCorrection(q.id,q.version!,{...draft, evidence:'The chart labels Mars with a ring.',
      url:'https://learn.microsoft.com/en-us/training/modules/' })).toBe(true);
    const edited = await catalog();
    expect(edited.document(one.id)?.conflicts).toBe(0);
    expect(edited.banks.find(b=>b.name==='ASTRO')?.playable).toHaveLength(1);
    expect(edited.banks.find(b=>b.name==='ASTRO')?.playable[0].finalAnswer).toBe('B');
  });
});

describe('opt-in rereading', () => {
  it('requires an exact passage when an exhibit or regional OCR changes the opening words', async () => {
    const { sameReadingPosition } = await import('@/lib/reading');
    const printed = 'Move the second photo from the lower drawer to the board';
    const prompt = 'Which of the four photographs is still on the shelf?';
    const recovered = question({
      questionText: prompt,
      options: [{ displayOrder:1, label:'A',text:printed,isCorrect:true }],
      confidenceReasons:[{ code:'region-ocr', severity:'warning', message:'Check the scan' }],
    });
    expect(sameReadingPosition(printed,recovered)).toBe(true);
    expect(sameReadingPosition(printed,{ ...recovered,confidenceReasons:[] })).toBe(false);
    expect(sameReadingPosition('Choose a location.', recovered)).toBe(false);
    expect(sameReadingPosition(printed.replace('lower','upper').replace('from','above'),recovered)).toBe(false);
    expect(sameReadingPosition(prompt,{ ...recovered,questionText:'Before the visit. '+prompt })).toBe(true);
  });

  it('refuses changed files, shifted positions or counts before storing a reversible overlay', async () => {
    const { getDocument } = await import('@/lib/documents');
    const { saveReading, readingWindows } = await import('@/lib/reading');
    const { recordCorrection } = await import('@/lib/corrections');
    const examCode = 'ART';
    const old = question({ questionText: 'Which of these colors appears in the following table?',
      needsReview: true, confidenceReasons:[{ code:'visual-context', message:'Table needed', severity:'warning' }] });
    const doc = await persistParsedDocument({
      title:'Palette', examCode, fileName:'palette.pdf', filePath:'palette.pdf', sha256:'color',
      payload: { ...payload([old]), parserVersion:'0.2.0' },
    });
    const before = (await getDocument(doc.id))!.questions[0];
    const regions = [{page:1,top:25,bottom:175}];
    const next = { ...old, needsReview:false, regions,
      confidenceReasons:[{code:'context-attached',severity:'info' as const,message:'Required'}] };
    const reading = { ...payload([next]), parserVersion:'0.3.0' };
    expect(await saveReading(doc.id, 'other', reading)).toBe(false);
    for (const questions of [[],[next,next],[{...next,sourcePage:2}],[{...next,sourceOrdinal:3}],
      [{...next,questionText:'Another question entirely.'}]]) {
      expect(await saveReading(doc.id,'color',{...reading,questions})).toBe(false);
    }
    expect((await getDocument(doc.id))!.questions[0]).toEqual(before);
    expect(await saveReading(doc.id,'color',reading)).toBe(true);
    expect(await saveReading(doc.id,'color',reading)).toBe(false);
    const updated = (await getDocument(doc.id))!.questions[0];
    expect(updated.options).toEqual(before.options);
    expect(updated.id).toBe(before.id);
    expect(updated.requiredExcerpt).toBe(true);
    expect(updated.excerptCount).toBe(1);
    expect(updated.needsReview).toBe(false);
    const saved = await prisma.question.findUniqueOrThrow({where:{id:before.id}});
    expect(saved.needsReview).toBe(true);
    expect(readingWindows(saved.confidenceReasons)).toEqual(regions);
    expect(await recordCorrection(before.id, before.version!, {kind:'choice', prompt:old.questionText,
      options:['Blue','Orange'], rows:[], keys:['B'], url:'', evidence:''})).toBe(false);
  });
});

it('keeps the catalog readable beyond a thousand questions across documents', async () => {
  const { catalog } = await import('@/lib/catalog');
  const source = await prisma.document.create({data:{
    title:'Many', fileName:'many.pdf', sha256:'large-set', examCode:'synthetic', filePath:'many.pdf',
    pageCount:250, detectedCount:1152,
  }});
  await prisma.question.createMany({
    data: Array.from({length:1152}, (_, n)=>({
      documentId: source.id, sourceOrdinal:n+1, sourcePage:1+Math.floor(n/5),
      fingerprint:'demo-'+n, questionText:'Which badge belongs in box '+n+'?', needsReview:false, finalAnswer:'A',
    })),
  });
  const rows = await prisma.question.findMany({where:{documentId:source.id},select:{id:true}});
  await prisma.option.createMany({data:rows.flatMap(row=>['Red','Blue'].map((text,index) => ({
    questionId:row.id,label:'AB'[index],text,displayOrder:index+1,isCorrect:index===0,
  })))});
  const result = await catalog();
  expect(result.document(source.id)?.uniqueCount).toBe(1152);
  expect(result.banks.find(b=>b.name==='SYNTHETIC')?.playable).toHaveLength(1152);
});

describe('private library maintenance', () => {
  async function example(key: string) {
    const source = question({questionText: 'Which flag has a blue square?'});
    const second = question({sourceOrdinal:2, questionText:'What does the compass show?'});
    const doc = await persistParsedDocument({
      title:'Islands ' + key, fileName:'map.pdf', filePath:'map.pdf', examCode:key, sha256:key,
      payload:{...payload([source, second]), parserVersion:'0.3.0'},
    });
    return { doc, source, second };
  }

  it('removes an entire document from all study routes without changing its records and restores it once', async () => {
    const { librarySummary } = await import('@/lib/catalog');
    const { getDocument } = await import('@/lib/documents');
    const { setArchived } = await import('@/lib/archive');
    const { recordCorrection } = await import('@/lib/corrections');
    const { readPreview } = await import('@/app/documents/source');
    const { readExercise } = await import('@/app/documents/native');
    const { doc, source } = await example('ISLANDS');
    const copy = await getDocument(doc.id);
    const item = copy!.questions[0];
    const version = doc.updatedAt.toISOString();
    expect(await setArchived(doc.id, 'stale', true)).toBe(false);
    expect(await setArchived(doc.id, version, true)).toBe(true);
    expect(await setArchived(doc.id, version, false)).toBe(false);
    expect(await getDocument(doc.id)).toBeNull();
    const library = await librarySummary();
    expect(library.documents.some(d => d.id === doc.id)).toBe(false);
    expect(library.banks.some(b => b.name === 'ISLANDS')).toBe(false);
    const archived = library.archived.find(d => d.id === doc.id)!;
    expect(archived.title).toBe(doc.title);
    expect(await readPreview(doc.id, {kind:'page',index:1})).toBeNull();
    expect(await readExercise(item.id, item.version!)).toBeNull();
    await expect(persistParsedDocument({...doc, payload:payload([source])})).rejects.toThrow('Restore or reindex');
    await expect(persistParseFailure({...doc, notes:'Read failed'})).rejects.toThrow('Restore or reindex');
    expect(await recordCorrection(item.id, item.version!, {kind:'choice', prompt:item.questionText,
      options:['Blue','Orange'], rows:[], keys:['B'], url:'', evidence:''})).toBe(false);
    expect(await setArchived(doc.id, archived.stamp, false)).toBe(true);
    expect((await getDocument(doc.id))!.questions).toEqual(copy!.questions);
    expect((await prisma.document.findUniqueOrThrow({where:{id:doc.id}})).notes).toEqual(doc.notes);
  });

  it('counts only unscored interactive items in the library shortcut',async () => {
    const { getDocument } = await import('@/lib/documents');
    const { matchesFilter } = await import('@/lib/study');
    const form = question({questionText:'HOTSPOT - Pick the signs.', needsReview:true, options:[], finalAnswer:null});
    const open = question({sourceOrdinal:2, questionText:'Explain why the rock is blue.',needsReview:true, options:[], finalAnswer:null});
    const doc = await persistParsedDocument({title:'Signposts',fileName:'signposts.pdf',filePath:'signposts.pdf',
      sha256:'signposts',examCode:'Hike',payload:payload([form,open,question({sourceOrdinal:3})])});
    const summary = (await getDocument(doc.id))!;
    expect(summary.unscoredInteractive).toBe(1);
    expect(summary.lowConfidenceCount).toBe(2);
    expect(summary.questions.filter(q=>matchesFilter(q,undefined,'unscored-graphic')).map(q=>q.sourceOrdinal)).toEqual([1]);
  });

  it('protects edited source areas even when two questions have exactly the same text on the same page', async () => {
    const { saveReading } = await import('@/lib/reading');
    const { getDocument } = await import('@/lib/documents');
    const { recordCorrection } = await import('@/lib/corrections');
    const visual = (top:number) => question({
      questionText:'Mark the second building in the plan.',
      needsReview:true, finalAnswer:null, options:[],
      activity:{kind:'image',blank:{page:1,top,bottom:top+100,left:15,right:420},keys:[],slots:[],cards:[]},
    });
    const first = visual(10);
    const input = {title:'Plans', fileName:'plans.pdf', filePath:'plans.pdf', sha256:'plans', examCode:'PLAN'};
    const reading = (top:number) => ({...payload([visual(top)]),parserVersion:'0.4.0'});
    const doc = await persistParsedDocument({...input,payload:payload([first])});
    const read = async () => (await getDocument(doc.id))!.questions[0];
    const raw = await read();
    expect((await getDocument(doc.id))!.unscoredInteractive).toBe(0);
    await expect(persistParsedDocument({...input,payload:reading(20),onlyEmpty:true})).rejects.toThrow('Restore or reindex');
    expect(await recordCorrection(raw.id,raw.version!,{kind:'choice',prompt:first.questionText,rows:[],
      options:['Shed','House'],keys:['A'],url:'',evidence:''})).toBe(true);
    const edited = await read();
    await expect(persistParsedDocument({...input,payload:reading(20)})).rejects.toThrow('Restore or reindex');
    await expect(persistParseFailure({...input,notes:'Failed'})).rejects.toThrow('Restore or reindex');
    expect(await saveReading(doc.id,input.sha256,reading(260))).toBe(false);
    expect(await saveReading(doc.id,input.sha256,reading(10),'stale')).toBe(false);
    expect(await read()).toEqual(edited);
    expect(await saveReading(doc.id,input.sha256,reading(10.2),doc.updatedAt.toISOString())).toBe(true);
    expect((await read()).revision).toEqual(edited.revision);
  });

  it('reindexes added or dropped fragments without losing source rows, edits, or the document group', async () => {
    const { saveReading } = await import('@/lib/reading');
    const { getDocument } = await import('@/lib/documents');
    const { recordCorrection } = await import('@/lib/corrections');
    const { doc, second } = await example('COMPASS');
    const initial = (await getDocument(doc.id))!.questions;
    const edited = initial[1];
    const correction = {kind:'choice',prompt:'Which direction is shown?',options:['North','West'],
      rows:[],keys:['A'],url:'',evidence:''};
    expect(await recordCorrection(edited.id, edited.version!, correction)).toBe(true);
    const reading = (questions: typeof second[]) => ({...payload(questions),parserVersion:'0.4.0'});
    const kept = { ...second, sourceOrdinal:1 };
    const extra = question({sourceOrdinal:2, questionText:'When was the map drawn?'});
    expect(await saveReading(doc.id,'COMPASS',reading([extra]))).toBe(false);
    expect(await saveReading(doc.id,'COMPASS',reading([{...kept,sourcePage:2}]))).toBe(false);
    expect(await saveReading(doc.id,'COMPASS',reading([kept]))).toBe(true);
    const result = (await getDocument(doc.id))!;
    expect(result.questions.map(q=>q.id)).toEqual([edited.id]);
    expect(result.questions[0].sourceOrdinal).toBe(1);
    expect(result.questions[0].revision?.keys).toEqual(['A']);
    expect(result.group).toBe('COMPASS');
    expect(await prisma.question.findUnique({where:{id:initial[0].id}})).toBeTruthy();
    expect(await saveReading(doc.id,'COMPASS',reading([kept,extra]))).toBe(true);
    const before = (await getDocument(doc.id))!;
    expect(before.questions.map(q=>q.questionText)).toEqual([correction.prompt,extra.questionText]);
    expect(await saveReading(doc.id,'COMPASS',reading([kept,extra]))).toBe(true);
    expect((await getDocument(doc.id))!.questions.map(q=>q.id)).toEqual(before.questions.map(q=>q.id));
    expect(await prisma.question.count({where:{documentId:doc.id}})).toBe(3);
  });
});
