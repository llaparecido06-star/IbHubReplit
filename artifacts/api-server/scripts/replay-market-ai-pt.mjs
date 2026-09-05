import {createClient} from "@supabase/supabase-js";import crypto from "node:crypto";import {writeFile} from "node:fs/promises";
const admin=createClient(process.env.EXPO_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});const runId=crypto.randomUUID(),email="market-pt-battery-"+runId+"@example.invalid",password=crypto.randomUUID()+"Aa1!";const base="http://127.0.0.1:8080/api",focus=process.env.FOCUS||"all";let uid;const results=[],failures=[];
function check(ok,label,detail){if(!ok)failures.push({label,detail});}
try{const created=await admin.auth.admin.createUser({email,password,email_confirm:true});if(created.error)throw created.error;uid=created.data.user.id;await new Promise(r=>setTimeout(r,500));await admin.from("profiles").upsert({id:uid,user_id:uid,full_name:"Bateria PT",username:"market-pt-battery-"+runId.slice(0,8),plan:"business",is_admin:true,welcome_email_sent_at:new Date().toISOString(),lang:"pt-BR"},{onConflict:"id"});await admin.from("ai_ia_credits").upsert({user_id:uid,credits_remaining:100,credits_total:100,period_start:new Date().toISOString(),updated_at:new Date().toISOString(),one_time_credits:0},{onConflict:"user_id"});const client=createClient(process.env.EXPO_PUBLIC_SUPABASE_URL,process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,{auth:{persistSession:false}}),signed=await client.auth.signInWithPassword({email,password});if(signed.error)throw signed.error;const token=signed.data.session.access_token,headers={"content-type":"application/json",authorization:"Bearer "+token},filtros={pais:"Brasil",direcao:"importacao",periodo:"3",produtos:[]};
async function credits(){const r=await fetch(base+"/market-ai/credits",{headers});return (await r.json()).credits_remaining;}
async function ask(id,question,session_id=null,expect={}){const before=await credits(),r=await fetch(base+"/market-ai/chat",{method:"POST",headers,body:JSON.stringify({question,session_id,lang:"pt-BR",filtros})}),b=await r.json(),after=await credits(),answer=String(b.answer||b.error||"");const row={id,question,status:r.status,before,after,delta:after-before,session_id:b.session_id,answer};results.push(row);check(r.status===200,id+": HTTP 200",r.status);if(expect.data===true)check(!/NÃO ENCONTRADO|não está claro|especifique|confirme/i.test(answer),id+": deveria retornar dados",answer.slice(0,400));if(expect.clarify===true){check(/não está claro|não existe nesta base|especifique|confirme|qual.*(?:recorte|dimensão|informação)|preciso.*(?:contexto|detalhe|saber)/i.test(answer),id+": deveria esclarecer",answer.slice(0,500));check(!/NÃO ENCONTRADO/i.test(answer),id+": não pode alegar vazio sem contexto",answer.slice(0,300));}if(expect.empty===true)check(/NÃO ENCONTRADO/i.test(answer),id+": deveria ser vazio real",answer.slice(0,400));if(expect.contains)for(const x of expect.contains)check(answer.toLocaleLowerCase("pt-BR").includes(x.toLocaleLowerCase("pt-BR")),id+": resposta deve conter "+x,answer.slice(0,500));if(expect.notContains)for(const x of expect.notContains)check(!answer.toLocaleLowerCase("pt-BR").includes(x.toLocaleLowerCase("pt-BR")),id+": resposta não pode conter "+x,answer.slice(0,500));if(expect.delta!=null)check(row.delta===expect.delta,id+": variação de crédito "+expect.delta,row.delta);console.log(JSON.stringify({id,status:r.status,delta:row.delta,failures:failures.length}));return b.session_id;}
if(focus==="toscana"){
let t=await ask("toscana-regioes","quais as principais regiões da Italia?",null,{data:true,contains:["regiao","ITÁLIA"],delta:-1});
t=await ask("toscana-doc","quais as doc da Toscana?",t,{data:true,contains:["doc","Toscana"],delta:-1});
t=await ask("toscana-tipos","quais os tipos de vinho da Toscana?",t,{data:true,contains:["doc","Toscana"],delta:-1});
await ask("toscana-ranking-doc","Ranquear os principais DOC da região da Toscana",t,{data:true,contains:["doc","Toscana"],delta:-1});
}else if(focus==="geography-closure"){
await ask("piemonte-doc","Quais os principais DOC da região do Piemonte?",null,{data:true,contains:["doc","Piemonte"],delta:-1});
await ask("barolo-rotulos","Quais os principais rótulos do DOC Barolo?",null,{data:true,contains:["rótulo","Barolo"],delta:-1});
await ask("chianti-distribuidores","Quais distribuidores trabalham com vinhos do DOC Chianti?",null,{data:true,contains:["distribuidor","Chianti"],delta:-1});
await ask("brunello-regioes","Em quais regiões aparecem vinhos do DOC Brunello?",null,{data:true,contains:["regiao","Brunello"],delta:-1});
await ask("puglia-doc-volume","Quais os principais DOC da região da Puglia por volume?",null,{data:true,contains:["doc","Puglia","volume"],delta:-1});
let g=await ask("portugal-regioes","Quais as principais regiões de Portugal?",null,{data:true,contains:["regiao","PORTUGAL"],delta:-1});
await ask("alentejo-doc-followup","E quais os principais DOC da região do Alentejo?",g,{data:true,contains:["doc","Alentejo","PORTUGAL"],delta:-1});
}else if(focus==="france-doc"){
await ask("bordeaux-doc","Quais os principais DOC da região de Bordeaux?",null,{empty:true,contains:["doc","Bordeaux"],delta:0});
await ask("chablis-rotulos","Quais os principais rótulos do DOC Chablis?",null,{data:true,contains:["rótulo","Chablis"],delta:-1});
await ask("chablis-regioes","Em quais regiões aparecem vinhos do DOC Chablis?",null,{data:true,contains:["regiao","Chablis"],delta:-1});
await ask("chablis-distribuidores","Quais distribuidores trabalham com vinhos do DOC Chablis?",null,{data:true,contains:["distribuidor","Chablis"],delta:-1});
}else if(focus==="portugal-region-doc"){
let p=await ask("portugal-regioes","Quais as principais regiões de Portugal?",null,{data:true,contains:["regiao","PORTUGAL"],delta:-1});
await ask("alentejo-doc-followup","E quais os principais DOC da região do Alentejo?",p,{empty:true,contains:["doc","Alentejo","PORTUGAL"],delta:0});
await ask("portugal-regiao-doc","Quais as principais regiões e DOC de Portugal?",null,{data:true,contains:["regiao","doc","PORTUGAL"],delta:-1});
await ask("douro-doc","Quais os principais DOC da região do Douro em Portugal?",null,{data:true,contains:["doc","Douro","PORTUGAL"],delta:-1});
await ask("ruby-regioes","Em quais regiões aparecem vinhos do DOC Ruby de Portugal?",null,{data:true,contains:["regiao","Ruby","PORTUGAL"],delta:-1});
}else if(focus==="uva-closure"){
let u=await ask("uva-chile","Quais as principais uvas dos vinhos do Chile?",null,{data:true,contains:["uva","CHILE"],delta:-1});
await ask("uva-argentina-followup","E da Argentina?",u,{data:true,contains:["uva","ARGENTINA"],delta:-1});
await ask("uva-america-sul-volume","Quais as principais uvas dos vinhos da América do Sul por volume?",null,{data:true,contains:["uva","volume"],delta:-1});
await ask("uva-europa-indisponivel","Quais as principais uvas dos vinhos da Europa?",null,{clarify:true,delta:0});
await ask("malbec-distribuidores","Quais distribuidores trabalham com Malbec da Argentina?",null,{data:true,contains:["distribuidor","Malbec","ARGENTINA"],delta:-1});
await ask("cabernet-produtores","Quais produtores trabalham com Cabernet Sauvignon do Chile?",null,{data:true,contains:["produtor","Cabernet Sauvignon","CHILE"],delta:-1});
}else if(focus==="tignanello-conversation"){
let c=await ask("toscana-doc","quais os principais doc da Toscana?",null,{data:true,contains:["doc","Toscana","ITÁLIA"],delta:-1});
c=await ask("apenas-vinho","filtar apenas vinho",c,{data:true,contains:["categoria = VINHOS"],notContains:["tipo = VINHO"],delta:-1});
c=await ask("chianti-rotulos","principais rótulos de Chianti",c,{data:true,contains:["rótulo","Chianti","ITÁLIA"],delta:-1});
c=await ask("tignanello-doc","quais os doc de Tignanello?",c,{data:true,contains:["doc","Tignanello","ITÁLIA"],delta:-1});
await ask("tignanello-importador","Qual o importador de Tignanello",c,{data:true,contains:["distribuidor","Tignanello","ITÁLIA","Toscana"],delta:-1});
}else if(focus==="gran-reserva-label-contains"){
await ask("gran-reserva-chile","quais os principais rótulos Gran Reserva do Chile?",null,{data:true,contains:["rótulo","Gran Reserva","CHILE"],notContains:["CYT RESERVADO","CHILANO","DON MELCHOR"],delta:-1});
const rankedLabels=results.at(-1).answer.split("\n").map(line=>line.trim()).filter(line=>/^\d+\.\s+/.test(line));
check(rankedLabels.length>0,"gran-reserva-chile: deve retornar linhas de ranking",results.at(-1).answer.slice(0,500));
for(const line of rankedLabels)check(line.toLocaleLowerCase("pt-BR").includes("gran reserva"),"gran-reserva-chile: todo rótulo deve conter Gran Reserva",line);
}else if(focus==="last-12h-regressions"){
await ask("contri-analysis-years","faça uma analise do produtor Contri em 2025 e 2026",null,{data:true,contains:["produtores = CONTRI","## 2025","## 2026","NOVO CONTINENTE"],notContains:["VINA CONCHA Y TORO"],delta:-1});
let role=await ask("contri-label-start","quais os distribuidores da marca Contri",null,{data:true,contains:["produtores = CONTRI"],notContains:["rótulos = CONTRI"],delta:-1});
await ask("contri-role-correction","filtrar contri como produtor",role,{data:true,contains:["produtores = CONTRI","GANESH"],notContains:["rótulos = CONTRI"],delta:0});
let years=await ask("contri-distributors","quais os principais distribuidores do produtor Contri",null,{data:true,contains:["produtores = CONTRI","NOVO CONTINENTE"],delta:-1});
years=await ask("contri-only-2026","apenas 2026",years,{data:true,contains:["2026","produtores = CONTRI"],notContains:["FILTRO NÃO SUPORTADO"],delta:-1});
await ask("contri-split-years","separar 2024, 2025 e 2026",years,{data:true,contains:["## 2024","## 2025","## 2026","produtores = CONTRI"],notContains:["FILTRO NÃO SUPORTADO"],delta:-1});
await ask("mistral-analysis","faça uma analise completa sobre as importações da Mistral",null,{data:true,contains:["distribuidores = MISTRAL","CATENA ZAPATA"],notContains:["VCT BRASIL","## 2."],delta:-1});
}else{
if(focus==="all")await ask("sem-contexto","Qual a evolução?",null,{clarify:true,delta:0});
let s=await ask("cantu-base","Quais vinícolas chilenas trabalham com Cantu em 2024 por volume?",null,{data:true,contains:["Cantu","Chile"],delta:-1});s=await ask("cantu-crescimento","Qual o crescimento nos últimos anos?",s,{data:true,contains:["Cantu","Chile"],delta:-1});await ask("cantu-evolucao","E a evolução?",s,{data:true,contains:["Cantu","Chile"],delta:-1});
if(focus==="all"){
await ask("regiao-doc","Qual a evolução de 2024 x 2025 e 2025 x 2026 das importações da região e DOC da Itália do importador Zona Sul",null,{data:true,contains:["regiao","doc","2024","2025","2026"],delta:-1});
await ask("uva-america-sul","Quais são as principais uvas dos vinhos argentinos importados pelo Brasil?",null,{data:true,contains:["uva","ARGENTINA"],delta:-1});
await ask("regiao-america-sul-indisponivel","Quais são as regiões dos vinhos chilenos?",null,{clarify:true,delta:0});
await ask("regiao-europa","Quais são as principais regiões dos vinhos italianos?",null,{data:true,contains:["regiao","ITÁLIA"],delta:-1});
await ask("uva-europa-indisponivel","Quais são as principais uvas dos vinhos italianos?",null,{clarify:true,delta:0});
await ask("verbo-tem","Quais vinhos italianos o importador Zona Sul tem?",null,{data:true,contains:["ZONA SUL","ITÁLIA"],notContains:["ZONA SUL TEM"],delta:-1});
let z=await ask("pelo-zona-sul","Quais as importações de vinhos italianos pelo Zona Sul?",null,{data:true,contains:["ZONA SUL","ITÁLIA"],delta:-1});await ask("correcao-zona-sul","Zona Sul é distribuidor",z,{data:true,contains:["ZONA SUL","ITÁLIA"],delta:0});
await ask("vazio-real","Quais são os importadores dos vinhos Gimenez Mendez?",null,{empty:true,delta:0});
}
}
const failedCaseCount=new Set(failures.map(failure=>failure.label.split(":")[0])).size;const report={run_id:runId,summary:{total:results.length,passed:results.length-failedCaseCount,failed_cases:failedCaseCount,failures:failures.length},failures,results:results.map(({answer,...r})=>({...r,answer_preview:answer.slice(0,900)}))};console.log(JSON.stringify(report.summary));if(failures.length)console.log(JSON.stringify(failures,null,2));const reportName=focus==="all"?"market-ai-pt-battery-2026-09-04.json":`market-ai-pt-${focus}-2026-09-04.json`;await writeFile("../../reports/"+reportName,JSON.stringify(report,null,2));}
finally{if(uid){const q=await admin.from("market_ai_sessions").select("id").eq("user_id",uid),ids=(q.data||[]).map(x=>x.id);if(ids.length){await admin.from("ai_credit_usage_log").delete().in("session_id",ids);await admin.from("market_ai_messages").delete().in("session_id",ids);await admin.from("market_ai_sessions").delete().in("id",ids);}await admin.from("ai_credit_usage_log").delete().eq("user_id",uid);await admin.from("ai_ia_credits").delete().eq("user_id",uid);await admin.from("profiles").delete().or("id.eq."+uid+",user_id.eq."+uid);const deleted=await admin.auth.admin.deleteUser(uid);if(deleted.error)throw deleted.error;}}
