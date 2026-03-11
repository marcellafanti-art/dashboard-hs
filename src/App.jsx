import { useState, useMemo, useEffect } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, LabelList } from "recharts";
import Papa from "papaparse";

// ══════════════════════════════════════════════════════════
// CONFIG — Cole aqui a URL da sua planilha publicada como CSV
// ══════════════════════════════════════════════════════════
const CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vQu2UKcKU2NWFybhMK-I8cUAQLrN6TuewqhmxjHOOtIEzmZzMyZyrqpKCrwmV92X4E_XQhhtRmrMuhj/pub?gid=0&single=true&output=csv";

// ── Alice Brand Colors ──
const M="#BE0380",BM="#40002D",OW="#F3F2F0",LG="#E8E6E3",OK="#16a34a",WN="#f59e0b",DN="#dc2626",MT="#94a3b8";

const STAT_COLORS={"1. Not Started":"#94a3b8","2. Topo de funil":"#f59e0b","3. Seleção":"#3b82f6","5. Ativação":"#8b5cf6","5. Done":"#16a34a","6. Cancelada":"#dc2626","7. Standby":"#64748b"};
const STAT_SHORT={"1. Not Started":"Not Started","2. Topo de funil":"Topo Funil","3. Seleção":"Seleção","5. Ativação":"Ativação","5. Done":"Done","6. Cancelada":"Cancelada","7. Standby":"Standby"};
const TABS=["Geral","Planning SP","Planning RMSP","Outras Cat.","SLA Ativação","Insights"];

// ── Helpers ──
const cn=(a,fn)=>a.filter(fn).length;
const av=(a)=>a.length?Math.round(a.reduce((x,y)=>x+y,0)/a.length):0;
const md=(a)=>{const s=[...a].sort((x,y)=>x-y);return s.length?s[Math.floor(s.length/2)]:0;};
const pct=(n,t)=>t?Math.round(n/t*100):0;

// ── Parse row from CSV into normalized object ──
function parseRow(row) {
  const g = (key) => (row[key] || "").trim();
  const gn = (key) => { const v = parseInt(g(key)); return (v && v > 0 && v < 200) ? v : 0; };

  const resp = g("RESP");
  let r = "Laiza";
  if (resp.includes("Laís")) r = "Laís";
  else if (resp.includes("Thaina") || resp.includes("Tainá")) r = "Tainá";

  const status = g("STATUS GERAL");
  const fechou = g("FECHOU");
  let f = 0;
  if (fechou === "Sim") f = 1;
  else if (fechou === "Cancelada") f = 2;

  const loc = g("LOCALIDADE");
  const l = loc.includes("Metropolitana") ? "RMSP" : "SP";

  let esp = g("ESPECIALIDADE");
  if (esp === "Cirurgia Geral (Aparelho Digestivo)") esp = "Cir. Geral (Ap. Digestivo)";
  if (esp === "Gastroenterologia Clinica" || esp === "Gastroenterologia clinica") esp = "Gastroenterologia Clinica";

  // Find etapa - check column name variations
  const etapa = g("ETAPA") || "";

  // Normalize etapa names
  let et = etapa;
  if (et === "2.Contrato") et = "2. Contrato";
  if (et === "3.Confirmações Pré Onboarding") et = "3. Confirm. Pré Onb.";
  if (et === "4.Onboarding") et = "4. Onboarding";

  return {
    r,
    c: g("CATEGORIA"),
    l,
    e: esp,
    d: g("DIVISÃO"),
    s: status,
    f,
    ss: gn("SLA SELEÇÃO"),
    se: gn("SLA E2E (PROCESSO SELEÇÃO ATE ATIVAÇÃO)"),
    et,
    rg: g("REGIÃO"),
    hs: g("NOME HS"),
    nv: parseInt(g("nº da vaga")) || 0,
  };
}

// ── Tooltip ──
const CT=({active,payload,label})=>{
  if(!active||!payload?.length)return null;
  return <div style={{background:"#fff",border:`1px solid ${LG}`,borderRadius:8,padding:"8px 12px",fontSize:12,boxShadow:"0 2px 8px rgba(0,0,0,.08)",maxWidth:220}}>
    <div style={{fontWeight:700,marginBottom:4,color:BM}}>{label}</div>
    {payload.map((p,i)=><div key={i} style={{color:p.color||p.fill,marginBottom:2}}>{p.name}: <b>{p.value}</b></div>)}
  </div>;
};

// ── Drawer ──
const Drawer=({title,items,onClose})=>{
  if(!items)return null;
  return <div style={{position:"fixed",top:0,right:0,bottom:0,width:380,background:"#fff",boxShadow:"-4px 0 20px rgba(0,0,0,.12)",zIndex:999,display:"flex",flexDirection:"column",fontFamily:"'DM Sans',system-ui,sans-serif"}}>
    <div style={{padding:"16px 20px",borderBottom:`1px solid ${LG}`,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
      <div style={{fontWeight:700,fontSize:14,color:BM}}>{title} <span style={{color:M}}>({items.length})</span></div>
      <button onClick={onClose} style={{background:"none",border:"none",fontSize:20,cursor:"pointer",color:MT,padding:"4px 8px"}}>✕</button>
    </div>
    <div style={{flex:1,overflowY:"auto",padding:"8px 16px"}}>
      {items.map((x,i)=>(
        <div key={i} style={{padding:"10px 12px",borderBottom:`1px solid ${LG}`,fontSize:12}}>
          <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
            <span style={{fontWeight:700,color:BM}}>{x.hs||"—"}</span>
            <span style={{color:MT,fontSize:10}}>#{x.nv}</span>
          </div>
          <div style={{color:MT}}>{x.e} · {x.rg} · {x.c}</div>
          <div style={{color:MT,fontSize:10,marginTop:2}}>{x.r} · {x.l}{x.et?` · ${x.et}`:""}</div>
        </div>
      ))}
    </div>
  </div>;
};

// ══════════════════════════════════════════════════════════
// MAIN DASHBOARD
// ══════════════════════════════════════════════════════════
export default function App() {
  const [tab, setTab] = useState(0);
  const [drawer, setDrawer] = useState(null);
  const [D, setD] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(null);

  // Fetch data from Google Sheets
  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const res = await fetch(CSV_URL);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
        const rows = parsed.data.map(parseRow).filter(r => r.s); // filter out rows without status
        setD(rows);
        setLastUpdate(new Date().toLocaleString("pt-BR"));
        setError(null);
      } catch (err) {
        setError(`Erro ao carregar dados: ${err.message}. Verifique se está logado na conta Alice.`);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
    // Auto-refresh every 5 minutes
    const interval = setInterval(fetchData, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  const openDrawer = (title, filter) => setDrawer({ title, items: D.filter(filter) });

  const m = useMemo(() => {
    if (!D.length) return null;
    const tot=D.length, fch=cn(D,x=>x.f===1), done=cn(D,x=>x.s==="5. Done"), ativ=cn(D,x=>x.s==="5. Ativação");
    const canc=cn(D,x=>x.s==="6. Cancelada"), stby=cn(D,x=>x.s==="7. Standby");
    const ns=cn(D,x=>x.s==="1. Not Started"), tf=cn(D,x=>x.s==="2. Topo de funil"), sel=cn(D,x=>x.s==="3. Seleção");

    const doneD=D.filter(x=>x.s==="5. Done");
    const sls=doneD.filter(x=>x.ss>0).map(x=>x.ss);
    const sle=doneD.filter(x=>x.se>0).map(x=>x.se);

    const pSP=D.filter(x=>x.c==="Planning"&&x.l==="SP");
    const pRM=D.filter(x=>x.c==="Planning"&&x.l==="RMSP");
    const pSPf=cn(pSP,x=>x.f===1), pRMf=cn(pRM,x=>x.f===1);

    const statusD=Object.entries(STAT_SHORT).map(([k,n])=>({name:n,key:k,v:cn(D,x=>x.s===k),cl:STAT_COLORS[k]}));

    const cats=["Planning","Substituição","Demanda Assistencial","Extra","Pendência","MFC","Retaguarda"];
    const catD=cats.map(c=>({name:c==="Demanda Assistencial"?"Dem. Assist.":c,key:c,fechadas:cn(D,x=>x.c===c&&x.f===1),abertas:cn(D,x=>x.c===c&&x.f===0),total:cn(D,x=>x.c===c)})).filter(x=>x.total>0);

    const respD=["Laiza","Laís","Tainá"].map(r=>({name:r,ativas:cn(D,x=>x.r===r&&!["5. Done","6. Cancelada","7. Standby"].includes(x.s)),done:cn(D,x=>x.r===r&&x.s==="5. Done")}));

    const grp=(arr,key)=>{const o={};arr.forEach(x=>{const k=x[key];if(!k)return;if(!o[k])o[k]={fechadas:0,abertas:0};if(x.f===1)o[k].fechadas++;else if(x.f!==2)o[k].abertas++;});return Object.entries(o).map(([k,v])=>({name:k.length>25?k.slice(0,23)+"..":k,fullName:k,...v})).sort((a,b)=>(b.fechadas+b.abertas)-(a.fechadas+a.abertas));};

    const pSPesp=grp(pSP,"e"), pRMesp=grp(pRM,"e"), pRMreg=grp(pRM,"rg");

    const pRMstatD=Object.entries(STAT_SHORT).map(([k,n])=>({name:n,key:k,v:cn(pRM,x=>x.s===k),cl:STAT_COLORS[k]})).filter(x=>x.v>0);
    const pSPstatD=Object.entries(STAT_SHORT).map(([k,n])=>({name:n,key:k,v:cn(pSP,x=>x.s===k),cl:STAT_COLORS[k]})).filter(x=>x.v>0);

    const etD={};D.filter(x=>x.s==="5. Ativação").forEach(x=>{const k=x.et||"Sem etapa";etD[k]=(etD[k]||0)+1;});
    const etapaD=Object.entries(etD).map(([k,v])=>({name:k,value:v})).sort((a,b)=>b.value-a.value);

    const ativD=D.filter(x=>x.s==="5. Ativação");
    const etapaSLA={};
    ["1. Formulário","2. Contrato","3. Confirm. Pré Onb.","4. Onboarding"].forEach(et=>{
      const inEt=ativD.filter(x=>x.et===et);
      const vals=inEt.filter(x=>x.se>0).map(x=>x.se);
      etapaSLA[et]={count:inEt.length,avg:av(vals),med:md(vals),max:vals.length?Math.max(...vals):0};
    });

    const sleBk={"1-5":0,"6-10":0,"11-15":0,"16-20":0,"21-30":0,"31+":0};
    sle.forEach(v=>{if(v<=5)sleBk["1-5"]++;else if(v<=10)sleBk["6-10"]++;else if(v<=15)sleBk["11-15"]++;else if(v<=20)sleBk["16-20"]++;else if(v<=30)sleBk["21-30"]++;else sleBk["31+"]++;});
    const sleD=Object.entries(sleBk).map(([k,v])=>({name:k+"d",value:v}));

    const divD=grp(D.filter(x=>x.d),"d");

    const pSPsls=pSP.filter(x=>x.s==="5. Done"&&x.ss>0).map(x=>x.ss);
    const pSPsle=pSP.filter(x=>x.s==="5. Done"&&x.se>0).map(x=>x.se);
    const pRMsls=pRM.filter(x=>x.s==="5. Done"&&x.ss>0).map(x=>x.ss);
    const pRMsle=pRM.filter(x=>x.s==="5. Done"&&x.se>0).map(x=>x.se);

    return {tot,fch,done,ativ,canc,stby,ns,tf,sel,sls,sle,statusD,catD,respD,
      pSP:pSP.length,pSPf,pRM:pRM.length,pRMf,pSPesp,pRMesp,pRMreg,pRMstatD,pSPstatD,
      etapaD,etapaSLA,sleD,divD,
      avSl:av(sls),mdSl:md(sls),avE2:av(sle),mdE2:md(sle),
      avSlSP:av(pSPsls),avE2SP:av(pSPsle),avSlRM:av(pRMsls),avE2RM:av(pRMsle),
    };
  }, [D]);

  // ── UI Components ──
  const K=({label,value,sub,color,onClick})=>(
    <div onClick={onClick} style={{background:"#fff",borderRadius:12,padding:"14px 18px",border:`1px solid ${LG}`,flex:1,minWidth:110,cursor:onClick?"pointer":"default",transition:"all .1s"}} onMouseEnter={e=>{if(onClick)e.currentTarget.style.borderColor=M}} onMouseLeave={e=>e.currentTarget.style.borderColor=LG}>
      <div style={{fontSize:10,color:MT,fontWeight:600,textTransform:"uppercase",letterSpacing:".5px"}}>{label}</div>
      <div style={{fontSize:26,fontWeight:800,color:color||BM,marginTop:3}}>{value}</div>
      {sub&&<div style={{fontSize:10,color:MT,marginTop:1}}>{sub}</div>}
    </div>
  );

  const S=({title,children})=>(
    <div style={{marginBottom:20}}>
      <div style={{fontSize:13,fontWeight:700,color:BM,marginBottom:10,borderBottom:`2px solid ${M}`,paddingBottom:5,display:"inline-block"}}>{title}</div>
      {children}
    </div>
  );

  const Box=({children,h=240})=>(
    <div style={{background:"#fff",borderRadius:12,padding:16,border:`1px solid ${LG}`}}>
      <ResponsiveContainer width="100%" height={h}>{children}</ResponsiveContainer>
    </div>
  );

  // ── Loading / Error states ──
  if (loading) return (
    <div style={{fontFamily:"'DM Sans',system-ui,sans-serif",background:OW,minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center"}}>
      <div style={{textAlign:"center"}}>
        <div style={{fontSize:32,fontWeight:800,color:M,marginBottom:8}}>Carregando...</div>
        <div style={{fontSize:13,color:MT}}>Buscando dados da planilha</div>
      </div>
    </div>
  );

  if (error) return (
    <div style={{fontFamily:"'DM Sans',system-ui,sans-serif",background:OW,minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center"}}>
      <div style={{textAlign:"center",maxWidth:400,padding:24}}>
        <div style={{fontSize:24,fontWeight:800,color:DN,marginBottom:8}}>Erro</div>
        <div style={{fontSize:13,color:MT,marginBottom:16}}>{error}</div>
        <button onClick={()=>window.location.reload()} style={{padding:"10px 24px",borderRadius:8,border:"none",background:M,color:"#fff",fontWeight:700,cursor:"pointer",fontSize:13}}>Tentar novamente</button>
      </div>
    </div>
  );

  if (!m) return null;

  return (
    <div style={{fontFamily:"'DM Sans',system-ui,sans-serif",background:OW,minHeight:"100vh",padding:"16px 20px",color:BM}}>
      {drawer&&<><div onClick={()=>setDrawer(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,.2)",zIndex:998}}/><Drawer title={drawer.title} items={drawer.items} onClose={()=>setDrawer(null)}/></>}

      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
        <div><div style={{fontSize:20,fontWeight:800}}>HS Acquisition — QD2</div><div style={{fontSize:11,color:MT}}>Atualizado: {lastUpdate} · auto-refresh 5min</div></div>
        <button onClick={()=>window.location.reload()} style={{background:M,color:"#fff",padding:"5px 12px",borderRadius:20,fontSize:11,fontWeight:700,border:"none",cursor:"pointer"}}>{m.tot} vagas · ↻</button>
      </div>

      <div style={{display:"flex",gap:4,marginBottom:16,overflowX:"auto",paddingBottom:4}}>
        {TABS.map((t,i)=><button key={i} onClick={()=>setTab(i)} style={{padding:"7px 14px",borderRadius:8,border:"none",cursor:"pointer",fontSize:11,fontWeight:tab===i?700:500,background:tab===i?BM:"#fff",color:tab===i?"#fff":BM,transition:"all .15s",whiteSpace:"nowrap"}}>{t}</button>)}
      </div>

      {/* ═══ GERAL ═══ */}
      {tab===0&&<>
        <div style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:16}}>
          <K label="Total Vagas" value={m.tot} color={BM}/>
          <K label="Fechadas" value={m.fch} sub={`${pct(m.fch,m.tot)}% do total`} color={OK}/>
          <K label="HS Ativados" value={m.done} sub="Done" color={M}/>
          <K label="Em Ativação" value={m.ativ}/>
          <K label="SLA Seleção" value={`${m.avSl}d`} sub={`med ${m.mdSl}d · só Done`}/>
          <K label="SLA Ativação" value={`${m.avE2}d`} sub={`med ${m.mdE2}d · só Done`}/>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14}}>
          <S title="Status Geral — clique para ver vagas">
            <div style={{background:"#fff",borderRadius:12,padding:16,border:`1px solid ${LG}`}}>
              {m.statusD.map((x,i)=>(
                <div key={i} onClick={()=>openDrawer(x.name,d=>d.s===x.key)} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 10px",cursor:"pointer",borderRadius:8,transition:"all .1s",marginBottom:2}} onMouseEnter={e=>e.currentTarget.style.background=OW} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                  <div style={{width:10,height:10,borderRadius:3,background:x.cl,flexShrink:0}}/>
                  <div style={{flex:1,fontSize:12,fontWeight:600}}>{x.name}</div>
                  <div style={{fontSize:16,fontWeight:800,color:x.cl}}>{x.v}</div>
                  <div style={{fontSize:10,color:MT,width:36,textAlign:"right"}}>{pct(x.v,m.tot)}%</div>
                </div>
              ))}
            </div>
          </S>
          <S title="Por Categoria"><Box h={220}>
            <BarChart data={m.catD} layout="vertical" margin={{left:80,right:50}}>
              <XAxis type="number" tick={{fontSize:10}}/><YAxis dataKey="name" type="category" tick={{fontSize:10}} width={80}/>
              <Tooltip content={<CT/>}/>
              <Bar dataKey="fechadas" name="Fechadas" stackId="a" fill={OK}/>
              <Bar dataKey="abertas" name="Abertas" stackId="a" fill="#94a3b8" radius={[0,5,5,0]}>
                <LabelList dataKey="total" position="right" formatter={v=>v} style={{fontSize:10,fontWeight:700,fill:BM}}/>
              </Bar>
            </BarChart>
          </Box></S>
          <S title="Por Responsável"><Box h={180}>
            <BarChart data={m.respD}>
              <XAxis dataKey="name" tick={{fontSize:10}}/><YAxis tick={{fontSize:10}}/>
              <Tooltip content={<CT/>}/>
              <Bar dataKey="done" name="Done" stackId="a" fill={OK}>
                <LabelList dataKey="done" position="center" style={{fontSize:10,fill:"#fff",fontWeight:700}}/>
              </Bar>
              <Bar dataKey="ativas" name="Ativas" stackId="a" fill={M}>
                <LabelList dataKey="ativas" position="center" style={{fontSize:10,fill:"#fff",fontWeight:700}}/>
              </Bar>
            </BarChart>
          </Box></S>
          <S title="Por Divisão"><Box h={180}>
            <BarChart data={m.divD}>
              <XAxis dataKey="name" tick={{fontSize:9}}/><YAxis tick={{fontSize:10}}/>
              <Tooltip content={<CT/>}/>
              <Bar dataKey="fechadas" name="Fechadas" stackId="a" fill={OK}/>
              <Bar dataKey="abertas" name="Abertas" stackId="a" fill="#94a3b8"/>
            </BarChart>
          </Box></S>
        </div>
        <div style={{display:"flex",gap:10,marginTop:14,flexWrap:"wrap"}}>
          <K label="Planning SP" value={`${m.pSPf}/${m.pSP}`} sub={`${pct(m.pSPf,m.pSP)}% fechadas`} color={OK}/>
          <K label="Planning RMSP" value={`${m.pRMf}/${m.pRM}`} sub={`${pct(m.pRMf,m.pRM)}% fechadas`} color={m.pRMf/m.pRM<.5?DN:OK}/>
          <K label="Substituições" value={`${cn(D,x=>x.c==="Substituição"&&x.f===1)}/${cn(D,x=>x.c==="Substituição")}`} sub={`${pct(cn(D,x=>x.c==="Substituição"&&x.f===1),cn(D,x=>x.c==="Substituição"))}%`}/>
          <K label="Dem. Assist." value={`${cn(D,x=>x.c==="Demanda Assistencial"&&x.f===1)}/${cn(D,x=>x.c==="Demanda Assistencial")}`} sub={`${pct(cn(D,x=>x.c==="Demanda Assistencial"&&x.f===1),cn(D,x=>x.c==="Demanda Assistencial"))}%`}/>
        </div>
      </>}

      {/* ═══ PLANNING SP ═══ */}
      {tab===1&&<>
        <div style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:16}}>
          <K label="Total" value={m.pSP}/><K label="Fechadas" value={m.pSPf} sub={`${pct(m.pSPf,m.pSP)}%`} color={OK}/>
          <K label="SLA Sel. (Done)" value={`${m.avSlSP}d`}/><K label="SLA Ativ. (Done)" value={`${m.avE2SP}d`}/>
        </div>
        <S title="Status — clique para ver vagas">
          <div style={{background:"#fff",borderRadius:12,padding:16,border:`1px solid ${LG}`}}>
            {m.pSPstatD.map((x,i)=>(
              <div key={i} onClick={()=>openDrawer(`Planning SP · ${x.name}`,d=>d.c==="Planning"&&d.l==="SP"&&d.s===x.key)} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 10px",cursor:"pointer",borderRadius:8,transition:"all .1s",marginBottom:2}} onMouseEnter={e=>e.currentTarget.style.background=OW} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                <div style={{width:10,height:10,borderRadius:3,background:x.cl,flexShrink:0}}/><div style={{flex:1,fontSize:12,fontWeight:600}}>{x.name}</div>
                <div style={{fontSize:16,fontWeight:800,color:x.cl}}>{x.v}</div><div style={{fontSize:10,color:MT,width:36,textAlign:"right"}}>{pct(x.v,m.pSP)}%</div>
              </div>
            ))}
          </div>
        </S>
        <S title="Especialidade"><Box h={Math.max(240,m.pSPesp.length*28)}>
          <BarChart data={m.pSPesp} layout="vertical" margin={{left:150,right:50}}>
            <XAxis type="number" tick={{fontSize:10}}/><YAxis dataKey="name" type="category" tick={{fontSize:10}} width={150}/>
            <Tooltip content={<CT/>}/>
            <Bar dataKey="fechadas" name="Fechadas" stackId="a" fill={OK}/>
            <Bar dataKey="abertas" name="Abertas" stackId="a" fill="#94a3b8" radius={[0,5,5,0]}/>
          </BarChart>
        </Box></S>
      </>}

      {/* ═══ PLANNING RMSP ═══ */}
      {tab===2&&<>
        <div style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:16}}>
          <K label="Total" value={m.pRM}/><K label="Fechadas" value={m.pRMf} sub={`${pct(m.pRMf,m.pRM)}%`} color={m.pRMf/m.pRM<.5?DN:OK}/>
          <K label="SLA Sel. (Done)" value={`${m.avSlRM}d`}/><K label="SLA Ativ. (Done)" value={`${m.avE2RM}d`}/>
        </div>
        <S title="Status — clique para ver vagas">
          <div style={{background:"#fff",borderRadius:12,padding:16,border:`1px solid ${LG}`}}>
            {m.pRMstatD.map((x,i)=>(
              <div key={i} onClick={()=>openDrawer(`Planning RMSP · ${x.name}`,d=>d.c==="Planning"&&d.l==="RMSP"&&d.s===x.key)} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 10px",cursor:"pointer",borderRadius:8,transition:"all .1s",marginBottom:2}} onMouseEnter={e=>e.currentTarget.style.background=OW} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                <div style={{width:10,height:10,borderRadius:3,background:x.cl,flexShrink:0}}/><div style={{flex:1,fontSize:12,fontWeight:600}}>{x.name}</div>
                <div style={{fontSize:16,fontWeight:800,color:x.cl}}>{x.v}</div><div style={{fontSize:10,color:MT,width:36,textAlign:"right"}}>{pct(x.v,m.pRM)}%</div>
              </div>
            ))}
          </div>
        </S>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14}}>
          <S title="Por Região"><Box h={Math.max(280,m.pRMreg.length*28)}>
            <BarChart data={m.pRMreg} layout="vertical" margin={{left:130,right:50}}>
              <XAxis type="number" tick={{fontSize:10}}/><YAxis dataKey="name" type="category" tick={{fontSize:10}} width={130}/>
              <Tooltip content={<CT/>}/>
              <Bar dataKey="fechadas" name="Fechadas" stackId="a" fill={OK}/>
              <Bar dataKey="abertas" name="Abertas" stackId="a" fill="#94a3b8" radius={[0,5,5,0]}/>
            </BarChart>
          </Box></S>
          <S title="Por Especialidade"><Box h={Math.max(280,m.pRMesp.length*28)}>
            <BarChart data={m.pRMesp} layout="vertical" margin={{left:150,right:50}}>
              <XAxis type="number" tick={{fontSize:10}}/><YAxis dataKey="name" type="category" tick={{fontSize:10}} width={150}/>
              <Tooltip content={<CT/>}/>
              <Bar dataKey="fechadas" name="Fechadas" stackId="a" fill={OK}/>
              <Bar dataKey="abertas" name="Abertas" stackId="a" fill="#94a3b8" radius={[0,5,5,0]}/>
            </BarChart>
          </Box></S>
        </div>
        <S title="Região x Status — clique para detalhar">
          <div style={{background:"#fff",borderRadius:12,padding:16,border:`1px solid ${LG}`,overflowX:"auto"}}>
            <table style={{width:"100%",borderCollapse:"collapse",fontSize:11}}>
              <thead><tr style={{borderBottom:`2px solid ${M}`}}>
                <th style={{textAlign:"left",padding:"6px 8px",fontWeight:700}}>Região</th>
                <th style={{textAlign:"center",padding:"6px 4px",fontWeight:600,color:STAT_COLORS["5. Done"]}}>Done</th>
                <th style={{textAlign:"center",padding:"6px 4px",fontWeight:600,color:STAT_COLORS["5. Ativação"]}}>Ativ.</th>
                <th style={{textAlign:"center",padding:"6px 4px",fontWeight:600,color:STAT_COLORS["3. Seleção"]}}>Sel.</th>
                <th style={{textAlign:"center",padding:"6px 4px",fontWeight:600,color:STAT_COLORS["7. Standby"]}}>Stby</th>
                <th style={{textAlign:"center",padding:"6px 4px",fontWeight:600,color:STAT_COLORS["1. Not Started"]}}>NS</th>
                <th style={{textAlign:"center",padding:"6px 4px",fontWeight:600}}>Total</th>
                <th style={{textAlign:"center",padding:"6px 4px",fontWeight:600}}>%Fch</th>
              </tr></thead>
              <tbody>
                {(()=>{
                  const regs={};
                  D.filter(x=>x.c==="Planning"&&x.l==="RMSP").forEach(x=>{
                    const r=x.rg;if(!r)return;if(!regs[r])regs[r]={done:0,ativ:0,sel:0,stby:0,ns:0,tot:0,fch:0};
                    regs[r].tot++;
                    if(x.s==="5. Done")regs[r].done++;else if(x.s==="5. Ativação")regs[r].ativ++;else if(x.s==="3. Seleção")regs[r].sel++;else if(x.s==="7. Standby")regs[r].stby++;else if(x.s==="1. Not Started")regs[r].ns++;
                    if(x.f===1)regs[r].fch++;
                  });
                  return Object.entries(regs).sort((a,b)=>b[1].tot-a[1].tot).map(([rg,v],i)=>(
                    <tr key={i} style={{borderBottom:`1px solid ${LG}`,cursor:"pointer"}} onClick={()=>openDrawer(`RMSP · ${rg}`,d=>d.c==="Planning"&&d.l==="RMSP"&&d.rg===rg)} onMouseEnter={e=>e.currentTarget.style.background=OW} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                      <td style={{padding:"6px 8px",fontWeight:600}}>{rg}</td>
                      <td style={{textAlign:"center",color:OK,fontWeight:v.done?700:400}}>{v.done||"—"}</td>
                      <td style={{textAlign:"center",color:"#8b5cf6",fontWeight:v.ativ?700:400}}>{v.ativ||"—"}</td>
                      <td style={{textAlign:"center",color:"#3b82f6",fontWeight:v.sel?700:400}}>{v.sel||"—"}</td>
                      <td style={{textAlign:"center",color:"#64748b",fontWeight:v.stby?700:400}}>{v.stby||"—"}</td>
                      <td style={{textAlign:"center",color:MT}}>{v.ns||"—"}</td>
                      <td style={{textAlign:"center",fontWeight:700}}>{v.tot}</td>
                      <td style={{textAlign:"center",fontWeight:700,color:v.fch/v.tot>=.5?OK:v.fch?WN:DN}}>{pct(v.fch,v.tot)}%</td>
                    </tr>
                  ));
                })()}
              </tbody>
            </table>
          </div>
        </S>
      </>}

      {/* ═══ OUTRAS CATEGORIAS ═══ */}
      {tab===3&&<>
        <div style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:16}}>
          {["Substituição","Demanda Assistencial","Extra","Pendência","MFC","Retaguarda"].map(c=>{
            const t=cn(D,x=>x.c===c), f=cn(D,x=>x.c===c&&x.f===1);
            const doneC=D.filter(x=>x.c===c&&x.s==="5. Done");
            const sls=doneC.filter(x=>x.ss>0).map(x=>x.ss);
            return <K key={c} label={c==="Demanda Assistencial"?"Dem. Assist.":c} value={`${f}/${t}`} sub={`${pct(f,t)}%${sls.length?` · SLA sel ${av(sls)}d`:""}`} color={t?f/t>=.6?OK:f/t>=.3?WN:DN:MT}/>;
          })}
        </div>
        <S title="Especialidades — Sub. + Dem. Assist.">
          {(()=>{
            const sd=D.filter(x=>["Substituição","Demanda Assistencial"].includes(x.c));
            const g={};sd.forEach(x=>{if(!g[x.e])g[x.e]={fechadas:0,abertas:0};if(x.f===1)g[x.e].fechadas++;else if(x.f!==2)g[x.e].abertas++;});
            const dd=Object.entries(g).map(([k,v])=>({name:k.length>25?k.slice(0,23)+"..":k,...v})).sort((a,b)=>(b.fechadas+b.abertas)-(a.fechadas+a.abertas));
            return <Box h={Math.max(200,dd.length*24)}>
              <BarChart data={dd} layout="vertical" margin={{left:160,right:50}}>
                <XAxis type="number" tick={{fontSize:10}}/><YAxis dataKey="name" type="category" tick={{fontSize:9}} width={160}/>
                <Tooltip content={<CT/>}/>
                <Bar dataKey="fechadas" name="Fechadas" stackId="a" fill={M}/>
                <Bar dataKey="abertas" name="Abertas" stackId="a" fill="#94a3b8" radius={[0,4,4,0]}/>
              </BarChart>
            </Box>;
          })()}
        </S>
        <S title="SLA por Categoria (vagas Done)">
          <div style={{background:"#fff",borderRadius:12,padding:16,border:`1px solid ${LG}`}}>
            <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
              <thead><tr style={{borderBottom:`2px solid ${M}`}}>
                <th style={{textAlign:"left",padding:"6px 8px"}}>Categoria</th>
                <th style={{textAlign:"center",padding:"6px 8px"}}>SLA Seleção</th>
                <th style={{textAlign:"center",padding:"6px 8px"}}>SLA Ativação</th>
                <th style={{textAlign:"center",padding:"6px 8px"}}>N Done</th>
              </tr></thead>
              <tbody>
                {["Substituição","Demanda Assistencial","Extra","Pendência","MFC","Retaguarda"].map(c=>{
                  const doneC=D.filter(x=>x.c===c&&x.s==="5. Done");
                  const sls=doneC.filter(x=>x.ss>0).map(x=>x.ss);
                  const sle=doneC.filter(x=>x.se>0).map(x=>x.se);
                  return <tr key={c} style={{borderBottom:`1px solid ${LG}`}}>
                    <td style={{padding:"6px 8px",fontWeight:600}}>{c}</td>
                    <td style={{textAlign:"center"}}>{sls.length?`${av(sls)}d`:"—"}</td>
                    <td style={{textAlign:"center"}}>{sle.length?`${av(sle)}d`:"—"}</td>
                    <td style={{textAlign:"center",fontWeight:700}}>{doneC.length}</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </S>
      </>}

      {/* ═══ SLA ATIVAÇÃO ═══ */}
      {tab===4&&<>
        <div style={{fontSize:12,color:MT,marginBottom:16}}>SLAs das etapas do pipeline de ativação</div>
        <div style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:16}}>
          <K label="Em Formulário" value={m.etapaSLA["1. Formulário"]?.count||0} sub="vagas paradas" color={DN}/>
          <K label="Em Contrato" value={m.etapaSLA["2. Contrato"]?.count||0}/>
          <K label="Confirm. Pré Onb." value={m.etapaSLA["3. Confirm. Pré Onb."]?.count||0}/>
          <K label="Em Onboarding" value={m.etapaSLA["4. Onboarding"]?.count||0}/>
        </div>

        <S title="Dias na etapa — vagas em ativação">
          <div style={{background:"#fff",borderRadius:12,padding:16,border:`1px solid ${LG}`}}>
            <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
              <thead><tr style={{borderBottom:`2px solid ${M}`}}>
                <th style={{textAlign:"left",padding:"8px"}}>Etapa</th>
                <th style={{textAlign:"center",padding:"8px"}}>Qtd</th>
                <th style={{textAlign:"center",padding:"8px"}}>SLA Médio</th>
                <th style={{textAlign:"center",padding:"8px"}}>SLA Mediana</th>
                <th style={{textAlign:"center",padding:"8px"}}>SLA Máximo</th>
              </tr></thead>
              <tbody>
                {["1. Formulário","2. Contrato","3. Confirm. Pré Onb.","4. Onboarding"].map(et=>{
                  const data=m.etapaSLA[et]||{count:0,avg:0,med:0,max:0};
                  return <tr key={et} style={{borderBottom:`1px solid ${LG}`,cursor:"pointer"}} onClick={()=>openDrawer(et,d=>d.s==="5. Ativação"&&d.et===et)} onMouseEnter={e=>e.currentTarget.style.background=OW} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                    <td style={{padding:"8px",fontWeight:600}}>{et}</td>
                    <td style={{textAlign:"center",fontWeight:700,color:M}}>{data.count}</td>
                    <td style={{textAlign:"center",color:data.avg>15?DN:data.avg>7?WN:OK,fontWeight:700}}>{data.avg?`${data.avg}d`:"—"}</td>
                    <td style={{textAlign:"center"}}>{data.med?`${data.med}d`:"—"}</td>
                    <td style={{textAlign:"center",color:data.max>20?DN:MT}}>{data.max?`${data.max}d`:"—"}</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </S>

        <S title="Vagas em Formulário — detalhe (maior gargalo)">
          <div style={{background:"#fff",borderRadius:12,padding:16,border:`1px solid ${LG}`}}>
            {D.filter(x=>x.s==="5. Ativação"&&x.et==="1. Formulário").sort((a,b)=>(b.se||0)-(a.se||0)).map((x,i)=>(
              <div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 10px",borderBottom:`1px solid ${LG}`}}>
                <div><div style={{fontWeight:700,fontSize:12}}>{x.hs}</div><div style={{fontSize:10,color:MT}}>{x.e} · {x.rg} · {x.r}</div></div>
                <div style={{textAlign:"right"}}><div style={{fontWeight:800,fontSize:14,color:x.se>15?DN:x.se>7?WN:OK}}>{x.se||"?"}d</div><div style={{fontSize:9,color:MT}}>desde forms</div></div>
              </div>
            ))}
          </div>
        </S>

        <S title="Aging — vagas em ativação AGORA">
          {(()=>{
            const ativNow=D.filter(x=>x.s==="5. Ativação"&&x.se>0).sort((a,b)=>b.se-a.se);
            const etColors={"1. Formulário":"#dc2626","2. Contrato":"#f59e0b","3. Confirm. Pré Onb.":"#3b82f6","4. Onboarding":"#8b5cf6"};
            return <div style={{background:"#fff",borderRadius:12,padding:16,border:`1px solid ${LG}`}}>
              <div style={{display:"flex",gap:12,marginBottom:12,flexWrap:"wrap"}}>
                {Object.entries(etColors).map(([k,c])=><div key={k} style={{display:"flex",alignItems:"center",gap:4,fontSize:10}}><div style={{width:8,height:8,borderRadius:2,background:c}}/>{k}</div>)}
              </div>
              <ResponsiveContainer width="100%" height={Math.max(200,ativNow.length*26)}>
                <BarChart data={ativNow.map(x=>({name:x.hs?.split(" ").slice(0,2).join(" ")||"?",dias:x.se,et:x.et,esp:x.e}))} layout="vertical" margin={{left:130,right:40}}>
                  <XAxis type="number" tick={{fontSize:10}}/>
                  <YAxis dataKey="name" type="category" tick={{fontSize:10}} width={130}/>
                  <Tooltip content={({active,payload})=>{
                    if(!active||!payload?.length)return null;
                    const d=payload[0]?.payload;
                    return <div style={{background:"#fff",border:`1px solid ${LG}`,borderRadius:8,padding:"8px 12px",fontSize:12,boxShadow:"0 2px 8px rgba(0,0,0,.08)"}}>
                      <div style={{fontWeight:700,color:BM}}>{d?.name}</div>
                      <div style={{color:MT}}>{d?.esp}</div>
                      <div style={{marginTop:4}}><b>{d?.dias}d</b> · {d?.et}</div>
                    </div>;
                  }}/>
                  <Bar dataKey="dias" name="Dias" radius={[0,5,5,0]}>
                    {ativNow.map((x,i)=><Cell key={i} fill={etColors[x.et]||MT}/>)}
                    <LabelList dataKey="dias" position="right" formatter={v=>`${v}d`} style={{fontSize:10,fontWeight:700,fill:BM}}/>
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>;
          })()}
        </S>

        <S title="Distribuição SLA Ativação — vagas Done (benchmark)">
          {(()=>{
            const sle=D.filter(x=>x.s==="5. Done"&&x.se>0).map(x=>x.se);
            const bk={"1-5":0,"6-10":0,"11-15":0,"16-20":0,"21-30":0,"31+":0};
            sle.forEach(v=>{if(v<=5)bk["1-5"]++;else if(v<=10)bk["6-10"]++;else if(v<=15)bk["11-15"]++;else if(v<=20)bk["16-20"]++;else if(v<=30)bk["21-30"]++;else bk["31+"]++;});
            const dd=Object.entries(bk).map(([k,v])=>({name:k+"d",value:v}));
            return <Box h={200}>
              <BarChart data={dd}><XAxis dataKey="name" tick={{fontSize:10}}/><YAxis tick={{fontSize:10}}/><Tooltip content={<CT/>}/>
                <Bar dataKey="value" name="Vagas" fill={M} radius={[5,5,0,0]}>
                  <LabelList dataKey="value" position="top" style={{fontSize:10,fontWeight:700,fill:BM}}/>
                </Bar>
              </BarChart>
            </Box>;
          })()}
        </S>
      </>}

      {/* ═══ INSIGHTS ═══ */}
      {tab===5&&<div style={{display:"grid",gap:10,maxWidth:680}}>
        {[
          {i:"📋",t:`${cn(D,x=>x.et==="1. Formulário")} vagas paradas em Formulário`,d:"Maior gargalo do pipeline. Automação via IA conversacional seria alto impacto."},
          {i:"📊",t:`Planning RMSP: ${m.pRMf}/${m.pRM} (${pct(m.pRMf,m.pRM)}%)`,d:"Execução abaixo de SP. Tabela Região x Status mostra onde estão os gaps."},
          {i:"🏆",t:`Laiza: ${cn(D,x=>x.r==="Laiza"&&!["5. Done","6. Cancelada","7. Standby"].includes(x.s))} vagas ativas`,d:"Concentração de workload — especialmente vagas complexas em RMSP."},
          {i:"⚡",t:"Retaguarda → comunidade: SLA Ativação de 1 dia",d:"Converter retaguarda em comunidade continua sendo o caminho mais eficiente."},
          {i:"🗺️",t:`${m.stby} vagas em standby`,d:"Concentradas em Diadema, Taboão, Mauá e Suzano."},
        ].map((x,i)=>(
          <div key={i} style={{background:"#fff",borderRadius:12,padding:14,display:"flex",gap:10,border:`1px solid ${LG}`}}>
            <div style={{fontSize:20,flexShrink:0}}>{x.i}</div>
            <div><div style={{fontWeight:700,fontSize:12,marginBottom:2}}>{x.t}</div><div style={{color:MT,fontSize:11,lineHeight:1.5}}>{x.d}</div></div>
          </div>
        ))}
      </div>}
    </div>
  );
}
