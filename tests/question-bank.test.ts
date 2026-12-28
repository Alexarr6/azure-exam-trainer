import { describe, expect, it } from 'vitest';
import { buildBank, groupName, uniqueQuestions } from '@/lib/bank';
import { correctionSchema, officialLink, sourceWindows, type Correction } from '@/lib/review';
import { canGrade, evaluate, readProgress, saveProgress, type StudyQuestion } from '@/lib/study';

function row(id: string, key: string | null, prompt = 'Which tile is closest to the window?'): StudyQuestion {
  return {
    id, sourcePage: 1, sourceOrdinal: 1, documentId: 'file-'+id, documentTitle: id,
    questionText: prompt, explanation: null, referencesRaw: null,
    finalAnswer: key, needsReview: !key, flags: key ? [] : ['final-answer-missing'],
    options: ['Blue', 'Taupe', 'Linen'].map((text,index) => ({
      text, label: 'ABC'[index], id: id+index, isCorrect: key === 'ABC'[index],
    })),
  };
}

function solution(id: string, key: string): StudyQuestion {
  return { ...row(id, key), needsReview: true, options: [], flags: ['options-missing', 'final-answer-unmapped'] };
}

describe('private question bank', () => {
  it('joins a literal answer to a single option in either order without touching its sources', () => {
    const source = row('a',null);
    const sheet = solution('z','Taupe.');
    for (const data of [[source,sheet],[sheet,source]]) {
      const { playable, records } = buildBank(data);
      expect(playable).toHaveLength(1);
      expect(playable[0].finalAnswer).toBe('B');
      expect(playable[0].linked?.id).toBe(sheet.documentId);
      expect(evaluate(playable[0],['a1']).outcome).toBe('right');
      expect(records.find(r => r.id === sheet.id)?.needsReview).toBe(true);
    }
    expect(source.options.some(o => o.isCorrect)).toBe(false);
    expect(source.finalAnswer).toBeNull();
  });

  it.each(['A','C','12','Linen and Blue','T a u p e','Taupe extra','taupe','Taupe?'])(
    'does not guess for %s', value => {
      expect(buildBank([row('a',null),solution('z',value)]).playable).toHaveLength(0);
    });

  it('keeps visually different prompts apart, including operators and case', () => {
    const items = ['temperature < 6','temperature > 6','Temperature < 6','temperature <  6'].map((s,i)=>row(String(i),'A',s));
    expect(buildBank(items).playable).toHaveLength(3);
    expect(uniqueQuestions(items)).toHaveLength(3);
    expect(groupName('  bio   22')).toBe('BIO 22');
  });

  it('groups decorative lists without transferring a key between different texts', () => {
    const plain = 'Pack these supplies for the trip: Bottles of water A large bag An alarm. What is missing?';
    const list = 'Pack these supplies for the trip: • Bottles of water • A large bag • An alarm. What is missing?';
    const a = row('complete', 'A', plain);
    const b = row('illustrated', 'A', list);
    const without = row('missing', null, list);
    for (const data of [[a, b], [b, a]]) expect(buildBank(data).playable).toHaveLength(1);
    expect(buildBank([a, without]).records[1].linked).toBeUndefined();
    expect(buildBank([a, row('conflict', 'B', list)]).conflicts).toBe(1);
    for (const same of ['• X • Y', 'X • Y', 'X + Y + Z', 'X - Y - Z']) {
      const simpler = same.replace(/[•+-] /g, '');
      expect(buildBank([row('a','C',same),row('b','C',simpler)]).playable).toHaveLength(2);
    }
  });

  it('checks variants, the entire prompt and separate documents before combining keys', () => {
    const q = row('a',null);
    const key = solution('donor','Taupe');
    for (const inputs of [
      [q,{ ...key, questionText: q.questionText.replace('closest','furthest') }],
      [q,{ ...key, documentId: q.documentId }],
      [q,{ ...key, flags: [...key.flags, 'ocr'] }],
      [q,{ ...q, id: 'm', options: [...q.options].reverse() },key],
      [{ ...q,flags:[...q.flags,'visual-context'] },key],
      [{ ...q,flags:[...q.flags,'selection-count'] },key],
    ]) expect(buildBank(inputs).playable).toHaveLength(0);
  });

  it('quarantines contradictory keys across files and within the same file', () => {
    const a=row('a','C');
    const b={ ...row('b','B'),documentId:a.documentId };
    for (const items of [[a,b,a],[a,row('c',null),solution('d','Taupe')],[row('c',null),solution('d','Taupe'),solution('r','Blue')]]) {
      const result = buildBank(items);
      expect(result.conflicts).toBe(1);
      expect(result.playable).toHaveLength(0);
      expect(result.records.some(q=>q.flags.includes('library-conflict'))).toBe(true);
    }
  });

  it('does not boost an OCR item unless another clean source agrees in full', () => {
    const weak={ ...row('r','A'),needsReview:true,flags:['region-ocr'] };
    const strong=row('s','A');
    expect(buildBank([weak]).playable).toHaveLength(0);
    const result=buildBank([weak,strong]);
    expect(result.playable.map(q=>q.id)).toEqual(['s']);
    expect(result.records.filter(canGrade)).toHaveLength(2);
    expect(buildBank([weak,row('z','B')]).records[0].needsReview).toBe(true);
    expect(buildBank([weak,{ ...strong,documentId:weak.documentId }]).records[0].needsReview).toBe(true);
  });

  it('blocks disagreements with literal solution sheets even when another document has a key', () => {
    const direct = row('a', 'B');
    const opposite = solution('z', 'Blue');
    const { conflicts, playable } = buildBank([opposite, direct]);
    expect(conflicts).toBe(1);
    expect(playable).toHaveLength(0);
    expect(buildBank([direct,solution('z','Taupe')]).playable).toHaveLength(1);
  });

  it('withholds matching conflicting readings and does not inherit keys from a partial exercise', () => {
    const clean = row('a','C');
    const internal = { ...row('b',null), flags:['conflicting-keys','ambiguous-key'] };
    expect(buildBank([clean,internal]).playable).toHaveLength(0);
    expect(buildBank([internal]).conflicts).toBe(1);
    const sameFile = { ...row('c',null), documentId:clean.documentId };
    expect(buildBank([clean,sameFile]).records[1].linked).toBeUndefined();
    const duplicate = row('d','C');
    expect(buildBank([clean,sameFile,duplicate]).records[1].linked?.id).toBe(duplicate.documentId);
  });

  it('never promotes a key from text with missing answer labels or empty options', () => {
    const direct = row('a','B');
    expect(canGrade({...direct, questionText:'  '})).toBe(false);
    expect(canGrade({...direct, options:direct.options.map((o,i) => i ? o : {...o, text:''})})).toBe(false);
    expect(canGrade({...direct, options:[direct.options[1],direct.options[2]]})).toBe(false);
  });

  it('requires an exhibit and rejects arbitrary source windows', () => {
    expect(canGrade({...row('a','C'), requiredExcerpt:true})).toBe(false);
    expect(sourceWindows([{code:'source-windows',windows:[{page:0,top:2,bottom:3}]}])).toEqual([]);
    expect(sourceWindows([{code:'source-windows',windows:[{page:1,top:20,bottom:80}]}])).toHaveLength(1);
  });

  it('requires explicit cited adjudication before overriding two different keys', () => {
    const draft: Correction={ kind:'choice', prompt:row('a','A').questionText, options:['Blue','Taupe','Linen'], rows:[], keys:['A'], evidence:'The sketch labels the tile.', url:'' };
    const a={ ...row('a','A'),revision:draft };
    const b=row('b','B');
    expect(buildBank([a,b]).playable).toHaveLength(0);
    const verified={ ...a,revision:{...draft,url:'https://learn.microsoft.com/en-us/training/modules/'} };
    expect(buildBank([b,verified]).playable.map(x=>x.id)).toEqual(['a']);
    expect(buildBank([verified,{...b,revision:{...verified.revision,keys:['B']}}]).playable).toHaveLength(0);
  });
});

describe('editable exercises',()=>{
  const entry: Correction={kind:'table',prompt:'Pick the column for each mineral.',options:['Blue','Taupe','Linen'],rows:['Azurite','Lapis'],keys:['A','A'],evidence:'',url:''};
  it('scores each row by position and restores repeated choices',()=>{
    const item={...row('a','A'),revision:entry,finalAnswer:'A,A'};
    expect(correctionSchema.safeParse(entry).success).toBe(true);
    const result=evaluate(item,['a0','a0']);
    expect(result.outcome).toBe('right');
    expect(evaluate(item,['a0','a1']).outcome).toBe('wrong');
    expect(readProgress([item],saveProgress({a:result},'a')).attempts.a).toEqual(result);
  });

  it('requires a full permutation when ordering, including after reload',()=>{
    const arranged: Correction={...entry,kind:'order',rows:['1','2','3'],keys:['C','B','A']};
    const item={...row('a','A'),revision:arranged,finalAnswer:'C,B,A'};
    expect(correctionSchema.safeParse(arranged).success).toBe(true);
    expect(evaluate(item,['a2','a1','a0']).outcome).toBe('right');
    expect(evaluate(item,['a1','a2','a0']).outcome).toBe('wrong');
    expect(correctionSchema.safeParse({...arranged,keys:['B','A','A']}).success).toBe(false);
  });

  it('rejects invalid revisions, malformed URLs and lookalike domains',()=>{
    for (const url of ['http://learn.microsoft.com/en-us/training/', 'https://learn.microsoft.com.evil.example/a/b',
      'https://learn.microsoft.com@other.example/a/b','javascript:alert(7)','https://example.org/a/b']) expect(officialLink(url)).toBe(false);
    for(const input of [{keys:['Z','B']},{keys:['A']},{options:['same','same']},{url:'https://learn.microsoft.com/es-es/training/modules/'},{prompt:'  '},{extra:'unexpected'}]){
      expect(correctionSchema.safeParse({...entry,...input}).success).toBe(false);
    }
  });
});
