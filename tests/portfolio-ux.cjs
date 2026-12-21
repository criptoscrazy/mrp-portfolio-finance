// Compare the same isolated fixture and exercise the workspace on both viewport sizes.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {chromium,browserExecutable,artifactPath}=require('./browser-runtime.cjs');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const baseline=process.env.MRP_UX_BASE;
const previous=baseline&&execFileSync('git',['show',baseline+':index.html'],{cwd:root,encoding:'utf8'});
const now=new Date().toISOString();
const views=['dash','stocks','crypto','otros','liquidity','dca','risk','income','hist','evol','news','tv','trading','alerts','cfg'];

(async()=>{
  const server=http.createServer((req,res)=>{
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    res.end(req.url==='/baseline'?previous:html);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  const publicPage=process.env.MRP_UX_PUBLIC;
  const appUrl=publicPage||origin+'/';
  let browser;
  const errors=[];
  async function open(width,url=appUrl){
    const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
    await context.route('**/*',route=>{
      const url=route.request().url();
      return [appUrl,origin+'/baseline'].includes(url)||url.startsWith('https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@2.44.0/')?route.continue():route.abort();
    });
    await context.addInitScript(()=>Object.defineProperty(navigator,'onLine',{get:()=>false}));
    const page=await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(url);
    await page.evaluate(now=>{
      ST=emptyPortfolioState();
      const position=(sym,scope,extra={})=>({id:'fixture-'+sym,positionId:'pos_fixture_'+sym,sym,name:'Nombre completo de '+sym,
        assetType:scope,qty:2,buy:50,openCost:100,cur:70,priceStatus:'delayed',priceSourceTimestamp:now,
        priceSource:'Fixture · test only',broker:'Custodio de prueba',date:'2026-01-02',...extra});
      ST.stocks=[position('SYN','stock',{qty:0,openCost:0,status:'closed'})];
      applyPositionOperation(ST.stocks[0],'stock','COMPRA',{qty:2,price:50,comm:0,feeStatus:'not_recorded',date:'2026-01-02'});
      ST.crypto=[position('BTC','crypto',{wallet:'Custodio cripto'})];
      const ced=position('CED','cedeaar',{type:'cedeaar',schemaVersion:'cedear-lots-v1',qty:10,quantityDecimal:'10',
        ratioDecimal:'1',unitPriceDecimal:'100',totalCostDecimal:'1000',historicalArsEquivalentDecimal:'1000',
        purchaseCurrency:'ARS',feeStatus:'confirmed_zero',cclAtPurchaseDecimal:'100',cur:110,priceUpdatedAt:now});
      ST.otros=[position('VWRA','etf',{type:'etf',market:'LSE',priceSymbol:'VWRA.L',listingCurrency:'USD'}),ced,
        position('TOK','token',{type:'token',exchange:'Custodio tokenizado'}),
        position('BON','bono',{type:'bono',currency:'USD',nominal:1000,capUSD:900,openCost:900,buyPct:90,rate:5})];
      applyCedearSale(ced.positionId,{qty:5,price:100,comm:0,currency:'ARS',date:'2026-01-03',feeStatus:'confirmed_zero'});
      ST.cedearCurrentMepDecimal='100';ST.cedearCurrentMepUpdatedAt=now;ST.cedearCurrentMepSourceTimestamp=now;
      const cash=createLiquidityAccount({custodian:'Custodio USD',currency:'USD',balanceDecimal:'100',date:'2026-01-01'});
      setLiquidityReserve(cash,'20','70');
      createLiquidityAccount({custodian:'Custodio EUR',currency:'EUR',balanceDecimal:'25',date:'2026-01-01'});
      ST.selAsset=ST.stocks[0];
      LANG='es';applyLang();showTab('dash');renderAll();
    },now);
    return page;
  }
  const financial=page=>page.evaluate(()=>JSON.stringify({
    portfolio:portfolioSummary(),wealth:financialSummary(),reserve:[...liquidityReserveSummary().byCurrency],
    cedears:consolidateCedears(),history:ST.hist.map(row=>[row.operationId,recordedRealizedPnl(row)]),
    state:JSON.parse(JSON.stringify(ST)),backup:readMarketPeaks().size
  }));
  try{
    browser=await chromium.launch({headless:true,executablePath:browserExecutable()});
    for(const width of [1440,390,320]){
      const page=await open(width);
      assert.equal((await page.locator('.logo-version').textContent()).trim(),'v'+html.match(/name="mrp-release" content="([^"]+)"/)[1]);
      const unchanged=()=>page.evaluate(()=>JSON.stringify(ST));
      const before=await unchanged();
      if(width===1440&&previous){
        // Generate one fixture only, including its IDs, and give the exact same state to both versions.
        const old=await open(width,origin+'/baseline');
        await old.evaluate(state=>{ST=state;renderAll();},JSON.parse(before));
        assert.equal(await financial(page),await financial(old),'All financial objects must match the published baseline');
        assert.deepEqual(await page.locator('#dClassPnlTb tr td').allTextContents(),await old.locator('#dClassPnlTb tr td').allTextContents());
        for(const selector of ['#dHeroTotal','#dHeroPnl','#dHeroPnlPct','#dCap','#dPositions']){
          assert.equal(await page.locator(selector).textContent(),await old.locator(selector).textContent(),selector+' displays the same figure(s)');
        }
        for(const selector of ['#dashInvested strong','#dashAvailable strong','#dashLiquidityTotals strong']){
          assert.deepEqual(await page.locator(selector).allTextContents(),await old.locator(selector).allTextContents(),selector);
        }
        await old.context().close();
        console.log('OK: same input state, identical valuations, lot costs, history and reserves against '+baseline);
      }
      assert.equal(await page.locator('.portfolio-nav > :is(button,details)').count(),5);
      assert.equal(await page.locator('.portfolio-nav [data-view]').count(),views.length);
      assert.equal(await page.locator('.class-total td').nth(3).textContent(),await page.locator('#dHeroPnl').textContent());
      const insights=page.locator('#dashInsights');
      assert.match(await insights.textContent(),/Valoración parcial/);
      assert.match(await insights.textContent(),/G\/P provisional/);
      assert.doesNotMatch(await insights.textContent(),/%/,'Missing FX and bond valuation must not produce percentages');
      await insights.locator(':scope > summary').click();
      assert(await page.locator('#insightRows').isHidden());
      const showInsights=mode=>page.evaluate(mode=>{
        const item=(sym,assetClass,currentUSD,pnlUSD)=>({
          sym,assetClass,currentUSD,costUSD:currentUSD-pnlUSD,pnlUSD,
          sourceAsset:{broker:'Custodio de prueba'},feesComplete:true,status:'delayed'
        });
        const positions=[item('AAA','Acciones',60,10),item('BBB','Cripto',25,-15),item('CCC','Cripto',15,2)];
        if(mode==='tie')positions[0].currentUSD=40;
        if(mode==='partial')positions[0].currentUSD=null;
        if(mode==='isin')Object.assign(positions[0],{assetClass:'ETFs',sourceAsset:{isin:'IE00BK5BQT80'}});
        if(mode==='stale')positions[0].status='stale';
        if(mode==='missing')positions[1].costUSD=null;
        if(mode==='empty')positions.length=0;
        if(mode==='loss')positions.splice(0,3,item('DDD','Cripto',50,-5));
        if(mode==='esc')positions[0].sym='<img src=x>';
        const investments=portfolioSummary(positions);
        // Available cash 25, in transit 75: 25 / 200, not 25 / 125.
        const available=mode==='empty'?0:25;
        renderPortfolioInsights({investments,cash:{available:{value:available}},
          totalUSD:mode==='empty'?0:investments.totalUSD+available+75,pending:0});
        return $('insightRows').textContent.replace(/\s+%/g,'%');
      },mode);
      const full=await showInsights('full');
      assert.match(full,/Acciones · 60,0%/);
      assert.match(full,/12,5%/);
      assert.match(full,/AAA.*\+\$10,00 USD/);
      assert.match(full,/BBB.*-\$15,00 USD/);
      assert(await page.locator('#insightRows').isHidden(),'Refresh respects the collapsed state');
      await insights.locator(':scope > summary').click();
      assert.equal(await insights.locator('.orbit').count(),2);
      await insights.locator('.orbit-key').first().locator('button').last().click();
      assert.match(await insights.locator('.orbit').first().textContent(),/Cripto/);
      assert.equal(await insights.locator('#riskReferences a').count(),0);
      assert(await insights.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      if(width!==320)await insights.screenshot({path:artifactPath('mrp-insights-'+width+'.png')});
      assert.match(await showInsights('tie'),/Acciones \/ Cripto · 50,0% cada una/);
      await showInsights('isin');
      assert.equal(await insights.locator('#riskReferences a').count(),1);
      await showInsights('partial');
      assert.equal(await insights.locator('.orbit').count(),0);
      assert.match(await showInsights('stale'),/provisional.*Datos antiguos/);
      assert(await page.locator('#exposureRings').isHidden());
      assert.doesNotMatch(await showInsights('missing'),/BBB/);
      assert.doesNotMatch(await showInsights('loss'),/ganancia/);
      assert.match(await showInsights('esc'),/<img src=x>/);
      assert.equal(await insights.locator('img').count(),0);
      await showInsights('empty');
      assert(await insights.isHidden());
      await page.evaluate(()=>renderDash());
      assert.equal(await unchanged(),before,'Insights leave portfolio data untouched');
      const health=page.locator('#dashQuality');
      await health.locator(':scope > summary').click();
      await page.locator('#health-backup').waitFor();
      assert.equal(await health.locator('.health-check').count(),6);
      assert.match(await page.textContent('#health-backup'),/Sin archivo verificado/);
      assert.match(await page.textContent('#health-quotes'),/pendientes/);
      assert(await health.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      if(width!==320)await health.screenshot({path:artifactPath('mrp-health-'+width+'.png')});
      await health.locator(':scope > summary').click();
      assert.equal(await unchanged(),before,'Health checks do not modify portfolio data');
      const help=page.locator('#dashInvestmentIndicators .field-help');
      await help.scrollIntoViewIfNeeded();
      await help.hover();
      assert(await page.locator('#fieldExplanation').isVisible());
      await page.keyboard.press('Escape');
      await help.click();
      assert(await page.locator('#fieldExplanation').isVisible());
      await page.keyboard.press('Escape');
      await page.evaluate(()=>window.scrollTo(0,0));
      assert.equal(await page.locator('.dash-summary > div').count(),4);
      assert(await page.locator('#dHeroTotal').isVisible());
      assert(!(await page.locator('#dashAllocation').isVisible()));
      const bounds=await page.evaluate(()=>({
        width:innerWidth,scrollWidth:document.documentElement.scrollWidth,
        outliers:[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1).slice(0,10).map(el=>[el.tagName,el.id,el.className])
      }));
      assert(bounds.scrollWidth<=bounds.width+1,'Dashboard fits viewport: '+JSON.stringify(bounds));
      if(width!==320)await page.screenshot({path:artifactPath('mrp-ux-dashboard-'+width+'.png'),animations:'disabled'});
      const visit=async view=>{
        const target=page.locator('.portfolio-nav [data-view="'+view+'"]');
        if(!await target.isVisible())await target.locator('xpath=ancestor::details/summary').click();
        await target.click();
        assert(await page.locator('#tab-'+view).isVisible(),view+' is accessible');
        assert.equal(await target.getAttribute('aria-current'),'page');
      };
      for(const view of views)await visit(view);
      assert.equal(await unchanged(),before,'Navigation leaves state byte-identical');
      await visit('liquidity');
      const account=page.locator('#liquidityTb tr').filter({hasText:'Custodio USD'});
      await account.getByRole('button',{name:/Editar reserva/}).click();
      assert.equal(await page.locator('#liqReserveOther').inputValue(),'70');
      await page.locator('#liquidityOverlay .btn-cancel').click();
      await page.locator('#liquidityReserves > summary').click();
      assert(await page.locator('#liquidityReserveCurrencies').isVisible());
      assert((await page.locator('#liquidityReserveCurrencies').textContent()).includes('Disponible para recompras'));
      if(width!==320)await page.screenshot({path:artifactPath('mrp-ux-liquidity-'+width+'.png'),animations:'disabled'});
      await visit('stocks');
      const row=page.locator('#sTb tr').first();
      await row.getByRole('button',{name:/Comprar/}).click();
      assert(await page.locator('#positionOperationOverlay').isVisible());
      await page.evaluate(()=>closePositionOperation());
      await row.getByRole('button',{name:/Vender/}).click();
      assert(await page.locator('#positionOperationOverlay').isVisible());
      await page.evaluate(()=>closePositionOperation());
      await row.getByRole('button',{name:/Más información/}).click();
      assert(await page.locator('#detailGrid').isVisible());
      await page.evaluate(()=>closeDetailModal());
      const assetMenu=page.locator('.nav-group').first();
      for(const [sub,tbody] of [['etf','etfTb'],['cedeares','cedTb'],['token','tokTb'],['bonos','bonTb']]){
        await assetMenu.locator('summary').click();
        await assetMenu.locator('[data-asset-subview="'+sub+'"]').click();
        assert(await page.locator('#'+tbody+' .btn-buy').first().isVisible());
        assert(await page.locator('#'+tbody+' .btn-sell').first().isVisible());
        const span=await page.locator('#'+tbody).evaluate(body=>{
          const wrap=body.closest('.tbl-wrap');return [wrap.scrollWidth,wrap.clientWidth];
        });
        assert(span[0]<=span[1]+1,sub+' table overflow: '+span.join('/'));
      }
      await assetMenu.locator('summary').click();
      await assetMenu.locator('[data-asset-subview="cedeares"]').click();
      await page.locator('#cedTb .btn-view').click();
      assert(await page.locator('#cedLotsModalOverlay').isVisible());
      assert.equal(await page.locator('#cedLotsTb tr').count(),1);
      await page.evaluate(()=>closeCEDLots());
      if(width!==320)await page.locator('#cedTb-table').screenshot({path:artifactPath('mrp-ux-ce-dear-'+width+'.png'),animations:'disabled'});
      assert.equal(await unchanged(),before,'Reading assets, reserves or lots does not change the portfolio');
      await page.locator('#cedTb .alert-shortcut').click();
      assert.equal(await page.inputValue('#alertSym'),'CED');
      assert.equal(await page.inputValue('#alertClass'),'CEDEARs');
      assert.equal(await page.textContent('#alertUnit'),'Precio (ARS)');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert.equal(await unchanged(),before,'Opening an alert changes no holdings');
      await page.fill('#alertPrice','105');
      await page.click('#alertForm button');
      assert.match(await page.textContent('#alertsList'),/ARS.*ALCANZADO/);
      assert.equal(await page.evaluate(()=>{
        ST.stocks[0].sym='CED';
        checkAlerts();
        return ST.alerts[0].triggered&&alertQuotes(ST.alerts)({sym:'CED'}).cur===70;
      }),true,'Legacy USD and CEDEAR ARS thresholds use separate prices');
      if(width!==320)await page.screenshot({path:artifactPath('mrp-ux-alerts-'+width+'.png'),animations:'disabled'});
      assert.equal(await page.evaluate(()=>{
        const account=liquidityAccounts().find(item=>item.currency==='USD');
        applyLiquidityMovement({liquidityId:account.liquidityId,type:'RETIRO',amountDecimal:'40',date:'2026-01-04'});
        return findLiquidity(account.liquidityId).balanceDecimal;
      }),'60','Existing reserves remain informational and do not block a permitted movement');
      await page.evaluate(()=>showTab('dash'));
      assert.match(await page.textContent('#dashInvestmentIndicators'),/Reserva asignada sin saldo disponible/);
      await page.evaluate(()=>{
        setLiquidityReserve(liquidityAccounts().find(a=>a.currency==='USD'),'0','0');
        renderDash();
      });
      assert.match(await page.textContent('#dashInvestmentIndicators'),/Sin fondos asignados/);
      const results=await page.evaluate(()=>{
        const base={sym:'<img src=x>',custodian:'Custodio USD',currency:'USD',assetType:'stock',date:'2026-01-05',
          type:'COMPRA',price:25,qty:2,operationStatus:'confirmed',brokerOrderId:'one'};
        ST.hist=['a','b'].map(id=>({...base,operationId:id,brokerTradeId:id}));
        const s=portfolioSummary();
        const initial=healthFindings(s);
        ST.hist.push({...base,operationId:'c',brokerTradeId:'a',date:'2025-12-01'});
        ST.hist.push({type:'VINCULO_INCLUIDO',linkedOperationId:'b'});
        const final=healthFindings(s);
        $('dashQuality').open=true;
        renderHealth(s);
        updateSyncButton('error');
        return [initial.duplicates.length,initial.unlinked.length,final.duplicates.length,
          final.unlinked.length,$('health-sync').textContent,$('healthGrid').querySelectorAll('img').length];
      });
      assert.deepEqual(results,[0,2,1,1,'Sincronización no confirmada',0]);
      await page.context().close();
    }
    assert.deepEqual(errors,[]);
    console.log('OK: five accesses, 15 routes, totals, alerts, reserves, help and asset actions at 1440, 390 and 320 px.');
  }finally{
    if(browser)await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
