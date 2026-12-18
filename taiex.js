const periods = [5, 10, 20, 60];
const colors = ["#f1bb58", "#62c8fa", "#be9bff", "#91b8cc"];
const fmt = [0,1,2].map(n => new Intl.NumberFormat("en-US",{minimumFractionDigits:n,maximumFractionDigits:n}));
const num = (x,n=2) => fmt[n].format(x);
const signed = (x,n=2) => (x>0?"+":"")+num(x,n);
const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
const chips = {futures:"外資期貨淨部位",delta:"期貨日增減",put:"外資 BP − SP",long:"散戶等值多單",rank:"多單占比位階",bias:"Desk View"};

export function createChart(root,{fetchJson,selectReport,outlook,onPriceDate}) {
  root.innerHTML = `
    <div class="tx-head">
      <h2><span>TAIEX</span>加權指數 <small>日線</small></h2>
      <div class="tx-quote"><strong data-tx="close"></strong><span data-tx="change"></span></div>
      <button class="tx-fold" aria-expanded="true" aria-controls="txBody">收合</button>
    </div>
    <div id="txBody">
      <div class="tx-tools">
        <div class="tx-range" role="group" aria-label="顯示交易日數">
          ${[20,60,120,0].map(n=>`<button data-days="${n}">${n?n+" 日":"全部"}</button>`).join("")}
        </div>
        <div class="tx-ma" role="group" aria-label="切換均線">
          ${periods.map((n,i)=>`<button data-period="${n}" style="--ma:${colors[i]}">MA${n} <b data-tx="ma${n}"></b></button>`).join("")}
        </div>
      </div>
      <div class="tx-data">
        <span data-tx="date"></span>
        <span>開 <b data-tx="open"></b></span><span>高 <b data-tx="high"></b></span>
        <span>低 <b data-tx="low"></b></span><span>收 <b data-tx="last"></b></span>
        <span>成交 <b data-tx="amount"></b> 億</span>
      </div>
      <div class="tx-plot" tabindex="0" role="slider" aria-label="日線日期，左右鍵移動，Enter 切換報表，Esc 取消預覽" aria-valuemin="1"></div>
      <dl class="tx-chips">${Object.entries(chips).map(([k,v])=>`<div><dt>${v}</dt><dd data-tx="${k}"></dd></div>`).join("")}</dl>
      <div class="tx-foot">
        <span data-tx="status" role="status"></span>
        <span class="tx-help">移動預覽 · 點選切換報表 · 再點解除</span>
        <button class="tx-apply">檢視此日</button><button class="tx-latest">回到最新</button>
      </div>
    </div>
    <p class="tx-error" hidden>日線資料暫未齊備，其他報表可正常使用。<button>重試</button></p>`;
  const $ = sel => root.querySelector(sel);
  const fields = Object.fromEntries([...root.querySelectorAll("[data-tx]")].map(el=>[el.dataset.tx,el]));
  const plot = $(".tx-plot"), body = $("#txBody"), fold = $(".tx-fold");
  const averages = new Set([5,20]);
  fields.long.parentElement.title="小台散戶多單 + 微台散戶多單 ÷ 5，以小台口數表示";
  fields.rank.parentElement.title="散戶多單持倉占比的近45日相對位階（同值取中間排名）";
  fields.put.parentElement.title="外資買進賣權未平倉口數減去賣出賣權未平倉口數，並非 SP 訊號";
  let index, rows=[], view=[], selected, locked, preview, pending, generation=0, days=60;
  let scale, raf, lastPoint, reportDate;
  const active = () => preview ?? selected;

  function update() {
    const i = view.findIndex(d=>d.date===active());
    if (i<0) return;
    const row=view[i], change=row.close-row.previous, bias=row.priceOnly?{}:outlook(row.date);
    const values = {
      date:(preview && preview!==selected?"預覽 ":"")+row.date.replaceAll("-","/"),
      close:num(row.close),change:signed(change)+"  ("+signed(change/row.previous*100)+"%)",
      open:num(row.open), high:num(row.high), low:num(row.low), last:num(row.close), amount:num(row.turnover,0),
      futures:signed(row.futures,0), delta:signed(row.delta,0), put:signed(row.put,0), long:num(row.long,1),
      rank:row.rank==null?"樣本不足":num(row.rank,1)+"%", bias:bias.label,
      status:pending?"載入 "+pending+"…":(locked?"已鎖定 ":"報表 ")+selected,
    };
    if(row.priceOnly) {
      for(const key of Object.keys(chips)) values[key]="待更新";
      values.date="行情 "+row.date.replaceAll("-","/");
      if(row.turnover==null) values.amount="待更新";
    }
    if(!pending && rows.at(-1).priceOnly) {
      values.status="日線 "+rows.at(-1).date+" · 籌碼待更新 ｜ 報表 "+reportDate;
    }
    for (const n of periods) values["ma"+n]=num(row["ma"+n]);
    for (const [k,v] of Object.entries(values)) fields[k].textContent=v;
    fields.change.style.color=change>0?"var(--bull)":change<0?"var(--bear)":"";
    fields.bias.style.color=bias.bias==="bullish"?"var(--bull)":bias.bias==="bearish"?"var(--bear)":"";
    fields.bias.title=bias.qualifier || "";
    fields.date.classList.toggle("preview",row.date!==selected);
    $(".tx-apply").textContent=locked===row.date?"解除鎖定":"檢視此日";
    $(".tx-apply").disabled=!!row.priceOnly;
    $(".tx-apply").textContent=row.priceOnly?"籌碼待更新":$(".tx-apply").textContent;
    $(".tx-latest").disabled=!pending && selected===rows.at(-1).date && reportDate===index.latestDate && !locked && !preview;
    plot.setAttribute("aria-valuenow",i+1);
    plot.setAttribute("aria-valuetext",row.date+" 收盤 "+values.close+" "+values.change);
    if (!scale || body.hidden) return;
    const {x,y,right}=scale, cx=x(i), cy=y(row.close);
    for(const label of plot.querySelectorAll("svg > text")) {
      const ax=Number(label.getAttribute("x")), ay=Number(label.getAttribute("y"));
      const covered=ax>right ? Math.abs(ay-4-cy)<17 : Math.abs(ax-clamp(cx,26,right-26))<47;
      label.style.visibility=covered?"hidden":"";
    }
    $(".tx-cross").setAttribute("d",`M${cx} 0V${scale.bottom} M0 ${cy}H${right}`);
    $(".tx-dot").setAttribute("cx",cx);
    $(".tx-dot").setAttribute("cy",cy);
    $(".tx-tag").setAttribute("transform",`translate(${right+2} ${cy})`);
    $(".tx-tag text").textContent=values.close;
    $(".tx-date-tag").setAttribute("transform",`translate(${clamp(cx,26,right-26)} ${scale.bottom+14})`);
    $(".tx-date-tag text").textContent=row.date.slice(5).replace("-","/");
  }

  function draw() {
    const width=plot.clientWidth, height=plot.clientHeight;
    if(!rows.length || !width || !height || !view.length) return;
    const right=width-72, bottom=height-27, priceHeight=bottom-44;
    const step=right/view.length, x=i=>(i+.5)*step;
    const prices=view.flatMap(d=>[d.low,d.high,...[...averages].map(n=>d["ma"+n])]);
    const lo=Math.min(...prices), hi=Math.max(...prices), range=Math.max(1,hi-lo);
    const y=p=>14+(hi-p)*(priceHeight-28)/range;
    scale={x,y,right,bottom,step};
    const maxVolume=Math.max(1,...view.map(d=>d.turnover));
    const parts=[];
    const text=(a,b,value,anchor="middle")=>`<text x="${a}" y="${b}" text-anchor="${anchor}">${value}</text>`;
    const unit=10**Math.floor(Math.log10(range/5));
    const tick=[1,2,2.5,5,10].find(n=>n*unit>=range/6)*unit;
    for(let v=Math.ceil(lo/tick)*tick;v<=hi;v+=tick){
      parts.push(`<path d="M0 ${y(v)}H${right}" class="tx-grid"/>`,text(width-4,y(v)+4,num(v,0),"end"));
    }
    const spacing=Math.ceil(66/step);
    const bar=clamp(step*.62,1,18);
    const selectedIndex=view.findIndex(d=>d.date===selected);
    if(selectedIndex>=0) parts.push(`<rect x="${selectedIndex*step}" width="${step}" height="${bottom}" fill="#84cfe3" opacity=".09"/>`);
    view.forEach((d,i)=>{
      const cx=x(i), color=d.close>d.open?"#ff6d68":d.close<d.open?"#32c993":"#b8c8d6";
      const vol=32*d.turnover/maxVolume;
      if (i%spacing===0 && cx<right-18) {
        parts.push(`<path class="tx-grid" stroke-dasharray="2 5" d="M${cx} 0V${bottom}"/>`,
          text(Math.max(cx,20),bottom+18,d.date.slice(5).replace("-","/")));
      }
      parts.push(`<g fill="${color}"><path stroke="${color}" d="M${cx} ${y(d.high)}V${y(d.low)}"/>
        <rect x="${cx-bar/2}" y="${Math.min(y(d.open),y(d.close))}" width="${bar}" height="${Math.max(1.3,Math.abs(y(d.open)-y(d.close)))}"/>
        <rect x="${cx-bar/2}" y="${bottom-vol}" width="${bar}" height="${vol}" opacity=".45"/></g>`);
    });
    parts.push(`<path d="M0 ${priceHeight}H${right} M0 ${bottom}H${right}" class="tx-grid"/>`,text(width-4,bottom-10,"成交額","end"));
    periods.forEach((n,i)=>{
      if(averages.has(n)) parts.push(`<polyline fill="none" stroke="${colors[i]}" stroke-width="1.45" stroke-linejoin="round"
        points="${view.map((d,j)=>x(j)+","+y(d["ma"+n])).join(" ")}"/>`);
    });
    parts.push(`<path class="tx-cross" stroke-dasharray="4 4" fill="none" stroke="#bfddea" opacity=".66"/>
      <circle class="tx-dot" r="3.2" fill="#e0f6ff" stroke="#07131e"/>
      <g class="tx-tag"><rect width="70" height="20" y="-10" rx="3"/>${text(35,4,"")}</g>
      <g class="tx-date-tag"><rect x="-26" width="52" height="20" y="-10" rx="3"/>${text(0,4,"")}</g>`);
    plot.innerHTML=`<svg width="${width}" height="${height}" aria-hidden="true">${parts.join("")}</svg>`;
    plot.setAttribute("aria-valuemax",view.length);
    update();
  }

  function range(reset=false) {
    const at=rows.findIndex(d=>d.date===selected);
    if(at<0) return;
    const count=days || rows.length;
    // Keep the time axis stationary when selecting another candle within the window.
    if(reset || !view.some(d=>d.date===selected)) {
      const end=Math.min(rows.length,Math.max(at+1,count));
      view=rows.slice(Math.max(0,end-count),end);
    }
    root.querySelectorAll("[data-days]").forEach(el=>el.setAttribute("aria-pressed",Number(el.dataset.days)===days));
    root.querySelectorAll("[data-period]").forEach(el=>el.setAttribute("aria-pressed",averages.has(Number(el.dataset.period))));
    draw();
  }

  function show(date) {
    cancelAnimationFrame(raf);
    preview=date;
    update();
  }
  function hit(clientX) {
    const x=clientX-plot.getBoundingClientRect().left;
    return view[clamp(Math.floor(x/scale.step),0,view.length-1)].date;
  }
  plot.addEventListener("pointermove",e=>{
    if(e.pointerType==="touch" || !scale) return;
    lastPoint=e.clientX;
    cancelAnimationFrame(raf);
    raf=requestAnimationFrame(()=>{
      const date=hit(lastPoint);
      if(date!==preview) show(date);
    });
  });
  plot.addEventListener("pointerleave",e=>{
    if(e.pointerType!=="touch") show(null);
  });
  async function choose(date,latest=false) {
    if(!date || pending) return;
    if(date>index.latestDate) {
      if(reportDate!==index.latestDate) {
        pending=index.latestDate;
        const ok=await selectReport(index.latestDate);
        if(!ok) { pending=null; show(null); return; }
      }
      selected=date;
      locked=null;
      show(null);
      range(latest);
      return;
    }
    if(date===selected) {
      locked=latest || locked===date?null:date;
      show(null);
      if(latest) range(true);
      return;
    }
    pending=date;
    show(date);
    const ok=await selectReport(date);
    if(!ok && pending===date) {
      pending=null;
      show(null);
    } else if(ok && latest && selected===date) {
      locked=null;
      range(true);
    }
  }
  plot.addEventListener("click",e=>{
    if(!scale) return;
    const date=hit(e.clientX);
    if((e.pointerType==="touch" || matchMedia("(hover:none)").matches) && preview!==date) show(date);
    else choose(date);
  });
  plot.addEventListener("keydown",e=>{
    if(!view.length) return;
    const i=view.findIndex(d=>d.date===active());
    const moves={Home:0,End:view.length-1,ArrowLeft:i-1,ArrowRight:i+1};
    if(Object.hasOwn(moves,e.key)) show(view[clamp(moves[e.key],0,view.length-1)].date);
    else if(e.key==="Escape") { locked=null; show(null); }
    else if(e.key==="Enter" || e.key===" ") choose(active());
    else return;
    e.preventDefault();
  });
  $(".tx-apply").onclick=()=>choose(active());
  $(".tx-latest").onclick=()=>choose(rows.at(-1)?.date,true);
  fold.onclick=()=>{
    show(null);
    body.hidden=!body.hidden;
    fold.setAttribute("aria-expanded",String(!body.hidden));
    fold.textContent=body.hidden?"展開":"收合";
    if(!body.hidden) draw();
  };
  root.querySelectorAll("[data-days]").forEach(el=>el.onclick=()=>{
    days=Number(el.dataset.days);
    show(null);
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
    if(body.hidden) update();
  }
  async function load() {
    const revision=++generation;
    onPriceDate(null);
    root.hidden=true;
    rows=[];
    view=[];
    scale=null;
    try {
      const [data,extra]=await Promise.all([
        fetchJson("./data/taiex-daily.json",{timeoutMs:8000}),
        fetchJson("./data/taiex-preview.json",{timeoutMs:3500}).catch(()=>null),
      ]);
      if(revision!==generation) return;
      const dates=new Set(index.reports.map(r=>r.date));
      const keys="open high low close previous turnover futures delta put long ma5 ma10 ma20 ma60".split(" ");
      if(data.version!==1 || !data.rows.every((d,i)=>
        /^\d{4}-\d{2}-\d{2}$/.test(d.date) && (!i || d.date>data.rows[i-1].date)
        && keys.every(k=>Number.isFinite(d[k])) && d.previous>0 && (d.rank==null || Number.isFinite(d.rank))
      )) throw new Error("Invalid TAIEX series");
      rows=data.rows.filter(d=>dates.has(d.date));
      appendPrices(extra);
    } catch(error) {
      if(revision!==generation) return;
      console.warn("TAIEX",error);
    }
    display(true);
  }
  function appendPrices(extra) {
      if(extra?.version===1 && Array.isArray(extra.rows) && rows.at(-1)?.date>=index.latestDate) {
        const last=rows.at(-1).date;
        for(const d of extra.rows) {
          if(!d || typeof d.date!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) break;
          if(d.date<=last) continue;
          if(d.date<=rows.at(-1).date || d.previous!==rows.at(-1).close ||
            !["open","high","low","close","ma5","ma10","ma20","ma60"].every(k=>Number.isFinite(d[k])) ||
            !(0<d.low && d.low<=Math.min(d.open,d.close) && Math.max(d.open,d.close)<=d.high) ||
            !(d.turnover===null || Number.isFinite(d.turnover))) break;
          rows.push({...d,priceOnly:true});
        }
        if(rows.at(-1).date===last) return;
        if(reportDate===index.latestDate && !locked && !pending) {
          selected=rows.at(-1).date;
          preview=null;
          range(true);
          if(body.hidden) update();
        }
        onPriceDate(rows.at(-1).date);
      }
  }
  $(".tx-error button").onclick=load;
  new ResizeObserver(draw).observe(plot);
  return {appendPrices, async openPrice() {
    if(!rows.at(-1)?.priceOnly) return;
    if(body.hidden) fold.click();
    await choose(rows.at(-1).date,true);
    root.scrollIntoView({block:"start"});
    plot.focus({preventScroll:true});
  },sync(nextIndex,date) {
    cancelAnimationFrame(raf);
    const internal=pending===date;
    reportDate=date;
    selected=date;
    locked=internal?date:null;
    pending=preview=null;
    if(nextIndex!==index) {
      index=nextIndex;
      load();
    } else if(rows.length) display(!internal);
  }};
}
