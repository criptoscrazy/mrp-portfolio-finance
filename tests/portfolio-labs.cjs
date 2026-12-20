const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium,browserExecutable,artifactPath}=require('./browser-runtime.cjs');
(async()=>{
  const {collect}=await import('../tools/market-observations/collect.mjs');
  const tickers=Array.from({length:12},(_,i)=>({symbol:'T'+i+'USDT',askPrice:'101',bidPrice:'99',askQty:1,bidQty:1}));
  const now=Date.parse('2026-01-19T13:02:00Z');
  const snapshot=collect(collect({},tickers,now),tickers,now+30000);
  assert.equal(Object.keys(snapshot.hours).length,1);
  assert.equal(snapshot.hours['2026-01-19T13'].T0USDT,2);
  assert.throws(()=>collect(snapshot,[],now));
  const browser=await chromium.launch({executablePath:browserExecutable()});
  try{
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.request().url()==='http://localhost/'?r.fulfill({body:fs.readFileSync('index.html'),contentType:'text/html'}):r.abort());
    await page.goto('http://localhost/');
    await page.evaluate(async({snapshot,now})=>{
      const check=(name,val)=>{if(!val)throw Error(name);};
      const book=mergeMarketSamples({T0USDT:{'2026-01-19':{13:1}}},snapshot,'2026-01-20',now+43200000);
      check('local quote wins',book.T0USDT['2026-01-19'][13]===1&&book.T1USDT['2026-01-19'][13]===2);
      check('expired feed',!Object.keys(mergeMarketSamples({},snapshot,'2026-01-21',now+172800000)).length);
      check('feed off',marketFeedEnabled===false);
      ST=emptyPortfolioState();
      const quote={date:'2026-01-02',qty:10,buy:10,openCost:100,cur:12,priceSourceTimestamp:new Date().toISOString(),priceStatus:'delayed',broker:'Cuenta demo'};
      ST.stocks=['DEMO','TEST','XYZ'].map((sym,i)=>({...quote,sym,id:sym,positionId:'pos_'+sym,cur:[12,7,3][i]}));
      const lot={...quote,id:'lot1',sym:'CED',assetType:'cedeaar',type:'cedeaar',positionId:'pos_CED',schemaVersion:'cedear-lots-v1',quantityDecimal:'10',ratioDecimal:'1',unitPriceDecimal:'10',totalCostDecimal:'100',purchaseCurrency:'USD_MEP',feeStatus:'confirmed_zero',cur:1200,priceUpdatedAt:quote.priceSourceTimestamp};
      ST.otros=[lot,{...lot,id:'lot2',date:'2026-01-03',unitPriceDecimal:'20',totalCostDecimal:'200'}];
      ST.cedearCurrentMepDecimal='100';ST.cedearCurrentMepUpdatedAt=quote.priceUpdatedAt||quote.priceSourceTimestamp;ST.cedearCurrentMepSourceTimestamp=quote.priceSourceTimestamp;
      ST.snaps=[{date:'2026-01-01',value:100},{date:'2026-02-01',value:125}];
      const move={date:'2026-01-05',operationStatus:'confirmed',currency:'USD',assetType:'liquidity',type:'APORTE',amountDecimal:'20'};
      ST.hist=[move,{...move,type:'TRANSFERENCIA',amountDecimal:'70',feeDecimal:'1'},{...move,date:'2026-01-01'}];
      const p=periodLedger(...ST.snaps);
      check('period',p.result===5&&+p.COMISION===1&&+p.APORTE===20);
      check('unknown FX',periodLedger(...ST.snaps,[{...move,currency:'EUR'}]).result===null);
      const s=portfolioSummary(),asset=s.items[0];
      const sim=(side,q)=>simulatePosition(asset,side,q,'15','1',s);
      check('purchase',sim('buy','2').net===-31&&Math.abs(sim('buy','2').average-131/12)<1e-8);
      check('partial sale',sim('sell','2').net===29&&sim('sell','2').realized===9&&sim('sell','2').remaining==='8');
      let rejected=false;try{sim('sell','11');}catch{rejected=true;}check('oversell',rejected);
      const fifo=simulatePosition(s.items.find(i=>i.sym==='CED'),'sell','12','15','1',s);
      check('FIFO',fifo.realized===39&&fifo.average===20);
      ST.selAsset=ST.stocks[0];
      window.startState=JSON.stringify(ST);
      window.startStorage=JSON.stringify(localStorage);
      loadRiskHistory=async()=>Array.from({length:120},(_,i)=>[riskDay(Date.now()-(120-i)*riskDayMs),100+Math.cos(i)*8]);
      riskFxHistory=async()=>new Map();
      showTab('risk');await refreshDynamicRisk(true);
    },{snapshot,now});
    for(const width of [1440,390,320]){
      await page.setViewportSize({width,height:900});
      for(const [tab,id] of [['risk','dynamicRisk'],['dca','scenarioLab'],['dash','heatMap'],['evol','periodReport']]){
        await page.evaluate(({tab,id})=>{
          showTab(tab);
          if(id==='dynamicRisk')$(id).querySelector('details').open=true;
          if(id==='scenarioLab'){$(id).open=true;renderSimulator();$('scenarioQty').value=2;$('scenarioFee').value=1;$('scenarioPrice').value=15;previewScenario();}
          if(id==='heatMap'){$(id).open=true;renderHeat(portfolioSummary());}
        },{tab,id});
        const panel=page.locator('#'+id);
        assert(await panel.evaluate(el=>el.clientWidth>0&&el.scrollWidth<=el.clientWidth+1),id+' @ '+width);
        if(id==='dynamicRisk'){
          const help=page.locator('#dynamicHelp button');
          await help.focus();
          await page.evaluate(()=>document.dispatchEvent(new Event('scroll')));
          await page.locator('#fieldExplanation').waitFor({timeout:1500});
          await page.keyboard.press('Escape');
          assert.equal(await page.locator('#fieldExplanation').count(),0);
          await help.click();
          assert.match(await page.locator('#fieldExplanation').textContent(),/predicción/);
          await page.keyboard.press('Escape');
          assert.match(await page.locator('.risk-refresh').textContent(),/Actualizar riesgo/);
        }
        if(id==='periodReport'){
          await page.fill('#periodStart','2026-01-01');
          await page.fill('#periodInitial','100');
          await page.fill('#periodEnd','2026-02-01');
          await page.fill('#periodFinal','125');
          await page.locator('#periodVerified').check();
          assert.match(await panel.textContent(),/5,00/);
        }
        if(width!==320)await panel.screenshot({path:artifactPath('lab-'+id+'-'+width+'.png')});
      }
    }
    await page.evaluate(()=>{
      showTab('alerts');
      notifyPrices([{sym:'<img src=x>',price:15,cond:'above'}]);
      if($('noticeLog').querySelector('img')||$('noticeCount').textContent!=='1')throw Error('notice text');
      if(startState!==JSON.stringify(ST))throw Error('portfolio changed');
      if(startStorage!==JSON.stringify(localStorage))throw Error('storage changed');
      resetAnalysisOnOwnerChange();
      $('periodInitial').value='123';
      $('scenarioQty').value='3';
      currentPortfolioOwner=()=>'other-fixture';
      resetAnalysisOnOwnerChange();renderNoticeLog();
      if($('scenarioQty').value||$('periodInitial').value||$('noticeCount').textContent!=='0')throw Error('session isolation');
    });
    assert.deepEqual(errors,[]);
    console.log('OK: isolated feed, flows, simulation, FIFO, heat map, explanations, session notices; 3 widths; no portfolio changes');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
