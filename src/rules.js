// Categories, cue questions, and listing rules. The database enforces the same rules in supabase/migrations.
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const COND={New:'Unused, with original packaging or receipt',Mint:'Used, but no visible wear',Excellent:'Light chalk or handling marks only',Good:'Small dings or wear, plays as it should',Player:'Visible wear or repairs, all disclosed'};
// Small supplies get a short form: one photo, no video, no BX Inspection, and flaws only if opened or used.
const SIMPLE=c=>c==='Chalk'||c==='Tips';
const condOf=c=>SIMPLE(c)?{New:'Unopened or never used',Good:'Opened or partly used'}:COND;
// How the buyer can get the item
const DELIVERY={ship:'Shipping only',both:'Shipping or local pickup',pickup:'Local pickup only'};
const CATS={
 Cues:{spec:['Maker'],shots:['Full cue, assembled','Butt and wrap','Joint pin and face','Tip and ferrule','Rolling on a flat surface']},
 Shafts:{spec:['Maker'],shots:['Full shaft','Joint face','Tip and ferrule','Rolling on a flat surface']},
 Cases:{spec:['Maker','Holds (butts x shafts)','Material','Case type'],shots:['Front','Back','Inside','Zippers and straps']},
 Tips:{spec:['Maker','Hardness','Size (mm)','Quantity'],shots:['Full item','Label or package']},
 Chalk:{spec:['Maker','Color','Quantity'],shots:['Full item','Label or package']},
 Gloves:{spec:['Maker','Size','Hand worn on'],shots:['Front','Back','Worst wear']},
 Extensions:{spec:['Maker','Fits','Length (in)'],shots:['Full extension','Attachment end','Worst wear']},
 Accessories:{spec:['Maker','Type','Quantity'],shots:['Full item','Label or maker mark','Worst wear']}};
const PICK={shaft:['Maple','Kielwood','Carbon fiber'],
 wood:['Hard maple','Birdseye maple','Curly maple','Ebony','African blackwood','Rosewood','Cocobolo','Bocote','Purpleheart','Bubinga','Olivewood','Ziricote','Bloodwood','Tulipwood','Padauk','Gonçalo alves','Wenge','Pau ferro','Zebrawood','Holly'],
 wrap:['Irish linen','Smooth leather','Stacked leather','Embossed leather','Lizard','Cork','Rubber'],
 inlay:['None','Natural material','Mother of pearl','Abalone','Turquoise','Silver','Juma','Bone','Contrasting wood'],
 joint:['Stainless steel','Phenolic','Natural material','Wood to wood','Juma','Brass','Titanium'],pin:['3/8-10','3/8-11','5/16-14','5/16-18','Radial','Uni-Loc'],
 pinM:['Stainless steel','Brass','G10','Titanium','Aluminum'],fer:['Melamine','Natural material','Micarta','Aegis','Juma','Carbon fiber','Brass','None'],
 tip:['Kamui Clear Soft','Kamui Clear Medium','Kamui Black Soft','Kamui Black Medium','Moori Soft','Moori Medium','Moori Hard','Triangle','Le Pro','Elk Master','Tiger Everest','Phenolic']};
// Makers to choose from. Sellers can always pick Other and type a name.
const MAKERS={
 Production:['1811','Becue','Bull Carbon','Cuelees','Cueroc','Cuetec','Dufferin','Energy by Players','EVO','Fury','GEEZ','Imperial','Infinity','Jacoby','JFlowers','Joss','K2','Koda','Linc','Little Monster','Longoni','Lucasi','Lucky','McDermott','Meucci','Mezz','OB',"O'Min",'Pechauer','Players','Poison','Predator','Pure X','Rage','Rhino','Schön','Star','Tiger','Triple 60/Whyte Carbon','Universal','Valhalla','Viking'],
 Custom:['AE','Ariel Carmeli','Arthur Cue','Balabushka','Bill Schick','Bob Owen','Bob Runde','Burt Schrager','Cognoscenti','Cory Barnhart','DPK','Eddie Cohen','Elliott','Esoteric','Jerry McWorter','Jim Pierce','Joss West','Larry Vigus','Nitti','Palmer','Paul Mottey','PFD','Samsara','Southwest','Sugartree','Szamboti','Tad','Tascarella','Thomas Wayne','Tonkin'],
 Shafts:['Becue','Bull Carbon','Cuelees','Cuetec','Hayes Cues','Jacoby','Jim Pierce','Linc','Longoni','Lucasi','McDermott','Meucci','Pechauer','Predator','Pure X','Rhino','Schön','Tiger','Triple 60/Whyte Carbon','Viking'],
 Cases:['Becue','Castillo','Cuetec','Fury','Holly','Instroke','Jacoby','JB','JFlowers','Koda','Legend','Longoni','Lucasi','McDermott','Meucci','Molinari','Pechauer','Poison','Poolgods','Predator','Pro Series','Pure X','TACTiQ','Tiger','Triple 60','Valhalla','Viking','Volturi']};
const KINDS=['Production','Custom'];
const makersFor=(c,q)=>c==='Cues'?MAKERS[q?.kind]||[]:MAKERS[c];
const CASE={'Holds (butts x shafts)':['1 x 1','1 x 2','2 x 2','2 x 3','2 x 4','2 x 5 / 3 x 4','3 x 5','3 x 6','3 x 7','4 x 6','4 x 7','4 x 8','6 x 6','20 x 20','27 x 26','20 x 44'],Material:['Leather','Exotic leather','Recycled leather','Premium vinyl','Vinyl','Heavy duty nylon'],'Case type':['Hard case','Soft case']};
const TOL={wt:[.1,'0.1 oz'],len:[.125,'1/8 inch'],dia:[.1,'0.1 mm']}; // largest allowed difference from the listing
const tol=k=>TOL[k.split('.').pop()], TOLTXT=`weight within ${TOL.wt[1]}, length within ${TOL.len[1]}, and tip diameter within ${TOL.dia[1]}`;
const hasQ=c=>c==='Cues'||c==='Shafts';
const wear=(k,q,what)=>[{k:k+'scr',l:'Scratches?',t:'yn'},...(q[k+'scr']==='Yes'?[{k:k+'scrT',l:'Describe the scratches',p:'Where, how long, and can you feel it?'}]:[]),{k:k+'dent',l:'Dents?',t:'yn'},...(q[k+'dent']==='Yes'?[{k:k+'dentT',l:'Describe the dents',p:'Where, and can you feel it?'}]:[])];
const roll=(k,q,tip)=>[{k:k+'str',l:'Rolls straight?',t:'yn'},...(q[k+'str']==='No'?[{k:k+'jl',l:'Is it just joint lift?',t:'yn'},...(tip&&q[k+'jl']==='No'?[{k:k+'tl',l:'Is it just tip lift?',t:'yn'}]:[])]:[])];
const ROLL='Roll it by itself on a flat, level surface, such as bare slate or a stone counter. Watch for a gap that opens and closes. A gap only at one end is lift.';
// Questions a cue seller can skip. Buyers see Not provided.
const OPT=/^(jp|ht|hm|inl|pm)$|\.(wt|len|fer)$/;
const groups=(c,q)=>{const n=+(q.n??1),cue=c==='Cues',cnt={k:'n',l:'How many shafts?',t:'sel',o:cue?['0','1','2','3','4']:['1','2','3','4']},
 // 4 means 4 or more. The first four get the full questions, and the rest are described together.
 tot=n===4?[{k:'nt',l:'How many shafts in total?',t:'sel',o:Array.from({length:17},(_,i)=>''+(i+4))}]:[],more=n===4&&+q.nt>4?[{t:'The other shafts',h:`Tell buyers about the ${q.nt-4===1?'last one':`other ${q.nt-4}`}. Start with your best four above.`,f:[{k:'xs.d',l:'Describe the other shafts',p:'Material, weight, tip size, and tip for each'},{k:'xs.flw',l:'Flaws?',t:'yn'},...(q['xs.flw']==='Yes'?[{k:'xs.flwT',l:'Describe the flaws',p:'Which shaft, and what is wrong?'}]:[])]}]:[],jp={k:'jp',l:'Joint protectors included?',t:'yn'},sh=Array.from({length:n},(_,i)=>{const k='s'+i+'.';return {t:n>1||cue?`Shaft ${i+1}`:'Shaft',i,h:`Measure length from the joint face to the end of the tip, and diameter with a caliper just behind the tip. ${ROLL}`,f:[{k:k+'mat',l:'Shaft material',s:'shaft'},{k:k+'wt',l:'Weight (oz)',t:'num',r:[2.5,6]},{k:k+'len',l:'Length (in)',t:'num',r:[26,33]},{k:k+'dia',l:'Tip diameter (mm)',t:'num',r:[9,15]},{k:k+'tip',l:'Tip type',s:'tip',p:'Brand, line, and hardness'},{k:k+'fer',l:'Ferrule material',s:'fer'},...roll(k,q,1),...wear(k,q)]}});
 return [{t:"What's included",f:[cnt,...tot,jp]},...(cue?[{t:'Butt',h:`Weigh it without the shaft. Measure length from the joint face to the end of the bumper, not counting the pin. ${ROLL}`,f:[{k:'b.wt',l:'Weight (oz)',t:'num',r:[8,22]},{k:'b.len',l:'Length (in)',t:'num',r:[14,33]},...roll('b.',q),...wear('b.',q)]},
 {t:'Butt materials',h:'Use Natural material for bone, horn, shell, or similar parts you cannot identify. If you are not sure of anything else, write Unknown. A wrong guess counts as an undisclosed issue.',f:[{k:'w1',l:'Forearm wood',s:'wood'},{k:'w2',l:'Second forearm wood, if any',s:'wood',x:1},{k:'ven',l:'Veneer colors, if any',x:1,p:'Black, white, red, green'},{k:'ht',l:'Handle type',t:'sel',o:['Wood','Wrap']},...(q.ht?[{k:'hm',l:q.ht==='Wood'?'Handle wood':'Wrap type',s:q.ht==='Wood'?'wood':'wrap'}]:[]),{k:'inl',l:'Inlay materials',s:'inlay',p:'Write None if there are none'}]}]:[]),
 {t:'Joint',f:[{k:'jm',l:'Joint material',s:'joint'},{k:'pin',l:cue?'Pin type':'Fits pin type',s:'pin'},...(cue?[{k:'pm',l:'Pin material',s:'pinM'}]:[])]},...sh,...more].map(g=>cue?{...g,f:g.f.map(f=>OPT.test(f.k)?{...f,opt:1}:f)}:g)};
const val=(q,f)=>String(q[f.k]??(f.k==='n'?1:'')).trim(), need=(c,q)=>groups(c,q).flatMap(g=>g.f).filter(f=>!f.x&&!f.opt);
// turns the answers into display rows: [key, label, text, isFlaw]
const rows=l=>!l.q?[]:groups(l.c,l.q).map(g=>({t:g.t,r:g.f.filter(f=>!/(jl|tl|scrT|dentT|flwT)$|^nt$/.test(f.k)&&(f.k!=='ht'||!val(l.q,f))&&(f.opt||val(l.q,f))).map(f=>{let v=val(l.q,f)||'Not provided',bad=0;const b=f.k.replace(/(str|scr|dent)$/,''),q=l.q; if(f.k==='n'&&v==='4')v=q.nt||'4+';
 if(/str$/.test(f.k)&&v==='No'){bad=1;v=q[b+'jl']==='Yes'?'No, just joint lift':q[b+'tl']==='Yes'?'No, just tip lift':'No, more than lift at the end'}
 if(/(scr|dent|flw)$/.test(f.k)){bad=v==='Yes';v=bad?q[f.k+'T']||'Yes':'None'}
 return [f.k,f.l.replace(/\?$/,'').replace(', if any',''),v,bad]})}));
// one photo slot per disclosed flaw, plus optional extras
const noFlaw=t=>!(t||'').trim()||/^\s*(none|n\/a|nothing|no (flaws|issues|damage|repairs|changes))\b/i.test(t);
const flawSlots=l=>[...rows(l).flatMap(g=>g.r.filter(x=>x[3]).map(x=>({k:x[0],lb:`${g.t}, ${x[1]==='Rolls straight'?'does not roll straight':x[1].toLowerCase()}`,tx:x[2].replace(/^No, /,'')}))),...(noFlaw(l.f)?[]:[{k:'other',lb:hasQ(l.c)?'Other flaws or repairs':'Flaws or repairs',tx:l.f}])];
const extras=fp=>{const a=['x0','x1','x2','x3'],n=a.findIndex(k=>!fp?.[k]);return n<0?a:a.slice(0,n+1)};

const ivory=l=>/ivory/i.test([l.t,l.d,l.f,...Object.values(l.q||{})].join(' ').replace(/(faux|fake|imitation|synthetic|alternative)\s+ivory|ivory[- ](colou?red|substitute|alternative)/gi,''));
const odd=l=>l.q?groups(l.c,l.q).flatMap(g=>g.f.filter(f=>f.r&&(+l.q[f.k]<f.r[0]||+l.q[f.k]>f.r[1])).map(f=>`${g.t}: ${f.l.toLowerCase()} of ${esc(l.q[f.k])} is unusual. Check for a typo.`)):[];
const rollSlots=l=>!hasQ(l.c)?[]:[...(l.c==='Cues'?[{k:'b',lb:'Butt rolling'}]:[]),...Array.from({length:+(l.q?.n??1)},(_,i)=>({k:'s'+i,lb:+(l.q?.n??1)>1||l.c==='Cues'?`Shaft ${i+1} rolling`:'Shaft rolling'}))];
const nat=l=>/natural material/i.test(Object.values(l.q||{}).join(' '));
// Cues, shafts, and cases are too big for the flat rate, so the seller sets shipping at any price.
export const ownShip=(c,p)=>p>=WINDOW.OWN_SHIP||['Cues','Shafts','Cases'].includes(c);
export const STATES='Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,District of Columbia,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming'.split(',');
export const WINDOW={OWN_SHIP:200,VIDEO_MAX:30};
// 10% of the first $2,000 and 6% above that, but never less than $3.50
export const MIN_FEE=3.5;
export const saleFee=p=>p>0?Math.max(MIN_FEE,Math.round((Math.min(p,2000)*.1+Math.max(0,p-2000)*.06)*100)/100):0;
export {MAKERS,KINDS,makersFor,CASE,SIMPLE,condOf,DELIVERY,COND,CATS,PICK,TOL,tol,TOLTXT,hasQ,groups,val,need,rows,ivory,odd,noFlaw,flawSlots,extras,rollSlots,nat};
