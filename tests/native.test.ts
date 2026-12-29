import { describe, expect, it } from 'vitest';
import { activitySchema } from '@/lib/activity';
import { identity } from '@/lib/bank';
import { nativeExercise, nativeSchema, place, promptForDisplay, writtenForm, type NativeForm } from '@/lib/native';
import { correctionSchema, optionLabel } from '@/lib/review';
import { canGrade, evaluate, readProgress, saveProgress, type StudyQuestion } from '@/lib/study';

function source(questionText = 'HOTSPOT - Choose a column.'): StudyQuestion {
  return {
    id:'source',sourcePage:3,sourceOrdinal:2,questionText,needsReview:true,flags:['visual-context'],
    explanation:null,referencesRaw:null,options:[],finalAnswer:null,
  };
}

function withChoices(names:string[]) {
  return names.map((text,i)=>({id:'c'+i,label:optionLabel(i),text,isCorrect:false}));
}

function reload(q:StudyQuestion,ids:string[]) {
  const result = evaluate(q,ids);
  return readProgress([q],saveProgress({[q.id]:result},q.id)).attempts[q.id];
}

const deck: NativeForm = {kind:'sequence',rows:['',''],choices:[['Stir','Boil','Drain']]};
const grid: NativeForm = {kind:'grid',rows:['Ready','Open'],choices:[['Yes','No']]};
const menus: NativeForm = {kind:'menu',rows:['Colour','Surface'],choices:[['Red','Blue'],['Stone','Water','Wood']]};

describe('native answers',()=>{
  it('can exchange, clear and replace cards without leaving holes or duplicating a step',()=>{
    const form=nativeExercise(source(),deck)!;
    const [a,b]=form.ids;
    const one=place(form,[],1,b);
    expect(one).toEqual(['',b]);
    const both=place(form,one,0,a);
    expect(place(form,both,0,b)).toEqual([b,a]);
    expect(place(form,both,0,'')).toEqual(['',b]);
    expect(place(form,both,3,b)).toBe(both);
    expect(place(form,both,0,'unknown')).toBe(both);
    expect(both).toEqual([a,b]);
    expect(form.rows).toEqual(['Paso 1','Paso 2']);
    expect(form.rehearsal).toBe(true);
    expect(reload(source(),one)).toEqual({selected:one,outcome:'review'});
  });

  it('only restricts reuse in sequences or unordered sets',()=>{
    for(const kind of ['match','sequence','subset'] as const) {
      const exercise=nativeExercise(source(),{...deck,kind})!;
      const [a]=exercise.ids;
      expect(place(exercise,[a,''],1,a)).toEqual(kind==='match'?[a,a]:['',a]);
    }
    const radio=nativeExercise(source(),grid)!;
    expect(place(radio,['try-0',''],1,'try-0')).toEqual(['try-0','try-0']);
  });

  it('never promotes an OCR-only form or accepts a key in its captions',()=>{
    const q=source();
    const data={form:menus,tables:[],remaining:[]};
    expect(nativeSchema.safeParse(data).success).toBe(true);
    for(const patch of [{keys:[1,0]},{choices:[['One']]},{kind:'grid'},{kind:'words'},{kind:'unknown'}]) {
      expect(nativeSchema.safeParse({...data,form:{...menus,...patch}}).success).toBe(false);
    }
    const exercise=nativeExercise(q,menus)!;
    expect(place(exercise,[],0,'try-2')).toEqual([]);
    const answer=place(exercise,['try-1'],1,'try-2');
    expect(reload(q,answer)).toEqual({selected:answer,outcome:'review'});
    expect(canGrade(q)).toBe(false);
    expect(reload(q,['word-0-3','word-2-1'])?.outcome).toBe('review');
    expect(reload(q,['draft:My first response'])?.outcome).toBe('review');
    expect(reload(q,['draft:'+'x'.repeat(1201)])).toBeUndefined();
    expect(reload(q,['fake-key'])).toBeUndefined();
  });

  it('preserves trusted slot counts if the text reader drops a row or column',()=>{
    const activity=activitySchema.parse({
      kind:'grid',keys:[1,0],cards:[],
      slots:[[[.1,.1,.2,.2],[.4,.1,.5,.2]],[[.1,.5,.2,.6],[.4,.5,.5,.6]]],
      blank:{page:3,top:50,left:20,bottom:400,right:500},
      solved:{page:4,top:60,left:40,bottom:390,right:520},
    });
    const q={...source(),activity,options:withChoices(['Column 1','Column 2']),needsReview:false,finalAnswer:'B,A'};
    expect(nativeExercise(q,grid)?.incomplete).toBe(false);
    const incomplete=nativeExercise(q,{...grid,rows:['Only']})!;
    expect(incomplete.incomplete).toBe(true);
    expect(incomplete.rows).toEqual(['Fila 1','Fila 2']);
    expect(reload(q,['c1','c0']).outcome).toBe('right');
    expect(reload(q,['try-1','try-0'])).toBeUndefined();
    expect(reload({...q,needsReview:true},[]).outcome).toBe('review');
  });

  it('uses the exact text of an identified table only once',()=>{
    const q=source('Read the table. Hill 15   Lake 25 Which is higher?');
    const data={tables:[[['Hill','15'],['Lake','25']]],remaining:[]};
    expect(promptForDisplay(q,data)).toBe('Read the table. Which is higher?');
    const different={...q,questionText:q.questionText.replace('15','150')};
    expect(promptForDisplay(different,data)).toBe(different.questionText);
    const repeated=source('Hill 15 Lake 25 and Hill 15 Lake 25');
    expect(promptForDisplay(repeated,data)).toBe(repeated.questionText);
  });

  it('only makes answer text selectable with an explicit instruction and actual choices',()=>{
    const open=source('HOTSPOT - Enter your value in the answer area.');
    expect(nativeExercise(open)).toBeUndefined();
    const words=source('Hotspot - Mark a word. Answer Area: Look for the lighthouse.');
    expect(writtenForm(words)?.rows).toEqual(['Look for the lighthouse.']);
    const inline=source('HOTSPOT - [Green|Blue] boats reach [A|B|C].');
    expect(writtenForm(inline)?.context).toBe('HOTSPOT - [[1]] boats reach [[2]].');
    const ordered={...source('DRAG DROP - Place the steps in order.'),options:withChoices(['Stir','Serve'])};
    expect(nativeExercise(ordered)?.kind).toBe('sequence');
    expect(reload(ordered,['','c0']).outcome).toBe('review');
    expect(writtenForm({...ordered,questionText:'Drag and drop in order to finish.'})).toBeUndefined();
  });
});

describe('verified lists with different choices',()=>{
  const edit={
    kind:'table',prompt:'Complete the phrase.',options:['Position A','Position B','Position C'],
    rows:menus.rows, choicesByRow:menus.choices, context:'[[1]] on [[2]]', keys:['B','C'],url:'',evidence:'',
  };
  it('preserves row identities, captions and repeated positions after a manual edit',()=>{
    const revision=correctionSchema.parse(edit);
    const item={...source(),revision,options:withChoices(edit.options),needsReview:false,finalAnswer:'B,C'};
    const form=nativeExercise(item)!;
    expect(form.kind).toBe('menu');
    expect(form.choices).toEqual(menus.choices);
    expect(reload(item,['c1','c2']).outcome).toBe('right');
    expect(reload(item,['c2','c1'])).toBeUndefined();
    const altered={...item,revision:{...revision,choicesByRow:[['A','B'],menus.choices[1]]}};
    expect(identity(altered)).not.toBe(identity(item));
  });

  it('rejects invalid key positions, missing fields, duplicates and labels without choices',()=>{
    for (const patch of [
      {keys:['C','A']},{context:'[[1]] on [[1]]'},{choicesByRow:[['Red','Red'],menus.choices[1]]},
      {choicesByRow:[menus.choices[1]]},{kind:'match'},{options:['A','B']},
    ]) expect(correctionSchema.safeParse({...edit,...patch}).success).toBe(false);
  });
});

describe('multiple checkbox groups',()=>{
  it('keeps checked cells independent and never scores preprinted marks',()=>{
    const q=source('HOTSPOT - Choose every relevant season and region.');
    const form={kind:'checks',rows:['Season','Region'],choices:[['Autumn','Spring','Winter'],['North']]};
    const parsed=nativeSchema.parse({form,tables:[],remaining:[]});
    expect(nativeExercise(q,parsed.form)?.kind).toBe('checks');
    const chosen=['check-0-1','check-0-2','check-1-0'];
    expect(reload(q,chosen)).toEqual({selected:chosen,outcome:'review'});
    expect(nativeSchema.safeParse({...parsed,form:{...form,choices:[['Autumn']]}}).success).toBe(false);
  });
});

describe('old forms embedded in OCR text',()=>{
  it('only hides a repeated answer area when the field names actually match',()=>{
    const prompt='Choose a region for each route. Each selection is worth one point.';
    const repeated=source(prompt+' Hot Area: Answer Area Colour | v Red Blue Surface [v Stone Water Wood');
    const data={form:menus,tables:[],remaining:[]};
    expect(promptForDisplay(repeated,data)).toBe(prompt);
    const different=source(prompt+' Answer Area: additional directions are required. Colour Surface');
    expect(promptForDisplay(different,data)).toBe(different.questionText);
    const regular=source('Choose the answer area for Colour and Surface. Red and Blue.');
    expect(promptForDisplay(regular,data)).toBe(regular.questionText);
    const imperative=source('Pick a suitable value in the answer area');
    expect(promptForDisplay(imperative,data)).toBe(imperative.questionText);
    const hidden=source(prompt+' Answer Area: Colour Red Blue not Surface Stone Water Wood');
    expect(promptForDisplay(hidden,data)).toBe(hidden.questionText);
  });

  it('turns printed placeholders into independent inline choices and keeps free text intact',()=>{
    const fields={...menus,rows:['The ocean is [answer choice].','It rests on [answer choice].']};
    expect(nativeExercise(source(),fields)?.context).toBe('The ocean is [[1]].\nIt rests on [[2]].');
    expect(nativeExercise(source(),{...menus,rows:['[label]','[id]']})?.context).toBeUndefined();
  });
});
