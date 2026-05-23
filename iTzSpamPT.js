(function () {
  'use strict';

  const PP_PER_TRADE     = 10;
  const MIN_TRADE        = 10000;
  const TRADER_CARRY     = 1000;
  const TRADER_MIN_SPEED = 6;    // min/campo
  const MAX_TRAVEL_MIN   = 120;  // 2 horas
  const MIN_RESERVE      = 10000;

  const resName = { wood: "Mad.", stone: "Arg.", iron: "Fer." };
  const resIcon = { wood: "🌲", stone: "🧱", iron: "⚙️" };

  const BUILDING_MODEL_CODE = "EAEAAQkBCgEMBQ0FDgUQCgAJDwUNAQ0BDAEMAQ4BDQENAQwBDgEMAQwBDQEOAQ4BDgENAQ0BDAEMARABEAENAQ4BDwEMAQ0BDgEQAQwBDQEOAQABAAEAAQABAAELBQEFCAUCBQwBDwEPAQ8BDwEOAQ4BEAEQAQsFDAENAQ0BDAEOARABEAEPCgABAAEAAQABAAEQAxAFDwENAQwBDQEMAQ4BDQEMAQ4BDwEBBQIFAQUIBQMFDwEIBQgFBwEPAhAFDAENAQ4BDQEMAQ4BDQEMAQ4BDQEMAQ4BDQEMAQ4BDwUBBQIFAQUCBQMKCwUOAQwBDQEOAQ0BDAEOAQ0BDAEOAQ0BDAEOAQ0BDgEMAQ4BEhQLBQ8BBAb0gICAVG9wMfSAgIA0";

  const ID_TO_BUILDING = {
    0:"main",1:"barracks",2:"stable",3:"garage",4:"church",
    5:"church_f",6:"watchtower",7:"snob",8:"smith",9:"place",
    10:"statue",11:"market",12:"wood",13:"stone",14:"iron",
    15:"farm",16:"storage",17:"hide",18:"wall"
  };
  const MAX_LEVELS = {
    main:30,barracks:25,stable:20,garage:15,church:3,church_f:1,
    watchtower:20,snob:1,smith:20,place:1,statue:1,market:25,
    wood:30,stone:30,iron:30,farm:30,storage:30,hide:10,wall:20
  };
  const BUILDING_NAMES = {
    main:"Edifício principal",barracks:"Quartel",stable:"Estábulo",
    garage:"Oficina",church:"Igreja",church_f:"Igreja (1ª)",
    watchtower:"Torre de vigia",snob:"Academia",smith:"Ferreiro",
    place:"Praça",statue:"Estátua",market:"Mercado",
    wood:"Bosque",stone:"Poço de Argila",iron:"Mina de Ferro",
    farm:"Fazenda",storage:"Armazém",hide:"Esconderijo",wall:"Muralha"
  };
  const IGNORE_BUILDINGS = ["church","church_f"];

  function decodeModel() {
    const bytes = [...atob(BUILDING_MODEL_CODE)].map(c => c.charCodeAt(0));
    const model = {};
    for (let i = 0; i < bytes.length - 1; i += 2) {
      if (bytes[i] === 244) break;
      const name = ID_TO_BUILDING[bytes[i]];
      if (!name || IGNORE_BUILDINGS.includes(name)) continue;
      model[name] = Math.min((model[name] || 0) + bytes[i+1], MAX_LEVELS[name] || 30);
    }
    return model;
  }

  const MODEL       = decodeModel();
  const MODEL_TOTAL = Object.values(MODEL).reduce((s, v) => s + v, 0);

  function dist(x1, y1, x2, y2) {
    return Math.sqrt(Math.pow(x2-x1,2) + Math.pow(y2-y1,2));
  }

  function travelTime(x1, y1, x2, y2) {
    return Math.round(dist(x1,y1,x2,y2) * TRADER_MIN_SPEED);
  }

  function tradersNeeded(wood, stone, iron) {
    return Math.ceil((wood + stone + iron) / TRADER_CARRY);
  }

  // ─── Extrair BuildingMain.buildings da página ─────────────────
  // CORRIGIDO: regex mais permissivo que tolera espaços/newlines entre
  // BuildingMain.buildings = {...}  e  BuildingMain.init()
  function extractBuildingData(html) {
    const match = html.match(/BuildingMain\.buildings\s*=\s*(\{[\s\S]+?\});\s*(?:\n\s*)*BuildingMain\.init/);
    if (match) {
      try { return JSON.parse(match[1]); } catch(e) {}
    }
    // fallback: procurar o bloco JSON directamente no texto
    const idx = html.indexOf('BuildingMain.buildings = ');
    if (idx === -1) return null;
    const start = html.indexOf('{', idx);
    if (start === -1) return null;
    // encontrar o } de fecho usando contagem de profundidade
    let depth = 0, i = start;
    for (; i < html.length; i++) {
      if (html[i] === '{') depth++;
      else if (html[i] === '}') { depth--; if (depth === 0) break; }
    }
    try { return JSON.parse(html.substring(start, i + 1)); } catch(e) { return null; }
  }

  // ─── Menu ────────────────────────────────────────────────────
  const menu = document.createElement("div");
  menu.style.cssText = `position:fixed;bottom:20px;right:20px;z-index:99999;display:flex;flex-direction:column;gap:8px;font-family:Arial,sans-serif;`;
  menu.innerHTML = `
    <div id="itz-toggle" style="background:#1a237e;color:#fff;border-radius:50px;padding:10px 18px;cursor:pointer;font-size:13px;font-weight:bold;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,0.3);user-select:none;">⚔️ iTzSpamPT</div>
    <div id="itz-buttons" style="display:none;flex-direction:column;gap:6px;">
      <button id="itz-btn-analyse"      style="background:#7b1fa2;color:#fff;border:none;border-radius:8px;padding:10px 16px;cursor:pointer;font-size:13px;font-weight:bold;box-shadow:0 2px 6px rgba(0,0,0,0.2);text-align:left;">📊 Analisar Conta</button>
      <button id="itz-btn-redistribute" style="background:#e65100;color:#fff;border:none;border-radius:8px;padding:10px 16px;cursor:pointer;font-size:13px;font-weight:bold;box-shadow:0 2px 6px rgba(0,0,0,0.2);text-align:left;">🚚 Redistribuir Recursos</button>
      <button id="itz-btn-rename"       style="background:#3355bb;color:#fff;border:none;border-radius:8px;padding:10px 16px;cursor:pointer;font-size:13px;font-weight:bold;box-shadow:0 2px 6px rgba(0,0,0,0.2);text-align:left;">🏘️ Renomear Aldeias</button>
      <button id="itz-btn-balance"      style="background:#2e7d32;color:#fff;border:none;border-radius:8px;padding:10px 16px;cursor:pointer;font-size:13px;font-weight:bold;box-shadow:0 2px 6px rgba(0,0,0,0.2);text-align:left;">⚖️ Balancear Recursos</button>
    </div>
  `;
  document.body.appendChild(menu);

  let menuOpen = false;
  document.getElementById("itz-toggle").addEventListener("click", () => {
    menuOpen = !menuOpen;
    document.getElementById("itz-buttons").style.display = menuOpen ? "flex" : "none";
  });

  // ─── ANALISADOR ───────────────────────────────────────────────
  document.getElementById("itz-btn-analyse").addEventListener("click", async () => {
    menuOpen = false;
    document.getElementById("itz-buttons").style.display = "none";
    await runAnalyser();
  });

  async function fetchOverviewData() {
    const villageId = game_data.village.id;
    const [r1, r2] = await Promise.all([
      fetch(`/game.php?village=${villageId}&screen=overview_villages&mode=prod&group=0&page=-1`),
      fetch(`/game.php?village=${villageId}&screen=overview_villages&mode=buildings&group=0&page=-1`),
    ]);
    const [t1, t2] = await Promise.all([r1.text(), r2.text()]);

    const doc1   = new DOMParser().parseFromString(t1, "text/html");
    const doc2   = new DOMParser().parseFromString(t2, "text/html");
    const table1 = [...doc1.querySelectorAll("table.vis")].find(t => t.querySelectorAll("tr").length > 10);
    const table2 = [...doc2.querySelectorAll("table.vis")].find(t => t.querySelectorAll("tr").length > 10);
    const prodRows  = [...(table1?.querySelectorAll("tr.nowrap") || [])];
    const buildRows = [...(table2?.querySelectorAll("tr.vrow")   || [])];

    const buildingsById = {};
    buildRows.forEach(row => {
      const id = row.id.replace("v_","");
      const b  = {};
      row.querySelectorAll("td[class*='b_']").forEach(td => {
        const cls = [...td.classList].find(c => c.startsWith("b_"));
        if (cls) b[cls.replace("b_","")] = parseInt(td.textContent.trim()) || 0;
      });
      buildingsById[id] = b;
    });

    const villages = prodRows.map(row => {
      const tds  = row.querySelectorAll("td");
      const id   = row.querySelector("[data-id]")?.dataset.id || "";
      const name = row.querySelector(".quickedit-label")?.dataset.text || "";

      const labelText  = row.querySelector(".quickedit-label")?.textContent?.trim() || "";
      const coordMatch = labelText.match(/\((\d+)\|(\d+)\)/);
      const x = coordMatch ? parseInt(coordMatch[1]) : 0;
      const y = coordMatch ? parseInt(coordMatch[2]) : 0;

      const points  = parseInt(tds[2]?.textContent.replace(/\./g,"").replace(/[^\d]/g,"")) || 0;
      const wood    = parseInt(tds[3]?.querySelector(".res.wood")?.textContent.replace(/\./g,"").replace(/[^\d]/g,""))  || 0;
      const stone   = parseInt(tds[3]?.querySelector(".res.stone")?.textContent.replace(/\./g,"").replace(/[^\d]/g,"")) || 0;
      const iron    = parseInt(tds[3]?.querySelector(".res.iron")?.textContent.replace(/\./g,"").replace(/[^\d]/g,""))  || 0;
      const storage = parseInt(tds[4]?.textContent.replace(/[^\d]/g,"")) || 1;

      const traderText   = tds[5]?.textContent.trim() || "0/0";
      const traderParts  = traderText.split("/");
      const tradersAvail = parseInt(traderParts[0]?.replace(/[^\d]/g,"")) || 0;
      const tradersTotal = parseInt(traderParts[1]?.replace(/[^\d]/g,"")) || 0;

      const farmText  = tds[6]?.textContent.trim() || "";
      const farmParts = farmText.split("/");
      const pop       = parseInt(farmParts[0]?.replace(/[^\d]/g,"")) || 0;
      const pop_max   = parseInt(farmParts[1]?.replace(/[^\d]/g,"")) || 0;

      // CORRIGIDO: hasQueue — verificar se há ícones de construção OU texto de tempo
      const constructionTd = tds[7];
      const hasQueue = constructionTd
        ? (constructionTd.querySelectorAll("img, .queue_icon, span.timer, a").length > 0
           || constructionTd.textContent.trim().length > 2)
        : false;
      const queueItems = [...(constructionTd?.querySelectorAll(".queue_icon img") || [])].map(img => img.title);

      const buildings = buildingsById[id] || {};
      const modelProgress = Object.entries(MODEL).reduce((s,[k]) => s + Math.min(buildings[k]||0, MODEL[k]), 0);
      const modelPct      = Math.round(modelProgress / MODEL_TOTAL * 100);
      const missingBuildings = Object.entries(MODEL)
        .filter(([k,target]) => (buildings[k]||0) < target)
        .map(([k,target]) => ({ key:k, name:BUILDING_NAMES[k], current:buildings[k]||0, target }));

      // PRIORIDADE FAZENDA: se pop ocupada > 80%, move fazenda para o topo
      const farmUrgent = pop_max > 0 && (pop / pop_max) > 0.80;
      if (farmUrgent) {
        const farmIdx = missingBuildings.findIndex(b => b.key === 'farm');
        if (farmIdx > 0) {
          const [farmEntry] = missingBuildings.splice(farmIdx, 1);
          missingBuildings.unshift(farmEntry);
        }
      }

      const maxRes = Math.max(wood, stone, iron);
      const criticalRes = [];
      if (maxRes > 0 && wood  < maxRes * 0.60) criticalRes.push("🌲 Madeira");
      if (maxRes > 0 && stone < maxRes * 0.60) criticalRes.push("🧱 Argila");
      if (maxRes > 0 && iron  < maxRes * 0.60) criticalRes.push("⚙️ Ferro");

      const fullRes = [];
      if (wood  > storage * 0.80) fullRes.push("🌲 Madeira");
      if (stone > storage * 0.80) fullRes.push("🧱 Argila");
      if (iron  > storage * 0.80) fullRes.push("⚙️ Ferro");

      return { id, name, x, y, points, wood, stone, iron, storage, tradersAvail, tradersTotal, pop, pop_max, hasQueue, queueItems, modelPct, missingBuildings, farmUrgent, buildings, criticalRes, fullRes };
    }).filter(v => v.id);

    return villages;
  }

  async function runAnalyser() {
    const loading = document.createElement("div");
    loading.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;`;
    loading.innerHTML = `<div style="background:#fff;border-radius:8px;padding:32px 48px;text-align:center;"><div style="font-size:18px;font-weight:bold;color:#333;margin-bottom:12px;">📊 A analisar conta...</div><div style="font-size:13px;color:#888;">A recolher dados...</div></div>`;
    document.body.appendChild(loading);

    const details = await fetchOverviewData();
    loading.remove();

    const noQueue     = details.filter(v => !v.hasQueue && v.modelPct < 100).sort((a,b) => a.modelPct - b.modelPct);
    const critical    = details.filter(v => v.criticalRes.length > 0);
    const fullStorage = details.filter(v => v.fullRes.length > 0);
    const notComplete = details.filter(v => v.modelPct < 100).sort((a,b) => a.modelPct - b.modelPct);
    const avgPct      = Math.round(details.reduce((s,v) => s + v.modelPct, 0) / details.length);

    const dist2 = [
      { label:'< 1k',   count: details.filter(v => v.points < 1000).length },
      { label:'1k–3k',  count: details.filter(v => v.points >= 1000 && v.points < 3000).length },
      { label:'3k–5k',  count: details.filter(v => v.points >= 3000 && v.points < 5000).length },
      { label:'5k–7k',  count: details.filter(v => v.points >= 5000 && v.points < 7000).length },
      { label:'7k–10k', count: details.filter(v => v.points >= 7000 && v.points < 10000).length },
      { label:'> 10k',  count: details.filter(v => v.points >= 10000).length },
    ];
    const maxDist2 = Math.max(...dist2.map(d => d.count));

    const panel = document.createElement("div");
    panel.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.75);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;font-size:13px;`;
    panel.innerHTML = `
      <div style="background:#fff;border-radius:8px;padding:24px;width:920px;max-height:92vh;overflow-y:auto;box-shadow:0 4px 24px rgba(0,0,0,0.3);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;">
          <h2 style="margin:0;font-size:18px;color:#333;">📊 Análise de Conta — ${game_data.player.name}</h2>
          <button id="btn-close" style="padding:6px 16px;border-radius:6px;border:1px solid #ccc;background:#fff;cursor:pointer;">✕ Fechar</button>
        </div>

        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:18px;">
          ${[
            { label:'Aldeias',        value:details.length,      color:'#3355bb' },
            { label:'Fila vazia',     value:noQueue.length,      color:noQueue.length>0?'#c62828':'#2e7d32' },
            { label:'Rec. críticos',  value:critical.length,     color:critical.length>0?'#c62828':'#2e7d32' },
            { label:'Armazém cheio',  value:fullStorage.length,  color:fullStorage.length>0?'#e65100':'#2e7d32' },
            { label:'Modelo (média)', value:avgPct+'%',          color:avgPct<80?'#e65100':'#2e7d32' },
          ].map(m => `
            <div style="background:#f9f9f9;border-radius:6px;padding:10px;text-align:center;border:1px solid #eee;">
              <div style="font-size:11px;color:#888;margin-bottom:4px;">${m.label}</div>
              <div style="font-size:20px;font-weight:bold;color:${m.color};">${m.value}</div>
            </div>
          `).join('')}
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:18px;">
          <div style="background:#f9f9f9;border-radius:6px;padding:14px;">
            <div style="font-weight:bold;color:#333;margin-bottom:12px;">📈 Distribuição por pontos</div>
            ${dist2.map(d => `
              <div style="margin-bottom:8px;">
                <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;">
                  <span style="color:#555;">${d.label}</span>
                  <span style="font-weight:bold;">${d.count} aldeias</span>
                </div>
                <div style="background:#e0e0e0;border-radius:4px;height:10px;">
                  <div style="background:#3355bb;border-radius:4px;height:10px;width:${maxDist2>0?Math.round(d.count/maxDist2*100):0}%;"></div>
                </div>
              </div>
            `).join('')}
          </div>

          <div style="background:#f9f9f9;border-radius:6px;padding:14px;">
            <div style="font-weight:bold;color:#333;margin-bottom:12px;">🏗️ Progresso face ao modelo</div>
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:10px;">
              ${[
                { label:'100%',   count:details.filter(v=>v.modelPct===100).length,              color:'#2e7d32' },
                { label:'75–99%', count:details.filter(v=>v.modelPct>=75&&v.modelPct<100).length, color:'#558b2f' },
                { label:'50–74%', count:details.filter(v=>v.modelPct>=50&&v.modelPct<75).length,  color:'#e65100' },
                { label:'25–49%', count:details.filter(v=>v.modelPct>=25&&v.modelPct<50).length,  color:'#c62828' },
                { label:'< 25%',  count:details.filter(v=>v.modelPct<25).length,                  color:'#b71c1c' },
                { label:'Média',  count:avgPct+'%',                                                color:'#3355bb' },
              ].map(m => `
                <div style="text-align:center;background:#fff;border-radius:4px;padding:8px;border:1px solid #eee;">
                  <div style="font-size:11px;color:#888;">${m.label}</div>
                  <div style="font-size:18px;font-weight:bold;color:${m.color};">${m.count}</div>
                </div>
              `).join('')}
            </div>
            ${notComplete.length > 0 ? `
              <div style="font-size:12px;color:#666;margin-bottom:6px;">5 mais atrasadas:</div>
              ${notComplete.slice(0,5).map(v => `
                <div style="display:flex;justify-content:space-between;align-items:center;padding:4px 0;border-bottom:1px solid #eee;font-size:12px;">
                  <span style="max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${v.name}</span>
                  <div style="display:flex;align-items:center;gap:8px;">
                    <div style="width:80px;background:#eee;border-radius:4px;height:6px;">
                      <div style="background:${v.modelPct<50?'#c62828':'#e65100'};border-radius:4px;height:6px;width:${v.modelPct}%;"></div>
                    </div>
                    <span style="font-weight:bold;color:${v.modelPct<50?'#c62828':'#e65100'};min-width:35px;">${v.modelPct}%</span>
                  </div>
                </div>
              `).join('')}
            ` : '<div style="color:#2e7d32;font-size:13px;">✅ Todas as aldeias no modelo!</div>'}
          </div>
        </div>

        <div style="font-weight:bold;color:#333;margin-bottom:10px;">🚨 Alertas</div>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:18px;">

          ${noQueue.length > 0 ? `
          <div style="background:#fff;border:1px solid #ffcdd2;border-left:4px solid #c62828;border-radius:6px;padding:12px;">
            <div style="font-weight:bold;color:#c62828;margin-bottom:6px;">🔨 ${noQueue.length} aldeias com fila vazia e modelo incompleto</div>
            <div style="max-height:140px;overflow-y:auto;">
              <table style="width:100%;border-collapse:collapse;font-size:12px;">
                <thead><tr style="background:#fafafa;">
                  <th style="padding:4px 8px;text-align:left;border-bottom:1px solid #eee;">Aldeia</th>
                  <th style="padding:4px 8px;text-align:center;border-bottom:1px solid #eee;">Modelo</th>
                  <th style="padding:4px 8px;text-align:left;border-bottom:1px solid #eee;">Próximo a construir</th>
                </tr></thead>
                <tbody>
                  ${noQueue.map(v => `
                    <tr style="border-bottom:1px solid #f5f5f5;">
                      <td style="padding:4px 8px;font-weight:500;">${v.name}</td>
                      <td style="padding:4px 8px;text-align:center;"><span style="color:#e65100;font-weight:bold;">${v.modelPct}%</span></td>
                      <td style="padding:4px 8px;color:#666;">${v.missingBuildings.slice(0,2).map(b=>`${b.name} (${b.current}→${b.target})`).join(', ')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
          ` : '<div style="background:#e8f5e9;border-radius:6px;padding:10px;font-size:13px;color:#2e7d32;">✅ Todas as aldeias com construção ativa ou modelo completo!</div>'}

          ${critical.length > 0 ? `
          <div style="background:#fff;border:1px solid #ffcdd2;border-left:4px solid #c62828;border-radius:6px;padding:12px;">
            <div style="font-weight:bold;color:#c62828;margin-bottom:6px;">📉 ${critical.length} aldeias com recursos críticos</div>
            <div style="max-height:140px;overflow-y:auto;">
              <table style="width:100%;border-collapse:collapse;font-size:12px;">
                <thead><tr style="background:#fafafa;">
                  <th style="padding:4px 8px;text-align:left;border-bottom:1px solid #eee;">Aldeia</th>
                  <th style="padding:4px 8px;text-align:left;border-bottom:1px solid #eee;">Recursos críticos</th>
                </tr></thead>
                <tbody>
                  ${critical.map(v => `
                    <tr style="border-bottom:1px solid #f5f5f5;">
                      <td style="padding:4px 8px;font-weight:500;">${v.name}</td>
                      <td style="padding:4px 8px;color:#c62828;font-weight:bold;">${v.criticalRes.join(' · ')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
          ` : '<div style="background:#e8f5e9;border-radius:6px;padding:10px;font-size:13px;color:#2e7d32;">✅ Sem recursos críticos!</div>'}

          ${fullStorage.length > 0 ? `
          <div style="background:#fff;border:1px solid #ffe0b2;border-left:4px solid #e65100;border-radius:6px;padding:12px;">
            <div style="font-weight:bold;color:#e65100;margin-bottom:6px;">📦 ${fullStorage.length} aldeias com recursos acima de 80%</div>
            <div style="max-height:140px;overflow-y:auto;">
              <table style="width:100%;border-collapse:collapse;font-size:12px;">
                <thead><tr style="background:#fafafa;">
                  <th style="padding:4px 8px;text-align:left;border-bottom:1px solid #eee;">Aldeia</th>
                  <th style="padding:4px 8px;text-align:left;border-bottom:1px solid #eee;">Recursos em excesso</th>
                </tr></thead>
                <tbody>
                  ${fullStorage.map(v => `
                    <tr style="border-bottom:1px solid #f5f5f5;">
                      <td style="padding:4px 8px;font-weight:500;">${v.name}</td>
                      <td style="padding:4px 8px;color:#e65100;font-weight:bold;">${v.fullRes.join(' · ')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
          ` : '<div style="background:#e8f5e9;border-radius:6px;padding:10px;font-size:13px;color:#2e7d32;">✅ Sem armazéns a transbordar!</div>'}

        </div>

        <div style="font-weight:bold;color:#333;margin-bottom:8px;">📋 Todas as aldeias</div>
        <div style="max-height:280px;overflow-y:auto;border:1px solid #eee;border-radius:6px;">
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead style="background:#f5f5f5;position:sticky;top:0;">
              <tr>
                <th style="padding:7px 8px;text-align:left;border-bottom:1px solid #ddd;">Aldeia</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Pontos</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Fila</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Pop</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Modelo</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Rec. críticos</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Armazém cheio</th>
                <th style="padding:7px 8px;text-align:left;border-bottom:1px solid #ddd;">A construir</th>
              </tr>
            </thead>
            <tbody>
              ${details.sort((a,b)=>b.points-a.points).map(v=>`
                <tr style="border-bottom:1px solid #f0f0f0;${v.farmUrgent?'background:#fff8e1;':''}">
                  <td style="padding:6px 8px;font-weight:500;">${v.name}${v.farmUrgent?' <span title="Fazenda urgente!" style="color:#e65100;">🚜</span>':''}</td>
                  <td style="padding:6px 8px;text-align:center;">${v.points.toLocaleString()}</td>
                  <td style="padding:6px 8px;text-align:center;">${v.hasQueue?'✅':'❌'}</td>
                  <td style="padding:6px 8px;text-align:center;font-size:11px;"><span style="color:${v.pop_max>0&&v.pop/v.pop_max>0.80?'#c62828':'#555'};">${v.pop_max>0?Math.round(v.pop/v.pop_max*100)+'%':'—'}</span></td>
                  <td style="padding:6px 8px;text-align:center;"><span style="color:${v.modelPct===100?'#2e7d32':v.modelPct>=75?'#558b2f':'#e65100'};font-weight:bold;">${v.modelPct}%</span></td>
                  <td style="padding:6px 8px;text-align:center;font-size:11px;">${v.criticalRes.length>0?`<span style="color:#c62828;">${v.criticalRes.join(' ')}</span>`:'—'}</td>
                  <td style="padding:6px 8px;text-align:center;font-size:11px;">${v.fullRes.length>0?`<span style="color:#e65100;">${v.fullRes.join(' ')}</span>`:'—'}</td>
                  <td style="padding:6px 8px;font-size:11px;color:#666;">${v.hasQueue?v.queueItems.slice(0,2).join(', '):'—'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.body.appendChild(panel);
    panel.querySelector("#btn-close").addEventListener("click", () => panel.remove());
  }

  // ─── REDISTRIBUIDOR ───────────────────────────────────────────
  document.getElementById("itz-btn-redistribute").addEventListener("click", async () => {
    menuOpen = false;
    document.getElementById("itz-buttons").style.display = "none";
    await runRedistributor();
  });

  async function runRedistributor() {
    const csrf = game_data.csrf;

    const loading = document.createElement("div");
    loading.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;`;
    loading.innerHTML = `<div style="background:#fff;border-radius:8px;padding:32px 48px;text-align:center;"><div style="font-size:18px;font-weight:bold;color:#333;margin-bottom:12px;">🚚 A calcular redistribuição...</div><div style="font-size:13px;color:#888;" id="redist-progress">A recolher dados...</div></div>`;
    document.body.appendChild(loading);

    const setProgress = msg => { const el = document.getElementById("redist-progress"); if(el) el.textContent = msg; };

    setProgress("A recolher overview...");
    const villages = await fetchOverviewData();

    // Recetoras: fila vazia E modelo incompleto
    const receivers = villages
      .filter(v => !v.hasQueue && v.modelPct < 100)
      .sort((a,b) => a.modelPct - b.modelPct);

    if (receivers.length === 0) {
      loading.remove();
      alert("✅ Nenhuma aldeia precisa de recursos — todas têm construção ativa ou modelo completo!");
      return;
    }

    // Buscar custo do próximo edifício para cada recetora
    // CORRIGIDO: usa extractBuildingData() em vez do regex inline
    setProgress(`A verificar custos de construção (0/${receivers.length})...`);
    for (let i = 0; i < receivers.length; i++) {
      setProgress(`A verificar custos (${i+1}/${receivers.length})...`);
      const v = receivers[i];
      try {
        const r = await fetch(`/game.php?village=${v.id}&screen=main`);
        const t = await r.text();
        const bdata = extractBuildingData(t);

        if (bdata) {
          // Primeiro tentar edifício com can_build:true
          for (const mb of v.missingBuildings) {
            const bInfo = bdata[mb.key];
            if (bInfo && bInfo.can_build) {
              v.nextBuild = {
                name:  mb.name,
                wood:  parseInt(bInfo.wood)  || 0,
                stone: parseInt(bInfo.stone) || 0,
                iron:  parseInt(bInfo.iron)  || 0,
              };
              break;
            }
          }
          // Fallback: usar o primeiro edifício em falta (mesmo sem can_build)
          if (!v.nextBuild && v.missingBuildings.length > 0) {
            for (const mb of v.missingBuildings) {
              const bInfo = bdata[mb.key];
              if (bInfo) {
                v.nextBuild = {
                  name:  mb.name,
                  wood:  parseInt(bInfo.wood)  || 0,
                  stone: parseInt(bInfo.stone) || 0,
                  iron:  parseInt(bInfo.iron)  || 0,
                };
                break;
              }
            }
          }
        }
      } catch(e) {
        console.warn(`Erro ao buscar dados de ${v.name}:`, e);
      }
      await new Promise(r => setTimeout(r, 200));
    }

    // Calcular necessidades
    receivers.forEach(v => {
      if (!v.nextBuild) return;
      v.needWood  = Math.max(0, v.nextBuild.wood  + MIN_RESERVE - v.wood);
      v.needStone = Math.max(0, v.nextBuild.stone + MIN_RESERVE - v.stone);
      v.needIron  = Math.max(0, v.nextBuild.iron  + MIN_RESERVE - v.iron);
    });

    // Doadoras: aldeias com mercadores disponíveis e excesso acima de MIN_RESERVE
    const donors = villages.map(v => ({
      ...v,
      availWood:  Math.max(0, v.wood  - MIN_RESERVE),
      availStone: Math.max(0, v.stone - MIN_RESERVE),
      availIron:  Math.max(0, v.iron  - MIN_RESERVE),
      tradersUsed: 0,
    })).filter(v => v.tradersAvail > 0 && (v.availWood > 0 || v.availStone > 0 || v.availIron > 0));

    const shipments = [];
    const donorMap  = {};
    donors.forEach(d => donorMap[d.id] = d);

    for (const recv of receivers) {
      if (!recv.nextBuild) continue;
      if (recv.needWood === 0 && recv.needStone === 0 && recv.needIron === 0) continue;

      const sortedDonors = donors
        .filter(d => d.id !== recv.id)
        .map(d => ({
          ...d,
          distance: dist(recv.x, recv.y, d.x, d.y),
          travelMin: travelTime(recv.x, recv.y, d.x, d.y)
        }))
        .filter(d => d.travelMin <= MAX_TRAVEL_MIN)
        .sort((a,b) => a.distance - b.distance);

      let remWood  = recv.needWood;
      let remStone = recv.needStone;
      let remIron  = recv.needIron;

      // Tentar uma única doadora que cubra tudo
      let consolidated = false;
      for (const donor of sortedDonors) {
        const d = donorMap[donor.id];
        if (!d) continue;
        const canWood  = Math.min(remWood,  d.availWood);
        const canStone = Math.min(remStone, d.availStone);
        const canIron  = Math.min(remIron,  d.availIron);
        const needed   = tradersNeeded(canWood, canStone, canIron);
        const avail    = d.tradersAvail - d.tradersUsed;
        if (avail < needed) continue;
        if (canWood >= remWood && canStone >= remStone && canIron >= remIron) {
          shipments.push({
            from: d, to: recv,
            wood: canWood, stone: canStone, iron: canIron,
            traders: needed,
            travelMin: donor.travelMin,
            distance:  donor.distance,
          });
          d.availWood   -= canWood;
          d.availStone  -= canStone;
          d.availIron   -= canIron;
          d.tradersUsed += needed;
          remWood = remStone = remIron = 0;
          consolidated = true;
          break;
        }
      }

      // Combinar até 3 doadoras
      if (!consolidated && (remWood > 0 || remStone > 0 || remIron > 0)) {
        let combined = 0;
        for (const donor of sortedDonors) {
          if (combined >= 3) break;
          if (remWood === 0 && remStone === 0 && remIron === 0) break;
          const d = donorMap[donor.id];
          if (!d) continue;
          const sendWood  = Math.min(remWood,  d.availWood);
          const sendStone = Math.min(remStone, d.availStone);
          const sendIron  = Math.min(remIron,  d.availIron);
          if (sendWood === 0 && sendStone === 0 && sendIron === 0) continue;
          const needed = tradersNeeded(sendWood, sendStone, sendIron);
          const avail  = d.tradersAvail - d.tradersUsed;
          if (avail < needed) continue;
          shipments.push({
            from: d, to: recv,
            wood: sendWood, stone: sendStone, iron: sendIron,
            traders: needed, travelMin: donor.travelMin, distance: donor.distance,
          });
          d.availWood   -= sendWood;
          d.availStone  -= sendStone;
          d.availIron   -= sendIron;
          d.tradersUsed += needed;
          remWood  -= sendWood;
          remStone -= sendStone;
          remIron  -= sendIron;
          combined++;
        }
      }
    }

    loading.remove();

    const totalTraders = shipments.reduce((s,sh) => s + sh.traders, 0);
    const unfulfilled  = receivers.filter(v =>
      v.nextBuild &&
      (v.needWood > 0 || v.needStone > 0 || v.needIron > 0) &&
      !shipments.find(s => s.to.id === v.id)
    );

    const panel = document.createElement("div");
    panel.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.75);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;font-size:13px;`;
    panel.innerHTML = `
      <div style="background:#fff;border-radius:8px;padding:24px;width:960px;max-height:92vh;overflow-y:auto;box-shadow:0 4px 24px rgba(0,0,0,0.3);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;">
          <h2 style="margin:0;font-size:18px;color:#333;">🚚 Redistribuição de Recursos</h2>
          <button id="btn-close-r" style="padding:6px 16px;border-radius:6px;border:1px solid #ccc;background:#fff;cursor:pointer;">✕ Fechar</button>
        </div>

        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px;">
          <div style="background:#f0f4ff;border-radius:6px;padding:12px;text-align:center;">
            <div style="font-size:11px;color:#666;margin-bottom:4px;">Aldeias recetoras</div>
            <div style="font-size:22px;font-weight:bold;color:#3355bb;">${receivers.length}</div>
          </div>
          <div style="background:#e8f5e9;border-radius:6px;padding:12px;text-align:center;">
            <div style="font-size:11px;color:#666;margin-bottom:4px;">Envios planeados</div>
            <div style="font-size:22px;font-weight:bold;color:#2e7d32;">${shipments.length}</div>
          </div>
          <div style="background:#fff8e1;border-radius:6px;padding:12px;text-align:center;">
            <div style="font-size:11px;color:#666;margin-bottom:4px;">Mercadores usados</div>
            <div style="font-size:22px;font-weight:bold;color:#cc8800;">${totalTraders}</div>
          </div>
          <div style="background:${unfulfilled.length>0?'#ffebee':'#e8f5e9'};border-radius:6px;padding:12px;text-align:center;">
            <div style="font-size:11px;color:#666;margin-bottom:4px;">Sem doadora</div>
            <div style="font-size:22px;font-weight:bold;color:${unfulfilled.length>0?'#c62828':'#2e7d32'};">${unfulfilled.length}</div>
          </div>
        </div>

        ${unfulfilled.length > 0 ? `
        <div style="background:#ffebee;border:1px solid #ffcdd2;border-left:4px solid #c62828;border-radius:6px;padding:12px;margin-bottom:16px;">
          <div style="font-weight:bold;color:#c62828;margin-bottom:4px;">⚠️ Aldeias sem doadora disponível:</div>
          <div style="font-size:12px;color:#666;">${unfulfilled.map(v=>`${v.name} (${v.nextBuild?.name||'?'})`).join(', ')}</div>
        </div>
        ` : ''}

        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <div style="font-weight:bold;color:#333;">📦 Plano de envios</div>
          <div style="display:flex;gap:8px;">
            <button id="btn-sel-all-r" style="padding:4px 10px;border-radius:4px;border:1px solid #3355bb;background:#fff;color:#3355bb;cursor:pointer;font-size:12px;">✅ Selecionar todos</button>
            <button id="btn-sel-none-r" style="padding:4px 10px;border-radius:4px;border:1px solid #ccc;background:#fff;color:#666;cursor:pointer;font-size:12px;">❌ Desmarcar todos</button>
          </div>
        </div>
        <div style="max-height:400px;overflow-y:auto;border:1px solid #eee;border-radius:6px;">
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead style="background:#f5f5f5;position:sticky;top:0;">
              <tr>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">✓</th>
                <th style="padding:7px 8px;text-align:left;border-bottom:1px solid #ddd;">De</th>
                <th style="padding:7px 8px;text-align:left;border-bottom:1px solid #ddd;">Para</th>
                <th style="padding:7px 8px;text-align:left;border-bottom:1px solid #ddd;">Edifício</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Recursos atuais recetora</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Envio</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Mercadores</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Viagem</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Doadora segura?</th>
              </tr>
            </thead>
            <tbody>
              ${shipments.map((sh, idx) => {
                const donorAfterWood  = sh.from.wood  - sh.wood;
                const donorAfterStone = sh.from.stone - sh.stone;
                const donorAfterIron  = sh.from.iron  - sh.iron;
                const donorSafe = donorAfterWood >= MIN_RESERVE && donorAfterStone >= MIN_RESERVE && donorAfterIron >= MIN_RESERVE;
                const h = Math.floor(sh.travelMin / 60);
                const m = sh.travelMin % 60;
                const travelStr = h > 0 ? `${h}h ${m}m` : `${m}m`;
                const farmBadge = sh.to.farmUrgent ? ' <span style="color:#e65100;font-size:10px;">🚜</span>' : '';
                return `
                  <tr class="ship-row" data-idx="${idx}" style="border-bottom:1px solid #f0f0f0;">
                    <td style="padding:6px 8px;text-align:center;">
                      <input type="checkbox" class="ship-check" data-idx="${idx}" checked style="cursor:pointer;width:15px;height:15px;" />
                    </td>
                    <td style="padding:6px 8px;font-weight:500;font-size:11px;">${sh.from.name}</td>
                    <td style="padding:6px 8px;font-weight:500;font-size:11px;">${sh.to.name}${farmBadge}</td>
                    <td style="padding:6px 8px;font-size:11px;color:#3355bb;">${sh.to.nextBuild?.name||'?'}</td>
                    <td style="padding:6px 8px;text-align:center;font-size:11px;color:#888;">
                      🌲${sh.to.wood.toLocaleString()} 🧱${sh.to.stone.toLocaleString()} ⚙️${sh.to.iron.toLocaleString()}
                    </td>
                    <td style="padding:6px 8px;text-align:center;font-size:11px;">
                      ${sh.wood>0?`🌲${sh.wood.toLocaleString()} `:''}${sh.stone>0?`🧱${sh.stone.toLocaleString()} `:''}${sh.iron>0?`⚙️${sh.iron.toLocaleString()}`:''}
                    </td>
                    <td style="padding:6px 8px;text-align:center;font-weight:bold;">${sh.traders}</td>
                    <td style="padding:6px 8px;text-align:center;color:#3355bb;font-weight:bold;">${travelStr}</td>
                    <td style="padding:6px 8px;text-align:center;">${donorSafe?'✅':'⚠️'}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div style="display:flex;gap:10px;margin-top:16px;justify-content:flex-end;align-items:center;">
          <span id="ship-count-label" style="font-size:13px;color:#666;margin-right:auto;">${shipments.length} selecionados</span>
          <button id="btn-cancel-r" style="padding:10px 20px;border-radius:6px;border:1px solid #ccc;background:#fff;cursor:pointer;font-size:14px;">Cancelar</button>
          <button id="btn-confirm-r" style="padding:10px 24px;border-radius:6px;border:none;background:#e65100;color:#fff;cursor:pointer;font-size:14px;font-weight:bold;">🚚 Confirmar ${shipments.length} envios</button>
        </div>
      </div>
    `;

    document.body.appendChild(panel);
    panel.querySelector("#btn-close-r").addEventListener("click",  () => panel.remove());
    panel.querySelector("#btn-cancel-r").addEventListener("click", () => panel.remove());

    // Selecionar/desmarcar todos
    function updateShipCount() {
      const n = panel.querySelectorAll(".ship-check:checked").length;
      panel.querySelector("#ship-count-label").textContent = `${n} selecionados`;
      panel.querySelector("#btn-confirm-r").textContent = `🚚 Confirmar ${n} envios`;
    }
    panel.querySelector("#btn-sel-all-r").addEventListener("click", () => {
      panel.querySelectorAll(".ship-check").forEach(c => c.checked = true);
      updateShipCount();
    });
    panel.querySelector("#btn-sel-none-r").addEventListener("click", () => {
      panel.querySelectorAll(".ship-check").forEach(c => c.checked = false);
      updateShipCount();
    });
    panel.querySelectorAll(".ship-check").forEach(c => {
      c.addEventListener("change", () => {
        const row = panel.querySelector(`.ship-row[data-idx="${c.dataset.idx}"]`);
        if (row) row.style.opacity = c.checked ? "1" : "0.35";
        updateShipCount();
      });
    });

    panel.querySelector("#btn-confirm-r").addEventListener("click", async () => {
      // Apenas envios com checkbox marcado
      const selectedIdxs = new Set([...panel.querySelectorAll(".ship-check:checked")].map(c => parseInt(c.dataset.idx)));
      const shipmentsToSend = shipments.filter((_, idx) => selectedIdxs.has(idx));
      panel.remove();
      let success = 0, errors = 0;

      for (const sh of shipmentsToSend) {
        // Passo 1: confirm_send para obter target_id
        const form1 = new URLSearchParams();
        form1.append("wood",        sh.wood);
        form1.append("stone",       sh.stone);
        form1.append("iron",        sh.iron);
        form1.append("x",           sh.to.x);
        form1.append("y",           sh.to.y);
        form1.append("target_type", "coord");
        form1.append("input",       `${sh.to.x}|${sh.to.y}`);
        form1.append("h",           csrf);

        const r1 = await fetch(`/game.php?village=${sh.from.id}&screen=market&mode=send&try=confirm_send&h=${csrf}`, {
          method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded"}, body:form1.toString()
        });
        const t1   = await r1.text();
        const doc1 = new DOMParser().parseFromString(t1, "text/html");
        const targetId = doc1.querySelector("input[name='target_id']")?.value;

        if (!targetId) {
          errors++;
          console.warn(`❌ target_id não encontrado: ${sh.from.name}→${sh.to.name}`);
          continue;
        }

        // Passo 2: envio real
        const form2 = new URLSearchParams();
        form2.append("target_id", targetId);
        form2.append("wood",      sh.wood);
        form2.append("stone",     sh.stone);
        form2.append("iron",      sh.iron);
        form2.append("h",         csrf);

        const r2 = await fetch(`/game.php?village=${sh.from.id}&screen=market&action=send&h=${csrf}`, {
          method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded"}, body:form2.toString()
        });

        if (r2.ok) {
          success++;
          console.log(`✅ ${sh.from.name}→${sh.to.name}: 🌲${sh.wood} 🧱${sh.stone} ⚙️${sh.iron} (${sh.traders} mercadores)`);
        } else {
          errors++;
          console.warn(`❌ Erro: ${sh.from.name}→${sh.to.name}`);
        }
        await new Promise(r => setTimeout(r, 600));
      }

      alert(`✅ Redistribuição concluída!\n${success} envios realizados\n${errors} erros`);
    });
  }

  // ─── RENOMEADOR ───────────────────────────────────────────────
  document.getElementById("itz-btn-rename").addEventListener("click", async () => {
    menuOpen = false;
    document.getElementById("itz-buttons").style.display = "none";
    await runRenamer();
  });

  async function runRenamer() {
    const playerId = String(game_data.player.id);
    const csrf     = game_data.csrf;
    const GROUP_ATTACK  = 28066;
    const GROUP_DEFENSE = 28067;

    const res = await fetch(`/map/village.txt`);
    const txt = await res.text();
    const allVillages = txt.trim().split("\n").reduce((acc, l) => {
      const p = l.split(",");
      if (p.length >= 6 && p[4] === playerId)
        acc[p[0]] = { id:p[0], name:decodeURIComponent(p[1].replace(/\+/g,' ')), points:parseInt(p[5]) };
      return acc;
    }, {});

    async function getGroupIds(groupId) {
      const r = await fetch(`/game.php?village=${game_data.village.id}&screen=overview_villages&mode=combined&group=${groupId}&page=-1`);
      const t = await r.text();
      return new Set([...t.matchAll(/village=(\d+)&(?:amp;)?screen=main/g)].map(m => m[1]));
    }

    const [attackIds, defenseIds] = await Promise.all([getGroupIds(GROUP_ATTACK), getGroupIds(GROUP_DEFENSE)]);
    const attack  = [...attackIds].filter(id => allVillages[id]).map(id => allVillages[id]).sort((a,b) => b.points-a.points);
    const defense = [...defenseIds].filter(id => allVillages[id]).map(id => allVillages[id]).sort((a,b) => b.points-a.points);

    const ok = confirm(`Aldeias encontradas:\n⚔️ Ataque: ${attack.length} (001–499)\n🛡️ Defesa: ${defense.length} (501–999)\n\nRenomear todas?`);
    if (!ok) return;

    async function renameGroup(villages, startIndex) {
      let renamed = 0, errors = 0;
      for (let i = 0; i < villages.length; i++) {
        const { id } = villages[i];
        const number  = String(startIndex + i).padStart(3,"0");
        const form = new URLSearchParams();
        form.append("name", `iTzSpamPT | ${number}`);
        form.append("h", csrf);
        const r = await fetch(`/game.php?village=${id}&screen=main&action=change_name&h=${csrf}`, {
          method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded"}, body:form.toString()
        });
        if (r.ok) renamed++; else errors++;
        await new Promise(r => setTimeout(r, 500));
      }
      return { renamed, errors };
    }

    const r1 = await renameGroup(attack, 1);
    const r2 = await renameGroup(defense, 501);
    alert(`✅ Concluído!\nAtaque: ${r1.renamed}, ${r1.errors} erros\nDefesa: ${r2.renamed}, ${r2.errors} erros`);
  }

  // ─── BALANCEADOR ─────────────────────────────────────────────
  document.getElementById("itz-btn-balance").addEventListener("click", async () => {
    menuOpen = false;
    document.getElementById("itz-buttons").style.display = "none";
    await runBalancer();
  });

  async function runBalancer() {
    const csrf    = game_data.csrf;
    const availPP = parseInt(game_data.player.pp);
    const villageId = game_data.village.id;

    const loading = document.createElement("div");
    loading.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;`;
    loading.innerHTML = `<div style="background:#fff;border-radius:8px;padding:32px 48px;text-align:center;"><div style="font-size:18px;font-weight:bold;color:#333;margin-bottom:12px;">⏳ A recolher recursos...</div><div style="font-size:13px;color:#888;">A carregar dados...</div></div>`;
    document.body.appendChild(loading);

    const r = await fetch(`/game.php?village=${villageId}&screen=overview_villages&mode=prod&group=0&page=-1`);
    const t = await r.text();
    const doc   = new DOMParser().parseFromString(t, "text/html");
    const table = [...doc.querySelectorAll("table.vis")].find(t => t.querySelectorAll("tr").length > 10);
    const rows  = [...(table?.querySelectorAll("tr.nowrap") || [])];

    const details = rows.map(row => {
      const tds   = row.querySelectorAll("td");
      const id    = row.querySelector("[data-id]")?.dataset.id || "";
      const name  = row.querySelector(".quickedit-label")?.dataset.text || "";
      const wood  = parseInt(tds[3]?.querySelector(".res.wood")?.textContent.replace(/\./g,"").replace(/[^\d]/g,""))  || 0;
      const stone = parseInt(tds[3]?.querySelector(".res.stone")?.textContent.replace(/\./g,"").replace(/[^\d]/g,"")) || 0;
      const iron  = parseInt(tds[3]?.querySelector(".res.iron")?.textContent.replace(/\./g,"").replace(/[^\d]/g,""))  || 0;
      const storage = parseInt(tds[4]?.textContent.replace(/[^\d]/g,"")) || 1;
      return { id, name, wood, stone, iron, storage };
    }).filter(v => v.id);

    loading.remove();

    function calcTrades(weights, selectedIds, minImbalancePct) {
      const trades = [];
      for (const v of details.filter(v => selectedIds.has(v.id))) {
        const total = v.wood + v.stone + v.iron;
        if (total === 0) continue;
        const targets = { wood:Math.floor(total*weights.wood/100), stone:Math.floor(total*weights.stone/100), iron:Math.floor(total*weights.iron/100) };
        const diffs   = { wood:v.wood-targets.wood, stone:v.stone-targets.stone, iron:v.iron-targets.iron };
        const sellRes = Object.entries(diffs).sort((a,b)=>b[1]-a[1])[0];
        const buyRes  = Object.entries(diffs).sort((a,b)=>a[1]-b[1])[0];
        if (sellRes[0]===buyRes[0]||sellRes[1]<=0) continue;
        const deficitPct = Math.round(Math.abs(buyRes[1])/total*100);
        if (deficitPct < minImbalancePct) continue;
        const amount = Math.min(sellRes[1], Math.abs(buyRes[1]));
        if (amount < MIN_TRADE) continue;
        trades.push({
          id:v.id, name:v.name, imbalance:sellRes[1]-buyRes[1], deficitPct,
          sell:sellRes[0], buy:buyRes[0], amount:Math.floor(amount),
          before:{wood:v.wood,stone:v.stone,iron:v.iron},
          after:{
            wood:  v.wood  +(buyRes[0]==='wood'  ?amount:0)-(sellRes[0]==='wood'  ?amount:0),
            stone: v.stone +(buyRes[0]==='stone' ?amount:0)-(sellRes[0]==='stone' ?amount:0),
            iron:  v.iron  +(buyRes[0]==='iron'  ?amount:0)-(sellRes[0]==='iron'  ?amount:0),
          },
        });
      }
      return trades.sort((a,b)=>b.imbalance-a.imbalance);
    }

    const panel = document.createElement("div");
    panel.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.7);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;font-size:13px;`;
    panel.innerHTML = `
      <div style="background:#fff;border-radius:8px;padding:24px;width:940px;max-height:92vh;overflow-y:auto;box-shadow:0 4px 24px rgba(0,0,0,0.3);">
        <h2 style="margin:0 0 16px;font-size:18px;color:#333;">⚖️ Equilíbrio de Recursos</h2>
        <div style="background:#f0f4ff;border-radius:6px;padding:14px;margin-bottom:12px;">
          <div style="font-weight:bold;color:#333;margin-bottom:10px;">🎯 Alvo por recurso <span style="font-weight:normal;font-size:12px;color:#888;">(soma deve ser 100%)</span></div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px;">
            ${['wood','stone','iron'].map(r=>`
              <div>
                <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>${resName[r]}</span><span style="font-weight:bold;color:#3355bb;" id="w-val-${r}">${r==='iron'?50:25}%</span></div>
                <input type="range" id="w-${r}" min="0" max="100" step="5" value="${r==='iron'?50:25}" style="width:100%;cursor:pointer;" />
              </div>
            `).join('')}
          </div>
          <div style="text-align:right;margin-top:6px;font-size:12px;" id="weight-total">Total: <span style="font-weight:bold;color:#2e7d32;">100%</span></div>
        </div>
        <div style="background:#fce4ec;border-radius:6px;padding:14px;margin-bottom:12px;">
          <div style="font-weight:bold;color:#333;margin-bottom:6px;">⚖️ Desequilíbrio mínimo para intervir</div>
          <div style="font-size:12px;color:#666;margin-bottom:8px;">Só intervém se o recurso em défice estiver pelo menos X% abaixo do alvo.</div>
          <div style="display:flex;align-items:center;gap:12px;">
            <input type="range" id="threshold" min="1" max="40" step="1" value="10" style="flex:1;cursor:pointer;" />
            <span style="font-weight:bold;color:#c62828;min-width:50px;font-size:16px;" id="threshold-val">10%</span>
            <span style="font-size:12px;color:#888;" id="threshold-desc">défice &gt; 10% do total</span>
          </div>
        </div>
        <div style="background:#f9f9f9;border-radius:6px;padding:14px;margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <div style="font-weight:bold;color:#333;">🏘️ Aldeias <span style="font-weight:normal;font-size:12px;color:#888;" id="selected-count">(${details.length} selecionadas)</span></div>
            <div style="display:flex;gap:8px;">
              <button id="btn-select-all" style="padding:4px 10px;border-radius:4px;border:1px solid #3355bb;background:#fff;color:#3355bb;cursor:pointer;font-size:12px;">Selecionar todas</button>
              <button id="btn-deselect-all" style="padding:4px 10px;border-radius:4px;border:1px solid #ccc;background:#fff;color:#666;cursor:pointer;font-size:12px;">Desmarcar todas</button>
            </div>
          </div>
          <div style="margin-bottom:8px;position:relative;">
            <input type="text" id="village-search" placeholder="🔍 Pesquisar aldeia..." style="width:100%;box-sizing:border-box;padding:7px 12px;border:1px solid #ddd;border-radius:6px;font-size:13px;outline:none;" />
            <span id="search-count" style="position:absolute;right:10px;top:50%;transform:translateY(-50%);font-size:11px;color:#aaa;">${details.length} aldeias</span>
          </div>
          <div style="max-height:150px;overflow-y:auto;display:grid;grid-template-columns:repeat(3,1fr);gap:4px;">
            ${details.map(v=>`
              <label class="v-label" data-name="${v.name.toLowerCase()}" style="display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:4px;cursor:pointer;font-size:12px;background:#fff;border:1px solid #eee;">
                <input type="checkbox" class="v-check" data-id="${v.id}" checked style="cursor:pointer;" />
                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${v.name}">${v.name}</span>
              </label>
            `).join('')}
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:12px;">
          <div style="background:#f0f4ff;border-radius:6px;padding:12px;text-align:center;"><div style="font-size:11px;color:#666;margin-bottom:4px;">Trocas calculadas</div><div style="font-size:22px;font-weight:bold;color:#3355bb;" id="s-trades">-</div></div>
          <div style="background:#fff8e1;border-radius:6px;padding:12px;text-align:center;"><div style="font-size:11px;color:#666;margin-bottom:4px;">Custo total</div><div style="font-size:22px;font-weight:bold;color:#cc8800;" id="s-cost">-</div></div>
          <div style="background:#e8f5e9;border-radius:6px;padding:12px;text-align:center;"><div style="font-size:11px;color:#666;margin-bottom:4px;">PP disponíveis</div><div style="font-size:22px;font-weight:bold;color:#2e7d32;">${availPP}</div></div>
          <div style="background:#f3e5f5;border-radius:6px;padding:12px;text-align:center;"><div style="font-size:11px;color:#666;margin-bottom:4px;">PP após trocas</div><div style="font-size:22px;font-weight:bold;color:#6a1b9a;" id="s-after">-</div></div>
        </div>
        <div style="background:#f9f9f9;border-radius:6px;padding:12px;margin-bottom:12px;">
          <div style="font-weight:bold;margin-bottom:8px;color:#444;">Fluxo total</div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;">
            ${['wood','stone','iron'].map(r=>`
              <div style="text-align:center;padding:8px;background:#fff;border-radius:4px;border:1px solid #eee;">
                <div style="font-weight:bold;margin-bottom:6px;">${resName[r]}</div>
                <div style="color:#c62828;font-size:12px;" id="flow-sell-${r}">▼ Vende: 0</div>
                <div style="color:#2e7d32;font-size:12px;" id="flow-buy-${r}">▲ Compra: 0</div>
              </div>
            `).join('')}
          </div>
        </div>
        <div style="background:#fff3e0;border-radius:6px;padding:12px;margin-bottom:12px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <span style="color:#e65100;font-weight:bold;">⚙️ Limite PP:</span>
          <input type="range" id="pp-limit" min="${PP_PER_TRADE}" max="${availPP}" step="${PP_PER_TRADE}" value="${availPP}" style="flex:1;cursor:pointer;min-width:200px;" />
          <span style="font-weight:bold;color:#e65100;min-width:80px;" id="pp-limit-val">${availPP} PP</span>
          <span style="color:#666;font-size:12px;">→ <span id="pp-limit-trades">-</span> trocas · Restam: <span id="pp-after2">-</span> PP</span>
        </div>
        <div style="font-weight:bold;margin-bottom:8px;color:#444;">Trocas por aldeia</div>
        <div style="max-height:240px;overflow-y:auto;border:1px solid #eee;border-radius:6px;">
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead style="background:#f5f5f5;position:sticky;top:0;">
              <tr>
                <th style="padding:7px 8px;text-align:left;border-bottom:1px solid #ddd;">#</th>
                <th style="padding:7px 8px;text-align:left;border-bottom:1px solid #ddd;">Aldeia</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Défice</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Vende</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Compra</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Quantidade</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Antes 🌲/🧱/⚙️</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Depois 🌲/🧱/⚙️</th>
              </tr>
            </thead>
            <tbody id="trades-tbody"></tbody>
          </table>
        </div>
        <div style="display:flex;gap:10px;margin-top:16px;justify-content:flex-end;align-items:center;">
          <button id="btn-recalc" style="padding:10px 20px;border-radius:6px;border:1px solid #3355bb;background:#fff;color:#3355bb;cursor:pointer;font-size:14px;font-weight:bold;">🔄 Recalcular</button>
          <button id="btn-cancel" style="padding:10px 20px;border-radius:6px;border:1px solid #ccc;background:#fff;cursor:pointer;font-size:14px;">Cancelar</button>
          <button id="btn-confirm" style="padding:10px 24px;border-radius:6px;border:none;background:#2e7d32;color:#fff;cursor:pointer;font-size:14px;font-weight:bold;">✅ Confirmar</button>
        </div>
      </div>
    `;

    document.body.appendChild(panel);
    let currentTrades = [];

    function getWeights() { return { wood:parseInt(panel.querySelector("#w-wood").value), stone:parseInt(panel.querySelector("#w-stone").value), iron:parseInt(panel.querySelector("#w-iron").value) }; }
    function getSelectedIds() { return new Set([...panel.querySelectorAll(".v-check:checked")].map(c=>c.dataset.id)); }
    function updateSelectedCount() { panel.querySelector("#selected-count").textContent = `(${panel.querySelectorAll(".v-check:checked").length} selecionadas)`; }
    function updateWeightDisplay() {
      const w = getWeights(); const total = w.wood+w.stone+w.iron;
      ['wood','stone','iron'].forEach(r=>panel.querySelector(`#w-val-${r}`).textContent=`${w[r]}%`);
      panel.querySelector("#weight-total").innerHTML=`Total: <span style="font-weight:bold;color:${total===100?'#2e7d32':'#c62828'}">${total}%</span>${total!==100?' ⚠️':''}`;
    }
    function updateTable(trades, maxTrades) {
      panel.querySelector("#trades-tbody").innerHTML = trades.map((t,i)=>`
        <tr style="border-bottom:1px solid #f0f0f0;${i>=maxTrades?'opacity:0.25;':''}">
          <td style="padding:6px 8px;color:#999;">${i+1}</td>
          <td style="padding:6px 8px;font-weight:500;">${t.name}</td>
          <td style="padding:6px 8px;text-align:center;"><span style="background:#ffebee;color:#c62828;padding:2px 6px;border-radius:10px;font-size:11px;font-weight:bold;">${t.deficitPct}%</span></td>
          <td style="padding:6px 8px;text-align:center;color:#c62828;font-weight:bold;">${resName[t.sell]}</td>
          <td style="padding:6px 8px;text-align:center;color:#2e7d32;font-weight:bold;">${resName[t.buy]}</td>
          <td style="padding:6px 8px;text-align:center;font-weight:bold;">${t.amount.toLocaleString()}</td>
          <td style="padding:6px 8px;text-align:center;color:#888;font-size:11px;white-space:nowrap;">${t.before.wood.toLocaleString()} / ${t.before.stone.toLocaleString()} / ${t.before.iron.toLocaleString()}</td>
          <td style="padding:6px 8px;text-align:center;font-size:11px;white-space:nowrap;">${t.after.wood.toLocaleString()} / ${t.after.stone.toLocaleString()} / ${t.after.iron.toLocaleString()}</td>
        </tr>
      `).join('');
    }
    function recalculate() {
      const w = getWeights(); if(w.wood+w.stone+w.iron!==100) return;
      const threshold=parseInt(panel.querySelector("#threshold").value);
      const selectedIds=getSelectedIds(); updateSelectedCount();
      currentTrades=calcTrades(w,selectedIds,threshold);
      const totalPP=currentTrades.length*PP_PER_TRADE;
      const slider=panel.querySelector("#pp-limit");
      slider.max=Math.max(PP_PER_TRADE,Math.min(totalPP,availPP));
      if(parseInt(slider.value)>parseInt(slider.max)) slider.value=slider.max;
      const ppLimit=parseInt(slider.value);
      const maxTrades=Math.min(currentTrades.length,Math.floor(ppLimit/PP_PER_TRADE));
      const stats={wood:{sell:0,buy:0},stone:{sell:0,buy:0},iron:{sell:0,buy:0}};
      currentTrades.slice(0,maxTrades).forEach(t=>{stats[t.sell].sell+=t.amount;stats[t.buy].buy+=t.amount;});
      ['wood','stone','iron'].forEach(r=>{
        panel.querySelector(`#flow-sell-${r}`).textContent=`▼ Vende: ${stats[r].sell.toLocaleString()}`;
        panel.querySelector(`#flow-buy-${r}`).textContent=`▲ Compra: ${stats[r].buy.toLocaleString()}`;
      });
      const effectivePP=maxTrades*PP_PER_TRADE;
      panel.querySelector("#s-trades").textContent=currentTrades.length;
      panel.querySelector("#s-cost").textContent=`${totalPP} PP`;
      panel.querySelector("#s-after").textContent=`${availPP-effectivePP} PP`;
      panel.querySelector("#pp-limit-val").textContent=`${ppLimit} PP`;
      panel.querySelector("#pp-limit-trades").textContent=maxTrades;
      panel.querySelector("#pp-after2").textContent=availPP-effectivePP;
      panel.querySelector("#btn-confirm").textContent=`✅ Confirmar ${maxTrades} trocas (${effectivePP} PP)`;
      updateTable(currentTrades,maxTrades);
    }

    panel.querySelector("#village-search").addEventListener("input", e=>{
      const query=e.target.value.toLowerCase().trim();
      let visible=0;
      panel.querySelectorAll(".v-label").forEach(label=>{
        const match=!query||label.dataset.name.includes(query);
        label.style.display=match?"flex":"none";
        if(match) visible++;
      });
      panel.querySelector("#search-count").textContent=`${visible} aldeias`;
    });
    panel.querySelector("#threshold").addEventListener("input",()=>{
      const v=parseInt(panel.querySelector("#threshold").value);
      panel.querySelector("#threshold-val").textContent=`${v}%`;
      panel.querySelector("#threshold-desc").textContent=`défice > ${v}% do total`;
    });
    ['wood','stone','iron'].forEach(r=>panel.querySelector(`#w-${r}`).addEventListener("input",updateWeightDisplay));
    panel.querySelector("#pp-limit").addEventListener("input",()=>{
      const limit=parseInt(panel.querySelector("#pp-limit").value);
      const maxTrades=Math.min(currentTrades.length,Math.floor(limit/PP_PER_TRADE));
      panel.querySelector("#pp-limit-val").textContent=`${limit} PP`;
      panel.querySelector("#pp-limit-trades").textContent=maxTrades;
      panel.querySelector("#pp-after2").textContent=availPP-maxTrades*PP_PER_TRADE;
      panel.querySelector("#btn-confirm").textContent=`✅ Confirmar ${maxTrades} trocas (${maxTrades*PP_PER_TRADE} PP)`;
      updateTable(currentTrades,maxTrades);
    });
    panel.querySelector("#btn-select-all").addEventListener("click",()=>{panel.querySelectorAll(".v-label:not([style*='display: none']) .v-check").forEach(c=>c.checked=true);updateSelectedCount();});
    panel.querySelector("#btn-deselect-all").addEventListener("click",()=>{panel.querySelectorAll(".v-label:not([style*='display: none']) .v-check").forEach(c=>c.checked=false);updateSelectedCount();});
    panel.querySelectorAll(".v-check").forEach(c=>c.addEventListener("change",updateSelectedCount));
    panel.querySelector("#btn-recalc").addEventListener("click",recalculate);
    panel.querySelector("#btn-cancel").addEventListener("click",()=>panel.remove());
    panel.querySelector("#btn-confirm").addEventListener("click",async()=>{
      const limit=parseInt(panel.querySelector("#pp-limit").value);
      const maxTrades=Math.min(currentTrades.length,Math.floor(limit/PP_PER_TRADE));
      const tradesToDo=currentTrades.slice(0,maxTrades);
      panel.remove();
      let success=0,errors=0;
      for(const trade of tradesToDo){
        const form=new URLSearchParams();
        form.append("res_sell",trade.sell);form.append("res_buy",trade.buy);form.append("sell",trade.amount);form.append("h",csrf);
        const r=await fetch(`/game.php?village=${trade.id}&screen=market&mode=other_offer&action=merchantexchange&h=${csrf}`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form.toString()});
        if(r.ok) success++; else errors++;
        await new Promise(r=>setTimeout(r,600));
      }
      alert(`✅ Concluído!\n${success} trocas (${success*PP_PER_TRADE} PP gastos)\n${errors} erros`);
    });

    updateWeightDisplay();
    recalculate();
  }

})();
