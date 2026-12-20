const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium,browserExecutable}=require('./browser-runtime.cjs');
const html=fs.readFileSync('index.html','utf8');

(async()=>{
  const browser=await chromium.launch({executablePath:browserExecutable()});
  try{
    const page=await browser.newPage({viewport:{width:360,height:780}});
    page.setDefaultTimeout(4500);
    await page.route('**/*',r=>r.request().url()==='http://localhost/'?
      r.fulfill({contentType:'text/html',body:html}):r.abort());
    page.on('dialog',d=>d.accept());
    await page.goto('http://localhost/');
    await page.evaluate(()=>{
      ST=emptyPortfolioState();
      ST.stocks=[{sym:'XYZ',name:'Prueba Única',qty:1,buy:12,positionId:'pos_xyz',id:'xyz',broker:'Banco ficticio',date:'2026-01-01'}];
      save(true,{scheduleSync:false});renderAll();showTab('stocks');
    });
    const search=page.locator('#tab-stocks input[type=search]');
    for(const word of ['xyz','unica','ficticio','missing','']){
      await search.fill(word);
      assert.equal(await page.locator('#sTb tr:visible').count(),word==='missing'?0:1,word);
    }
    const pass='synthetic-key-42';
    const fill=async()=>{
      await page.fill('#recoveryPass',pass);
      await page.fill('#recoveryCheck',pass);
    };
    await page.evaluate(()=>{showTab('cfg');openRecovery('save');});
    await fill();
    const download=page.waitForEvent('download');
    await page.click('#recoveryGo');
    const bytes=fs.readFileSync(await (await download).path());
    assert(!bytes.includes('Banco ficticio'));
    await page.waitForFunction(()=>!recoverySession);
    const snapshot=()=>page.evaluate(()=>JSON.stringify(ST));
    await page.evaluate(()=>{ST.stocks[0].qty=3;save(true,{scheduleSync:false});openRecovery('read');});
    const before=await snapshot();
    const input=async(buffer,password)=>{
      await page.setInputFiles('#recoveryFile',{name:'test.mrp',mimeType:'application/octet-stream',buffer});
      await page.fill('#recoveryPass',password);
      await page.click('#recoveryGo');
      await page.waitForFunction(()=>!recoverySession.busy);
    };
    const damaged=Buffer.from(bytes);damaged[damaged.length-1]^=1;
    assert(await page.evaluate(()=>verifiedFile===null));
    for(const [data,key] of [[damaged,pass],[bytes,'wrong']]){
      await input(data,key);
      assert.match(await page.innerText('#recoveryInfo'),/inválido/);
      assert(await page.evaluate(()=>verifiedFile===null));
      assert.equal(await snapshot(),before);
    }
    await input(bytes,pass);
    assert.match(await page.innerText('#recoveryInfo'),/verificada/);
    assert(await page.evaluate(()=>{
      $('dashQuality').open=true;
      renderHealth(portfolioSummary());
      const verified=$('health-backup').textContent.includes('Último archivo verificado');
      verifiedFile.generation--;
      renderHealth(portfolioSummary());
      return verified&&$('health-backup').textContent.includes('Sin archivo verificado');
    }));
    assert(await page.evaluate(()=>recoveryBox.scrollWidth<=recoveryBox.clientWidth+1));
    await fill();
    await page.evaluate(()=>{
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){
        if(k===rollbackKey())throw Error('quota');
        return set.call(this,k,v);
      };
      window.resetStore=()=>Storage.prototype.setItem=set;
    });
    await page.click('#recoveryGo');
    await page.waitForFunction(()=>!recoverySession.busy);
    assert.equal(await snapshot(),before);
    await page.evaluate(()=>resetStore());
    await page.click('#recoveryGo');
    await page.waitForFunction(()=>!recoverySession);
    assert.equal(await page.evaluate(()=>ST.stocks[0].qty),1);
    await page.evaluate(()=>openRecovery('read'));
    await page.selectOption('#recoverySource','rollback');
    await page.fill('#recoveryPass',pass);
    await page.click('#recoveryGo');
    await page.waitForFunction(()=>recoverySession.preview);
    assert.equal(await page.evaluate(()=>recoverySession.preview.stocks[0].qty),3);
    assert.equal(await page.evaluate(()=>ST.stocks[0].qty),1);
    await page.selectOption('#recoverySource','file');
    const restored=await snapshot();
    await page.setInputFiles('#recoveryFile',{name:'old.json',mimeType:'application/json',buffer:Buffer.from(before)});
    await page.click('#recoveryGo');
    await page.waitForFunction(()=>recoverySession.preview);
    assert.match(await page.innerText('#recoveryInfo'),/JSON sin cifrar/);
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!recoverySession);
    assert.equal(await snapshot(),restored);
    await page.evaluate(()=>{
      updateSyncButton('error');
      showConflictModal({...ST,hist:[{type:'COMPRA',sym:'XYZ'}]},{...ST,hist:[{type:'COMPRA',sym:'ABC'}]},new Date().toISOString());
    });
    assert.match(await page.innerText('#syncDiagnosis'),/SYNC-01/);
    const comparison=await page.textContent('#conflictDiff');
    assert.match(comparison,/XYZ/);
    assert.match(comparison,/ABC/);
    assert.equal(await snapshot(),restored);
    console.log('OK: búsqueda móvil, cifrado, contraseña, manipulación, cuota, recuperación y copia previa.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
