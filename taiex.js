const periods = [5, 10, 20, 60, 120];
const colors = ["#f1bb58", "#62c8fa", "#be9bff", "#91b8cc", "#f499c2"];
const fmt = [0,1,2].map(n => new Intl.NumberFormat("en-US",{minimumFractionDigits:n,maximumFractionDigits:n}));
const num = (x,n=2) => fmt[n].format(x);
const signed = (x,n=2) => (x>0?"+":"")+num(x,n);
const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
const chips = {futures:"外資期貨淨部位",delta:"期貨日增減",put:"外資 BP − SP",long:"散戶等值多單",rank:"多單占比位階",bias:"Desk View"};

export function deviation(close, average) {
  return Number.isFinite(average) && average > 0 ? (close / average - 1) * 100 : null;
}

export function extendSeries(archive, recent, warm) {
  if(archive?.version!==1 || !recent.length || archive.before!==recent[0].date ||
      !Array.isArray(archive.rows) || !archive.rows.length) throw Error("Archive boundary mismatch");
  const prior=[], rows=[], closes=[];
  let last="";
  for(const [date,open,high,low,close,tr,turnover] of archive.rows) {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date) || date<=last || date>=archive.before ||
       ![open,high,low,close,tr,turnover].every(v=>Number.isFinite(v)&&v>0) ||
       low>Math.min(open,close) || high<Math.max(open,close)) throw Error("Invalid historical candle");
    last=date;
    const previous=closes.at(-1);
    closes.push(close);
    if(date<"2016-01-01") {
      prior.push({date,close,tr});
      continue;
    }
    if(closes.length<120) throw Error("Incomplete warm-up");
    const row={date,open,high,low,close,tr,turnover,previous,archive:true,priceOnly:true};
    for(const n of periods) row["ma"+n]=closes.slice(-n).reduce((a,b)=>a+b,0)/n;
    rows.push(row);
  }
  if(closes.at(-1)!==recent[0].previous || warm.some((d,i)=>{
    const r=rows.at(i-warm.length);
    return r?.date!==d.date || r.close!==d.close || (d.tr!=null && r.tr!==d.tr);
  })) throw Error("Historical overlap mismatch");
  return {history:prior,rows:rows.concat(recent)};
}

function bucket(date, unit) {
  if(unit==="月") return date.slice(0,7);
  if(unit==="日") return date;
  const d=new Date(date+"T00:00:00Z");
  d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
  return d.toISOString().slice(0,10);
}

export function replayRows(rows, cutoff) {
  return cutoff ? rows.filter(d=>d.date<=cutoff) : rows;
}

export function candles(rows, history, unit, adjusted) {
  if(!rows.length || (unit==="日" && !adjusted)) return rows;
  const last=rows.at(-1);
  const anchor=adjusted?last.close/last.tr:1;
  const closeOf=d=>adjusted?d.tr*anchor:d.close;
  const prior=new Map();
  for(const d of history) prior.set(bucket(d.date,unit),closeOf(d));
  const bars=[];
  for(const d of rows) {
    const key=bucket(d.date,unit), prev=bars.at(-1);
    const factor=adjusted?closeOf(d)/d.close:1;
    const bar={...d,key,start:d.date,open:d.open*factor,high:d.high*factor,
      low:d.low*factor,close:closeOf(d)};
    if(prev?.key===key) {
      bar.start=prev.start;
      bar.open=prev.open;
      bar.high=Math.max(prev.high,bar.high);
      bar.low=Math.min(prev.low,bar.low);
      bar.turnover=prev.turnover==null || d.turnover==null?null:prev.turnover+d.turnover;
      bars.pop();
    }
    bars.push(bar);
  }
  // Warm up with period closes only. The first visible period may start mid-week/month.
  bars[0].partial=prior.delete(bars[0].key);
  const closes=[...prior.values()];
  for(const bar of bars) {
    bar.previous=closes.at(-1) ?? bar.previous;
    closes.push(bar.close);
    for(const n of periods) {
      bar["ma"+n]=closes.length<n?null:closes.slice(-n).reduce((a,b)=>a+b,0)/n;
    }
  }
  return bars;
}

export function createChart(root,{fetchJson,selectReport,outlook,onPriceDate,previewDate,lockDate}) {
  root.innerHTML = `
    <div class="tx-head">
      <h2><span>TAIEX</span>加權指數 <small>日 K</small></h2>
      <div class="tx-quote"><strong data-tx="close"></strong><span data-tx="change"></span></div>
      <button class="tx-settings" type="button" aria-expanded="true" aria-controls="txOptions">設定</button>
      <button class="tx-expand" type="button" aria-haspopup="dialog">放大圖表</button>
      <button class="tx-fold" aria-expanded="true" aria-controls="txBody">收合</button>
    </div>
    <div id="txBody">
      <div class="tx-scope" role="status"></div>
      <div id="txOptions">
      <div class="tx-modes">
        <div class="tx-range" role="group" aria-label="K 線週期">
          <button data-unit="日">日 K</button><button data-unit="週">週 K</button><button data-unit="月">月 K</button>
        </div>
        <div class="tx-range" role="group" aria-label="指數基準">
          <button data-basis="raw">原始指數</button><button data-basis="adjusted" title="依證交所報酬指數與價格指數的每日比值換算，以顯示資料末日收盤為基準">還原權息（推算）</button>
        </div>
        <button class="tx-replay" type="button">查看後續</button>
        <label class="tx-jump">跳至 <input type="month" aria-label="跳至指定月份"></label>
      </div>
      <div class="tx-note" role="status"></div>
      <div class="tx-tools">
        <div class="tx-range" role="group" aria-label="顯示期間">
          ${Array.from({length:6},()=>'<button data-days hidden></button>').join("")}
        </div>
        <div class="tx-ma" role="group" aria-label="切換均線">
          ${periods.map((n,i)=>`<button data-period="${n}" style="--ma:${colors[i]}">MA${n} <b data-tx="ma${n}"></b><small data-tx="gap${n}"></small></button>`).join("")}
        </div>
      </div>
      <div class="tx-gap-key">乖離率 ＝（收盤價 ÷ 均線 − 1）× 100%　正值在均線上方，負值在下方。</div>
      </div>
      <div class="tx-data">
        <span data-tx="date"></span>
        <span>開 <b data-tx="open"></b></span><span>高 <b data-tx="high"></b></span>
        <span>低 <b data-tx="low"></b></span><span>收 <b data-tx="last"></b></span>
      <span>成交 <b data-tx="amount"></b><span class="tx-amount-unit"> 億</span></span>
      </div>
      <div class="tx-plot" tabindex="0" role="slider" aria-label="K 線日期，左右鍵移動，Enter 切換報表，Esc 取消預覽" aria-valuemin="1"></div>
      <div class="tx-asof" data-tx="asof"></div>
      <dl class="tx-chips">${Object.entries(chips).map(([k,v])=>`<div><dt>${v}</dt><dd data-tx="${k}"></dd></div>`).join("")}</dl>
      <div class="tx-foot">
        <span data-tx="status" role="status"></span>
        <span class="tx-help">移動預覽 · 拖曳平移 · 點選切換報表</span>
        <button class="tx-apply">檢視此日</button><button class="tx-latest">回到最新</button>
      </div>
    </div>
    <p class="tx-error" hidden>日線資料暫未齊備，其他報表可正常使用。<button>重試</button></p>`;
  const $ = sel => root.querySelector(sel);
  const fields = Object.fromEntries([...root.querySelectorAll("[data-tx]")].map(el=>[el.dataset.tx,el]));
  const plot = $(".tx-plot"), body = $("#txBody"), fold = $(".tx-fold");
  const apply = $(".tx-apply"), latestButton = $(".tx-latest");
  const jump=$(".tx-jump input"), expand=$(".tx-expand");
  const settings=$(".tx-settings"), options=$("#txOptions");
  function showOptions(open) {
    options.hidden=!open;
    settings.setAttribute("aria-expanded",String(open));
    settings.textContent=open?"收起設定":"圖表設定";
  }
  settings.onclick=()=>showOptions(options.hidden);
  const dialog=document.createElement("dialog");
  dialog.className="tx-dialog";
  dialog.setAttribute("aria-label","加權指數放大圖表");
  root.after(dialog);
  const restore=()=>{
    showOptions(true);
    dialog.before(root);
    expand.textContent="放大圖表";
    document.documentElement.classList.remove("tx-expanded");
    expand.focus({preventScroll:true});
    draw();
  };
  dialog.onclose=restore;
  expand.onclick=()=>{
    if(dialog.open) {dialog.close();return;}
    if(body.hidden) fold.click();
    dialog.append(root);
    expand.textContent="還原大小";
    document.documentElement.classList.add("tx-expanded");
    dialog.showModal();
    showOptions(!window.matchMedia("(max-width:740px), (max-height:600px)").matches);
    expand.focus({preventScroll:true});
    draw();
  };
  const averages = new Set([5,20,120]);
  fields.long.parentElement.title="小台散戶多單 + 微台散戶多單 ÷ 5，以小台口數表示";
  fields.rank.parentElement.title="散戶多單持倉占比的近45日相對位階（同值取中間排名）";
  fields.put.parentElement.title="外資買進賣權未平倉口數減去賣出賣權未平倉口數，並非 SP 訊號";
  let index, rows=[], view=[], selected, locked, preview, pending, generation=0, days=60;
  let scale, overlay, frame, pointer, gesture, reportDate, left=0;
  let replay=false;
  let unit="日", adjusted=false, history=[], series=[];
  const spans={"日":[20,60,120,0],"週":[8,16,26,52,0],"月":[3,6,12,36,60,0]};
  const axis=date=>unit==="月" || count()>(unit==="日"?250:52)?date.slice(2,7).replace("-","/"):date.slice(5).replace("-","/");
  const selectedBar=()=>series.find(d=>d.date>=selected)?.date ?? selected;
  const count=()=>Math.min(days || series.length,series.length);
  const maxLeft=()=>series.length-count();
  const firstVisible=()=>Math.round(left);
  const lastVisible=()=>firstVisible()+count()-1;
  const isVisible=i=>i>=firstVisible() && i<=lastVisible();
  const active=()=>{
    const date=preview ?? (pending?.latest?series.at(-1)?.date:selectedBar());
    const i=series.findIndex(d=>d.date===date);
    return isVisible(i)?date:series[lastVisible()]?.date;
  };

  function update() {
    const i = view.findIndex(d=>d.date===active());
    if (i<0) return;
    const row=view[i], change=Math.round((row.close-row.previous)*100)/100, bias=row.priceOnly?{}:outlook(row.date);
    const values = {
      date:(preview && preview!==selected?"預覽 ":"")+row.date.replaceAll("-","/"),
      close:num(row.close),change:signed(change)+"  ("+signed(change/row.previous*100)+"%)",
      open:num(row.open), high:num(row.high), low:num(row.low), last:num(row.close), amount:num(row.turnover,0),
      futures:signed(row.futures,0), delta:signed(row.delta,0), put:signed(row.put,0), long:num(row.long,1),
      rank:row.rank==null?"樣本不足":num(row.rank,1)+"%", bias:bias.label,
      status:pending?"載入 "+pending.date+"…":(locked?"已選取 ":"報表 ")+reportDate,
    };
    root.classList.toggle("tx-price-only", !!row.priceOnly);
    root.classList.toggle("tx-no-amount", row.turnover == null);
    if(row.priceOnly) {
      for(const key of Object.keys(chips)) values[key]=row.archive?"—":"待更新";
      values.date="行情 "+row.date.replaceAll("-","/");
      if(row.turnover==null) values.amount="待更新";
    }
    if(row.archive) {
      values.status="歷史行情｜無對應籌碼，報表仍為 "+reportDate;
    } else if(!pending && rows.at(-1).priceOnly && row.priceOnly) {
      values.status="日線 "+row.date+" · 籌碼待更新 ｜ 報表 "+reportDate;
    }
    values.asof="";
    if(row.turnover==null) values.amount="待更新";
    if(unit!=="日") {
      values.date=row.start.replaceAll("-","/")+" 至 "+row.date.slice(5).replace("-","/");
      values.asof=(row.partial?"起始資料不完整 · ":"")+(row===series.at(-1)?(replay?"回放截至 ":"最新一期截至 ")+row.date+" · ":"")+
        "成交額為區間合計"+(row.archive?"":" ｜ 籌碼取 "+row.date+(row.priceOnly?"（待更新）":" 單日快照"));
    }
    for (const n of periods) {
      const ma=row["ma"+n], gap=deviation(row.close,ma);
      values["ma"+n]=ma==null?"資料不足":num(ma);
      values["gap"+n]=gap==null?"":signed(gap)+"%";
    }
    for (const [k,v] of Object.entries(values)) {
      if(fields[k].textContent!==String(v ?? "")) fields[k].textContent=v ?? "";
    }
    fields.change.style.color=change>0?"var(--bull)":change<0?"var(--bear)":"";
    fields.bias.style.color=bias.bias==="bullish"?"var(--bull)":bias.bias==="bearish"?"var(--bear)":"";
    fields.bias.title=bias.qualifier || "";
    fields.date.classList.toggle("preview",row.date!==selected);
    if(document.activeElement!==jump && jump.value!==selected.slice(0,7)) jump.value=selected.slice(0,7);
    apply.disabled=!!row.priceOnly;
    apply.textContent=row.archive?"僅歷史行情":row.priceOnly?"籌碼待更新":locked===row.date?"取消選取":"檢視此日";
    latestButton.disabled=lastVisible()===series.length-1 && selected===rows.at(-1).date &&
      reportDate===index.latestDate && !locked && !pending && row.date===selectedBar();
    plot.setAttribute("aria-valuenow",Math.floor(left)+i+1);
    plot.setAttribute("aria-valuetext",row.date+" 收盤 "+values.close+" "+values.change);
    if (!scale || body.hidden) return;
    const {x,y,right,step}=scale, cx=x(i), cy=y(row.close);
    const selectedIndex=view.findIndex(d=>d.date===selectedBar());
    overlay.selection.style.display=selectedIndex<0?"none":"";
    overlay.selection.setAttribute("x",x(selectedIndex)-step/2);
    for(const [label,ax,ay] of overlay.labels) {
      const covered=ax>right ? Math.abs(ay-4-cy)<17 : Math.abs(ax-clamp(cx,26,right-26))<47;
      label.style.visibility=covered?"hidden":"";
    }
    overlay.cross.setAttribute("d",`M${cx} 0V${scale.bottom} M0 ${cy}H${right}`);
    overlay.dot.setAttribute("cx",cx);
    overlay.dot.setAttribute("cy",cy);
    overlay.tag.setAttribute("transform",`translate(${right+2} ${cy})`);
    overlay.price.textContent=values.close;
    overlay.dateTag.setAttribute("transform",`translate(${clamp(cx,26,right-26)} ${scale.bottom+14})`);
    overlay.date.textContent=axis(row.date);
  }

  function draw() {
    const width=plot.clientWidth, height=plot.clientHeight;
    if(!rows.length || width<=72 || !height || !view.length) return;
    const right=width-72, bottom=height-27, priceHeight=bottom-44;
    const step=right/count(), offset=left-Math.floor(left), x=i=>(i+.5-offset)*step;
    const prices=view.flatMap(d=>[d.low,d.high,...[...averages].map(n=>d["ma"+n])]).filter(Number.isFinite);
    const lo=Math.min(...prices), hi=Math.max(...prices), range=Math.max(1,hi-lo);
    const y=p=>14+(hi-p)*(priceHeight-28)/range;
    scale={x,y,right,bottom,step};
    const maxVolume=Math.max(1,...view.map(d=>d.turnover));
    const parts=[];
    const text=(a,b,value,anchor="middle")=>`<text x="${a}" y="${b}" text-anchor="${anchor}">${value}</text>`;
    const magnitude=10**Math.floor(Math.log10(range/5));
    const tick=[1,2,2.5,5,10].find(n=>n*magnitude>=range/6)*magnitude;
    for(let v=Math.ceil(lo/tick)*tick;v<=hi;v+=tick){
      parts.push(`<path d="M0 ${y(v)}H${right}" class="tx-grid"/>`,text(width-4,y(v)+4,num(v,0),"end"));
    }
    const spacing=Math.ceil(66/step);
    const bar=clamp(step*.62,1,18);
    const marks=[`<rect class="tx-selection" width="${step}" height="${bottom}" fill="#84cfe3" opacity=".09"/>`];
    view.forEach((d,i)=>{
      const cx=x(i), color=d.close>d.open?"var(--bull)":d.close<d.open?"var(--bear)":"var(--neutral)";
      const vol=32*d.turnover/maxVolume;
      if ((Math.floor(left)+i)%spacing===0 && cx>=0 && cx<right-18) {
        parts.push(`<path class="tx-grid" stroke-dasharray="2 5" d="M${cx} 0V${bottom}"/>`,
          text(Math.max(cx,20),bottom+18,axis(d.date)));
      }
      marks.push(`<g fill="${color}"><path stroke="${color}" d="M${cx} ${y(d.high)}V${y(d.low)}"/>
        <rect x="${cx-bar/2}" y="${Math.min(y(d.open),y(d.close))}" width="${bar}" height="${Math.max(1.3,Math.abs(y(d.open)-y(d.close)))}"/>
        <rect x="${cx-bar/2}" y="${bottom-vol}" width="${bar}" height="${vol}" opacity=".45"/></g>`);
    });
    periods.forEach((n,i)=>{
      if(averages.has(n) && view.some(d=>Number.isFinite(d["ma"+n]))) marks.push(`<polyline fill="none" stroke="${colors[i]}" stroke-width="1.45" stroke-linejoin="round"
        points="${view.flatMap((d,j)=>d["ma"+n]==null?[]:[x(j)+","+y(d["ma"+n])]).join(" ")}"/>`);
    });
    parts.push(`<svg width="${right}" height="${bottom}" overflow="hidden">${marks.join("")}</svg>`);
    parts.push(`<path d="M0 ${priceHeight}H${right} M0 ${bottom}H${right}" class="tx-grid"/>`,text(width-4,bottom-10,"成交額","end"));
    parts.push(`<path class="tx-cross" stroke-dasharray="4 4" fill="none" stroke="#bfddea" opacity=".66"/>
      <circle class="tx-dot" r="3.2" fill="#e0f6ff" stroke="#07131e"/>
      <g class="tx-tag"><rect width="70" height="20" y="-10" rx="3"/>${text(35,4,"")}</g>
      <g class="tx-date-tag"><rect x="-26" width="52" height="20" y="-10" rx="3"/>${text(0,4,"")}</g>`);
    plot.innerHTML=`<svg width="${width}" height="${height}" aria-hidden="true">${parts.join("")}</svg>`;
    overlay={
      selection:$(".tx-selection"),cross:$(".tx-cross"),dot:$(".tx-dot"),tag:$(".tx-tag"),
      price:$(".tx-tag text"),dateTag:$(".tx-date-tag"),date:$(".tx-date-tag text"),
      labels:[...plot.querySelectorAll(":scope > svg > text")].map(el=>[el,Number(el.getAttribute("x")),Number(el.getAttribute("y"))]),
    };
    plot.setAttribute("aria-valuemax",series.length);
    update();
  }

  function setView(start) {
    left=clamp(start,0,maxLeft());
    view=series.slice(Math.floor(left),Math.ceil(left+count()));
  }

  function range(reset=false) {
    const source=replayRows(rows,replay?reportDate:null);
    const toggle=$(".tx-replay");
    toggle.hidden=rows.at(-1).date<=reportDate;
    toggle.textContent=replay?"查看後續走勢":"回放至報表日";
    $(".tx-scope").textContent=replay?"歷史回放 · "+unit+" K 與均線僅計至 "+reportDate:
      toggle.hidden?"":"完整走勢 · 含報表日 "+reportDate+" 之後的行情";
    const ready=history.length>0 && [...history,...source].every(d=>Number.isFinite(d.tr)&&d.tr>0);
    if(!ready) adjusted=false;
    series=candles(source,history,unit,adjusted);
    const at=series.findIndex(d=>d.date>=selected);
    if(at<0) return;
    $("h2 small").textContent=unit+" K"+(adjusted?" · 還原權息（推算）":"");
    jump.min=source[0].date.slice(0,7);
    jump.max=source.at(-1).date.slice(0,7);
    $(".tx-note").textContent=(source[0].archive?"":"長期行情暫不可用，僅顯示報表期間。")+(!ready?"報酬指數尚未齊備，目前顯示原始指數。":
      adjusted?"以 "+source.at(-1).date+" 收盤為基準，按每日報酬指數比值推算。籌碼仍為原始資料。":"");
    root.querySelectorAll("[data-unit]").forEach(el=>el.setAttribute("aria-pressed",el.dataset.unit===unit));
    root.querySelectorAll("[data-basis]").forEach(el=>{
      el.disabled=!ready && el.dataset.basis==="adjusted";
      el.setAttribute("aria-pressed",(el.dataset.basis==="adjusted")===adjusted);
    });
    setView(reset?at+1-count():left);
    root.querySelectorAll("[data-days]").forEach((el,i)=>{
      const size=spans[unit][i];
      if(size==null) { el.hidden=true; return; }
      el.dataset.days=size;
      el.textContent=size?size+" "+unit:"全部";
      el.hidden=size>=series.length && days!==size;
      el.setAttribute("aria-pressed",size===days);
    });
    root.querySelectorAll("[data-period]").forEach(el=>{
      const n=Number(el.dataset.period);
      el.title="最近 "+n+" "+unit+"的收盤均價";
      el.setAttribute("aria-pressed",averages.has(n));
    });
    draw();
    if(body.hidden) update();
  }

  function show(date) {
    previewDate?.(date);
    preview=date ?? linkedBar;
    update();
  }
  function hit(clientX) {
    const x=clientX-plot.getBoundingClientRect().left;
    const i=clamp(Math.floor(left+x/scale.step),firstVisible(),lastVisible());
    return series[i].date;
  }
  function schedulePointer() {
    if(frame!=null) return;
    frame=requestAnimationFrame(()=>{
      frame=null;
      if(!pointer || !scale || !view.length) return;
      if(gesture?.dragging) {
        const next=clamp(gesture.left-(pointer.x-gesture.x)/scale.step,0,maxLeft());
        if(next!==left) {
          setView(next);
          preview=hit(pointer.x);
          previewDate?.(preview);
          draw();
          return;
        }
      }
      const date=hit(pointer.x);
      if(date!==preview) show(date);
    });
  }
  function endGesture() {
    const id=gesture?.id;
    gesture=null;
    if(id!=null && plot.hasPointerCapture(id)) plot.releasePointerCapture(id);
    plot.classList.remove("is-dragging");
  }
  function clearPointer() {
    if(frame!=null) cancelAnimationFrame(frame);
    frame=pointer=null;
  }
  plot.addEventListener("pointerdown",e=>{
    if(!e.isPrimary || e.button!==0 || !scale || !view.length) return;
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,left,dragging:false,moved:false};
  });
  plot.addEventListener("pointermove",e=>{
    if(!e.isPrimary || !scale || !view.length) return;
    if(gesture?.id===e.pointerId) {
      const dx=Math.abs(e.clientX-gesture.x), dy=Math.abs(e.clientY-gesture.y);
      if(Math.max(dx,dy)>=5) gesture.moved=true;
      if(!gesture.dragging && dx>=5 && dx>=dy && maxLeft()>0) {
        gesture.dragging=true;
        plot.setPointerCapture(e.pointerId);
        plot.classList.add("is-dragging");
      }
    }
    if(e.pointerType==="touch" && !gesture?.dragging) return;
    pointer={x:e.clientX};
    schedulePointer();
  });
  plot.addEventListener("pointerleave",e=>{
    if(gesture?.dragging || !e.isPrimary) return;
    endGesture();
    clearPointer();
    if(e.pointerType!=="touch") show(null);
  });
  plot.addEventListener("pointerup",e=>{
    if(gesture?.id!==e.pointerId || !scale) return;
    const {dragging}=gesture;
    const moved=gesture.moved || Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>=5;
    if(dragging) setView(gesture.left-(e.clientX-gesture.x)/scale.step);
    endGesture();
    clearPointer();
    if(dragging) {
      const bounds=plot.getBoundingClientRect();
      preview=e.clientX>=bounds.left && e.clientX<bounds.right &&
        e.clientY>=bounds.top && e.clientY<bounds.bottom?hit(e.clientX):null;
      draw();
    } else if(!moved) {
      const date=hit(e.clientX);
      if(e.pointerType==="touch" && preview!==date) show(date);
      else {
        plot.focus({preventScroll:true});
        show(date);
        if(!lockDate?.(date)) choose(date);
      }
    }
  });
  function cancelGesture(e) {
    if(gesture?.id!==e.pointerId) return;
    endGesture();
    clearPointer();
    show(null);
  }
  plot.addEventListener("pointercancel",cancelGesture);
  plot.addEventListener("lostpointercapture",cancelGesture);

  async function choose(date,latest=false) {
    if(!date || (pending && !latest)) return;
    if(latest) {
      endGesture();
      clearPointer();
      preview=null;
      setView(maxLeft());
    }
    if(rows.find(d=>d.date===date)?.archive) {
      selected=date;
      locked=null;
      update();
      return true;
    }
    const targetReport=date>index.latestDate?index.latestDate:date;
    if(targetReport===reportDate && !pending) {
      selected=date;
      locked=latest || date>index.latestDate || locked===date?null:date;
      if(latest && replay) { replay=false; range(true); }
      else if(latest && !body.hidden) draw();
      else update();
      return true;
    }
    const request={date:targetReport,selected:date,latest};
    pending=request;
    if(latest && !body.hidden) draw();
    else update();
    const ok=await selectReport(targetReport);
    if(pending===request) {
      pending=null;
      update();
    }
    return ok;
  }
  plot.addEventListener("keydown",e=>{
    if(!view.length) return;
    const i=series.findIndex(d=>d.date===active());
    const moves={Home:firstVisible(),End:lastVisible(),ArrowLeft:i-1,ArrowRight:i+1};
    if(Object.hasOwn(moves,e.key)) {
      clearPointer();
      const next=clamp(moves[e.key],0,series.length-1);
      preview=series[next].date;
      previewDate?.(preview);
      if(!isVisible(next)) {
        setView(next<firstVisible()?next:next+1-count());
        draw();
      } else update();
    }
    else if(e.key==="Escape") {
      if(dialog.open) dialog.close();
      else {clearPointer(); locked=null; show(null);}
    }
    else if(e.key==="Enter" || e.key===" ") { if(!lockDate?.(active())) choose(active()); }
    else return;
    e.preventDefault();
  });
  $(".tx-replay").onclick=()=>{
    if(pending) return;
    endGesture();
    clearPointer();
    preview=locked=null;
    selected=reportDate;
    replay=!replay;
    range(true);
    if(!replay) { setView(left+Math.floor(count()/3)); draw(); }
  };
  jump.onchange=()=>{
    if(!jump.value || !jump.validity.valid || pending) return;
    const row=rows.findLast(d=>d.date.startsWith(jump.value) && (!replay || d.date<=reportDate));
    if(!row) return;
    endGesture();
    clearPointer();
    preview=null;
    selected=row.date;
    locked=null;
    if(!days) days=unit==="日"?60:unit==="週"?52:36;
    range(true);
  };
  apply.onclick=()=>choose(active());
  latestButton.onclick=()=>{
    plot.focus({preventScroll:true});
    choose(rows.at(-1)?.date,true);
  };
  fold.onclick=()=>{
    endGesture();
    clearPointer();
    show(null);
    body.hidden=!body.hidden;
    fold.setAttribute("aria-expanded",String(!body.hidden));
    fold.textContent=body.hidden?"展開":"收合";
    if(!body.hidden) draw();
  };
  root.querySelectorAll("[data-unit],[data-basis]").forEach(el=>el.onclick=()=>{
    endGesture();
    clearPointer();
    preview=null;
    if(el.dataset.unit) {
      unit=el.dataset.unit;
      days=unit==="日"?60:unit==="週"?52:36;
      range(true);
    } else {
      adjusted=el.dataset.basis==="adjusted";
      range();
    }
  });
  root.querySelectorAll("[data-days]").forEach(el=>el.onclick=()=>{
    days=Number(el.dataset.days);
    endGesture();
    clearPointer();
    preview=null;
    range(true);
  });
  root.querySelectorAll("[data-period]").forEach(el=>el.onclick=()=>{
    const n=Number(el.dataset.period);
    if(averages.has(n)) averages.delete(n);
    else averages.add(n);
    range();
  });
  function display(reset) {
    const available=rows.some(d=>d.date===selected);
    root.hidden=false;
    root.classList.toggle("is-unavailable",!available);
    $(".tx-error").hidden=available;
    if(!available) return;
    range(reset);
  }
  async function load() {
    const revision=++generation;
    onPriceDate(null);
    root.hidden=true;
    rows=[];
    view=[];
    scale=overlay=null;
    try {
      const [data,extra,archive]=await Promise.all([
        fetchJson("./data/taiex-daily.json",{timeoutMs:8000}),
        fetchJson("./data/taiex-preview.json",{timeoutMs:3500}).catch(()=>null),
        fetchJson("./data/taiex-archive.json",{timeoutMs:8000}).catch(()=>null),
      ]);
      if(revision!==generation) return;
      const dates=new Set(index.reports.map(r=>r.date));
      const keys="open high low close previous turnover futures delta put long ma5 ma10 ma20 ma60 ma120".split(" ");
      if(data.version!==1 || !data.rows.every((d,i)=>
        /^\d{4}-\d{2}-\d{2}$/.test(d.date) && (!i || d.date>data.rows[i-1].date)
        && keys.every(k=>Number.isFinite(d[k])) && d.previous>0 && (d.rank==null || Number.isFinite(d.rank))
      )) throw new Error("Invalid TAIEX series");
      history=Array.isArray(data.history)?data.history:[];
      rows=data.rows.filter(d=>dates.has(d.date));
      if(archive) {
        try { ({rows,history}=extendSeries(archive,rows,history)); }
        catch(error) { console.warn("TAIEX archive",error); }
      }
      onPriceDate(null,rows.at(-1)?.date);
      appendPrices(extra);
    } catch(error) {
      if(revision!==generation) return;
      console.warn("TAIEX",error);
    }
    display(true);
  }
  function appendPrices(extra) {
      if(extra?.version===1 && Array.isArray(extra.rows) && rows.at(-1)?.date>=index.latestDate) {
        const follow=!replay && left===maxLeft() && reportDate===index.latestDate && !locked && !pending;
        const last=rows.at(-1).date;
        for(const d of extra.rows) {
          if(!d || typeof d.date!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) break;
          if(d.date<=last) continue;
          if(d.date<=rows.at(-1).date || d.previous!==rows.at(-1).close ||
            !["open","high","low","close","ma5","ma10","ma20","ma60","ma120"].every(k=>Number.isFinite(d[k])) ||
            !(0<d.low && d.low<=Math.min(d.open,d.close) && Math.max(d.open,d.close)<=d.high) ||
            !(d.turnover===null || Number.isFinite(d.turnover))) break;
          rows.push({...d,priceOnly:true});
        }
        if(rows.at(-1).date===last) return;
        if(follow) {
          selected=rows.at(-1).date;
          range(true);
        } else range();
        onPriceDate(rows.at(-1).date);
      }
  }
  $(".tx-error button").onclick=load;
  new ResizeObserver(draw).observe(plot);
  let linkedBar=null;
  return {appendPrices, studyAt(date) {
    linkedBar=date ? view.find(d=>d.date===date || (d.start && d.start<=date && date<=d.date))?.date : null;
    if(!gesture && !pointer && view.length) {
      preview=linkedBar;
      update();
    }
  }, async openPrice() {
    if(!rows.at(-1)?.priceOnly) return;
    unit="日";
    days=60;
    endGesture();
    clearPointer();
    if(body.hidden) fold.click();
    range();
    await choose(rows.at(-1).date,true);
    root.scrollIntoView({block:"start"});
    plot.focus({preventScroll:true});
  },sync(nextIndex,date) {
    const request=pending?.date===date?pending:null;
    linkedBar=null;
    replay=!request?.latest && date<nextIndex.latestDate;
    reportDate=date;
    selected=request?.selected ?? date;
    locked=request && !request.latest && selected===date?date:null;
    pending=null;
    endGesture();
    clearPointer();
    preview=null;
    if(nextIndex!==index) {
      index=nextIndex;
      load();
    } else if(rows.length) display(true);
  }};
}
