const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium,browserExecutable,artifactPath}=require('./browser-runtime.cjs');

(async()=>{
  const browser=await chromium.launch({executablePath:browserExecutable()});
  try{
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/*',route=>route.request().url()==='http://localhost/'
      ?route.fulfill({body:fs.readFileSync('index.html'),contentType:'text/html'}):route.abort());
    await page.goto('http://localhost/');
    const checks=await page.evaluate(async()=>{
      const results=[];
      const test=(label,ok)=>{if(!ok)throw Error(label);results.push(label);};
      const day=i=>riskDay(Date.UTC(2026,0,i+1));
      const rows=Array.from({length:110},(_,i)=>[day(i),100+Math.sin(i)*3]);
      const series=riskSeries(rows,true);
      test('90 returns',series.length===20&&riskSeries(rows.slice(0,90),true).length===0);
      test('missing spread',series.every(p=>p.score===null&&p.max===p.min+20));
      test('gap',!riskSeries(rows.filter((_,i)=>i!==50),true).length);
      test('breakpoints',riskTier(60)===3&&riskTier(80)===4&&riskTier(100)===4);
      const signals=s=>riskSignals(s.map((score,i)=>({day:day(i),score,min:score,max:score})),true);
      test('two closes',signals([65,80,80]).level===4&&signals([65,80]).level===3);
      test('margin',signals([55,61,61]).level===2&&signals([55,63,63]).level===3);
      test('fall',signals([85,77,77]).level===4&&signals([85,76,76]).level===3);
      test('partial reset',!signals([65,80,null,80]).change);
      test('weekly',signals([40,40,40,40,40,40,40,55]).surge);
      const before=JSON.stringify(ST);
      const symbol='XYZUSDT',time=Date.parse(day(109));
      for(const hour of [0,0,1,2]){
        const now=time+hour*3600000;
        observeRiskSpread({symbol,closeTime:now,bidPrice:99.9,askPrice:100.1},now);
        const point=riskSeries(rows,true,readRiskSpreads()[symbol]).at(-1);
        test('spread '+hour,hour<2?point.score===null:point.score===point.min&&point.score===series.at(-1).min+5);
      }
      const history={chart:{result:[{meta:{symbol:'XYZ.BA',currency:'ARS'},timestamp:[time/1000],indicators:{quote:[{close:[1500]}]}}]}};
      const local={symbol:'XYZ.BA',local:true};
      test('no FX',!parseRiskHistory(local,history,new Map(),day(110)).length);
      test('historical FX',parseRiskHistory(local,history,new Map([[day(109),1500]]),day(110))[0][1]===1);
      test('no current candle',!parseRiskHistory({crypto:true},[[time,0,0,0,10]],null,day(109)).length);
      const now=Date.parse(riskDay(Date.now()));
      portfolioValuations=()=>['XYZ','BAD','OLD'].map(sym=>({sym,assetClass:'Cripto',sourceAsset:{broker:'Synthetic'}}));
      loadRiskHistory=async a=>a.symbol==='BADUSDT'?[]:rows.map((row,i)=>[riskDay(now-(110-i+(a.symbol==='OLDUSDT'?1:0))*riskDayMs),row[1]]);
      showTab('risk');
      await refreshDynamicRisk(true);
      test('stale or absent',document.querySelectorAll('.risk-observation').length===3&&document.querySelectorAll('.risk-observation small:not(:empty)').length===1);
      test('read only',JSON.stringify(ST)===before);
      test('summary coverage',document.querySelector('#dynamicRisk output').textContent.includes('2 sin evaluar'));
      const owner=currentPortfolioOwner();
      const key=riskSpreadKey();
      currentPortfolioOwner=()=>owner+'-other';
      test('isolated quotes',riskSpreadKey()!==key&&!readRiskSpreads()[symbol]);
      currentPortfolioOwner=()=>owner;
      return results;
    });
    await page.locator('#dynamicRisk summary').click();
    for(const width of [1440,390,320]){
      await page.setViewportSize({width,height:900});
      const block=page.locator('#dynamicRisk');
      assert(await block.evaluate(el=>el.clientWidth>0&&el.scrollWidth<=el.clientWidth+1));
      await block.screenshot({path:artifactPath('mrp-dynamic-'+width+'.png')});
    }
    assert.deepEqual(errors,[]);
    console.log('OK dynamic risk:',checks.length,'checks and three viewports');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
