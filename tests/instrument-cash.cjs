const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium,browserExecutable}=require('./browser-runtime.cjs');

(async()=>{
  const browser=await chromium.launch({executablePath:browserExecutable()});
  try{
    const url=process.env.MRP_REVIEW_URL||'http://localhost/';
    const page=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.setDefaultTimeout(6000);
    await page.route('**/*',r=>{
      if(r.request().url()===url)return process.env.MRP_REVIEW_URL?r.continue():
        r.fulfill({contentType:'text/html',body:fs.readFileSync('index.html','utf8')});
      if(r.request().url().includes('finance.yahoo.com/v8/finance/chart/ZZ44.BA?'))
        return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{chart:{result:[{meta:{
          symbol:'ZZ44.BA',shortName:'Demo',exchangeName:'BUE',currency:'ARS',regularMarketPrice:123}}]}}});
      return r.abort();
    });
    await page.goto(url);
    assert.equal(await page.evaluate(()=>APP_RELEASE),'2026-12-20.4');
    await page.evaluate(()=>{
      ST=emptyPortfolioState();
      const lot={sym:'NVOD',type:'cedeaar',broker:'Demo',name:'Novo',positionId:'pos_test',
        purchaseCurrency:'USD_MEP',schemaVersion:'cedear-lots-v1',qty:10,quantityDecimal:'10',
        ratioDecimal:'9',unitPriceDecimal:'3',grossAmountDecimal:'30',totalCostDecimal:'30'};
      ST.otros=[{...lot,id:'a',date:'2026-01-01'},{...lot,id:'b',date:'2026-01-02'}];
      ST.cedearValuations=[{id:'v1',sym:'NVOD',date:'2026-01-03',cedearPriceArsDecimal:'80',mepDecimal:'10'}];
      applyCedearSale('pos_test',{qty:4,price:8,comm:1,feeStatus:'recorded',date:'2026-01-04',currency:'USD_MEP'});
      window.original=JSON.stringify([ST.otros,ST.hist,ST.cedearSales,ST.cedearValuations]);
      window.sale=ST.hist[0].operationId;
      window.queries=[];
      fetchOneStockPrice=async q=>{queries.push(q.sym);return false;};
      renderAll();showTab('otros');showOtrosTab('cedeares');
    });
    assert.equal(await page.evaluate(()=>readInstruments('ced')),null);
    await page.fill('#cedSym','NOVO');
    await page.locator('#acCED .ac-item').filter({hasText:'NVO ·'}).first().click();
    assert.equal(await page.inputValue('#cedRatio'),'7');
    await page.fill('#cedSym','ZZ44');
    await page.locator('#acCED .ac-item').filter({hasText:'Buscar en línea'}).click();
    await page.waitForFunction(()=>readInstruments('ced')?.rows?.some(r=>r.sym==='ZZ44.BA'));
    await page.fill('#cedSym','ZZ4');
    assert.match(await page.textContent('#acCED'),/ZZ44/);
    await page.fill('#cedSym','');
    await page.locator('#cedTb .btn-edit').click();
    assert.equal(await page.inputValue('#fixSymbol'),'NVO');
    await page.fill('#fixReason','Corregir cotización');
    await page.click('#liquidityOverlay .btn-save');
    await page.waitForFunction(()=>queries.includes('NVO.BA'));
    assert.equal(await page.evaluate(()=>JSON.stringify([ST.otros,ST.hist.slice(1),ST.cedearSales,ST.cedearValuations])===original),true);
    assert.deepEqual(await page.evaluate(()=>{
      const g=consolidateCedears()[0];return [g.positionId,g.sym,g.quantity,g.costs.USD_MEP,ST.hist[0].previousSymbol];
    }),['pos_test','NVO','16','48','NVOD']);
    await page.evaluate(()=>{
      showTab('liquidity');openLiquidityAccount();
    });
    await page.selectOption('#liqEntity','Demo');
    await page.selectOption('#liqCurrency','USD_MEP');
    await page.fill('#liqDate','2026-01-08');
    await page.fill('#liqBalance','1000.27');
    await page.check('#liqVerified');
    await page.click('#liquidityOverlay .btn-save');
    await page.setViewportSize({width:360,height:800});
    await page.click('#tab-liquidity button[onclick="openCashReview()"]');
    await page.selectOption('#reviewMode','included');
    await page.selectOption('#reviewTrade',await page.evaluate(()=>sale));
    await page.check('#reviewConfirm');
    await page.click('#liquidityOverlay .btn-save');
    assert.equal(await page.locator('#liquidityOverlay').count(),0);
    const results=await page.evaluate(()=>{
      const check=(test,msg)=>{if(!test)throw Error(msg);};
      const rejects=action=>{let failed=false;try{commitLiquidityMutation(action);}catch{failed=true;}check(failed,'Expected rejection');};
      const id=ST.liquidity[0].liquidityId;
      check(findLiquidity(id).balanceDecimal==='1000.27'&&ST.hist[0].type==='VINCULO_INCLUIDO','cut');
      rejects(()=>linkCashTrade(id,sale,'included','',true));
      rejects(()=>linkCashTrade(id,sale,'apply','31',true));
      check(!findCedearSaleForCorrection(sale),'duplicated settlement');
      const create=(custodian,currency,availability='immediate')=>createLiquidityAccount({
        custodian,currency,availability,date:'2026-01-01',balanceDecimal:'0'}).liquidityId;
      const bank=create('Other','USD_MEP'),usd=create('Demo','USD'),cable=create('Demo','USD_CABLE');
      const transit=create('In transit','USD_MEP','transit'),settling=create('Other','USD','settling');
      const sell=()=>applyCedearSale('pos_test',{qty:8,price:8,comm:1,feeStatus:'recorded',date:'2026-01-10',currency:'USD_MEP'});
      commitLiquidityMutation(sell);
      const sid=ST.hist[0].operationId;
      for(const other of [bank,usd,cable,transit,settling])rejects(()=>linkCashTrade(other,sid,'apply','63',true));
      rejects(()=>linkCashTrade(id,sid,'included','',true));
      rejects(()=>linkCashTrade(id,sid,'apply','64',true));
      commitLiquidityMutation(()=>linkCashTrade(id,sid,'apply','63',true));
      rejects(()=>linkCashTrade(id,sid,'apply','63',true));
      check(findLiquidity(id).balanceDecimal==='1063.27','settle once');
      check(ST.cedearSales.filter(s=>s.saleGroupId===sid).map(s=>s.quantityDecimal).join()==='6,2','FIFO');
      const transfer=(from,to,date,fee='0')=>applyLiquidityMovement({type:'TRANSFERENCIA',liquidityId:from,toLiquidityId:to,date,amountDecimal:'20',feeDecimal:fee});
      rejects(()=>transfer(id,bank,'2026-01-03'));
      rejects(()=>transfer(id,bank,'2026-01-08'));
      const before=financialSummary().totalUSD;
      commitLiquidityMutation(()=>transfer(id,transit,'2026-01-11'));
      check(Math.abs(financialSummary().totalUSD-before)<1e-8&&liquiditySummary().transit.value===20,'transit counted once');
      commitLiquidityMutation(()=>transfer(transit,bank,'2026-01-12'));
      commitLiquidityMutation(()=>transfer(id,bank,'2026-01-13','1'));
      check(Math.abs(financialSummary().totalUSD-before+1)<1e-8,'fee counted once');
      rejects(()=>reconcileBalance(id,'2026-01-12','500','obsolete'));
      commitLiquidityMutation(()=>reconcileBalance(id,'2026-01-14','900.15','test'));
      const invalid=structuredClone(ST);
      invalid.hist[0].balanceAfterDecimal='0';
      check(!validatePortfolioStateShape(invalid),'malformed cut');
      check(validatePortfolioStateShape(JSON.parse(localStorage.getItem(SKEY))),'saved state');
      return [ST.hist.length,findLiquidity(id).balanceDecimal,ST.hist.filter(h=>h.type==='VENTA').length];
    });
    await page.reload();
    assert.deepEqual(await page.evaluate(()=>[ST.hist.length,ST.liquidity[0].balanceDecimal,ST.hist.filter(h=>h.type==='VENTA').length]),results);
    assert.equal(await page.evaluate(()=>consolidateCedears()[0].sym),'NVO');
    assert.deepEqual(errors,[]);
    console.log('OK: catálogo, corte, moneda, custodio, doble acreditación, FIFO, tránsito, comisión, recarga y móvil.');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
