import {pipeline} from "@huggingface/transformers"; import fs from "fs";
const M={mini:["Xenova/paraphrase-multilingual-MiniLM-L12-v2","mean","",""],bge:["Xenova/bge-m3","cls","",""],qwen:["onnx-community/Qwen3-Embedding-0.6B-ONNX","last_token","Instruct: Given a search query, retrieve relevant notes\nQuery:",""]};
// [notiță, căutare spusă altfel, fără cuvinte comune pe cât se poate]
const P=[
["Chiria se plătește pe 5 ale lunii, în contul proprietarului.","când trebuie să dau banii pentru locuință"],
["Mașina are ITP valabil până în martie 2027.","până când pot circula legal cu autoturismul"],
["Dr. Ionescu mi-a schimbat programarea pentru joi la 10.","la ce oră merg la medic"],
["Parola de la router este lipită sub cutia lui.","unde găsesc codul de internet"],
["Clientul Rampe SRL a cerut discount de 10% la montaj.","cine vrea reducere la instalare"],
["Am trimis oferta către Primăria Ploiești, aștept răspuns până vineri.","ce propunere comercială e în așteptare"],
["Articolul despre turism accesibil iese în numărul din februarie al revistei.","când publicăm materialul despre călătorii pentru persoane cu dizabilități"],
["Factura 1284 nu a fost încasată, scadența a trecut de 12 zile.","cine îmi datorează bani"],
["Laptopul face zgomot de la ventilator, de dus la service.","ce aparat trebuie reparat"],
["Mama împlinește 70 de ani pe 14 mai.","aniversarea unui părinte"],
["Pentru aplicație folosim Groq la conversații și Luna la imagini.","ce modele de inteligență artificială rulează"],
["Declarația unică se depune până la 25 mai.","termen la impozite pentru persoană fizică autorizată"],
["Zborul spre Cluj pleacă la 06:40 din Otopeni.","la ce oră decolez dimineața"],
["Contractul cu tipografia expiră la finalul lui iunie.","când se termină înțelegerea cu cei care imprimă revista"],
["Interfonul de la intrare nu merge pentru cititorul de ecran.","problemă de accesibilitate la ușa blocului"],
["Unitatea protejată din Iași produce ambalaje de carton.","firmă care angajează persoane cu handicap și face cutii"],
["Backupul telefonului se face duminica noaptea.","când se salvează copia de siguranță"],
["Am promis Elenei că îi trimit fotografiile de la eveniment.","ce trebuie să livrez unei colege"],
["Nu mai comandăm de la furnizorul vechi, întârzie mereu.","de la cine să nu mai cumpărăm"],
["Rețeta de ciorbă a bunicii: leuștean la final, fără oțet.","cum gătesc supa acră de familie"],
["Ședința cu echipa s-a mutat pe Google Meet.","unde ținem întâlnirea online"],
["Bugetul lunar pentru inteligență artificială este de 6 euro.","cât îmi permit să cheltuiesc pe AI"],
["Site-ul Etichal are contrast slab la butonul de contact.","ce e greu de citit pe pagina web"],
["Cheia de rezervă este la vecinul de la etajul doi.","cine mă ajută dacă rămân pe dinafară"],
["Licitația pentru rampe la școli se închide pe 9 ianuarie.","până când depunem dosarul la achiziția publică"],
["Pisica are vaccinul programat luna viitoare.","când merge animalul la veterinar"],
["Am renunțat la abonamentul de sală din noiembrie.","mai plătesc pentru antrenamente?"],
["Imprimanta cere cartuș negru.","ce consumabile lipsesc la birou"],
["Legea 448 cere 4% angajați cu handicap la firmele peste 50 de oameni.","obligația de angajare pentru companii mari"],
["Muzica pentru podcast trebuie să fie fără drepturi de autor.","ce condiții are coloana sonoră"]];
const [id,pool,qp,dp]=M[process.argv[2]]; const t0=Date.now();
const e=await pipeline("feature-extraction",id,{dtype:"q8"}); const load=Date.now()-t0;
const emb=async t=>{const o=[];for(const x of t)o.push((await e(x,{pooling:pool,normalize:true})).tolist()[0]);return o};
const D=await emb(P.map(p=>dp+p[0])); const t1=Date.now(); const Q=await emb(P.map(p=>qp+p[1])); const ms=(Date.now()-t1)/P.length;
let h1=0,h3=0,mrr=0; const miss=[];
Q.forEach((q,i)=>{const r=D.map((d,j)=>[d.reduce((s,v,k)=>s+v*q[k],0),j]).sort((a,b)=>b[0]-a[0]).findIndex(x=>x[1]===i)+1;h1+=r===1;h3+=r<=3;mrr+=1/r;if(r>3)miss.push(P[i][1]+" #"+r)});
const rss=Math.round(+fs.readFileSync("/proc/self/status","utf8").match(/VmHWM:\s+(\d+)/)[1]/1024);
console.log(`REZULTAT ${process.argv[2]} ${id}: primul ${h1}/${P.length}, primele 3 ${h3}/${P.length}, MRR ${(mrr/P.length).toFixed(3)}, ${ms.toFixed(0)} ms/căutare, memorie ${rss} MB, pornire ${(load/1000).toFixed(1)} s`);console.log("RATATE",miss.join(" | "));
