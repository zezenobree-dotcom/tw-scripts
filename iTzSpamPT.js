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

  // Stats de tropas — usados no analisador e simulador
  const UNIT_STATS = {
    spear:   { name:"Lanceiro",          atk:10,  defI:15,  defC:45,  defA:20  },
    sword:   { name:"Espadachim",        atk:25,  defI:50,  defC:25,  defA:40  },
    axe:     { name:"Viking",            atk:40,  defI:10,  defC:5,   defA:10  },
    archer:  { name:"Arqueiro",          atk:15,  defI:50,  defC:40,  defA:5   },
    spy:     { name:"Batedor",           atk:0,   defI:2,   defC:1,   defA:2   },
    light:   { name:"Cavalaria leve",    atk:130, defI:30,  defC:40,  defA:30  },
    marcher: { name:"Arqueiro a cavalo", atk:150, defI:40,  defC:30,  defA:50  },
    heavy:   { name:"Cavalaria Pesada",  atk:150, defI:200, defC:80,  defA:180 },
    ram:     { name:"Aríete",            atk:2,   defI:20,  defC:5,   defA:5   },
    catapult:{ name:"Catapulta",         atk:100, defI:100, defC:50,  defA:100 },
    knight:  { name:"Paladino",          atk:150, defI:250, defC:400, defA:150 },
    snob:    { name:"Nobre",             atk:30,  defI:100, defC:50,  defA:100 },
  };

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
      <button id="itz-btn-church"       style="background:#6a1b9a;color:#fff;border:none;border-radius:8px;padding:10px 16px;cursor:pointer;font-size:13px;font-weight:bold;box-shadow:0 2px 6px rgba(0,0,0,0.2);text-align:left;">⛪ Otimizador de Igreja</button>
      <button id="itz-btn-density"      style="background:#00695c;color:#fff;border:none;border-radius:8px;padding:10px 16px;cursor:pointer;font-size:13px;font-weight:bold;box-shadow:0 2px 6px rgba(0,0,0,0.2);text-align:left;">🗺️ Densidade de Bónus</button>
      <button id="itz-btn-readiness"    style="background:#b71c1c;color:#fff;border:none;border-radius:8px;padding:10px 16px;cursor:pointer;font-size:13px;font-weight:bold;box-shadow:0 2px 6px rgba(0,0,0,0.2);text-align:left;">⚔️ Prontidão de Ataque</button>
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
    const [r1, r2, r3] = await Promise.all([
      fetch(`/game.php?village=${villageId}&screen=overview_villages&mode=prod&group=0&page=-1`),
      fetch(`/game.php?village=${villageId}&screen=overview_villages&mode=buildings&group=0&page=-1`),
      fetch(`/game.php?village=${villageId}&screen=overview_villages&mode=units&group=0&page=-1`),
    ]);
    const [t1, t2, t3] = await Promise.all([r1.text(), r2.text(), r3.text()]);

    const doc1   = new DOMParser().parseFromString(t1, "text/html");
    const doc2   = new DOMParser().parseFromString(t2, "text/html");
    const doc3   = new DOMParser().parseFromString(t3, "text/html");
    const table1 = [...doc1.querySelectorAll("table.vis")].find(t => t.querySelectorAll("tr").length > 10);
    const table2 = [...doc2.querySelectorAll("table.vis")].find(t => t.querySelectorAll("tr").length > 10);
    const table3 = doc3.querySelector("#units_table");
    const prodRows  = [...(table1?.querySelectorAll("tr.nowrap") || [])];
    const buildRows = [...(table2?.querySelectorAll("tr.vrow")   || [])];

    // Ler tropas por aldeia do units_table
    // Cada aldeia tem 5 linhas: nome, na aldeia, no exterior, em trânsito, total
    const TROOP_COLS = ["spear","sword","axe","archer","spy","light","marcher","heavy","ram","catapult","knight","snob","militia"];
    const troopsById = {};
    if (table3) {
      const unitRows = [...table3.querySelectorAll("tbody tr")];
      let currentId = null;
      for (const row of unitRows) {
        // Linha de nome da aldeia
        const anchor = row.querySelector("a[href*='village=']");
        if (anchor && row.querySelector(".quickedit-vn")) {
          const m = anchor.href.match(/village=(\d+)/);
          if (m) {
            currentId = m[1];
            troopsById[currentId] = { atHome:{}, total:{} };
          }
          continue;
        }
        if (!currentId) continue;
        const label = row.querySelector("td:not(.unit-item)")?.textContent.trim();
        const cells = [...row.querySelectorAll("td.unit-item")];
        if (cells.length === 0) continue;
        if (label === "na aldeia") {
          cells.forEach((td, i) => {
            const unit = TROOP_COLS[i];
            if (unit) troopsById[currentId].atHome[unit] = parseInt(td.textContent.replace(/[^\d]/g,"")) || 0;
          });
        } else if (label === "total") {
          cells.forEach((td, i) => {
            const unit = TROOP_COLS[i];
            if (unit) troopsById[currentId].total[unit] = parseInt(td.textContent.replace(/[^\d]/g,"")) || 0;
          });
        }
      }
    }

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

      const avgRes = (wood + stone + iron) / 3;
      const criticalRes = [];
      if (avgRes > 0 && wood  < avgRes * 0.60) criticalRes.push("🌲 Madeira");
      if (avgRes > 0 && stone < avgRes * 0.60) criticalRes.push("🧱 Argila");
      if (avgRes > 0 && iron  < avgRes * 0.60) criticalRes.push("⚙️ Ferro");

      const fullRes = [];
      if (wood  > storage * 0.80) fullRes.push("🌲 Madeira");
      if (stone > storage * 0.80) fullRes.push("🧱 Argila");
      if (iron  > storage * 0.80) fullRes.push("⚙️ Ferro");

      // Poder ofensivo e defensivo com base nas tropas totais
      const troops = troopsById[id] || { atHome:{}, total:{} };
      const ATK_UNITS = ["axe","light","marcher","heavy","ram","catapult","knight","snob"];
      const DEF_UNITS = ["spear","sword","archer","heavy","knight"];
      const atkPower = ATK_UNITS.reduce((s,u) => s + (troops.total[u]||0) * (UNIT_STATS[u]?.atk||0), 0);
      const defPower = DEF_UNITS.reduce((s,u) => s + (troops.total[u]||0) * (UNIT_STATS[u]?.defI||0), 0);

      // Alerta sem tropas ofensivas: total offensivo = 0 E fazenda não está 90%+ cheia com nível 30
      const farmFull = pop_max > 0 && (pop / pop_max) >= 0.90 && (buildings['farm']||0) >= 30;
      const noOffTroops = !farmFull && ATK_UNITS.every(u => (troops.total[u]||0) === 0);

      return { id, name, x, y, points, wood, stone, iron, storage, tradersAvail, tradersTotal, pop, pop_max, hasQueue, queueItems, modelPct, missingBuildings, farmUrgent, buildings, criticalRes, fullRes, atkPower, defPower, troops, noOffTroops, farmFull };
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

    const critical    = details.filter(v => v.criticalRes.length > 0);
    const fullStorage = details.filter(v => v.fullRes.length > 0);
    const noTroops    = details.filter(v => v.noOffTroops).sort((a,b) => a.atkPower - b.atkPower);
    const avgPct      = Math.round(details.reduce((s,v) => s + v.modelPct, 0) / details.length);
    const totalAtk    = details.reduce((s,v) => s + v.atkPower, 0);
    const totalDef    = details.reduce((s,v) => s + v.defPower, 0);
    const atkRanking  = [...details].sort((a,b) => b.atkPower - a.atkPower);
    const defRanking  = [...details].sort((a,b) => b.defPower - a.defPower);
    const maxAtk      = atkRanking[0]?.atkPower || 1;
    const maxDef      = defRanking[0]?.defPower || 1;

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
            { label:'Aldeias',         value:details.length,      color:'#3355bb' },
            { label:'Rec. críticos',   value:critical.length,     color:critical.length>0?'#c62828':'#2e7d32' },
            { label:'Armazém cheio',   value:fullStorage.length,  color:fullStorage.length>0?'#e65100':'#2e7d32' },
            { label:'Modelo (média)',  value:avgPct+'%',          color:avgPct<80?'#e65100':'#2e7d32' },
            { label:'Poder off. total',value:Math.round(totalAtk/1000)+'k', color:'#b71c1c' },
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
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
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
          </div>
        </div>

        <!-- Ranking Poder Ofensivo + Defensivo -->
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:18px;">
          <div style="background:#fff3e0;border-radius:6px;padding:14px;">
            <div style="font-weight:bold;color:#b71c1c;margin-bottom:10px;">⚔️ Ranking Poder Ofensivo <span style="font-weight:normal;font-size:11px;color:#888;">(total conta: ${Math.round(totalAtk/1000)}k)</span></div>
            <div style="max-height:200px;overflow-y:auto;">
              ${atkRanking.slice(0,15).map((v,i) => `
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;font-size:12px;">
                  <span style="color:#999;min-width:18px;text-align:right;">${i+1}.</span>
                  <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${v.name}">${v.name}</span>
                  <div style="width:80px;background:#eee;border-radius:4px;height:8px;">
                    <div style="background:#b71c1c;border-radius:4px;height:8px;width:${Math.round(v.atkPower/maxAtk*100)}%;"></div>
                  </div>
                  <span style="min-width:45px;text-align:right;font-weight:bold;color:#b71c1c;">${Math.round(v.atkPower/1000)}k</span>
                </div>
              `).join('')}
            </div>
          </div>
          <div style="background:#e8f5e9;border-radius:6px;padding:14px;">
            <div style="font-weight:bold;color:#2e7d32;margin-bottom:10px;">🛡️ Ranking Poder Defensivo <span style="font-weight:normal;font-size:11px;color:#888;">(total conta: ${Math.round(totalDef/1000)}k)</span></div>
            <div style="max-height:200px;overflow-y:auto;">
              ${defRanking.slice(0,15).map((v,i) => `
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;font-size:12px;">
                  <span style="color:#999;min-width:18px;text-align:right;">${i+1}.</span>
                  <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${v.name}">${v.name}</span>
                  <div style="width:80px;background:#eee;border-radius:4px;height:8px;">
                    <div style="background:#2e7d32;border-radius:4px;height:8px;width:${Math.round(v.defPower/maxDef*100)}%;"></div>
                  </div>
                  <span style="min-width:45px;text-align:right;font-weight:bold;color:#2e7d32;">${Math.round(v.defPower/1000)}k</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <div style="font-weight:bold;color:#333;margin-bottom:10px;">🚨 Alertas</div>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:18px;">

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
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">⚔️ Poder off.</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">🛡️ Poder def.</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Rec. críticos</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Armazém</th>
              </tr>
            </thead>
            <tbody>
              ${details.sort((a,b)=>b.atkPower-a.atkPower).map(v=>`
                <tr style="border-bottom:1px solid #f0f0f0;${v.noOffTroops?'background:#fff8f8;':''}${v.farmUrgent?'background:#fff8e1;':''}">
                  <td style="padding:6px 8px;font-weight:500;">${v.name}${v.farmUrgent?' 🚜':''}${v.noOffTroops?' ⚔️':''}</td>
                  <td style="padding:6px 8px;text-align:center;">${v.points.toLocaleString()}</td>
                  <td style="padding:6px 8px;text-align:center;">${v.points>=10000?'🏆':v.hasQueue?'✅':'❌'}</td>
                  <td style="padding:6px 8px;text-align:center;font-size:11px;"><span style="color:${v.pop_max>0&&v.pop/v.pop_max>0.80?'#c62828':'#555'};">${v.pop_max>0?Math.round(v.pop/v.pop_max*100)+'%':'—'}</span></td>
                  <td style="padding:6px 8px;text-align:center;"><span style="color:${v.modelPct===100?'#2e7d32':v.modelPct>=75?'#558b2f':'#e65100'};font-weight:bold;">${v.modelPct}%</span></td>
                  <td style="padding:6px 8px;text-align:center;font-weight:bold;color:#b71c1c;">${v.atkPower>0?Math.round(v.atkPower/1000)+'k':'—'}</td>
                  <td style="padding:6px 8px;text-align:center;font-weight:bold;color:#2e7d32;">${v.defPower>0?Math.round(v.defPower/1000)+'k':'—'}</td>
                  <td style="padding:6px 8px;text-align:center;font-size:11px;">${v.criticalRes.length>0?`<span style="color:#c62828;">${v.criticalRes.join(' ')}</span>`:'—'}</td>
                  <td style="padding:6px 8px;text-align:center;font-size:11px;">${v.fullRes.length>0?`<span style="color:#e65100;">${v.fullRes.join(' ')}</span>`:'—'}</td>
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

    // Doadoras: aldeias com mercadores disponíveis e excesso acima de MIN_RESERVE + necessidade própria
    const donors = villages.map(v => ({
      ...v,
      availWood:  Math.max(0, v.wood  - MIN_RESERVE - v.needWood),
      availStone: Math.max(0, v.stone - MIN_RESERVE - v.needStone),
      availIron:  Math.max(0, v.iron  - MIN_RESERVE - v.needIron),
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

        <!-- Resumo de totais -->
        ${(() => {
          const totalWood  = details.reduce((s,v) => s+v.wood,  0);
          const totalStone = details.reduce((s,v) => s+v.stone, 0);
          const totalIron  = details.reduce((s,v) => s+v.iron,  0);
          const totalAll   = totalWood + totalStone + totalIron;
          const avgWood    = Math.round(totalWood  / details.length);
          const avgStone   = Math.round(totalStone / details.length);
          const avgIron    = Math.round(totalIron  / details.length);
          const woodPct    = totalAll > 0 ? Math.round(totalWood/totalAll*100)  : 0;
          const stonePct   = totalAll > 0 ? Math.round(totalStone/totalAll*100) : 0;
          const ironPct    = totalAll > 0 ? Math.round(totalIron/totalAll*100)  : 0;
          return `
          <div style="background:#e8f5e9;border-radius:6px;padding:14px;margin-bottom:12px;">
            <div style="font-weight:bold;color:#2e7d32;margin-bottom:10px;">📦 Total de recursos em conta (${details.length} aldeias)</div>
            <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;">
              <div style="background:#fff;border-radius:6px;padding:10px;text-align:center;border:1px solid #c8e6c9;">
                <div style="font-size:11px;color:#888;margin-bottom:3px;">🌲 Madeira</div>
                <div style="font-size:18px;font-weight:bold;color:#2e7d32;">${totalWood.toLocaleString()}</div>
                <div style="font-size:11px;color:#888;">média ${avgWood.toLocaleString()} · ${woodPct}%</div>
              </div>
              <div style="background:#fff;border-radius:6px;padding:10px;text-align:center;border:1px solid #c8e6c9;">
                <div style="font-size:11px;color:#888;margin-bottom:3px;">🧱 Argila</div>
                <div style="font-size:18px;font-weight:bold;color:#795548;">${totalStone.toLocaleString()}</div>
                <div style="font-size:11px;color:#888;">média ${avgStone.toLocaleString()} · ${stonePct}%</div>
              </div>
              <div style="background:#fff;border-radius:6px;padding:10px;text-align:center;border:1px solid #c8e6c9;">
                <div style="font-size:11px;color:#888;margin-bottom:3px;">⚙️ Ferro</div>
                <div style="font-size:18px;font-weight:bold;color:#546e7a;">${totalIron.toLocaleString()}</div>
                <div style="font-size:11px;color:#888;">média ${avgIron.toLocaleString()} · ${ironPct}%</div>
              </div>
              <div style="background:#fff;border-radius:6px;padding:10px;text-align:center;border:1px solid #c8e6c9;">
                <div style="font-size:11px;color:#888;margin-bottom:3px;">📊 Total</div>
                <div style="font-size:18px;font-weight:bold;color:#333;">${totalAll.toLocaleString()}</div>
                <div style="font-size:11px;color:#888;">média ${Math.round(totalAll/details.length).toLocaleString()}</div>
              </div>
            </div>
          </div>
          `;
        })()}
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

  // ─── SIMULADOR DE COMBATE ─────────────────────────────────────

  // Unidades de ataque (que o jogador usa para atacar)
  const ATTACK_UNITS  = ["axe","light","marcher","heavy","ram","catapult","knight","snob","archer","spear","sword"];
  // Unidades de defesa (que o inimigo pode ter)
  const DEFENSE_UNITS = ["spear","sword","axe","archer","spy","light","marcher","heavy","ram","catapult","knight","snob"];

  // Ordem das colunas na tabela de overview units (baseado nos headers encontrados)
  const UNIT_COLUMN_ORDER = ["spear","sword","axe","archer","spy","light","marcher","heavy","ram","catapult","knight","snob","militia"];

  // Bónus de muralha por nível — fórmula real do TW: 1.037^level
  function wallBonus(level) {
    return Math.pow(1.037, level);
  }

  // Bónus de fé (sem igreja = 0.5, com igreja = 1.0)
  // Assumimos que as aldeias do jogador têm fé total

  // Simulação de combate TW (fórmula simplificada mas precisa)
  function simulateCombat(atkUnits, defUnits, wallLevel = 0, faithAtk = 1.0, faithDef = 1.0) {
    // Calcular força de ataque total
    let atkPower = 0;
    let hasArchers = false;
    for (const [unit, qty] of Object.entries(atkUnits)) {
      if (!qty || !UNIT_STATS[unit]) continue;
      atkPower += UNIT_STATS[unit].atk * qty;
      if (unit === 'archer' || unit === 'marcher') hasArchers = true;
    }
    atkPower *= faithAtk;

    // Calcular força de defesa total
    let defPower = 0;
    for (const [unit, qty] of Object.entries(defUnits)) {
      if (!qty || !UNIT_STATS[unit]) continue;
      const s = UNIT_STATS[unit];
      defPower += hasArchers ? s.defA * qty : s.defI * qty;
    }
    defPower *= faithDef * wallBonus(wallLevel);

    if (atkPower === 0 || defPower === 0) return {
      atkLossPct: 0, defLossPct: defPower === 0 ? 100 : 0,
      atkLossRaw: 0, defLossRaw: defPower === 0 ? 100 : 0,
      outcome: defPower === 0 ? 'win' : 'lose'
    };

    // Fórmula TW calibrada: (força_oposta / total)^1.05 * 100
    // Calibrada com ratio=1.23 → atkLoss real 43.6%, calculado 43.1% ✓
    const total      = atkPower + defPower;
    const atkLossRaw = Math.pow(defPower / total, 1.05) * 100;
    const defLossRaw = Math.pow(atkPower / total, 1.05) * 100;
    const ratio      = atkPower / defPower;

    // O lado mais fraco perde tudo; o vencedor perde proporcionalmente
    const outcome      = ratio >= 1 ? 'win' : 'lose';
    const finalAtkLoss = ratio >= 1 ? atkLossRaw : 100;
    const finalDefLoss = ratio >= 1 ? 100 : defLossRaw;

    return {
      atkLossPct: Math.min(100, Math.round(finalAtkLoss)),
      defLossPct: Math.min(100, Math.round(finalDefLoss)),
      atkLossRaw: finalAtkLoss,
      defLossRaw: finalDefLoss,
      ratio, outcome
    };
  }

  // Calcular quantas tropas são necessárias para destruir a defesa (defLossPct = 100%)
  // Usa busca binária sobre o multiplicador de quantidade
  function calcTroopsNeeded(atkComposition, defUnits, wallLevel, faithAtk, faithDef) {
    // Verificar se com composição base já ganha
    const base = simulateCombat(atkComposition, defUnits, wallLevel, faithAtk, faithDef);
    if (base.outcome === 'win') return { multiplier: 1, needed: { ...atkComposition }, result: base };

    // Busca binária: encontrar multiplicador mínimo
    let lo = 1, hi = 500;
    for (let iter = 0; iter < 30; iter++) {
      const mid = (lo + hi) / 2;
      const scaled = {};
      for (const [u, q] of Object.entries(atkComposition)) scaled[u] = Math.ceil(q * mid);
      const res = simulateCombat(scaled, defUnits, wallLevel, faithAtk, faithDef);
      if (res.outcome === 'win') hi = mid; else lo = mid;
    }

    const multiplier = hi;
    const needed = {};
    for (const [u, q] of Object.entries(atkComposition)) needed[u] = Math.ceil(q * multiplier);
    const finalResult = simulateCombat(needed, defUnits, wallLevel, faithAtk, faithDef);
    return { multiplier, needed, result: finalResult };
  }

  async function fetchAllTroops() {
    const vid = game_data.village.id;
    const r = await fetch(`/game.php?village=${vid}&screen=overview_villages&mode=units&group=0&page=-1`);
    const t = await r.text();
    const doc = new DOMParser().parseFromString(t, "text/html");
    const table = [...doc.querySelectorAll("table.vis")].find(tb => tb.querySelectorAll("tr").length > 3);
    if (!table) return [];

    const rows = [...table.querySelectorAll("tbody tr")];
    const villages = [];
    let currentVillage = null;

    for (const row of rows) {
      const nameCell = row.querySelector(".quickedit-label");
      if (nameCell) {
        const labelText = nameCell.textContent.trim();
        const coordMatch = labelText.match(/\((\d+)\|(\d+)\)/);
        currentVillage = {
          id:   row.querySelector("[data-id]")?.dataset.id || nameCell.closest("[data-id]")?.dataset.id || "",
          name: nameCell.dataset.text || "",
          x: coordMatch ? parseInt(coordMatch[1]) : 0,
          y: coordMatch ? parseInt(coordMatch[2]) : 0,
          troops: {},
        };
        // id pode estar num atributo diferente
        const anchor = row.querySelector("a[href*='village=']");
        if (!currentVillage.id && anchor) {
          const m = anchor.href.match(/village=(\d+)/);
          if (m) currentVillage.id = m[1];
        }
        villages.push(currentVillage);
      }

      if (currentVillage) {
        const cells = row.querySelectorAll("td.unit-item");
        if (cells.length > 0) {
          // Linha "na aldeia" = linha 2 de cada village (index 1)
          const rowText = row.querySelector("td:not(.unit-item)")?.textContent.trim();
          if (rowText === "na aldeia" || rowText === "") {
            cells.forEach((td, i) => {
              const unit = UNIT_COLUMN_ORDER[i];
              if (unit && unit !== "militia") {
                currentVillage.troops[unit] = parseInt(td.textContent.replace(/[^\d]/g,"")) || 0;
              }
            });
          }
        }
      }
    }
    return villages.filter(v => v.id);
  }


  // ─── INTEGRAÇÃO COM SIMULADOR NATIVO ─────────────────────────
  
  // Lê os buffs dos displays #att_benefits_display e #def_benefits_display
  function readSimulatorBuffs(side) {
    const buffs = {};
    const unitNameToKey = {};
    for (const [k, v] of Object.entries(UNIT_STATS)) unitNameToKey[v.name.toLowerCase()] = k;

    const container = document.querySelector(`#${side}_benefits_display`);
    if (!container) return buffs;

    const spans = container.querySelectorAll("span.description");
    spans.forEach(span => {
      const text = span.textContent.trim();
      // Formato: "NomeUnidade: +X% poder do atacante" ou "+X% poder de defesa e ofensivo"
      const match = text.match(/^([^:]+):\s*\+(\d+(?:\.\d+)?)%\s*(poder do atacante|poder de defesa e ofensivo|poder de defesa)/i);
      if (!match) return;
      const unitName = match[1].trim().toLowerCase();
      const pct      = parseFloat(match[2]);
      const type     = match[3].toLowerCase();
      const key      = unitNameToKey[unitName];
      if (!key) return;
      if (!buffs[key]) buffs[key] = { atkBonus: 0, defBonus: 0 };
      if (type.includes('atacante')) buffs[key].atkBonus += pct;
      if (type.includes('defesa'))   buffs[key].defBonus += pct;
    });

    return buffs;
  }

  // Aplica buffs aos stats base de uma unidade
  function getBuffedStats(unit, atkBuffs, defBuffs) {
    const base = UNIT_STATS[unit];
    if (!base) return null;
    const ab = atkBuffs[unit]?.atkBonus || 0;
    const db = defBuffs[unit]?.defBonus || 0;
    return {
      atk:  base.atk  * (1 + ab / 100),
      defI: base.defI * (1 + db / 100),
      defC: base.defC * (1 + db / 100),
      defA: base.defA * (1 + db / 100),
    };
  }

  // Versão do simulateCombat que aceita buffs
  function simulateCombatWithBuffs(atkUnits, defUnits, wallLevel, faithAtk, faithDef, atkBuffs, defBuffs) {
    let atkPower = 0, hasArchers = false;
    for (const [unit, qty] of Object.entries(atkUnits)) {
      if (!qty) continue;
      const s = getBuffedStats(unit, atkBuffs, defBuffs) || UNIT_STATS[unit];
      if (!s) continue;
      atkPower += s.atk * qty;
      if (unit === 'archer' || unit === 'marcher') hasArchers = true;
    }
    atkPower *= faithAtk;

    let defPower = 0;
    for (const [unit, qty] of Object.entries(defUnits)) {
      if (!qty) continue;
      const s = getBuffedStats(unit, atkBuffs, defBuffs) || UNIT_STATS[unit];
      if (!s) continue;
      defPower += hasArchers ? s.defA * qty : s.defI * qty;
    }
    defPower *= faithDef * wallBonus(wallLevel);

    if (atkPower === 0 || defPower === 0) return {
      atkLossPct: 0, defLossPct: defPower === 0 ? 100 : 0,
      atkLossRaw: 0, defLossRaw: defPower === 0 ? 100 : 0,
      outcome: defPower === 0 ? 'win' : 'lose'
    };

    // Fórmula TW calibrada: (força_oposta / total)^1.05 * 100
    const ratio      = atkPower / defPower;
    const total      = atkPower + defPower;
    const atkLossRaw = Math.pow(defPower / total, 1.05) * 100;
    const defLossRaw = Math.pow(atkPower / total, 1.05) * 100;
    const outcome    = ratio >= 1 ? 'win' : 'lose';

    return {
      atkLossPct: Math.min(100, Math.round(ratio >= 1 ? atkLossRaw : 100)),
      defLossPct: Math.min(100, Math.round(ratio >= 1 ? 100 : defLossRaw)),
      atkLossRaw: ratio >= 1 ? atkLossRaw : 100,
      defLossRaw: ratio >= 1 ? 100 : defLossRaw,
      ratio, outcome
    };
  }

  function calcTroopsNeededWithBuffs(atkComp, defUnits, wallLevel, faithAtk, faithDef, atkBuffs, defBuffs) {
    const base = simulateCombatWithBuffs(atkComp, defUnits, wallLevel, faithAtk, faithDef, atkBuffs, defBuffs);
    if (base.outcome === 'win') return { multiplier: 1, needed: { ...atkComp }, result: base };

    let lo = 1, hi = 500;
    for (let iter = 0; iter < 30; iter++) {
      const mid = (lo + hi) / 2;
      const scaled = {};
      for (const [u, q] of Object.entries(atkComp)) scaled[u] = Math.ceil(q * mid);
      const res = simulateCombatWithBuffs(scaled, defUnits, wallLevel, faithAtk, faithDef, atkBuffs, defBuffs);
      if (res.outcome === 'win') hi = mid; else lo = mid;
    }
    const multiplier = hi;
    const needed = {};
    for (const [u, q] of Object.entries(atkComp)) needed[u] = Math.ceil(q * multiplier);
    return { multiplier, needed, result: simulateCombatWithBuffs(needed, defUnits, wallLevel, faithAtk, faithDef, atkBuffs, defBuffs) };
  }

  function initSimulatorIntegration() {
    if (!window.location.href.includes("screen=place") || !window.location.href.includes("mode=sim")) return;

    const form = document.querySelector("#simulator_form");
    if (!form) return;

    const calcBtn = form.querySelector("input[value='Calcular'], input[type='submit']");
    if (!calcBtn) return;

    const itzBtn = document.createElement("button");
    itzBtn.type = "button";
    itzBtn.textContent = "⚔️ Analisar iTzSpamPT";
    itzBtn.style.cssText = `margin-left:10px;padding:6px 14px;background:#b71c1c;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:13px;font-weight:bold;vertical-align:middle;`;
    calcBtn.parentNode.insertBefore(itzBtn, calcBtn.nextSibling);

    itzBtn.addEventListener("click", async () => {
      document.getElementById("itz-sim-result")?.remove();

      const getVal  = name => {
        const el = form.querySelector(`input[name="${name}"], select[name="${name}"]`);
        return el ? (parseFloat(el.value) || 0) : 0;
      };
      const getBool = name => {
        const el = form.querySelector(`input[name="${name}"]`);
        return el ? el.checked : false;
      };

      const UNIT_KEYS = ["spear","sword","axe","archer","spy","light","marcher","heavy","ram","catapult","knight","snob"];
      const atkUnits = {}, defUnits = {};
      UNIT_KEYS.forEach(u => {
        const a = getVal(`att_${u}`); if (a > 0) atkUnits[u] = a;
        const d = getVal(`def_${u}`); if (d > 0) defUnits[u] = d;
      });
      const militia = getVal("def_militia");
      if (militia > 0) defUnits["militia"] = militia;

      const wallLvl  = getVal("def_wall");
      const faithAtk = getBool("belief_att") ? 1.0 : 0.5;
      const faithDef = getBool("belief_def") ? 1.0 : 0.5;
      const morale   = (getVal("moral") || 100) / 100;
      const luck     = (getVal("luck") || 0) / 100;   // +/- sorte aplicada ao ataque
      const isNight  = getBool("night");
      const nightMult = isNight ? 2.0 : 1.0;           // noite dobra a defesa

      // Ler buffs visíveis no DOM
      const atkBuffs = readSimulatorBuffs('att');
      const defBuffs = readSimulatorBuffs('def');

      // Aplicar moral + sorte ao atacante
      const faithAtkFin = faithAtk * morale * (1 + luck);
      // Aplicar noite ao defensor
      const faithDefFin = faithDef * nightMult;

      if (Object.keys(defUnits).length === 0) { alert("⚠️ Preenche a defesa no simulador!"); return; }
      if (Object.keys(atkUnits).length === 0) { alert("⚠️ Preenche as tropas de ataque no simulador!"); return; }

      const { multiplier, needed, result } = calcTroopsNeededWithBuffs(atkUnits, defUnits, wallLvl, faithAtkFin, faithDefFin, atkBuffs, defBuffs);
      const unitKeys = Object.keys(needed).filter(u => needed[u] > 0);

      const outcomeColor = result.outcome==='win'?'#2e7d32':result.outcome==='partial'?'#e65100':'#c62828';
      const outcomeLabel = result.outcome==='win'?'✅ Vitória total':result.outcome==='partial'?'⚠️ Parcial':'❌ Derrota';

      // Resumo de modificadores aplicados
      const modifiers = [];
      if (morale < 1)      modifiers.push(`Moral ${Math.round(morale*100)}%`);
      if (luck !== 0)      modifiers.push(`Sorte ${luck>0?'+':''}${Math.round(luck*100)}%`);
      if (isNight)         modifiers.push(`🌙 Noite (+100% def)`);
      if (!getBool("belief_att")) modifiers.push(`Sem fé atk (50%)`);
      if (!getBool("belief_def")) modifiers.push(`Sem fé def (50%)`);
      const atkBuffList = Object.entries(atkBuffs).filter(([,v])=>v.atkBonus>0).map(([k,v])=>`${UNIT_STATS[k]?.name} +${v.atkBonus}%`);
      const defBuffList = Object.entries(defBuffs).filter(([,v])=>v.defBonus>0).map(([k,v])=>`${UNIT_STATS[k]?.name} +${v.defBonus}%`);

      const resultDiv = document.createElement("div");
      resultDiv.id = "itz-sim-result";
      resultDiv.style.cssText = `margin-top:16px;border:2px solid #b71c1c;border-radius:8px;overflow:hidden;font-family:Arial,sans-serif;font-size:13px;`;
      resultDiv.innerHTML = `
        <div style="background:#b71c1c;color:#fff;padding:10px 16px;font-weight:bold;display:flex;justify-content:space-between;align-items:center;">
          <span>⚔️ Análise iTzSpamPT</span>
          <button onclick="document.getElementById('itz-sim-result').remove()" style="background:transparent;border:none;color:#fff;cursor:pointer;font-size:16px;line-height:1;">✕</button>
        </div>

        <!-- Modificadores aplicados -->
        ${modifiers.length > 0 || atkBuffList.length > 0 || defBuffList.length > 0 ? `
        <div style="padding:8px 16px;background:#fff8e1;border-bottom:1px solid #ffe082;font-size:11px;color:#666;">
          ${modifiers.length > 0 ? `<span style="margin-right:12px;">⚙️ ${modifiers.join(' · ')}</span>` : ''}
          ${atkBuffList.length > 0 ? `<span style="color:#b71c1c;margin-right:12px;">⚔️ Buffs atk: ${atkBuffList.join(', ')}</span>` : ''}
          ${defBuffList.length > 0 ? `<span style="color:#1565c0;">🛡️ Buffs def: ${defBuffList.join(', ')}</span>` : ''}
        </div>` : ''}

        <!-- Resumo -->
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:1px;background:#eee;">
          ${[
            {label:'Resultado',       value:outcomeLabel,              color:outcomeColor},
            {label:'Baixas atacante', value:result.atkLossPct+'%',     color:'#c62828'},
            {label:'Baixas defensor', value:result.defLossPct+'%',     color:'#2e7d32'},
            {label:'Multiplicador',   value:multiplier.toFixed(1)+'x', color:'#3355bb'},
          ].map(m=>`
            <div style="background:#fff;padding:10px;text-align:center;">
              <div style="font-size:11px;color:#888;margin-bottom:3px;">${m.label}</div>
              <div style="font-size:17px;font-weight:bold;color:${m.color};">${m.value}</div>
            </div>
          `).join('')}
        </div>

        <!-- Tropas mínimas -->
        <div style="padding:12px 16px;background:#fff8f8;border-top:1px solid #eee;">
          <div style="font-weight:bold;color:#b71c1c;margin-bottom:8px;font-size:12px;">🎯 Tropas mínimas para destruir a defesa</div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${unitKeys.map(u=>`
              <div style="background:#fff;border:1px solid #eee;border-radius:6px;padding:6px 12px;text-align:center;min-width:80px;">
                <div style="font-size:10px;color:#888;">${UNIT_STATS[u]?.name||u}</div>
                <div style="font-size:16px;font-weight:bold;color:#b71c1c;">${needed[u].toLocaleString()}</div>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Distribuição aldeias -->
        <div style="padding:12px 16px;background:#fff;border-top:1px solid #eee;">
          <div style="font-weight:bold;color:#333;margin-bottom:8px;font-size:12px;">🏘️ Distribuição pelas tuas aldeias</div>
          <div id="itz-village-dist" style="font-size:12px;color:#888;">⏳ A carregar...</div>
        </div>
      `;
      form.parentNode.insertBefore(resultDiv, form.nextSibling);

      // Distribuição pelas aldeias
      fetchAllTroops().then(allVillages => {
        const remaining = { ...needed };
        const contributions = [];
        const sorted = [...allVillages]
          .filter(v => unitKeys.some(u => (v.troops[u]||0) > 0))
          .sort((a,b) => {
            const pA = unitKeys.reduce((s,u)=>s+(a.troops[u]||0)*(UNIT_STATS[u]?.atk||0),0);
            const pB = unitKeys.reduce((s,u)=>s+(b.troops[u]||0)*(UNIT_STATS[u]?.atk||0),0);
            return pB - pA;
          });

        for (const v of sorted) {
          if (Object.values(remaining).every(r=>r<=0)) break;
          const contrib = {}; let hasC = false;
          for (const u of unitKeys) {
            if ((remaining[u]||0)<=0) { contrib[u]=0; continue; }
            const give = Math.min(remaining[u], v.troops[u]||0);
            contrib[u] = give; remaining[u] -= give;
            if (give>0) hasC = true;
          }
          if (hasC) contributions.push({village:v, contrib});
        }

        const fulfilled = Object.values(remaining).every(r=>r<=0);
        const distEl = document.getElementById("itz-village-dist");
        if (!distEl) return;

        if (contributions.length === 0) {
          distEl.innerHTML = `<span style="color:#c62828;">❌ Sem tropas suficientes em nenhuma aldeia.</span>`;
          return;
        }

        distEl.innerHTML = `
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead style="background:#f5f5f5;">
              <tr>
                <th style="padding:5px 8px;text-align:left;border-bottom:1px solid #ddd;">Aldeia</th>
                ${unitKeys.map(u=>`<th style="padding:5px 8px;text-align:center;border-bottom:1px solid #ddd;">${UNIT_STATS[u]?.name||u}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${contributions.map(({village,contrib})=>`
                <tr style="border-bottom:1px solid #f0f0f0;">
                  <td style="padding:5px 8px;font-weight:500;">${village.name}</td>
                  ${unitKeys.map(u=>`
                    <td style="padding:5px 8px;text-align:center;">
                      ${contrib[u]>0
                        ?`<b style="color:#b71c1c;">${contrib[u].toLocaleString()}</b><br><span style="font-size:10px;color:#aaa;">/${(village.troops[u]||0).toLocaleString()}</span>`
                        :'<span style="color:#ddd;">—</span>'}
                    </td>
                  `).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
          <div style="margin-top:8px;padding:6px 10px;border-radius:4px;background:${fulfilled?'#e8f5e9':'#fff3e0'};color:${fulfilled?'#2e7d32':'#e65100'};font-weight:bold;font-size:12px;">
            ${fulfilled
              ?`✅ Tropas suficientes em ${contributions.length} aldeia(s)!`
              :`⚠️ Faltam: ${unitKeys.filter(u=>remaining[u]>0).map(u=>`${UNIT_STATS[u]?.name}: ${remaining[u].toLocaleString()}`).join(', ')}`}
          </div>
        `;
      });
    });
  }

  initSimulatorIntegration();

  // ─── OTIMIZADOR DE IGREJA ─────────────────────────────────────
  document.getElementById("itz-btn-church").addEventListener("click", () => {
    menuOpen = false;
    document.getElementById("itz-buttons").style.display = "none";
    runChurchOptimizer();
  });

  // Mapa de tipos de bónus (campo 7 do village.txt)
  const BONUS_TYPES = {
    1: { label:"100% Madeira",      icon:"🌲", priority:2 },
    2: { label:"100% Argila",       icon:"🧱", priority:2 },
    3: { label:"100% Ferro",        icon:"⚙️", priority:2 },
    4: { label:"10% População",     icon:"👥", priority:3 },
    5: { label:"33% Quartel",       icon:"⚔️", priority:3 },
    6: { label:"33% Estábulo",      icon:"🐴", priority:2 },
    7: { label:"50% Oficina",       icon:"🔧", priority:1 },
    8: { label:"30% Todos rec.",    icon:"💰", priority:4 },
    9: { label:"50% Armazém+Merc.", icon:"📦", priority:1 },
  };

  // Distância euclidiana simples (usada no redistribuidor)
  function distVillage(x1,y1,x2,y2) {
    return Math.sqrt(Math.pow(x2-x1,2)+Math.pow(y2-y1,2));
  }

  // Fórmula real do raio de igreja no TW: distância euclidiana pura
  function inChurchRadius(x1, y1, x2, y2, radius) {
    const dx = x2-x1, dy = y2-y1;
    return Math.sqrt(dx*dx + dy*dy) <= radius;
  }

  async function runChurchOptimizer() {
    const panel = document.createElement("div");
    panel.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.75);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;font-size:13px;`;
    panel.innerHTML = `
      <div style="background:#fff;border-radius:8px;padding:24px;width:860px;max-height:92vh;overflow-y:auto;box-shadow:0 4px 24px rgba(0,0,0,0.3);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
          <h2 style="margin:0;font-size:18px;color:#333;">⛪ Otimizador de Igreja</h2>
          <button id="church-close" style="padding:6px 16px;border-radius:6px;border:1px solid #ccc;background:#fff;cursor:pointer;">✕ Fechar</button>
        </div>

        <!-- Tabs -->
        <div style="display:flex;gap:8px;margin-bottom:16px;">
          <button id="tab-area" style="flex:1;padding:8px;border-radius:6px;border:none;background:#6a1b9a;color:#fff;cursor:pointer;font-weight:bold;font-size:12px;">📐 Por Área</button>
          <button id="tab-coord" style="flex:1;padding:8px;border-radius:6px;border:1px solid #ddd;background:#fff;color:#666;cursor:pointer;font-size:12px;">📍 Por Coordenada</button>
          <button id="tab-expand" style="flex:1;padding:8px;border-radius:6px;border:1px solid #ddd;background:#fff;color:#666;cursor:pointer;font-size:12px;">⛪➕ Expansão</button>
        </div>

        <!-- Nível da Igreja (comum) -->
        <div style="background:#f3e5f5;border-radius:8px;padding:14px;margin-bottom:14px;">
          <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">
            <div>
              <div style="font-size:12px;color:#666;margin-bottom:4px;">Nível da nova Igreja</div>
              <select id="church-level" style="padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;">
                <option value="4">Nível 1 (raio 4)</option>
                <option value="6" selected>Nível 2 (raio 6)</option>
                <option value="8">Nível 3 (raio 8)</option>
              </select>
            </div>
            <div id="area-inputs">
              <div style="font-size:12px;color:#666;margin-bottom:4px;">Área (canto sup. esq. → inf. dir.)</div>
              <div style="display:flex;gap:6px;align-items:center;">
                <input type="number" id="x1" placeholder="X1" style="width:65px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                <input type="number" id="y1" placeholder="Y1" style="width:65px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                <span style="color:#999;">→</span>
                <input type="number" id="x2" placeholder="X2" style="width:65px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                <input type="number" id="y2" placeholder="Y2" style="width:65px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
              </div>
            </div>
            <div id="coord-inputs" style="display:none;">
              <div style="font-size:12px;color:#666;margin-bottom:4px;">Coordenada obrigatória (X|Y)</div>
              <div style="display:flex;gap:6px;align-items:center;">
                <input type="number" id="cx" placeholder="X" style="width:70px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                <input type="number" id="cy" placeholder="Y" style="width:70px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                <span style="font-size:11px;color:#888;">A sede ficará a ≤ raio desta coord. — o script pesquisa automaticamente.</span>
              </div>
            </div>
            <div id="expand-inputs" style="display:none;">
              <div style="display:flex;gap:16px;flex-wrap:wrap;">
                <div>
                  <div style="font-size:12px;color:#666;margin-bottom:4px;">Igreja existente (X|Y)</div>
                  <div style="display:flex;gap:6px;align-items:center;">
                    <input type="number" id="ex" placeholder="X" style="width:70px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                    <input type="number" id="ey" placeholder="Y" style="width:70px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                    <select id="existing-level" style="padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;">
                      <option value="4">Nível 1 (raio 4)</option>
                      <option value="6" selected>Nível 2 (raio 6)</option>
                      <option value="8">Nível 3 (raio 8)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <div style="font-size:12px;color:#666;margin-bottom:4px;">Nova sede — Por área</div>
                  <div style="display:flex;gap:6px;align-items:center;">
                    <input type="number" id="ex1" placeholder="X1" style="width:60px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                    <input type="number" id="ey1" placeholder="Y1" style="width:60px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                    <span style="color:#999;">→</span>
                    <input type="number" id="ex2" placeholder="X2" style="width:60px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                    <input type="number" id="ey2" placeholder="Y2" style="width:60px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                  </div>
                </div>
                <div>
                  <div style="font-size:12px;color:#666;margin-bottom:4px;">Nova sede — Por coord. obrigatória</div>
                  <div style="display:flex;gap:6px;align-items:center;">
                    <input type="number" id="ecx" placeholder="X" style="width:70px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                    <input type="number" id="ecy" placeholder="Y" style="width:70px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:13px;" />
                    <span style="font-size:11px;color:#888;">opcional</span>
                  </div>
                </div>
              </div>
              <div style="margin-top:10px;background:#ede7f6;border-radius:6px;padding:10px;font-size:12px;color:#6a1b9a;">
                💡 <b>Automático:</b> deixa área e coordenada vazias — o script pesquisa automaticamente na zona de encaixe (distância entre raio existente e raio existente + raio nova) para garantir igrejas interligadas.
              </div>
            </div>
            <div style="margin-top:14px;">
              <button id="church-calc" style="padding:8px 20px;border-radius:6px;border:none;background:#6a1b9a;color:#fff;cursor:pointer;font-size:13px;font-weight:bold;">🔍 Analisar</button>
            </div>
          </div>
        </div>

        <div id="church-results" style="display:none;">
          <div id="church-summary" style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px;"></div>
          <div id="church-rankings"></div>
        </div>
      </div>
    `;
    document.body.appendChild(panel);
    panel.querySelector("#church-close").addEventListener("click", () => panel.remove());

    // Tabs
    let activeMode = 'area';
    const setTab = (mode) => {
      activeMode = mode;
      panel.querySelector("#area-inputs").style.display   = mode==='area'   ? "block" : "none";
      panel.querySelector("#coord-inputs").style.display  = mode==='coord'  ? "block" : "none";
      panel.querySelector("#expand-inputs").style.display = mode==='expand' ? "block" : "none";
      ['area','coord','expand'].forEach(m => {
        const btn = panel.querySelector(`#tab-${m}`);
        if (!btn) return;
        btn.style.background = m===mode ? '#6a1b9a' : '#fff';
        btn.style.color      = m===mode ? '#fff'    : '#666';
        btn.style.border     = m===mode ? 'none'    : '1px solid #ddd';
        btn.style.fontWeight = m===mode ? 'bold'    : 'normal';
      });
    };
    panel.querySelector("#tab-area").addEventListener("click",   () => setTab('area'));
    panel.querySelector("#tab-coord").addEventListener("click",  () => setTab('coord'));
    panel.querySelector("#tab-expand").addEventListener("click", () => setTab('expand'));

    panel.querySelector("#church-calc").addEventListener("click", async () => {
      const radius = parseInt(panel.querySelector("#church-level").value);
      const btn = panel.querySelector("#church-calc");
      btn.textContent = "⏳ A analisar...";
      btn.disabled = true;

      // Carregar village.txt
      const r = await fetch('/map/village.txt');
      const t = await r.text();
      const lines = t.trim().split('\n');

      const parseVillages = (xMin, xMax, yMin, yMax) => {
        const result = [];
        lines.forEach(l => {
          const p = l.split(',');
          if (p.length < 7) return;
          const vx = parseInt(p[2]), vy = parseInt(p[3]);
          if (vx >= xMin && vx <= xMax && vy >= yMin && vy <= yMax) {
            result.push({
              id: p[0],
              name: decodeURIComponent(p[1].replace(/\+/g,' ')),
              x: vx, y: vy,
              playerId: p[4],
              points: parseInt(p[5]),
              bonusType: parseInt(p[6]) || 0,
            });
          }
        });
        return result;
      };

      let candidates = [];
      let areaVillages = [];
      let mustCoverCoord = null;
      let existingChurch = null;

      if (activeMode === 'area') {
        const x1 = parseInt(panel.querySelector("#x1").value);
        const y1 = parseInt(panel.querySelector("#y1").value);
        const x2 = parseInt(panel.querySelector("#x2").value);
        const y2 = parseInt(panel.querySelector("#y2").value);
        if ([x1,y1,x2,y2].some(isNaN)) { alert("⚠️ Preenche todas as coordenadas!"); btn.textContent="🔍 Analisar"; btn.disabled=false; return; }
        const xMin=Math.min(x1,x2), xMax=Math.max(x1,x2), yMin=Math.min(y1,y2), yMax=Math.max(y1,y2);
        areaVillages = parseVillages(xMin, xMax, yMin, yMax);
        candidates = areaVillages;

      } else if (activeMode === 'coord') {
        const cx = parseInt(panel.querySelector("#cx").value);
        const cy = parseInt(panel.querySelector("#cy").value);
        if ([cx,cy].some(isNaN)) { alert("⚠️ Preenche a coordenada obrigatória!"); btn.textContent="🔍 Analisar"; btn.disabled=false; return; }

        mustCoverCoord = { x: cx, y: cy };
        const margin = radius + 1;
        areaVillages = parseVillages(cx - margin, cx + margin, cy - margin, cy + margin);
        candidates = areaVillages.filter(v => inChurchRadius(v.x, v.y, cx, cy, radius));

        if (candidates.length === 0) {
          alert(`⚠️ Nenhuma aldeia encontrada dentro do raio ${radius} da coordenada ${cx}|${cy}.`);
          btn.textContent="🔍 Analisar"; btn.disabled=false; return;
        }
        areaVillages = parseVillages(cx - radius*2, cx + radius*2, cy - radius*2, cy + radius*2);

      } else {
        // MODO EXPANSÃO
        const ex = parseInt(panel.querySelector("#ex").value);
        const ey = parseInt(panel.querySelector("#ey").value);
        const existingRadius = parseInt(panel.querySelector("#existing-level").value);
        if ([ex,ey].some(isNaN)) { alert("⚠️ Preenche a coordenada da igreja existente!"); btn.textContent="🔍 Analisar"; btn.disabled=false; return; }

        const ecx = parseInt(panel.querySelector("#ecx").value);
        const ecy = parseInt(panel.querySelector("#ecy").value);
        const hasCoord = !isNaN(ecx) && !isNaN(ecy);

        const ex1 = parseInt(panel.querySelector("#ex1").value);
        const ey1 = parseInt(panel.querySelector("#ey1").value);
        const ex2 = parseInt(panel.querySelector("#ex2").value);
        const ey2 = parseInt(panel.querySelector("#ey2").value);
        const hasArea = ![ex1,ey1,ex2,ey2].some(isNaN);

        existingChurch = { x: ex, y: ey, radius: existingRadius };

        if (hasCoord) {
          // Por coordenada obrigatória
          mustCoverCoord = { x: ecx, y: ecy };
          areaVillages = parseVillages(ecx - radius*2, ecx + radius*2, ecy - radius*2, ecy + radius*2);
          candidates = areaVillages.filter(v => inChurchRadius(v.x, v.y, ecx, ecy, radius));
        } else if (hasArea) {
          // Por área manual
          const xMin=Math.min(ex1,ex2), xMax=Math.max(ex1,ex2), yMin=Math.min(ey1,ey2), yMax=Math.max(ey1,ey2);
          areaVillages = parseVillages(xMin, xMax, yMin, yMax);
          candidates = areaVillages;
        } else {
          // MODO AUTOMÁTICO — zona de encaixe
          // Candidatas: aldeias no anel entre existingRadius e existingRadius+radius
          // Garante que as coberturas se tocam (interligadas) sem gap
          const minDist = existingRadius;
          const maxDist = existingRadius + radius;
          const searchMargin = maxDist + 2;

          areaVillages = parseVillages(
            ex - searchMargin, ex + searchMargin,
            ey - searchMargin, ey + searchMargin
          );

          candidates = areaVillages.filter(v => {
            const d = distVillage(v.x, v.y, ex, ey);
            return d >= minDist && d <= maxDist;
          });

          if (candidates.length === 0) {
            alert(`⚠️ Nenhuma aldeia encontrada na zona de encaixe (${minDist}–${maxDist} campos da igreja existente).`);
            btn.textContent="🔍 Analisar"; btn.disabled=false; return;
          }
        }

        if (candidates.length === 0) {
          alert(`⚠️ Nenhuma candidata encontrada.`);
          btn.textContent="🔍 Analisar"; btn.disabled=false; return;
        }
      }

      // Calcular score para cada candidata
      const scored = candidates.map(candidate => {
        const covered      = areaVillages.filter(v => inChurchRadius(candidate.x, candidate.y, v.x, v.y, radius));

        // No modo expansão, excluir aldeias já cobertas pela igreja existente
        const newlyCovered = existingChurch
          ? covered.filter(v => !inChurchRadius(v.x, v.y, existingChurch.x, existingChurch.y, existingChurch.radius))
          : covered;

        const coveredBonus = newlyCovered.filter(v => v.bonusType > 0);
        const bonusScore   = coveredBonus.reduce((s,v) => s + (BONUS_TYPES[v.bonusType]?.priority || 1), 0);
        const totalScore   = bonusScore * 10 + newlyCovered.length;
        const bonusCounts  = {};
        coveredBonus.forEach(v => { bonusCounts[v.bonusType] = (bonusCounts[v.bonusType]||0)+1; });

        const distToMust = mustCoverCoord ? distVillage(candidate.x, candidate.y, mustCoverCoord.x, mustCoverCoord.y) : null;
        const alreadyCovered = existingChurch ? covered.length - newlyCovered.length : 0;

        return { ...candidate, covered: newlyCovered.length, coveredTotal: covered.length, alreadyCovered, coveredBonus: coveredBonus.length, bonusScore, totalScore, bonusCounts, distToMust };
      });

      scored.sort((a,b) => b.totalScore - a.totalScore);
      const top10 = scored.slice(0, 10);

      btn.textContent = "🔍 Analisar"; btn.disabled = false;

      const bonusVillages = areaVillages.filter(v => v.bonusType > 0);
      panel.querySelector("#church-summary").innerHTML = [
        { label:'Aldeias na área',       value:areaVillages.length,    color:'#3355bb' },
        { label:'Aldeias bónus',          value:bonusVillages.length,   color:'#6a1b9a' },
        { label: existingChurch ? 'Novas cobertas (top1)' : mustCoverCoord ? 'Candidatas a sede' : 'Melhor cobertura',
          value: existingChurch ? (top10[0]?.covered||0) : mustCoverCoord ? candidates.length : (top10[0]?.covered||0),
          color:'#2e7d32' },
        { label:'Melhor bónus novas',     value:top10[0]?.coveredBonus||0, color:'#e65100' },
      ].map(m=>`
        <div style="background:#f9f9f9;border-radius:6px;padding:12px;text-align:center;border:1px solid #eee;">
          <div style="font-size:11px;color:#888;margin-bottom:4px;">${m.label}</div>
          <div style="font-size:22px;font-weight:bold;color:${m.color};">${m.value}</div>
        </div>
      `).join('');

      const maxScore = top10[0]?.totalScore || 1;
      panel.querySelector("#church-rankings").innerHTML = `
        <div style="font-weight:bold;color:#333;margin-bottom:10px;">
          🏆 Top 10 localizações para a Igreja (raio ${radius} campos)
          ${mustCoverCoord ? `<span style="font-size:11px;color:#6a1b9a;margin-left:8px;">📍 Todas cobrem obrigatoriamente ${mustCoverCoord.x}|${mustCoverCoord.y}</span>` : ''}
          ${existingChurch ? `<span style="font-size:11px;color:#888;margin-left:8px;">⛪ Excluindo cobertura de ${existingChurch.x}|${existingChurch.y} (raio ${existingChurch.radius})${!mustCoverCoord && activeMode==='expand' ? ` · 🔄 Zona automática ${existingChurch.radius}–${existingChurch.radius+radius} campos` : ''}</span>` : ''}
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead style="background:#f5f5f5;">
            <tr>
              <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">#</th>
              <th style="padding:7px 8px;text-align:left;border-bottom:1px solid #ddd;">Aldeia / Coordenadas</th>
              <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Bónus próprio</th>
              <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Cobertas</th>
              ${existingChurch ? `<th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;color:#888;">Já cobertas</th>` : ''}
              <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Bónus</th>
              ${mustCoverCoord ? `<th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Dist. coord.</th>` : ''}
              <th style="padding:7px 8px;text-align:left;border-bottom:1px solid #ddd;">Bónus no raio</th>
              <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Score</th>
            </tr>
          </thead>
          <tbody>
            ${top10.map((c,i) => {
              const ownBonus = BONUS_TYPES[c.bonusType];
              const bonusDetail = Object.entries(c.bonusCounts)
                .map(([type,count]) => `${BONUS_TYPES[type]?.icon||'?'} ${BONUS_TYPES[type]?.label||'?'} ×${count}`)
                .join(', ');
              const barWidth = Math.round(c.totalScore/maxScore*100);
              return `
                <tr style="border-bottom:1px solid #f0f0f0;${i===0?'background:#f3e5f5;':''}">
                  <td style="padding:6px 8px;text-align:center;font-weight:bold;color:${i===0?'#6a1b9a':'#999'};">${i+1}</td>
                  <td style="padding:6px 8px;">
                    <div style="font-weight:500;">${c.name}</div>
                    <div style="font-size:11px;color:#888;">(${c.x}|${c.y}) · ${c.points.toLocaleString()} pts</div>
                  </td>
                  <td style="padding:6px 8px;text-align:center;">${ownBonus?`<span title="${ownBonus.label}" style="font-size:16px;">${ownBonus.icon}</span>`:'—'}</td>
                  <td style="padding:6px 8px;text-align:center;font-weight:bold;">${c.covered}</td>
                  ${existingChurch ? `<td style="padding:6px 8px;text-align:center;font-size:11px;color:#aaa;">${c.alreadyCovered}</td>` : ''}
                  <td style="padding:6px 8px;text-align:center;font-weight:bold;color:#6a1b9a;">${c.coveredBonus}</td>
                  ${mustCoverCoord ? `<td style="padding:6px 8px;text-align:center;font-size:11px;color:#3355bb;">${c.distToMust?.toFixed(1)}</td>` : ''}
                  <td style="padding:6px 8px;font-size:11px;color:#555;">${bonusDetail||'—'}</td>
                  <td style="padding:6px 8px;text-align:center;">
                    <div style="display:flex;align-items:center;gap:6px;">
                      <div style="flex:1;background:#eee;border-radius:4px;height:8px;">
                        <div style="background:#6a1b9a;border-radius:4px;height:8px;width:${barWidth}%;"></div>
                      </div>
                      <span style="font-weight:bold;color:#6a1b9a;min-width:35px;">${c.totalScore}</span>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
        <div style="margin-top:10px;font-size:11px;color:#888;">
          💡 Score = (bónus cobertas × prioridade × 10) + aldeias totais cobertas. Prioridade: 30% todos=4, pop/quartel=3, estábulo/100% recurso=2, armazém/oficina=1.
        </div>
      `;
      panel.querySelector("#church-results").style.display = "block";
    });
  }

  // ─── DENSIDADE DE BÓNUS ───────────────────────────────────────
  document.getElementById("itz-btn-density").addEventListener("click", () => {
    menuOpen = false;
    document.getElementById("itz-buttons").style.display = "none";
    runBonusDensity();
  });

  const FRIENDLY_TRIBE_IDS = new Set(["22", "7", "30"]);

  async function runBonusDensity() {
    const loading = document.createElement("div");
    loading.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;`;
    loading.innerHTML = `<div style="background:#fff;border-radius:8px;padding:32px 48px;text-align:center;"><div style="font-size:18px;font-weight:bold;color:#333;margin-bottom:8px;">🗺️ A analisar mapa...</div><div style="font-size:13px;color:#888;">A carregar aldeias e jogadores...</div></div>`;
    document.body.appendChild(loading);

    const [vr, pr] = await Promise.all([
      fetch('/map/village.txt'),
      fetch('/map/player.txt'),
    ]);
    const [vt, pt] = await Promise.all([vr.text(), pr.text()]);

    // Mapa playerId → tribeId
    const playerTribe = {};
    pt.trim().split('\n').forEach(l => {
      const p = l.split(',');
      if (p.length >= 3) playerTribe[p[0]] = p[2];
    });

    const CELL = 25;
    const cells = {};

    vt.trim().split('\n').forEach(l => {
      const p = l.split(',');
      if (p.length < 7) return;
      const x = parseInt(p[2]), y = parseInt(p[3]);
      const playerId = p[4];
      const bonusType = parseInt(p[6]) || 0;
      if (isNaN(x) || isNaN(y)) return;

      const tribeId = playerTribe[playerId] || "0";
      if (FRIENDLY_TRIBE_IDS.has(tribeId)) return;

      const cx = Math.floor(x / CELL);
      const cy = Math.floor(y / CELL);
      const key = `${cx}_${cy}`;

      if (!cells[key]) cells[key] = { cx, cy, xMin:cx*CELL, yMin:cy*CELL, total:0, bonus:0, bonusScore:0, bonusCounts:{} };
      cells[key].total++;
      if (bonusType > 0) {
        cells[key].bonus++;
        cells[key].bonusScore += BONUS_TYPES[bonusType]?.priority || 1;
        cells[key].bonusCounts[bonusType] = (cells[key].bonusCounts[bonusType]||0)+1;
      }
    });

    loading.remove();

    const sorted    = Object.values(cells).filter(c => c.bonus > 0).sort((a,b) => b.bonusScore - a.bonusScore);
    const maxScore  = sorted[0]?.bonusScore || 1;
    const top20     = sorted.slice(0, 20);
    const totalConq = Object.values(cells).reduce((s,c) => s+c.total, 0);
    const totalBonus= Object.values(cells).reduce((s,c) => s+c.bonus, 0);

    const panel = document.createElement("div");
    panel.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.75);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;font-size:13px;`;
    panel.innerHTML = `
      <div style="background:#fff;border-radius:8px;padding:24px;width:980px;max-height:94vh;overflow-y:auto;box-shadow:0 4px 24px rgba(0,0,0,0.3);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
          <h2 style="margin:0;font-size:18px;color:#333;">🗺️ Densidade de Bónus por Zona (células 25×25)</h2>
          <button id="density-close" style="padding:6px 16px;border-radius:6px;border:1px solid #ccc;background:#fff;cursor:pointer;">✕ Fechar</button>
        </div>

        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px;">
          ${[
            { label:'Aldeias conquistáveis', value:totalConq.toLocaleString(),  color:'#3355bb' },
            { label:'Total bónus dispon.',   value:totalBonus.toLocaleString(), color:'#6a1b9a' },
            { label:'Zonas com bónus',       value:sorted.length,               color:'#2e7d32' },
            { label:'Melhor zona (score)',    value:maxScore,                    color:'#e65100' },
          ].map(m=>`
            <div style="background:#f9f9f9;border-radius:6px;padding:12px;text-align:center;border:1px solid #eee;">
              <div style="font-size:11px;color:#888;margin-bottom:4px;">${m.label}</div>
              <div style="font-size:20px;font-weight:bold;color:${m.color};">${m.value}</div>
            </div>
          `).join('')}
        </div>

        <div style="margin-bottom:16px;">
          <div style="font-weight:bold;color:#333;margin-bottom:8px;">🔥 Mapa de calor — Bónus conquistáveis</div>
          <div style="background:#1a1a2e;border-radius:8px;padding:12px;overflow:auto;max-height:300px;">
            <div id="heatmap-container" style="position:relative;display:inline-block;"></div>
          </div>
          <div style="font-size:11px;color:#888;margin-top:6px;">Cada quadrado = zona 25×25 campos. 🟡 alto score → 🟢 médio → escuro = baixo.</div>
        </div>

        <div style="font-weight:bold;color:#333;margin-bottom:8px;">🏆 Top 20 zonas por score de bónus</div>
        <div style="max-height:340px;overflow-y:auto;border:1px solid #eee;border-radius:6px;">
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead style="background:#f5f5f5;position:sticky;top:0;">
              <tr>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">#</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Zona</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Total</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Bónus</th>
                <th style="padding:7px 8px;text-align:left;border-bottom:1px solid #ddd;">Detalhe</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Score</th>
              </tr>
            </thead>
            <tbody>
              ${top20.map((c,i) => {
                const centerX = c.xMin + Math.floor(CELL/2);
                const centerY = c.yMin + Math.floor(CELL/2);
                const bonusDetail = Object.entries(c.bonusCounts)
                  .sort((a,b)=>(BONUS_TYPES[b[0]]?.priority||0)-(BONUS_TYPES[a[0]]?.priority||0))
                  .map(([t,n])=>`${BONUS_TYPES[t]?.icon||'?'} ${BONUS_TYPES[t]?.label||'?'} ×${n}`)
                  .join('  ');
                const barW = Math.round(c.bonusScore/maxScore*100);
                return `
                  <tr style="border-bottom:1px solid #f0f0f0;${i===0?'background:#e8f5e9;':''}">
                    <td style="padding:6px 8px;text-align:center;font-weight:bold;color:${i===0?'#2e7d32':'#999'};">${i+1}</td>
                    <td style="padding:6px 8px;text-align:center;">
                      <span style="font-weight:500;">${c.xMin}|${c.yMin} → ${c.xMin+CELL-1}|${c.yMin+CELL-1}</span>
                      <br><span style="font-size:10px;color:#888;">centro ~${centerX}|${centerY}</span>
                    </td>
                    <td style="padding:6px 8px;text-align:center;">${c.total}</td>
                    <td style="padding:6px 8px;text-align:center;font-weight:bold;color:#6a1b9a;">${c.bonus}</td>
                    <td style="padding:6px 8px;font-size:11px;color:#555;">${bonusDetail}</td>
                    <td style="padding:6px 8px;text-align:center;">
                      <div style="display:flex;align-items:center;gap:6px;">
                        <div style="flex:1;background:#eee;border-radius:4px;height:8px;min-width:60px;">
                          <div style="background:#00695c;border-radius:4px;height:8px;width:${barW}%;"></div>
                        </div>
                        <span style="font-weight:bold;color:#00695c;min-width:30px;">${c.bonusScore}</span>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div style="margin-top:8px;font-size:11px;color:#888;">
          💡 Score = soma das prioridades (30% todos=4, pop/quartel=3, estábulo/100% rec=2, armazém/oficina=1). Tribos amigas excluídas: BKT (22), BKT- (7), aliadas (30).
        </div>
      </div>
    `;
    document.body.appendChild(panel);
    panel.querySelector("#density-close").addEventListener("click", () => panel.remove());

    // Mapa de calor
    const allCells = Object.values(cells).filter(c => c.bonus > 0);
    if (allCells.length > 0) {
      const minCX = Math.min(...allCells.map(c=>c.cx));
      const maxCX = Math.max(...allCells.map(c=>c.cx));
      const minCY = Math.min(...allCells.map(c=>c.cy));
      const maxCY = Math.max(...allCells.map(c=>c.cy));
      const cellSize = Math.max(4, Math.min(12, Math.floor(900/(maxCX-minCX+1))));
      const container = panel.querySelector("#heatmap-container");
      container.style.width  = ((maxCX-minCX+1)*cellSize)+"px";
      container.style.height = ((maxCY-minCY+1)*cellSize)+"px";

      allCells.forEach(c => {
        const px = (c.cx-minCX)*cellSize;
        const py = (c.cy-minCY)*cellSize;
        const intensity = c.bonusScore / maxScore;
        const r = Math.round(intensity < 0.5 ? intensity*2*220 : 220*(1-(intensity-0.5)*1.5));
        const g = Math.round(80 + intensity*175);
        const b = Math.round(intensity < 0.5 ? 0 : (intensity-0.5)*2*60);
        const div = document.createElement("div");
        div.style.cssText = `position:absolute;left:${px}px;top:${py}px;width:${cellSize-1}px;height:${cellSize-1}px;background:rgb(${r},${g},${b});border-radius:1px;cursor:pointer;opacity:0.85;`;
        div.title = `Zona ${c.xMin}|${c.yMin} → ${c.xMin+CELL-1}|${c.yMin+CELL-1}\nBónus: ${c.bonus} | Score: ${c.bonusScore}\n${Object.entries(c.bonusCounts).map(([t,n])=>`${BONUS_TYPES[t]?.label}: ${n}`).join(', ')}`;
        container.appendChild(div);
      });
    }
  }

  // ─── PRONTIDÃO DE ATAQUE ─────────────────────────────────────
  document.getElementById("itz-btn-readiness").addEventListener("click", () => {
    menuOpen = false;
    document.getElementById("itz-buttons").style.display = "none";
    runAttackReadiness();
  });

  // Tempos base de produção (segundos, sem bónus de edifícios)
  const TRAIN_BASE = {
    axe:     { base: 599,  building: 'barracks' },
    light:   { base: 857,  building: 'stable'   },
    marcher: { base: 1284, building: 'stable'   },
    ram:     { base: 2395, building: 'garage'   },
  };

  // Full attack definition
  const FULL_ATK  = { axe: 6100, light: 2100, marcher: 700, ram: 500 };
  const HALF_MIN  = 2500; // Vikings mínimo para meio full
  const HALF_MAX  = 5000; // Vikings máximo para meio full

  // Grupo de ataque (aldeias 001-499)
  const GROUP_ATTACK = 28066;

  function trainTime(unit, buildingLevel, flagBonus = 0) {
    // flagBonus = 0.12 para +12% velocidade → divide tempo por (1 + flagBonus)
    return Math.round(TRAIN_BASE[unit].base / Math.pow(1.05, buildingLevel) / (1 + flagBonus));
  }

  function unitsInTime(unit, buildingLevel, seconds, flagBonus = 0) {
    const perUnit = trainTime(unit, buildingLevel, flagBonus);
    return Math.floor(seconds / perUnit);
  }

  function timeForUnits(unit, buildingLevel, count, flagBonus = 0) {
    return count * trainTime(unit, buildingLevel, flagBonus);
  }

  // Parse "HH:MM:SS" ou "hoje às HH:MM" → timestamp futuro
  function parseQueueTime(str, now) {
    if (!str) return null;
    // Formato "hoje às HH:MM"
    const todayMatch = str.match(/hoje às (\d+):(\d+)/);
    if (todayMatch) {
      const d = new Date(now);
      d.setHours(parseInt(todayMatch[1]), parseInt(todayMatch[2]), 0, 0);
      if (d < now) d.setDate(d.getDate() + 1);
      return d.getTime();
    }
    // Formato "amanhã às HH:MM"
    const tomorrowMatch = str.match(/amanhã às (\d+):(\d+)/);
    if (tomorrowMatch) {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      d.setHours(parseInt(tomorrowMatch[1]), parseInt(tomorrowMatch[2]), 0, 0);
      return d.getTime();
    }
    // Formato "DD/MM às HH:MM" ou "DD. MMM. às HH:MM"
    const dateMatch = str.match(/(\d+)[./]\s*(\w+)[./]?\s*às\s*(\d+):(\d+)/);
    if (dateMatch) {
      const d = new Date(now);
      d.setDate(parseInt(dateMatch[1]));
      d.setHours(parseInt(dateMatch[3]), parseInt(dateMatch[4]), 0, 0);
      return d.getTime();
    }
    return null;
  }

  function formatDate(ts) {
    const d = new Date(ts);
    return `${d.getDate().toString().padStart(2,'0')}/${(d.getMonth()+1).toString().padStart(2,'0')} ${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
  }

  function formatDuration(ms) {
    const h = Math.floor(ms/3600000);
    const m = Math.floor((ms%3600000)/60000);
    if (h > 24) return `${Math.floor(h/24)}d ${h%24}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  }

  async function runAttackReadiness() {
    const loading = document.createElement("div");
    loading.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;`;
    loading.innerHTML = `<div style="background:#fff;border-radius:8px;padding:32px 48px;text-align:center;"><div style="font-size:18px;font-weight:bold;color:#333;margin-bottom:8px;">⚔️ A carregar dados...</div><div style="font-size:13px;color:#888;" id="ready-progress">A recolher tropas e filas...</div></div>`;
    document.body.appendChild(loading);

    const setProgress = msg => { const el = document.getElementById("ready-progress"); if(el) el.textContent = msg; };
    const now = Date.now();

    // Buscar aldeias do grupo de ataque
    setProgress("A recolher aldeias de ataque...");
    const grR = await fetch(`/game.php?village=${game_data.village.id}&screen=overview_villages&mode=combined&group=${GROUP_ATTACK}&page=-1`);
    const grT = await grR.text();
    const attackVillageIds = new Set([...grT.matchAll(/village=(\d+)&(?:amp;)?screen=main/g)].map(m => m[1]));

    // Buscar tropas (units overview — linha "total")
    setProgress("A recolher tropas...");
    const [ur, br, pr, tr] = await Promise.all([
      fetch(`/game.php?village=${game_data.village.id}&screen=overview_villages&mode=units&group=${GROUP_ATTACK}&page=-1`),
      fetch(`/game.php?village=${game_data.village.id}&screen=overview_villages&mode=buildings&group=${GROUP_ATTACK}&page=-1`),
      fetch(`/game.php?village=${game_data.village.id}&screen=overview_villages&mode=prod&group=${GROUP_ATTACK}&page=-1`),
      fetch(`/game.php?village=${game_data.village.id}&screen=overview_villages&mode=tech&group=${GROUP_ATTACK}&page=-1`),
    ]);
    const [ut, bt, pt2, tt] = await Promise.all([ur.text(), br.text(), pr.text(), tr.text()]);

    // Parse tropas totais por aldeia
    const TROOP_COLS = ["spear","sword","axe","archer","spy","light","marcher","heavy","ram","catapult","knight","snob","militia"];
    const troopsById = {};
    const uDoc = new DOMParser().parseFromString(ut, "text/html");
    const uTable = uDoc.querySelector("#units_table");
    if (uTable) {
      const rows = [...uTable.querySelectorAll("tbody tr")];
      let curId = null;
      for (const row of rows) {
        const anchor = row.querySelector("a[href*='village=']");
        if (anchor && row.querySelector(".quickedit-vn")) {
          const m = anchor.href.match(/village=(\d+)/);
          if (m) { curId = m[1]; troopsById[curId] = {}; }
          continue;
        }
        if (!curId) continue;
        const label = row.querySelector("td:not(.unit-item)")?.textContent.trim();
        if (label === "total") {
          [...row.querySelectorAll("td.unit-item")].forEach((td,i) => {
            const unit = TROOP_COLS[i];
            if (unit) troopsById[curId][unit] = parseInt(td.textContent.replace(/[^\d]/g,"")) || 0;
          });
        }
      }
    }

    // Parse níveis de edifícios por aldeia
    const buildingsById = {};
    const bDoc = new DOMParser().parseFromString(bt, "text/html");
    const bTable = [...bDoc.querySelectorAll("table.vis")].find(t => t.querySelectorAll("tr").length > 10);
    bDoc.querySelectorAll("tr.vrow").forEach(row => {
      const id = row.id.replace("v_","");
      const b = {};
      row.querySelectorAll("td[class*='b_']").forEach(td => {
        const cls = [...td.classList].find(c => c.startsWith("b_"));
        if (cls) b[cls.replace("b_","")] = parseInt(td.textContent.trim()) || 0;
      });
      buildingsById[id] = b;
    });

    // Parse filas de recrutamento por aldeia
    const queuesById = {};
    const pDoc = new DOMParser().parseFromString(pt2, "text/html");
    const pTable = pDoc.querySelector("#production_table");
    if (pTable) {
      [...pTable.querySelectorAll("tbody tr.nowrap")].forEach(row => {
        const id = row.querySelector("[data-id]")?.dataset.id || "";
        if (!id) return;
        const recruitTd = [...row.querySelectorAll("td")].pop();
        const orders = [...recruitTd.querySelectorAll("li.order")];
        const queue = [];
        orders.forEach(li => {
          const img = li.querySelector("img");
          const title = img?.title || "";
          // Formato: "quantidade - nome - data"
          const m = title.match(/^(\d+)\s*-\s*([^-]+?)\s*-\s*(.+)$/);
          if (m) {
            const unitName = m[2].trim().toLowerCase();
            const unitMap = {
              'viking': 'axe', 'cavalaria leve': 'light',
              'arqueiro a cavalo': 'marcher', 'aríete': 'ram',
              'ariete': 'ram', 'lanceiro': 'spear', 'espadachim': 'sword',
              'arqueiro': 'archer', 'batedor': 'spy', 'cavalaria pesada': 'heavy',
              'catapulta': 'catapult', 'paladino': 'knight', 'nobre': 'snob'
            };
            const unit = unitMap[unitName];
            const endTime = parseQueueTime(m[3].trim(), now);
            if (unit && endTime) queue.push({ unit, qty: parseInt(m[1]), endTime });
          }
        });
        queuesById[id] = queue;
      });
    }

    // Parse bandeiras de recrutamento por aldeia
    const flagsById = {};
    const tDoc = new DOMParser().parseFromString(tt, "text/html");
    tDoc.querySelectorAll("tr[data-id]").forEach(row => {
      const id = row.dataset.id;
      if (!id || id === 'all') return;
      const flagSpan = row.querySelector(".flag_info span");
      const flagText = flagSpan?.textContent.trim() || "";
      const m = flagText.match(/\+(\d+)%\s*Velocidade de recrutamento/i);
      flagsById[id] = m ? parseInt(m[1]) / 100 : 0;
    });

    // Buscar tempos REAIS de produção de cada aldeia (barracks + stable + garage)
    // Parse "MM:SS" ou "HH:MM:SS" → segundos
    const parseTrainTime = str => {
      if (!str) return null;
      const parts = str.trim().split(':').map(Number);
      if (parts.length === 3) return parts[0]*3600 + parts[1]*60 + parts[2];
      if (parts.length === 2) return parts[0]*60 + parts[1];
      return null;
    };

    setProgress(`A ler tempos de produção reais (0/${attackVillageIds.size})...`);
    const trainTimesById = {}; // { id: { axe, light, marcher, ram } }
    let done = 0;

    for (const id of attackVillageIds) {
      setProgress(`A ler tempos de produção (${++done}/${attackVillageIds.size})...`);
      try {
        const rb = await fetch(`/game.php?village=${id}&screen=barracks`);
        const tb = await rb.text();
        await new Promise(r => setTimeout(r, 300));

        const rs = await fetch(`/game.php?village=${id}&screen=stable`);
        const ts = await rs.text();
        await new Promise(r => setTimeout(r, 300));

        const rg = await fetch(`/game.php?village=${id}&screen=garage`);
        const tg = await rg.text();
        await new Promise(r => setTimeout(r, 300));

        const getUnitTime = (html, unitKey) => {
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const rows = [...doc.querySelectorAll("table.vis tr")];
          for (const row of rows) {
            if (row.querySelector(`a[data-unit="${unitKey}"]`)) {
              const tds = [...row.querySelectorAll("td")];
              const m = tds[1]?.textContent.match(/(\d+:\d+:\d+)/);
              if (m) return parseTrainTime(m[1]);
            }
          }
          return null;
        };

        // Ler fila completa da página
        const getRealQueue = (html, buildingUnit) => {
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const items = [];
          doc.querySelectorAll("tr.lit").forEach(row => {
            const text = row.querySelector("td.lit-item")?.textContent.trim() || "";
            const timeEl = row.querySelector("td.lit-item span.timer, td.lit-item:last-child");
            const dateText = [...row.querySelectorAll("td.lit-item")].find(td => 
              td.textContent.includes("às") || td.textContent.includes("amanhã") || td.textContent.includes("hoje")
            )?.textContent.trim();
            
            // Extrair quantidade e unidade
            const qtyMatch = text.match(/^(\d+)\s+(.+)$/);
            if (!qtyMatch) return;
            const qty = parseInt(qtyMatch[1]);
            
            // Mapear nome PT para chave
            const nameMap = {
              'vikings': 'axe', 'viking': 'axe',
              'cavalaria leve': 'light', 'cavalarias leves': 'light',
              'arqueiros a cavalo': 'marcher', 'arqueiro a cavalo': 'marcher',
              'aríetes': 'ram', 'aríete': 'ram', 'ariete': 'ram', 'arietes': 'ram',
              'lanceiros': 'spear', 'lanceiro': 'spear',
              'espadachins': 'sword', 'espadachim': 'sword',
              'arqueiros': 'archer', 'arqueiro': 'archer',
              'batedores': 'spy', 'batedor': 'spy',
              'cavalaria pesada': 'heavy', 'cavalarias pesadas': 'heavy',
              'catapultas': 'catapult', 'catapulta': 'catapult',
              'paladinos': 'knight', 'paladino': 'knight',
              'nobres': 'snob', 'nobre': 'snob',
            };
            const unit = nameMap[qtyMatch[2].toLowerCase().trim()];
            if (!unit) return;

            const endTime = parseQueueTime(dateText || "", now);
            if (endTime) items.push({ unit, qty, endTime });
          });
          return items;
        };

        const barrQueue   = getRealQueue(tb, 'barracks');
        const stabQueue   = getRealQueue(ts, 'stable');
        const garQueue    = getRealQueue(tg, 'garage');
        const allRealQueue = [...barrQueue, ...stabQueue, ...garQueue];

        trainTimesById[id] = {
          axe:     getUnitTime(tb, 'axe'),
          light:   getUnitTime(ts, 'light'),
          marcher: getUnitTime(ts, 'marcher'),
          ram:     getUnitTime(tg, 'ram'),
          realQueue: allRealQueue,
        };
      } catch(e) {
        console.warn(`Erro ao ler tempos de ${id}:`, e);
      }
    }

    loading.remove();

    // Calcular prontidão para cada aldeia de ataque
    const results = [];

    for (const id of attackVillageIds) {
      const troops    = troopsById[id] || {};
      const buildings = buildingsById[id] || {};
      const times     = trainTimesById[id] || {};

      // Usar fila real (da página do quartel) se disponível, senão usar overview
      const queue = times.realQueue?.length > 0 ? times.realQueue : (queuesById[id] || []);
      const barrLevel = buildings['barracks'] || 1;
      const stabLevel = buildings['stable']   || 1;
      const garLevel  = buildings['garage']   || 1;
      const flagBonus = flagsById[id] || 0;

      const axeTime     = times.axe     || trainTime('axe',     barrLevel, flagBonus);
      const lightTime   = times.light   || trainTime('light',   stabLevel, flagBonus);
      const marcherTime = times.marcher || trainTime('marcher', stabLevel, flagBonus);
      const ramTime     = times.ram     || trainTime('ram',     garLevel,  flagBonus);

      // Tropas atuais
      const curAxe     = troops['axe']     || 0;
      const curLight   = troops['light']   || 0;
      const curMarcher = troops['marcher'] || 0;
      const curRam     = troops['ram']     || 0;

      // queueEnd separado por edifício — quartel, estábulo e oficina são independentes
      const queueEndBarr = queue.filter(q=>['axe','spear','sword','archer'].includes(q.unit)).reduce((m,q)=>Math.max(m,q.endTime), now);
      const queueEndStab = queue.filter(q=>['light','marcher','spy','heavy'].includes(q.unit)).reduce((m,q)=>Math.max(m,q.endTime), now);
      const queueEndGar  = queue.filter(q=>['ram','catapult'].includes(q.unit)).reduce((m,q)=>Math.max(m,q.endTime), now);

      const queueAxe     = queue.filter(q=>q.unit==='axe').reduce((s,q)=>s+q.qty,0);
      const queueLight   = queue.filter(q=>q.unit==='light').reduce((s,q)=>s+q.qty,0);
      const queueMarcher = queue.filter(q=>q.unit==='marcher').reduce((s,q)=>s+q.qty,0);
      const queueRam     = queue.filter(q=>q.unit==='ram').reduce((s,q)=>s+q.qty,0);

      // Tropas após fila atual
      const afterQueueAxe     = curAxe     + queueAxe;
      const afterQueueLight   = curLight   + queueLight;
      const afterQueueMarcher = curMarcher + queueMarcher;
      const afterQueueRam     = curRam     + queueRam;

      // Calcular quando atinge half/full — cada tropa usa o queueEnd do seu edifício
      const calcReadyTime = (currentAfterQueue, target, timePerUnit, qEnd) => {
        if (currentAfterQueue >= target) return qEnd;
        const needed = target - currentAfterQueue;
        return qEnd + needed * timePerUnit * 1000;
      };

      const halfAxeTime = calcReadyTime(afterQueueAxe, HALF_MIN,          axeTime,     queueEndBarr);
      const fullAxeTime  = calcReadyTime(afterQueueAxe,     FULL_ATK.axe,     axeTime,     queueEndBarr);
      const fullLcTime   = calcReadyTime(afterQueueLight,   FULL_ATK.light,   lightTime,   queueEndStab);
      const fullMaTime   = calcReadyTime(afterQueueMarcher, FULL_ATK.marcher, marcherTime, queueEndStab);
      const fullRamTime  = calcReadyTime(afterQueueRam,     FULL_ATK.ram,     ramTime,     queueEndGar);
      const fullTime     = Math.max(fullAxeTime, fullLcTime, fullMaTime, fullRamTime);

      // Estado atual
      const isHalf = afterQueueAxe >= HALF_MIN && afterQueueAxe < FULL_ATK.axe;
      const isFull = afterQueueAxe >= FULL_ATK.axe && afterQueueLight >= FULL_ATK.light &&
                     afterQueueMarcher >= FULL_ATK.marcher && afterQueueRam >= FULL_ATK.ram;

      // Só mostrar aldeias que vão atingir pelo menos meio full
      if (halfAxeTime > now + 30*24*3600*1000) continue; // ignora se > 30 dias

      results.push({
        id, name: "",
        curAxe, curLight, curMarcher, curRam,
        afterQueueAxe, afterQueueLight, afterQueueMarcher, afterQueueRam,
        queueEndBarr, queueEndStab, queueEndGar,
        halfAxeTime, fullTime,
        isHalf, isFull,
        barrLevel, stabLevel, garLevel, flagBonus,
        axeTime, lightTime, marcherTime, ramTime,
        realQueue: queue,
        axePct: Math.min(100, Math.round(afterQueueAxe/FULL_ATK.axe*100)),
      });
    }

    // Buscar nomes das aldeias do overview de buildings (já carregado)
    const nameDoc = new DOMParser().parseFromString(bt, "text/html");
    nameDoc.querySelectorAll(".quickedit-label").forEach(el => {
      const id = el.closest("[data-id]")?.dataset.id;
      const name = el.dataset.text || "";
      const r = results.find(r => r.id === id);
      if (r) r.name = name;
    });

    results.sort((a,b) => a.fullTime - b.fullTime);

    const fullNow   = results.filter(r => r.isFull).length;
    const halfNow   = results.filter(r => r.isHalf).length;
    const fullSoon  = results.filter(r => !r.isFull && r.fullTime < now + 7*24*3600*1000).length;

    const panel = document.createElement("div");
    panel.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.75);z-index:99999;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;font-size:13px;`;
    panel.innerHTML = `
      <div style="background:#fff;border-radius:8px;padding:24px;width:980px;max-height:94vh;overflow-y:auto;box-shadow:0 4px 24px rgba(0,0,0,0.3);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
          <h2 style="margin:0;font-size:18px;color:#333;">⚔️ Prontidão de Ataque</h2>
          <button id="ready-close" style="padding:6px 16px;border-radius:6px;border:1px solid #ccc;background:#fff;cursor:pointer;">✕ Fechar</button>
        </div>

        <!-- Definição de full -->
        <div style="background:#fff3e0;border-radius:6px;padding:10px 14px;margin-bottom:14px;font-size:12px;color:#666;">
          🎯 <b>Full:</b> ${FULL_ATK.axe.toLocaleString()} Vikings + ${FULL_ATK.light.toLocaleString()} LC + ${FULL_ATK.marcher.toLocaleString()} AC + ${FULL_ATK.ram.toLocaleString()} Arietes &nbsp;|&nbsp;
          ⚡ <b>Meio full:</b> ${HALF_MIN.toLocaleString()}–${HALF_MAX.toLocaleString()} Vikings
        </div>

        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px;">
          <div style="background:#f9f9f9;border-radius:6px;padding:12px;text-align:center;border:1px solid #eee;">
            <div style="font-size:11px;color:#888;margin-bottom:4px;">Full agora</div>
            <div id="summary-full" style="font-size:22px;font-weight:bold;color:#2e7d32;">${fullNow}</div>
          </div>
          <div style="background:#f9f9f9;border-radius:6px;padding:12px;text-align:center;border:1px solid #eee;">
            <div style="font-size:11px;color:#888;margin-bottom:4px;">Meio full agora</div>
            <div id="summary-half" style="font-size:22px;font-weight:bold;color:#e65100;">${halfNow}</div>
          </div>
          <div style="background:#f9f9f9;border-radius:6px;padding:12px;text-align:center;border:1px solid #eee;">
            <div id="summary-label" style="font-size:11px;color:#888;margin-bottom:4px;">Full em 7 dias</div>
            <div id="summary-date" style="font-size:22px;font-weight:bold;color:#3355bb;">${fullSoon}</div>
          </div>
          <div style="background:#f9f9f9;border-radius:6px;padding:12px;text-align:center;border:1px solid #eee;">
            <div style="font-size:11px;color:#888;margin-bottom:4px;">Aldeias analisadas</div>
            <div style="font-size:22px;font-weight:bold;color:#555;">${results.length}</div>
          </div>
        </div>

        <!-- Filtro por data -->
        <div style="background:#f9f9f9;border-radius:6px;padding:12px;margin-bottom:14px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <span style="font-size:12px;color:#666;">📅 Ver estado em:</span>
          <input type="datetime-local" id="target-date" style="padding:6px;border:1px solid #ddd;border-radius:4px;font-size:12px;" />
          <button id="btn-filter-date" style="padding:6px 14px;border-radius:4px;border:none;background:#b71c1c;color:#fff;cursor:pointer;font-size:12px;font-weight:bold;">Ver</button>
          <button id="btn-filter-reset" style="padding:6px 14px;border-radius:4px;border:1px solid #ddd;background:#fff;cursor:pointer;font-size:12px;">Agora</button>
          <span id="date-label" style="font-size:12px;color:#3355bb;font-weight:bold;"></span>
        </div>

        <div style="background:#e8f5e9;border-radius:6px;padding:12px;margin-bottom:14px;">
          <div style="font-size:12px;font-weight:bold;color:#2e7d32;margin-bottom:8px;">⚗️ Simular item de velocidade</div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <div>
              <div style="font-size:11px;color:#666;margin-bottom:3px;">Bónus %</div>
              <select id="item-bonus" style="padding:6px;border:1px solid #ddd;border-radius:4px;font-size:12px;">
                <option value="0">Sem item</option>
                <option value="0.10">+10%</option>
                <option value="0.15">+15%</option>
                <option value="0.25">+25%</option>
                <option value="0.50">+50%</option>
                <option value="custom">Personalizado</option>
              </select>
            </div>
            <div id="item-custom-div" style="display:none;">
              <div style="font-size:11px;color:#666;margin-bottom:3px;">% personalizado</div>
              <input type="number" id="item-custom-pct" min="1" max="200" placeholder="ex: 30"
                style="width:80px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:12px;" />
            </div>
            <div>
              <div style="font-size:11px;color:#666;margin-bottom:3px;">Duração</div>
              <select id="item-duration" style="padding:6px;border:1px solid #ddd;border-radius:4px;font-size:12px;">
                <option value="24">24 horas</option>
                <option value="48">48 horas</option>
                <option value="72">72 horas</option>
                <option value="168">7 dias</option>
                <option value="custom">Personalizado</option>
              </select>
            </div>
            <div id="duration-custom-div" style="display:none;">
              <div style="font-size:11px;color:#666;margin-bottom:3px;">Horas personalizadas</div>
              <input type="number" id="item-custom-hours" min="1" placeholder="horas"
                style="width:80px;padding:6px;border:1px solid #ddd;border-radius:4px;font-size:12px;" />
            </div>
            <div style="margin-top:14px;">
              <button id="btn-simulate-item" style="padding:6px 14px;border-radius:4px;border:none;background:#2e7d32;color:#fff;cursor:pointer;font-size:12px;font-weight:bold;">⚗️ Simular</button>
              <button id="btn-simulate-reset" style="padding:6px 14px;border-radius:4px;border:1px solid #ddd;background:#fff;cursor:pointer;font-size:12px;margin-left:6px;">Sem item</button>
            </div>
            <span id="item-label" style="font-size:12px;color:#2e7d32;font-weight:bold;"></span>
          </div>
        </div>

        <!-- Tabela -->
        <div style="max-height:420px;overflow-y:auto;border:1px solid #eee;border-radius:6px;">
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead style="background:#f5f5f5;position:sticky;top:0;">
              <tr>
                <th style="padding:7px 8px;text-align:left;border-bottom:1px solid #ddd;">Aldeia</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Estado</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Vikings</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">LC</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">AC</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Arietes</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Meio full em</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">Full em</th>
                <th style="padding:7px 8px;text-align:center;border-bottom:1px solid #ddd;">🔍</th>
              </tr>
            </thead>
            <tbody id="readiness-tbody"></tbody>
          </table>
        </div>
        <div style="margin-top:8px;font-size:11px;color:#888;">
          💡 Tropas = total (na aldeia + fora). Produção calculada com base nos níveis de quartel/estábulo/oficina após fim da fila atual.
        </div>
      </div>
    `;
    document.body.appendChild(panel);
    panel.querySelector("#ready-close").addEventListener("click", () => panel.remove());

    // Função que calcula tempo real considerando item de velocidade
    // Se o item está ativo durante [now, now+itemDuration], a produção é mais rápida nesse período
    const calcTimeWithItem = (qEnd, needed, timePerUnit, itemBonus, itemDurationMs) => {
      if (needed <= 0) return qEnd;
      if (itemBonus <= 0 || itemDurationMs <= 0) return qEnd + needed * timePerUnit * 1000;

      const itemEnd = now + itemDurationMs;
      const fastTime = Math.round(timePerUnit / (1 + itemBonus)); // tempo por unidade com item
      const prodStart = Math.max(qEnd, now);

      // Unidades produzidas durante o item (se a fila já terminou antes do fim do item)
      const itemActiveMs = Math.max(0, itemEnd - prodStart);
      const unitsInItemPeriod = Math.floor(itemActiveMs / 1000 / fastTime);

      if (unitsInItemPeriod >= needed) {
        // Tudo produzido durante o item
        return prodStart + needed * fastTime * 1000;
      } else {
        // Parte durante o item, resto depois
        const remainAfterItem = needed - unitsInItemPeriod;
        return itemEnd + remainAfterItem * timePerUnit * 1000;
      }
    };

    let currentItemBonus = 0;
    let currentItemDurationMs = 0;

    const renderTable = (atTime, itemBonus = 0, itemDurationMs = 0) => {
      const rows = results.map(r => {
        const secAfterBarr = Math.max(0, (atTime - r.queueEndBarr) / 1000);
        const secAfterStab = Math.max(0, (atTime - r.queueEndStab) / 1000);
        const secAfterGar  = Math.max(0, (atTime - r.queueEndGar)  / 1000);

        const queueDoneAxe     = atTime >= r.queueEndBarr ? r.afterQueueAxe     - r.curAxe     : 0;
        const queueDoneLight   = atTime >= r.queueEndStab ? r.afterQueueLight   - r.curLight   : 0;
        const queueDoneMarcher = atTime >= r.queueEndStab ? r.afterQueueMarcher - r.curMarcher : 0;
        const queueDoneRam     = atTime >= r.queueEndGar  ? r.afterQueueRam     - r.curRam     : 0;

        // Calcular produção com item se aplicável
        const effectiveAxeTime     = itemBonus > 0 ? Math.round(r.axeTime     / (1 + itemBonus)) : r.axeTime;
        const effectiveLightTime   = itemBonus > 0 ? Math.round(r.lightTime   / (1 + itemBonus)) : r.lightTime;
        const effectiveMarcherTime = itemBonus > 0 ? Math.round(r.marcherTime / (1 + itemBonus)) : r.marcherTime;
        const effectiveRamTime     = itemBonus > 0 ? Math.round(r.ramTime     / (1 + itemBonus)) : r.ramTime;

        const prodAxe     = atTime > r.queueEndBarr ? Math.floor(secAfterBarr / effectiveAxeTime)     : 0;
        const prodLight   = atTime > r.queueEndStab ? Math.floor(secAfterStab / effectiveLightTime)   : 0;
        const prodMarcher = atTime > r.queueEndStab ? Math.floor(secAfterStab / effectiveMarcherTime) : 0;
        const prodRam     = atTime > r.queueEndGar  ? Math.floor(secAfterGar  / effectiveRamTime)     : 0;

        const totalAxe     = Math.min(FULL_ATK.axe,     r.curAxe     + queueDoneAxe     + prodAxe);
        const totalLight   = Math.min(FULL_ATK.light,   r.curLight   + queueDoneLight   + prodLight);
        const totalMarcher = Math.min(FULL_ATK.marcher, r.curMarcher + queueDoneMarcher + prodMarcher);
        const totalRam     = Math.min(FULL_ATK.ram,     r.curRam     + queueDoneRam     + prodRam);

        const axePct  = Math.round(totalAxe/FULL_ATK.axe*100);
        const isFull  = totalAxe>=FULL_ATK.axe && totalLight>=FULL_ATK.light && totalMarcher>=FULL_ATK.marcher && totalRam>=FULL_ATK.ram;
        const isHalf  = totalAxe >= HALF_MIN && !isFull;

        return { r, totalAxe, totalLight, totalMarcher, totalRam, axePct, isFull, isHalf };
      });

      // Atualizar cards de resumo
      const fullCount = rows.filter(x => x.isFull).length;
      const halfCount = rows.filter(x => x.isHalf).length;
      const isNowView = atTime === now;
      const label7d   = isNowView ? 'Full em 7 dias' : `Full em ${formatDate(atTime)}`;

      panel.querySelector("#summary-full").textContent  = fullCount;
      panel.querySelector("#summary-half").textContent  = halfCount;
      panel.querySelector("#summary-label").textContent = isNowView ? 'Full em 7 dias' : `Full em data`;
      panel.querySelector("#summary-date").textContent  = isNowView
        ? results.filter(r => !r.isFull && r.fullTime < now + 7*24*3600*1000).length
        : fullCount;

      panel.querySelector("#readiness-tbody").innerHTML = rows.map(({ r, totalAxe, totalLight, totalMarcher, totalRam, axePct, isFull, isHalf }) => {
        const stateLabel = isFull
          ? `<span style="background:#2e7d32;color:#fff;padding:2px 8px;border-radius:10px;font-size:11px;">✅ Full</span>`
          : isHalf
          ? `<span style="background:#e65100;color:#fff;padding:2px 8px;border-radius:10px;font-size:11px;">⚡ Meio</span>`
          : `<span style="background:#eee;color:#888;padding:2px 8px;border-radius:10px;font-size:11px;">⏳ ${axePct}%</span>`;

        const halfInNormal = r.halfAxeTime > atTime ? formatDuration(r.halfAxeTime - atTime) : '✅';
        const fullInNormal = r.fullTime    > atTime ? formatDuration(r.fullTime    - atTime) : '✅';

        // Com item — calcular tempo de full com bónus
        let halfIn = halfInNormal;
        let fullIn = fullInNormal;
        if (itemBonus > 0) {
          const halfWithItem = calcTimeWithItem(r.queueEndBarr, Math.max(0, HALF_MIN - r.afterQueueAxe), r.axeTime, itemBonus, itemDurationMs);
          const fullAxeItem  = calcTimeWithItem(r.queueEndBarr, Math.max(0, FULL_ATK.axe - r.afterQueueAxe),         r.axeTime,     itemBonus, itemDurationMs);
          const fullLcItem   = calcTimeWithItem(r.queueEndStab, Math.max(0, FULL_ATK.light - r.afterQueueLight),     r.lightTime,   itemBonus, itemDurationMs);
          const fullMaItem   = calcTimeWithItem(r.queueEndStab, Math.max(0, FULL_ATK.marcher - r.afterQueueMarcher), r.marcherTime, itemBonus, itemDurationMs);
          const fullRamItem  = calcTimeWithItem(r.queueEndGar,  Math.max(0, FULL_ATK.ram - r.afterQueueRam),         r.ramTime,     itemBonus, itemDurationMs);
          const fullTimeItem = Math.max(fullAxeItem, fullLcItem, fullMaItem, fullRamItem);

          const halfSaved = r.halfAxeTime - halfWithItem;
          const fullSaved = r.fullTime    - fullTimeItem;

          if (halfWithItem <= atTime) {
            halfIn = `✅ <span style="color:#2e7d32;font-size:10px;">(já pronto)</span>`;
          } else {
            halfIn = `${formatDuration(halfWithItem - atTime)}<br><span style="color:#2e7d32;font-size:10px;">⚗️ -${formatDuration(halfSaved)}</span>`;
          }
          if (fullTimeItem <= atTime) {
            fullIn = `✅ <span style="color:#2e7d32;font-size:10px;">(já pronto)</span>`;
          } else {
            fullIn = `${formatDuration(fullTimeItem - atTime)}<br><span style="color:#2e7d32;font-size:10px;">⚗️ -${formatDuration(fullSaved)}</span>`;
          }
        }

        const rowId = `detail-${r.id}`;
        const queueDetail = r.realQueue.filter(q => ['axe','light','marcher','ram'].includes(q.unit));
        const bonusLines = [];
        if (r.flagBonus > 0) bonusLines.push(`🚩 Bandeira: +${Math.round(r.flagBonus*100)}% velocidade`);
        bonusLines.push(`⚔️ Quartel nível ${r.barrLevel} → ${r.axeTime}s/Viking`);
        bonusLines.push(`🐴 Estábulo nível ${r.stabLevel} → ${r.lightTime}s/LC, ${r.marcherTime}s/AC`);
        bonusLines.push(`🔧 Oficina nível ${r.garLevel} → ${r.ramTime}s/Ariete`);

        return `
          <tr style="border-bottom:1px solid #f0f0f0;cursor:pointer;" onclick="
            const d=document.getElementById('${rowId}');
            d.style.display=d.style.display==='none'?'table-row':'none';
          ">
            <td style="padding:6px 8px;font-weight:500;">${r.name}</td>
            <td style="padding:6px 8px;text-align:center;">${stateLabel}</td>
            <td style="padding:6px 8px;text-align:center;">
              <div style="font-weight:bold;color:${axePct>=100?'#2e7d32':axePct>=Math.round(HALF_MIN/FULL_ATK.axe*100)?'#e65100':'#c62828'};">${totalAxe.toLocaleString()}</div>
              <div style="background:#eee;border-radius:2px;height:4px;margin-top:2px;">
                <div style="background:${axePct>=100?'#2e7d32':'#b71c1c'};border-radius:2px;height:4px;width:${axePct}%;"></div>
              </div>
            </td>
            <td style="padding:6px 8px;text-align:center;color:${totalLight>=FULL_ATK.light?'#2e7d32':'#555'};">${totalLight.toLocaleString()}</td>
            <td style="padding:6px 8px;text-align:center;color:${totalMarcher>=FULL_ATK.marcher?'#2e7d32':'#555'};">${totalMarcher.toLocaleString()}</td>
            <td style="padding:6px 8px;text-align:center;color:${totalRam>=FULL_ATK.ram?'#2e7d32':'#555'};">${totalRam.toLocaleString()}</td>
            <td style="padding:6px 8px;text-align:center;color:#e65100;font-weight:bold;">${halfIn}</td>
            <td style="padding:6px 8px;text-align:center;color:#2e7d32;font-weight:bold;">${fullIn}</td>
            <td style="padding:6px 8px;text-align:center;color:#3355bb;">🔍</td>
          </tr>
          <tr id="${rowId}" style="display:none;background:#f8f9ff;">
            <td colspan="9" style="padding:10px 16px;font-size:12px;">
              <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;">
                <div>
                  <div style="font-weight:bold;color:#333;margin-bottom:6px;">📊 Cálculo detalhado</div>
                  <div style="color:#555;line-height:1.8;">
                    <div>🏘️ Tropas actuais (total): <b>${r.curAxe.toLocaleString()}</b> V / ${r.curLight.toLocaleString()} LC / ${r.curMarcher.toLocaleString()} AC / ${r.curRam.toLocaleString()} AR</div>
                    <div>📋 Em fila: <b>+${(r.afterQueueAxe-r.curAxe).toLocaleString()}</b> V / +${(r.afterQueueLight-r.curLight).toLocaleString()} LC / +${(r.afterQueueMarcher-r.curMarcher).toLocaleString()} AC / +${(r.afterQueueRam-r.curRam).toLocaleString()} AR</div>
                    <div>✅ Após fila: <b>${r.afterQueueAxe.toLocaleString()}</b> V / ${r.afterQueueLight.toLocaleString()} LC / ${r.afterQueueMarcher.toLocaleString()} AC / ${r.afterQueueRam.toLocaleString()} AR</div>
                    ${r.queueEndBarr > now ? `<div>⏰ Fila quartel termina: <b>${formatDate(r.queueEndBarr)}</b></div>` : ''}
                    ${r.queueEndStab > now ? `<div>⏰ Fila estábulo termina: <b>${formatDate(r.queueEndStab)}</b></div>` : ''}
                    ${r.queueEndGar  > now ? `<div>⏰ Fila oficina termina: <b>${formatDate(r.queueEndGar)}</b></div>`  : ''}
                    ${r.queueEndBarr <= now && r.queueEndStab <= now && r.queueEndGar <= now ? '<div>⏰ Sem fila activa</div>' : ''}
                    ${queueDetail.length > 0 ? `<div style="margin-top:4px;color:#888;">Fila: ${queueDetail.map(q=>`${q.qty} ${UNIT_STATS[q.unit]?.name||q.unit} (até ${formatDate(q.endTime)})`).join(' · ')}</div>` : ''}
                  </div>
                </div>
                <div>
                  <div style="font-weight:bold;color:#333;margin-bottom:6px;">⏱️ Cálculo de produção</div>
                  <div style="color:#555;line-height:1.8;font-size:11px;">
                    ${(() => {
                      const lines = [];
                      const needAxe     = Math.max(0, FULL_ATK.axe     - r.afterQueueAxe);
                      const needLight   = Math.max(0, FULL_ATK.light   - r.afterQueueLight);
                      const needMarcher = Math.max(0, FULL_ATK.marcher - r.afterQueueMarcher);
                      const needRam     = Math.max(0, FULL_ATK.ram     - r.afterQueueRam);
                      if (needAxe > 0) {
                        const secs = needAxe * r.axeTime;
                        lines.push(`🪓 ${needAxe.toLocaleString()} V × ${r.axeTime}s = <b>${formatDuration(secs*1000)}</b>`);
                      } else {
                        lines.push(`🪓 Vikings: <b style="color:#2e7d32">✅ completo após fila</b>`);
                      }
                      if (needLight > 0) {
                        const secs = needLight * r.lightTime;
                        lines.push(`🐴 ${needLight.toLocaleString()} LC × ${r.lightTime}s = <b>${formatDuration(secs*1000)}</b>`);
                      } else {
                        lines.push(`🐴 LC: <b style="color:#2e7d32">✅ completo após fila</b>`);
                      }
                      if (needMarcher > 0) {
                        const secs = needMarcher * r.marcherTime;
                        lines.push(`🏹 ${needMarcher.toLocaleString()} AC × ${r.marcherTime}s = <b>${formatDuration(secs*1000)}</b>`);
                      } else {
                        lines.push(`🏹 AC: <b style="color:#2e7d32">✅ completo após fila</b>`);
                      }
                      if (needRam > 0) {
                        const secs = needRam * r.ramTime;
                        lines.push(`🔨 ${needRam.toLocaleString()} AR × ${r.ramTime}s = <b>${formatDuration(secs*1000)}</b>`);
                      } else {
                        lines.push(`🔨 Arietes: <b style="color:#2e7d32">✅ completo após fila</b>`);
                      }
                      const bottleneck = Math.max(needAxe*r.axeTime, needLight*r.lightTime, needMarcher*r.marcherTime, needRam*r.ramTime);
                      if (bottleneck > 0) lines.push(`<span style="color:#b71c1c;font-weight:bold;">⏳ Bottleneck: ${formatDuration(bottleneck*1000)}</span>`);
                      return lines.map(l=>`<div>${l}</div>`).join('');
                    })()}
                  </div>
                </div>
                  <div style="color:#555;line-height:1.8;">
                    ${bonusLines.map(b=>`<div>${b}</div>`).join('')}
                  </div>
                </div>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    };

    renderTable(now, 0, 0);

    panel.querySelector("#btn-filter-date").addEventListener("click", () => {
      const val = panel.querySelector("#target-date").value;
      if (!val) return;
      const ts = new Date(val).getTime();
      panel.querySelector("#date-label").textContent = `→ ${formatDate(ts)}`;
      renderTable(ts, currentItemBonus, currentItemDurationMs);
    });
    panel.querySelector("#btn-filter-reset").addEventListener("click", () => {
      panel.querySelector("#date-label").textContent = "";
      renderTable(now, currentItemBonus, currentItemDurationMs);
    });

    // Mostrar/ocultar inputs personalizados
    panel.querySelector("#item-bonus").addEventListener("change", e => {
      panel.querySelector("#item-custom-div").style.display = e.target.value === 'custom' ? 'block' : 'none';
    });
    panel.querySelector("#item-duration").addEventListener("change", e => {
      panel.querySelector("#duration-custom-div").style.display = e.target.value === 'custom' ? 'block' : 'none';
    });

    panel.querySelector("#btn-simulate-item").addEventListener("click", () => {
      const bonusSel = panel.querySelector("#item-bonus").value;
      const durSel   = panel.querySelector("#item-duration").value;
      const bonus    = bonusSel === 'custom'
        ? (parseFloat(panel.querySelector("#item-custom-pct").value) || 0) / 100
        : parseFloat(bonusSel);
      const hours    = durSel === 'custom'
        ? (parseFloat(panel.querySelector("#item-custom-hours").value) || 24)
        : parseFloat(durSel);
      if (bonus <= 0) { alert("⚠️ Define um bónus válido!"); return; }
      currentItemBonus      = bonus;
      currentItemDurationMs = hours * 3600 * 1000;
      panel.querySelector("#item-label").textContent = `⚗️ +${Math.round(bonus*100)}% por ${hours}h — coluna verde = tempo poupado`;
      const atTime = (() => { const v = panel.querySelector("#target-date").value; return v ? new Date(v).getTime() : now; })();
      renderTable(atTime, currentItemBonus, currentItemDurationMs);
    });

    panel.querySelector("#btn-simulate-reset").addEventListener("click", () => {
      currentItemBonus = 0;
      currentItemDurationMs = 0;
      panel.querySelector("#item-label").textContent = "";
      const atTime = (() => { const v = panel.querySelector("#target-date").value; return v ? new Date(v).getTime() : now; })();
      renderTable(atTime, 0, 0);
    });
  }

})();
