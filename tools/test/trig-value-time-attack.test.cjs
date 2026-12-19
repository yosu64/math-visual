// Run from the repository root with node --test tools/test/trig-value-time-attack.test.cjs
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page = 'math-ii/trig-value-time-attack.html';
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const source = read(page);
const script = source.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(script,{filename:page});

// Load the actual calculations and typesetting without mocking a browser.
function part(from,to) {
  const left=script.indexOf(from), right=script.indexOf(to,left+1);
  assert.ok(left>=0 && right>left,from);
  return script.slice(left,right);
}
function game(seed=19) {
  const math=Object.create(Math);
  math.random=()=>((seed=(1664525*seed+1013904223)>>>0)/2**32);
  return vm.runInNewContext([
    part('const angles =','const $ ='),
    part('const ratios =','function draw('),
    part('function referenceCalculation','// Untimed exploration'),
    '({angles,funcs,value,sides,question,makeDeck,optionsFor,opposite,mistake,rankFor,timePoints,rationalized,',
    '  roundTime,seconds,reference,formula,solvedFormula,solution,explanation,referenceCalculation,spoken,readQuestion})'
  ].join('\n'),{Math:math});
}

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,String(a)+' ≠ '+b);
const plain=html=>html.replace(/<[^>]+>/g,'');
function number(s) {
  const atom=text=>text==='√2'?Math.SQRT2:text==='√3'?Math.sqrt(3):Number(text);
  const [n,d='1']=s.replace('−','').split('/');
  return (s.startsWith('−')?-1:1)*atom(n)/atom(d);
}

test('the game stays standalone, linked from both entry points, with a local OpenType math font',()=>{
  for (const index of ['index.org','index.html']) {
    const catalog=read(index);
    const links=[...catalog.matchAll(/(?:class="item-title"><a href="|:PATH: )(\.\/math-ii\/trig-[\w-]+\.html)/g)].map(m=>m[1]);
    assert.deepEqual(links,['./math-ii/trig-rotation.html','./math-ii/trig-circle.html','./'+page]);
  }
  assert.match(read('math-ii/trig-circle-guide.html'),/trig-value-time-attack\.html\?unit=/);
  assert.doesNotMatch(source,/<script\b[^>]*src=|<link\b[^>]*href="https?:|@import\s/);
  const ids=[...source.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  const font=Buffer.from(source.match(/data:font\/otf;base64,([A-Za-z0-9+/=]+)/)[1],'base64');
  assert.equal(font.toString('ascii',0,4),'OTTO');
  const tags=Array.from({length:font.readUInt16BE(4)},(_,i)=>font.toString('ascii',12+16*i,16+16*i));
  assert.ok(tags.includes('MATH'));
});

test('every angle, notation, signed triangle, and answer agrees with the unit circle',()=>{
  const g=game();
  assert.deepEqual([...g.angles],[0,30,45,60,90,120,135,150,180,210,225,240,270,300,315,330,360]);
  for (const a of g.angles) {
    const t=a*Math.PI/180;
    if (a%90) {
      const [x,y,r]=g.sides(a).map(number);
      close(x/r,Math.cos(t));
      close(y/r,Math.sin(t));
      close(Math.hypot(x,y),r);
    }
    for (const fn of g.funcs) {
      const expected=g.value(fn,a);
      const alternate=g.rationalized(expected);
      assert.equal(Boolean(alternate),expected.includes('/√'));
      if (alternate) {
        assert.doesNotMatch(alternate,/\/√/);
        close(number(expected),number(alternate));
      }
      const vertical=fn==='tan' && a%180===90;
      if (vertical) assert.equal(expected,'定義されない');
      else close(number(expected),Math[fn](t));
      assert.notEqual(expected,'−0');
      const deg=g.question(fn,a,'deg'), rad=g.question(fn,a,'rad');
      assert.equal(deg.label,a+'°');
      const [top,bottom='1']=rad.label.split('/');
      close(a===0?Number(top):Number(top.replace('π','')||1)*Math.PI/Number(bottom),t);
      for (const q of [deg,rad]) {
        const printed=g.formula(q,true);
        assert.equal(printed.includes('<mfrac>'),q.label.includes('/'));
        assert.match(printed,/<mi mathvariant="normal">(sin|cos|tan)<\/mi>/);
        const worked=g.solution(q);
        const solved=g.solvedFormula(q);
        assert.doesNotMatch(plain(solved),/[?\/]|NaN|undefined|Infinity/);
        assert.equal(solved.includes('定義されない'),vertical);
        assert.equal(solved.includes('<mo>=</mo>'),!vertical);
        assert.equal(solved.includes('<msqrt>'),expected.includes('√'));
        assert.doesNotMatch(plain(worked),/NaN|undefined|Infinity/);
        assert.equal(worked.includes('定義されない'),vertical);
        if (vertical) assert.doesNotMatch(worked,/<mo>=<\/mo>|<mfrac>[^]*?<mn>0<\/mn>/);
        if (expected.includes('√')) assert.ok(worked.includes('<msqrt>'));
        assert.doesNotMatch(plain(g.explanation(q,expected,true)),/NaN|undefined|Infinity/);
      }
    }
  }
});

test('Japanese readouts keep denominator, numerator, radical and minus sign in order',()=>{
  const g=game();
  assert.equal(g.spoken('−1/√3'),'マイナス ルート3分の1');
  assert.equal(g.spoken('√3/2'),'2分のルート3');
  assert.equal(g.spoken('定義されない'),'定義されない');
  assert.equal(g.readQuestion(g.question('sin',135,'rad')),'サイン 4分の3パイ');
  assert.equal(g.readQuestion(g.question('cos',300,'deg')),'コサイン 300度');
});

test('existing records are kept per setting, with independent best score and perfect time',()=>{
  const prefix='math-visual.trig.10.';
  const saved=new Map([[prefix+'deg.full','{"score":940,"time":29000}']]);
  const context=vm.createContext({
    selected:'deg',assistance:'full',half:false,score:990,totalMs:31250,
    localStorage:{getItem:key=>saved.get(key)??null,setItem:(key,v)=>saved.set(key,v)}
  });
  vm.runInContext([
    'const mode=()=>selected, hint=()=>assistance, halfCircle=()=>half;',
    part('const hundredths =','const timePoints ='),
    part('const recordKey =','function updatePreview')
  ].join('\n'),context);
  const run=expr=>vm.runInContext(expr,context);
  assert.equal(run('recordText(readRecord())'),'940 pt ／ 全問正解 29.00 秒');
  run('saveRecord(true)');
  assert.deepEqual(JSON.parse(saved.get(prefix+'deg.full')),{score:990,time:29000});
  run('score=980;totalMs=28500;saveRecord(false)');
  assert.deepEqual(JSON.parse(saved.get(prefix+'deg.full')),{score:990,time:29000});
  run('saveRecord(true)');
  assert.deepEqual(JSON.parse(saved.get(prefix+'deg.full')),{score:990,time:28500});
  saved.set(prefix+'180.deg.full','{"score":1000,"time":34500}');
  assert.equal(run('half=true;recordText(readRecord())'),'1000 pt ／ 全問正解 34.50 秒');
  run('saveRecord(true)');
  assert.deepEqual(JSON.parse(saved.get(prefix+'180.deg.full')),{score:1000,time:28500});
  assert.deepEqual(JSON.parse(saved.get(prefix+'deg.full')),{score:990,time:28500});
  run('half=false');
  run("selected='rad';assistance='none';saveRecord(false)");
  assert.deepEqual(JSON.parse(saved.get(prefix+'rad.none')),{score:980,time:null});
  assert.equal(run("selected='deg';readRecord()"),null);
  for(const bad of ['bad','{"score":1220,"time":0}','{"score":1100,"time":-100}']){
    saved.set(prefix+'deg.none',bad);
    assert.equal(run('readRecord()'),null);
  }
  context.localStorage=undefined;
  assert.equal(run('readRecord()'),null);
  assert.equal(run('saveRecord(true)'),null);
});

test('each ten-question draw covers all quadrants and reference angles, with balanced functions and units',()=>{
  const g=game(113);
  const seen=new Set();
  for (const mode of ['deg','rad','mix']) {
    for (let i=0;i<400;i++) {
      const deck=g.makeDeck(mode);
      assert.equal(deck.length,10);
      assert.equal(new Set(deck.map(q=>q.a%360)).size,10);
      assert.equal(deck.filter(q=>q.unit==='deg').length,{deg:10,rad:0,mix:5}[mode]);
      const triangles=deck.filter(q=>q.a%90);
      assert.equal(triangles.length,7);
      assert.equal(new Set(triangles.map(q=>Math.floor(q.a/90))).size,4);
      for (const angle of [30,45,60]) {
        assert.ok(triangles.filter(q=>g.reference(q.a)===angle).length>=2);
      }
      for (const fn of g.funcs) {
        const group=deck.filter(q=>q.fn===fn);
        assert.ok([3,4].includes(group.length));
        assert.equal(group.filter(q=>q.a%90===0).length,1);
        assert.ok(new Set(group.filter(q=>q.a%90).map(q=>g.reference(q.a))).size>=2);
      }
      for (const q of deck) seen.add(q.fn+' '+q.a+' '+q.unit);
    }
  }
  assert.equal(seen.size,3*17*2);
});

test('Math I covers the upper half-circle, then revisits an early angle with a different function',()=>{
  const g=game(180);
  const upper=[0,30,45,60,90,120,135,150,180], seen=new Set();
  for (const mode of ['deg','rad','mix']) {
    for (let i=0;i<400;i++) {
      const deck=g.makeDeck(mode,true);
      assert.equal(deck.length,10);
      assert.deepEqual(Array.from(deck.slice(0,9),q=>q.a).sort((a,b)=>a-b),upper);
      const prior=deck.slice(0,6).find(q=>q.a===deck[9].a);
      assert.ok(prior && prior.fn!==deck[9].fn);
      assert.equal(deck.filter(q=>q.unit==='deg').length,{deg:10,rad:0,mix:5}[mode]);
      for (const fn of g.funcs) {
        const group=deck.filter(q=>q.fn===fn);
        assert.ok([3,4].includes(group.length));
        assert.equal(group.filter(q=>q.a%90===0).length,1);
        assert.ok(new Set(group.filter(q=>q.a%90).map(q=>g.reference(q.a))).size>=2);
      }
      for (const q of deck) seen.add(q.fn+' '+q.a+' '+q.unit);
    }
  }
  assert.equal(seen.size,3*9*2);
});

test('four distinct choices include one correct answer without giving away the magnitude',()=>{
  const g=game(500);
  for (const a of g.angles) for (const fn of g.funcs) {
    const q=g.question(fn,a,'deg');
    const positions=new Set();
    for (let i=0;i<50;i++) {
      const choices=g.optionsFor(q);
      assert.equal(choices.length,4);
      assert.equal(new Set(choices).size,4);
      const correct=g.value(fn,a);
      assert.ok(choices.includes(correct));
      positions.add(choices.indexOf(correct));
      if (a%90) for (const v of choices) assert.ok(choices.includes(g.opposite(v)));
      if (fn==='tan' && a%90===0) {
        assert.ok(choices.includes('0'));
        assert.ok(choices.includes('定義されない'));
      }
    }
    assert.equal(positions.size,4);
  }
});

test('feedback distinguishes sign, swapped coordinates, reciprocals and undefined tangent',()=>{
  const g=game();
  for (const [fn,a,selected,kind] of [
    ['sin',135,'−1/√2','sign'], ['cos',300,'−√3/2','coordinate'],
    ['tan',330,'−√3','reciprocal'], ['tan',210,'√3','reciprocal'],
    ['tan',270,'0','axis'], ['sin',210,'1/√2','ratio'], ['tan',135,'−1','']
  ]) assert.equal(g.mistake(g.question(fn,a,'deg'),selected),kind);
  const calc=a=>plain(g.referenceCalculation(g.question('cos',a,'deg')));
  assert.equal(calc(150),'180°−150°=30°');
  assert.equal(calc(225),'225°−180°=45°');
  assert.equal(calc(300),'360°−300°=60°');
});

test('time, rank boundaries and individual splits agree to the hundredth',()=>{
  const g=game();
  for (const [ms,points] of [[0,120],[999.999,120],[1000,114],[9999.999,66],[10000,60],[60000,60]]) {
    assert.equal(g.timePoints(ms),points);
  }
  assert.equal(g.rankFor(10,30000),'S');
  assert.equal(g.rankFor(10,30000.001),'A');
  for (let correct=0;correct<10;correct++) assert.equal(g.rankFor(correct,2),'CCCCCCBBAA'[correct]);
  let total=0, splits=0;
  for (const duration of [3100.777,2899.223,2700.001,3299.999,2800,3200,2000,4000,3000,3000]) {
    const {totalMs,splitMs}=g.roundTime(total,duration);
    total=totalMs;
    splits+=splitMs;
    assert.equal(g.seconds(splits),g.seconds(total));
  }
  assert.equal(total,30000);
  assert.equal(g.seconds(total),'30.00');
  assert.equal(g.seconds(total+.001),'30.01');
});
