'use server';

import { activeQuestion } from '@/lib/archive';
import { nativeSchema, type NativeData } from '@/lib/native';
import { nativeData } from '@/lib/parser';
import { prisma } from '@/lib/prisma';
import { readingActivity, readingWindows, savedReading } from '@/lib/reading';
import { localSource } from '@/lib/storage';

const cache = new Map<string,NativeData>();
const pending = new Map<string,Promise<NativeData | null>>();

async function extract(file: string, input: object, key: string) {
  try {
    const result = await nativeData(await localSource(file),input);
    const parsed = nativeSchema.parse(result);
    if (cache.size >= 64) cache.delete(cache.keys().next().value!);
    cache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  } finally {
    pending.delete(key);
  }
}

export async function readExercise(id: string, stamp: string): Promise<NativeData | null> {
  if (typeof id !== 'string' || !/^[a-z0-9_-]{1,60}$/i.test(id) || typeof stamp !== 'string') return null;
  const row = await prisma.question.findUnique({
    where: { id, ...activeQuestion },
    select: { updatedAt:true, confidenceReasons:true, questionText:true, sourcePage:true, document:{select:{filePath:true}} },
  });
  if (!row || row.updatedAt.toISOString() !== stamp) return null;
  const key = id + ':' + stamp;
  const found = cache.get(key) ?? pending.get(key);
  if (found) return found;
  if (pending.size >= 2) return null;
  const activity = readingActivity(row.confidenceReasons);
  const windows = readingWindows(row.confidenceReasons);
  const reading = savedReading(row.confidenceReasons);
  const prompt = reading?.questionText ?? row.questionText;
  const sourcePage = reading?.sourcePage ?? row.sourcePage;
  if (!activity && !windows.length && !sourcePage) return null;
  const input = {
    prompt:prompt.slice(0,12000), windows, sourcePage,
    activity: activity && {kind:activity.kind, blank:activity.blank, cards:activity.cards, slots:activity.slots},
  };
  const task = extract(row.document.filePath,input,key);
  pending.set(key,task);
  return task;
}
