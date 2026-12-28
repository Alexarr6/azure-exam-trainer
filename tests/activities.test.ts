import { describe, expect, it } from 'vitest';
import { activitySchema, type Activity } from '@/lib/activity';
import { buildBank } from '@/lib/bank';
import { correctionSchema, optionLabel } from '@/lib/review';
import { formatCounts, questionFormat, practiceFormat } from '@/lib/formats';
import { canGrade, evaluate, matchesFilter, readProgress, saveProgress, type StudyQuestion } from '@/lib/study';

const grid = activitySchema.parse({
  kind:'grid',
  slots:[[[0.6,0.2,0.7,0.3],[0.8,0.2,0.9,0.3]],[[0.6,0.5,0.7,0.6],[0.8,0.5,0.9,0.6]]],
  keys:[1,1], cards:[],
  blank:{page:1,top:10,left:10,bottom:400,right:530},
  solved:{page:2,top:55,left:45,bottom:465,right:575},
});

function question(activity: Activity): StudyQuestion {
  return {
    id:'test', sourceOrdinal:7, sourcePage:1, questionText:'Compare the two readings.',
    finalAnswer:activity.keys.map(optionLabel).join(','), needsReview:false, flags:[],
    referencesRaw:null, explanation:null, activity,
    options:['Cold','Warm'].map((text,index) => ({
      id:String(index), text, label:optionLabel(index), isCorrect:activity.keys.includes(index),
    })),
  };
}

describe('graphic exercises',()=>{
  it('preserves repeated choices on a matrix and recomputes stored answers',()=>{
    const q=question(grid);
    expect(canGrade(q)).toBe(true);
    const right=evaluate(q,['1','1']);
    expect(right.outcome).toBe('right');
    expect(evaluate(q,['1','0']).outcome).toBe('wrong');
    expect(readProgress([q],saveProgress({test:right},'test')).attempts.test).toEqual(right);
  });

  it('validates each menu size, image boundary, answer and supported form shape',()=>{
    for (const candidate of [
      {...grid,solved:undefined}, {...grid,keys:[0]}, {...grid,kind:'menu',keys:[2,0]},
      {...grid,blank:{...grid.blank,page:-1}}, {...grid,blank:{...grid.blank,left:700}},
      {...grid,slots:[[[0,0,2,1]]]}, {...grid,kind:'image'}, {...grid,cards:grid.slots[0]},
    ]) expect(activitySchema.safeParse(candidate).success).toBe(false);
    expect(canGrade(question({...grid,solved:undefined}))).toBe(false);
    expect(canGrade({...question(grid),finalAnswer:'A,A'})).toBe(false);
    expect(canGrade(question({...grid,keys:[]}))).toBe(false);
  });

  it('checks the order of steps and ignores order only for an explicit subset',()=>{
    const cards=grid.slots[0];
    const slots=grid.slots.map(row=>[row[0]]);
    const steps=activitySchema.parse({...grid,kind:'sequence',keys:[0,1],slots,cards});
    const set=activitySchema.parse({...steps,kind:'subset'});
    expect(evaluate(question(steps),['1','0']).outcome).toBe('wrong');
    expect(evaluate(question(set),['1','0']).outcome).toBe('right');
    expect(evaluate(question(set),['1','1']).outcome).toBe('wrong');
    expect(activitySchema.safeParse({...steps,keys:[0,0]}).success).toBe(false);
  });

  it('counts exact copies once and withholds inconsistent graphical answer sequences',()=>{
    const original=question(grid);
    const copy={...question({...grid,blank:{...grid.blank,page:3}}),id:'copy'};
    expect(buildBank([original,copy]).playable).toHaveLength(1);
    expect(buildBank([original,question({...grid,keys:[1,0]})]).playable).toHaveLength(0);
    expect(buildBank([original,question({...grid,kind:'menu'})]).playable).toHaveLength(2);
  });

  it('only accepts separate manually confirmed zones on an available figure',()=>{
    const draft={kind:'zones', options:['Top','Bottom'], keys:['B'], rows:[], prompt:'Where is the mark?',
      evidence:'', url:'', zones:[[0.1,0.1,0.3,0.3],[0.5,0.5,0.9,0.9]]};
    const revision=correctionSchema.parse(draft);
    for(const zones of [[draft.zones[1]], [draft.zones[0],draft.zones[0]], [[0,0,1,1],draft.zones[0]]]) {
      expect(correctionSchema.safeParse({...draft,zones}).success).toBe(false);
    }
    const q={...question(grid),revision,finalAnswer:'B'};
    expect(evaluate(q,['1']).outcome).toBe('right');
    expect(canGrade({...q,activity:undefined})).toBe(false);
  });
});

describe('printed copies', () => {
  const pattern = '133559db'.repeat(96);
  const statement = 'What is the first thing to prepare after the fruit has been washed and dried?';
  const context = 'The basket contains 23 apples. ';
  function exercise(prompt: string, id: string, keys=[1,1], sketch=pattern) {
    return { ...question({ ...grid, keys, sketch }), id, documentId:id, questionText: prompt };
  }

  it('counts form headings with and without a dash as one and keeps the longest literal copy', () => {
    const full = exercise('HOTSPOT - '+context+statement, 'z');
    const copy = exercise('HOTSPOT '+context+statement,'a');
    const part = exercise('HOTSPOT - '+statement,'b');
    for (const data of [[full,copy,part],[part,copy,full]]) {
      const result = buildBank(data);
      expect(result.playable).toHaveLength(1);
      expect(result.playable[0].questionText).toContain(context);
      expect(result.records.every(q=>q.duplicates===3)).toBe(true);
      expect(result.records.every(q=>!q.linked)).toBe(true);
    }
  });

  it('does not borrow a key from a matching diagram and quarantines disagreeing readings', () => {
    const full = exercise(context+statement, 'a');
    const part = exercise(statement,'b',[0,0]);
    expect(buildBank([full,part]).playable).toHaveLength(0);
    const missing = { ...part, needsReview:true, flags:['final-answer-missing'], finalAnswer:null };
    expect(buildBank([full,missing]).records[1].needsReview).toBe(true);
  });

  it('preserves distinct facts, operators, diagram layouts, unrelated prompts and ambiguous fragments', () => {
    const full = exercise(context+statement,'a');
    const other = exercise(context.replace('23','24')+statement,'b');
    const partial = exercise(statement,'c');
    const variants = [
      other,exercise(context+statement.replace('first','last'),'c'),
      exercise(context+statement.replace('after','before'),'d'),
      exercise(context+statement.replace('first','First'),'e'),
      exercise(context+statement.replace('thing','thing > 1'),'f'),
      exercise(statement,'g',[1,1],'000000ff'.repeat(96)),
      exercise('Choose the correct label.','h'),
      exercise(context+statement.replace('been','not been'),'i'),
    ];
    for (const row of variants) expect(buildBank([row,full]).playable).toHaveLength(2);
    const bank = buildBank([full,other,partial]);
    expect(bank.records.every(q=>!q.linked)).toBe(true);
    expect(bank.playable).toHaveLength(2);
    expect(bank.records[2].flags).toContain('ambiguous-copy');
  });

  it('keeps a paler print of the same words and drawing in the same conflict group', () => {
    const dark = exercise(context+statement, 'a', [0,0], 'e8a4c002'.repeat(96));
    const pale = exercise(context+statement, 'b', [1,1], '74526001'.repeat(96));
    const result = buildBank([dark,pale]);
    expect(result.playable).toHaveLength(0);
    expect(result.conflicts).toBe(1);
  });

  it('keeps different diagrams with the same wording and shape apart', () => {
    const full = exercise(context+statement, 'a');
    const changed = exercise(context+statement, 'b', [0,0], '000000ff'.repeat(96));
    for (const rows of [[full,changed],[changed,full]]) {
      const bank = buildBank(rows);
      expect(bank.playable).toHaveLength(2);
      expect(bank.conflicts).toBe(0);
    }
  });

  it('recognizes a truncated final sentence only against a unique matching diagram', () => {
    const label = 'Calculate the time that is needed to prepare the baskets for the next gathering';
    const long = exercise(context+label+' using this new schedule.', 'a');
    const short = exercise(label,'b');
    expect(buildBank([long,short]).playable.map(q=>q.id)).toEqual(['a']);
    for (const change of [label+'?',label+' now',label.replace('is','is not')]) {
      expect(buildBank([long,exercise(change,'other')]).playable).toHaveLength(2);
    }
  });

  it('keeps printed signatures bounded and optional', () => {
    expect(activitySchema.safeParse({...grid,sketch:pattern}).success).toBe(true);
    for(const sketch of [pattern.slice(2),'f'.repeat(769),'Z'.repeat(768)]) {
      expect(activitySchema.safeParse({...grid,sketch}).success).toBe(false);
    }
  });
});

describe('practice formats',()=>{
  it('counts each playable format once and keeps incomplete diagrams in the review filter',()=>{
    const first = question(grid);
    const match = question({...grid,kind:'match',cards:grid.slots[0],slots:grid.slots.map(v=>[v[0]])});
    const { activity: removed, ...base } = first;
    expect(removed).toBeDefined();
    const pending = { ...base, questionText:'DRAG AND DROP the shells.', needsReview:true };
    expect(formatCounts([first,match,base,{ ...base, requiredExcerpt:true }])).toEqual({
      choice:1,exhibit:1,hotspot:1,placement:1,
    });
    expect(matchesFilter(first,undefined,'hotspot')).toBe(true);
    expect(matchesFilter(match,undefined,'placement')).toBe(true);
    expect(matchesFilter(match,undefined,'unscored-graphic')).toBe(false);
    expect(matchesFilter(pending,undefined,'unscored-graphic')).toBe(true);
    expect(questionFormat(pending)).toBe('placement');
    expect(practiceFormat(['placement'])).toBe('all');
    expect(practiceFormat('constructor')).toBe('all');
    expect(practiceFormat('hotspot')).toBe('hotspot');
  });
});
