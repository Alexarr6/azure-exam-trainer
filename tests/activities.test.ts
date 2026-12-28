import { describe, expect, it } from 'vitest';
import { activitySchema, type Activity } from '@/lib/activity';
import { buildBank } from '@/lib/bank';
import { correctionSchema, optionLabel } from '@/lib/review';
import { canGrade, evaluate, readProgress, saveProgress, type StudyQuestion } from '@/lib/study';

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
