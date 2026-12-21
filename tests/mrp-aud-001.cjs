const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium,browserExecutable}=require('./browser-runtime.cjs');

(async()=>{
  const browser=await chromium.launch({executablePath:browserExecutable()});
  try {
    const html=fs.readFileSync('index.html','utf8');
    const page=await browser.newPage();
    let retired=0;
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url==='http://localhost/')return route.fulfill({body:html,contentType:'text/html'});
      if(url.startsWith('https://min-api.cryptocompare.com/')){
        retired++;
        return route.fulfill({status:401,headers:{'Access-Control-Allow-Origin':'*'}});
      }
      return route.abort();
    });
    await page.addInitScript(()=>Object.defineProperty(navigator,'onLine',{get:()=>false}));
    await page.goto('http://localhost/');
    const results=await page.evaluate(async()=>{
      const out={},empty=structuredClone(ST);
      const now=new Date().toISOString(),old=new Date(Date.now()-5*86400000).toISOString();
      const quote={priceStatus:'delayed',priceSource:'Synthetic',priceSourceTimestamp:now,priceUpdatedAt:now};
      const base={id:'a',sym:'TEST',name:'Test',date:'2026-01-01',qty:1,buy:100,broker:'Test'};
      for(const key of [SKEY,LEGACY_SKEY]){
        localStorage.clear();
        window._mrpInvalidLocalState=false;
        const raw=JSON.stringify({schemaVersion:'position-v2',stocks:[{...base,avgBuy:150,openCost:150}]});
        localStorage.setItem(key,raw);
        const before=JSON.stringify(ST);
        loadState();
        out['H4 '+key]=!!(window._mrpInvalidLocalState&&window._mrpV3MigrationReport?.errors.length&&
          localStorage.getItem(key)===raw&&JSON.stringify(ST)===before&&!localStorage.getItem(V3_MIGRATION_DONE_KEY)&&
          (key===SKEY||!localStorage.getItem(SKEY)));
      }
      localStorage.clear();window._mrpInvalidLocalState=false;ST=structuredClone(empty);
      const etf={...base,...quote,type:'etf',qty:10,openCost:900,cur:100};
      for(const [unit,rate,expected] of [['EUR','1.1',1100],['GBP','1.25',1250],['GBp','1.25',12.5],['ARS','0.001',1]]){
        const fx={currency:unit==='GBp'?'GBP':unit,rateUSDDecimal:rate,source:'Synthetic',valuedAt:now};
        ST.liquidityFx=[fx];
        const e={...etf,quoteCurrency:unit};
        const v=directUSDValuation(e,'ETFs');
        fx.valuedAt=old;
        out['H1 '+unit]=v.currentUSD===expected&&v.costUSD===900&&v.pnlUSD===expected-900&&
          directUSDValuation(e,'ETFs').currentUSD===null;
      }
      ST.liquidityFx=[];
      const london={...etf,quoteCurrency:'GBP',quotePriceUnit:'GBp',listingCurrency:'GBP'};
      out['H1 missing']=directUSDValuation(london).currentUSD===null;
      ST.otros=[london];
      ST.liquidityFx=[{currency:'GBP',rateUSDDecimal:'1.25',source:'Test',valuedAt:now}];
      out['H1 units']=calc(london).cur===12.5&&alertQuotes([{assetClass:'ETFs'}])({assetClass:'ETFs',sym:'TEST'}).cur===1.25;
      ST=structuredClone(empty);
      const item={assetClass:'CEDEARs',sourceAsset:{positionId:'pos'},sym:'TEST',currentUSD:12,costUSD:10,
        pnlUSD:2,status:'delayed',conversionAgeWarning:true};
      const review=profitReviewData({items:[item],valued:[item],totalUSD:12},
        {gainEnabled:true,concentrationEnabled:true,gainThresholdPct:10,concentrationThresholdPct:50});
      out.H2=!review.weightReliable&&!review.rows.length&&review.pending===1;
      for(const [k,v] of Object.entries({Sym:'TX26',Nominal:'100000',Buy:'50',Comm:'500',Date:'2026-01-01',Currency:'ARS',Broker:'Test'}))$('bon'+k).value=v;
      addOtroCore('bono');
      const b=ST.otros[0];
      out.H3=b?.capitalNative===50000&&b.openCost===50500&&b.capUSD==null&&ST.hist[0].currency==='ARS'&&
        portfolioValuations()[0].costUSD===null&&$('bonComm').parentElement.textContent.includes('ARS');
      applyPositionOperation(b,'bono','VENTA',{date:'2026-01-03',qty:20000,price:60,comm:50});
      out['H3 partial']=b.capitalNative===40000&&b.openCost===40400&&ST.hist[0].currency==='ARS'&&ST.hist[0].realizedPnl===1850;
      ST.otros=[{...b,currency:undefined,capUSD:900,openCost:100}];
      out['H3 unknown']=portfolioValuations()[0].costUSD===null;
      const move={date:'2026-01-05',operationStatus:'confirmed',currency:'USD',assetType:'liquidity',type:'RECLASIFICACION',amountDecimal:'10'};
      const period=type=>periodLedger({date:'2026-01-01',value:100},{date:'2026-02-01',value:125},[{...move,type}],[]);
      out.H6=period(move.type).result===25&&!period(move.type).uncertain&&period('CONCILIACION').uncertain;
      ST=structuredClone(empty);
      ST.crypto=[{...base,...quote,sym:'BTC',cur:150,wallet:'Test',positionId:'test',avgBuy:100,openCost:100}];
      ST.alerts=[{id:'one',sym:'BTC',cond:'above',price:120,triggered:false}];
      let hits=0;notifyPrices=()=>hits++;
      save(true);checkAlerts();checkAlerts();loadState();checkAlerts();
      out.H5=hits===1&&JSON.parse(localStorage.getItem(SKEY)).alerts[0].triggered;
      ST.crypto[0].cur=90;checkAlerts();loadState();ST.crypto[0].cur=150;checkAlerts();
      out['H5 rearm']=hits===2;
      const logs=[];console.info=(...args)=>logs.push(JSON.stringify(args));
      logVwraEtf('quote',{ticker:'VWRA',quantity:123456,cost:123456,value:123456,unrealizedPnL:123456});
      out.H7=!logs.join('').includes('123456');
      out.release=APP_RELEASE;
      out.feedOff=marketFeedEnabled===false;
      await updatePrices({automatic:true});
      return out;
    });
    const pkg=require('../package.json'),lock=require('../package-lock.json');
    const release=results.release;delete results.release;
    const semver=release.replaceAll('-','.').replace(/\.(\d+)$/,'-$1');
    results.H8=[pkg.version,lock.version,lock.packages[''].version].every(v=>v===semver)&&
      html.includes('content="'+release+'"')&&html.includes('>v'+release+'</div>');
    results.H9=retired===0&&!/cryptocompare/i.test(html+fs.readFileSync('README.md','utf8'));
    console.log(results,{retired});
    assert.deepEqual(Object.keys(results).filter(k=>!results[k]),[]);
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
