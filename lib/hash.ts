import { createHash } from 'node:crypto';

export function sha256(buffer: Buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export function fingerprintQuestion(questionText: string, optionTexts: string[]) {
  return createHash('sha256')
    .update(`${questionText}\n${optionTexts.join('\n')}`)
    .digest('hex');
}
