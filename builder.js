/* Weapon Modder – Optimierer-Kern.
 * Läuft im Browser (window.Builder) und in Node (module.exports).
 * Datenquelle: https://json.tarkov.dev/<modus>/items + items_en
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Builder = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SIGHT_CATS = ['scope', 'assault-scope', 'reflex-sight', 'compact-reflex-sight', 'special-scope', 'ironsight'];
  const TACT_CATS = ['comb-tact-device', 'flashlight'];
  const NEG = -Infinity;
  // MOA = (Streuung Waffe + Streuung Lauf) * Faktor – gegen die Preset-Werte von tarkov.dev geprüft
  const MOA_FACTOR = 34.4;
  const TRADER_NAMES = {
    '54cb50c76803fa8b248b4571': 'Prapor', '54cb57776803fa99248b456e': 'Therapist', '579dc571d53a0658a154fbec': 'Fence',
    '58330581ace78e27b8b10cee': 'Skier', '5935c25fb3acc3127c3d8cd9': 'Peacekeeper', '5a7c2eca46aef81a7ca2145d': 'Mechanic',
    '5ac3b934156ae10c4430e83c': 'Ragman', '5c0647fdd443bc2504c2d371': 'Jaeger', '6617beeaa9cfa777ca915b7c': 'Ref (Arena)',
  };
  const traderName = (id) => TRADER_NAMES[id] || 'Händler';
  const REF_ID = '6617beeaa9cfa777ca915b7c';
  const asset = (id, suffix) => 'https://assets.tarkov.dev/' + id + suffix;

  /** Rohdaten aufbereiten. */
  function prepare(raw, en, barters) {
    const items = raw.data.items;
    const cats = raw.data.itemCategories;
    const tr = (en && en.data) || {};
    const t = (k) => (k in tr ? tr[k] : k);
    const catInfo = {};
    for (const id in cats) catInfo[id] = { norm: cats[id].normalizedName, name: t(cats[id].name) };
    const weapons = [];
    for (const id in items) {
      const it = items[id];
      const p = it.properties;
      if (p && p.propertiesType === 'ItemPropertiesWeapon' && (p.slots || []).length) {
        const c = catInfo[(it.categories || [])[0]] || { norm: '?', name: '?' };
        const preset = p.defaultPreset && items[p.defaultPreset];
        weapons.push({
          id, name: t(it.name), shortName: t(it.shortName), category: c.name,
          icon: (preset && preset.iconLink) || it.iconLink || asset(id, '-icon.webp'),
          image: (preset && preset.image512pxLink) || it.image512pxLink || asset(id, '-512.webp'),
        });
      }
    }
    weapons.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    // Ref (Arena-Händler) verkauft Teile gegen GP-Coins: als Angebote aufnehmen und reine Arena-Teile markieren
    const arenaOnly = new Set();
    const blist = barters && barters.data ? Object.values(barters.data) : [];
    if (blist.length) {
      let gpId = null;
      for (const id in items) if (items[id].normalizedName === 'gp-coin') { gpId = id; break; }
      const gpValue = (raw.data.settings && raw.data.settings.gpCoinValue) || (gpId && items[gpId].basePrice) || 0;
      const offered = (b) => b.offeredItem && b.offeredItem.item;
      const elsewhere = new Set();
      for (const b of blist) if (b.trader !== REF_ID && offered(b)) elsewhere.add(offered(b));
      const refOnly = new Set();
      for (const b of blist) {
        const id = offered(b);
        const it = id && items[id];
        if (b.trader !== REF_ID || !it || !(it.types || []).includes('mods')) continue;
        if (!(it.buyFromTrader || []).some((o) => o.trader !== REF_ID) && !elsewhere.has(id)) refOnly.add(id);
        const req = b.requiredItems || [];
        if (!gpId || !gpValue || !req.length || req.some((r) => r.item !== gpId)) continue;
        const gp = req.reduce((a, r) => a + (r.count || 0), 0) / (b.offeredItem.count || 1);
        (it.buyFromTrader = it.buyFromTrader || []).push({ trader: REF_ID, priceRUB: Math.round(gp * gpValue), minTraderLevel: b.minTraderLevel || 1, taskUnlock: b.taskUnlock || null, gp });
      }
      refOnly.forEach((id) => arenaOnly.add(id));
    }
    // Händler, die überhaupt Waffenteile verkaufen
    const tset = new Set();
    for (const id in items) if ((items[id].types || []).includes('mods')) for (const o of items[id].buyFromTrader || []) tset.add(o.trader);
    const traders = [...tset].map((id) => ({ id, name: traderName(id) })).sort((a, b) => a.name.localeCompare(b.name));
    return { items, catInfo, t, weapons, traders, arenaOnly, hasBarters: blist.length > 0 };
  }

  function catNorms(db, it) {
    const out = [];
    for (const c of it.categories || []) if (db.catInfo[c]) out.push(db.catInfo[c].norm);
    return out;
  }

  /** Günstigste Bezugsquelle eines Items unter den Verfügbarkeits-Optionen. */
  function priceOf(it, av) {
    av = av || {};
    const maxLL = av.maxLL || 4;
    let best = null;
    for (const o of it.buyFromTrader || []) {
      const lim = av.traderLL && av.traderLL[o.trader] != null ? av.traderLL[o.trader] : maxLL;
      if ((o.minTraderLevel || 1) > lim) continue;
      if (o.taskUnlock && av.tasks === false) continue;
      const p = o.priceRUB;
      if (p == null) continue;
      if (!best || p < best.price) best = { price: p, source: traderName(o.trader) + ' LL' + (o.minTraderLevel || 1) + (o.gp ? ' (' + (Math.round(o.gp * 10) / 10) + ' GP)' : '') + (o.taskUnlock ? ' (Quest)' : '') };
    }
    if (av.flea !== false && !(it.types || []).includes('noFlea')) {
      const p = it.avg24hPrice || it.lastLowPrice;
      if (p && (!best || p < best.price)) best = { price: p, source: 'Flohmarkt' };
    }
    return best;
  }

  /** Alle für eine Waffe erreichbaren Mods (rekursiv über die Slots) als kompakter Graph. */
  function buildGraph(db, weaponId) {
    const items = db.items;
    const W = items[weaponId];
    if (!W) throw new Error('Unbekannte Waffe: ' + weaponId);
    const ids = [weaponId];
    const idx = new Map([[weaponId, 0]]);
    const depth = [0];
    for (let q = 0; q < ids.length; q++) {
      const p = items[ids[q]].properties || {};
      for (const s of p.slots || []) {
        for (const c of (s.filters && s.filters.allowedItems) || []) {
          if (!items[c] || idx.has(c)) continue;
          idx.set(c, ids.length); ids.push(c); depth.push(depth[q] + 1);
        }
      }
    }
    const n = ids.length;
    const nodes = new Array(n);
    const slotOwner = new Map();
    for (let i = 0; i < n; i++) {
      const it = items[ids[i]];
      const p = it.properties || {};
      const norms = catNorms(db, it);
      const slots = [];
      for (const s of p.slots || []) {
        const children = [];
        for (const c of (s.filters && s.filters.allowedItems) || []) if (idx.has(c)) children.push(idx.get(c));
        slots.push({ id: s.id, nameId: s.nameId, required: !!s.required, children });
        slotOwner.set(s.id, i);
      }
      nodes[i] = {
        i, id: ids[i], name: db.t(it.name), shortName: db.t(it.shortName),
        rec: i === 0 ? 0 : (p.recoilModifier || 0),
        ergo: i === 0 ? 0 : (p.ergonomics || 0),
        acc: i === 0 ? 0 : (p.accuracyModifier || 0),
        weight: it.weight || 0,
        capacity: p.capacity || 0,
        malf: p.malfunctionChance || 0,
        coi: i !== 0 && p.propertiesType === 'ItemPropertiesBarrel' ? (p.centerOfImpact || 0) : 0, // Streuung des Laufs
        norms, cat: norms[0] || '?', catName: (db.catInfo[(it.categories || [])[0]] || {}).name || '?',
        slots, conf: new Set(), slotConf: [], depth: depth[i], link: it.link, icon: it.iconLink || asset(ids[i], '-icon.webp'), item: it,
      };
    }
    // Konflikte: Item<->Item (symmetrisch), Item->Kategorie, Item->Slot
    const byCat = new Map();
    for (const nd of nodes) for (const c of nd.item.categories || []) {
      if (!byCat.has(c)) byCat.set(c, []);
      byCat.get(c).push(nd.i);
    }
    for (const nd of nodes) {
      for (const c of nd.item.conflictingItems || []) {
        const j = idx.get(c);
        if (j === undefined || j === nd.i) continue;
        nd.conf.add(j); nodes[j].conf.add(nd.i);
      }
      for (const c of nd.item.conflictingCategories || []) for (const j of byCat.get(c) || []) {
        if (j === nd.i) continue;
        nd.conf.add(j); nodes[j].conf.add(nd.i);
      }
      for (const sid of nd.item.conflictingSlotIds || []) if (slotOwner.has(sid)) nd.slotConf.push(sid);
      // Teil listet sich selbst als Konflikt: darf nicht in sich selbst stecken
      if ((nd.item.conflictingItems || []).includes(nd.id)) for (const s of nd.slots) s.children = s.children.filter((c) => c !== nd.i);
    }
    const wp = W.properties;
    const presetParts = new Set();
    const preset = wp.defaultPreset && items[wp.defaultPreset];
    if (preset) for (const c of preset.containsItems || []) if (idx.has(c.item)) presetParts.add(idx.get(c.item));
    // Gewicht des Standard-Presets (Waffe + alle Preset-Teile), einmal mit und einmal ohne dessen Magazin
    let presetWeight = W.weight || 0, presetWeightNoMag = W.weight || 0;
    if (preset) for (const c of preset.containsItems || []) {
      const it = items[c.item];
      if (!it || c.item === weaponId) continue;
      const w = (it.weight || 0) * (c.count || 1);
      presetWeight += w;
      if (!catNorms(db, it).includes('magazine')) presetWeightNoMag += w;
    }
    return {
      weaponId, nodes, idx, presetParts,
      base: { recoilV: wp.recoilVertical, recoilH: wp.recoilHorizontal, ergo: wp.ergonomics, weight: W.weight || 0, coi: wp.centerOfImpact || 0 },
      preset: preset && preset.properties ? {
        recoilV: preset.properties.recoilVertical, recoilH: preset.properties.recoilHorizontal, ergo: preset.properties.ergonomics, moa: preset.properties.moa, weight: presetWeight, weightNoMag: presetWeightNoMag,
      } : null,
    };
  }

  const isSight = (nd) => nd.norms.includes('sights');
  const isTact = (nd) => TACT_CATS.some((c) => nd.norms.includes(c));
  const isForegrip = (nd) => nd.norms.includes('foregrip');
  const isSilencer = (nd) => nd.norms.includes('silencer') ||
    (!nd.norms.includes('muzzle-device') && typeof nd.item.loudness === 'number' && nd.item.loudness <= -20);
  const isMag = (nd) => nd.norms.includes('magazine');
  const isBipod = (nd) => nd.norms.includes('bipod');

  /** Für die Waffe erlaubte Munition mit Recoil-/Präzisions-Modifier und Gewicht je Patrone. */
  function ammoInfo(db, id) {
    const it = id && db.items[id];
    if (!it) return null;
    const p = it.properties || {};
    return { id, name: db.t(it.name), shortName: db.t(it.shortName), weight: it.weight || 0, rec: p.recoilModifier || 0, acc: p.accuracyModifier || 0 };
  }
  function ammoList(db, weaponId) {
    const p = db.items[weaponId].properties || {};
    return (p.allowedAmmo || []).map((id) => ammoInfo(db, id)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Auswahllisten für die Oberfläche. */
  function analyze(db, weaponId) {
    const g = buildGraph(db, weaponId);
    const mods = g.nodes.slice(1);
    const group = (list) => {
      const m = new Map();
      for (const nd of list) {
        if (!m.has(nd.cat)) m.set(nd.cat, { cat: nd.cat, name: nd.catName, items: [] });
        m.get(nd.cat).items.push(nd);
      }
      const arr = [...m.values()];
      for (const a of arr) a.items.sort((x, y) => x.name.localeCompare(y.name));
      return arr;
    };
    const directMags = new Set();
    for (const s of g.nodes[0].slots) if (s.nameId === 'mod_magazine') s.children.forEach((c) => directMags.add(c));
    return {
      graph: g, mods,
      sights: group(mods.filter(isSight)).sort((a, b) => SIGHT_CATS.indexOf(a.cat) - SIGHT_CATS.indexOf(b.cat)),
      tacticals: group(mods.filter(isTact)),
      foregrips: group(mods.filter(isForegrip)),
      silencers: mods.filter(isSilencer),
      magazines: mods.filter((nd) => isMag(nd) && directMags.has(nd.i)).sort((a, b) => a.capacity - b.capacity || a.name.localeCompare(b.name)),
      ammo: ammoList(db, weaponId),
      defaultAmmo: (db.items[weaponId].properties || {}).defaultAmmo || null,
    };
  }

  /** Auswahl {id}|{cat}|{any:true}|null -> Menge von Knoten-Indizes. */
  function selectionSet(g, sel, pred) {
    const set = new Set();
    if (!sel) return set;
    for (const nd of g.nodes) {
      if (nd.i === 0 || !pred(nd)) continue;
      if (sel.ids ? sel.ids.includes(nd.id) : sel.id ? nd.id === sel.id : sel.cat ? nd.cat === sel.cat : true) set.add(nd.i);
    }
    return set;
  }

  /**
   * Optimalen Build suchen.
   * opts: { wR, wE, wG, sight, tactical, suppressor:'any'|'require'|'forbid',
   *         magazine:{mode:'none'|'auto'|'id', minCap, id},
   *         avail:{enabled, maxLL, flea, tasks}, maxNodes, maxMs, graph }
   */
  function optimize(db, weaponId, opts) {
    opts = opts || {};
    const t0 = Date.now();
    const g = opts.graph || buildGraph(db, weaponId);
    const N = g.nodes, n = N.length;
    const wR = opts.wR == null ? 1 : opts.wR, wE = opts.wE == null ? 1 : opts.wE, wG = opts.wG || 0;
    const av = opts.avail || {};
    const mag = opts.magazine || { mode: 'none' };
    // Munition: Recoil/Präzision für die Anzeige, Patronengewicht macht Magazine "voll" schwerer
    const ammo = ammoInfo(db, opts.ammo);
    const loadW = (nd) => (ammo && isMag(nd) ? nd.capacity * ammo.weight : 0);

    // --- Features, die im Build genau einmal vorkommen müssen
    const feats = [];
    const sightSet = selectionSet(g, opts.sight, isSight);
    const tactSet = selectionSet(g, opts.tactical, isTact);
    if (opts.sight) feats.push({ key: 'sight', label: 'Visier', set: sightSet });
    if (opts.tactical) feats.push({ key: 'tactical', label: 'Laser/Lampe', set: tactSet });
    // Foregrip: nichts angegeben = Optimierer entscheidet, {forbid:true} = keiner, sonst genau das gewählte Teil
    const fgForbid = !!(opts.foregrip && opts.foregrip.forbid);
    const fgSel = opts.foregrip && !fgForbid ? opts.foregrip : null;
    const fgSet = selectionSet(g, fgSel, isForegrip);
    if (fgSel) feats.push({ key: 'foregrip', label: 'Foregrip', set: fgSet });
    if (opts.suppressor === 'require') feats.push({ key: 'suppressor', label: 'Schalldämpfer', set: new Set(N.filter((nd) => nd.i && isSilencer(nd)).map((nd) => nd.i)) });
    if (opts.bipod === 'require') feats.push({ key: 'bipod', label: 'Zweibein', set: new Set(N.filter((nd) => nd.i && isBipod(nd)).map((nd) => nd.i)) });
    const NM = 1 << feats.length, FULL = NM - 1;
    const feat = new Uint8Array(n);
    feats.forEach((f, b) => f.set.forEach((i) => { feat[i] |= 1 << b; }));

    // --- Preise + Basis-Sperren
    const black = new Set(opts.blacklist || []); // vom Nutzer gesperrte Teile
    // Ausdrücklich gewählte Teile (konkretes Visier/Laser/Magazin oder Favoriten) gelten trotz Verfügbarkeits-Filtern
    const pinned = new Set();
    if (opts.sight && (opts.sight.id || opts.sight.ids)) sightSet.forEach((i) => pinned.add(i));
    if (opts.tactical && (opts.tactical.id || opts.tactical.ids)) tactSet.forEach((i) => pinned.add(i));
    if (fgSel) fgSet.forEach((i) => pinned.add(i));
    if (mag.mode === 'id' && g.idx.has(mag.id)) pinned.add(g.idx.get(mag.id));
    const price = new Array(n).fill(null);
    const ban0 = new Uint8Array(n);
    const banReason = {};
    for (let i = 1; i < n; i++) {
      const nd = N[i];
      price[i] = priceOf(nd.item, av);
      let why = null;
      if (black.has(nd.id)) why = 'blacklist';
      else if (isSight(nd) && !sightSet.has(i)) why = 'sight';
      else if (isTact(nd) && !tactSet.has(i)) why = 'tactical';
      else if (isForegrip(nd) && (fgForbid || (fgSel && !fgSet.has(i)))) why = 'foregrip';
      else if (isSilencer(nd) && opts.suppressor === 'forbid') why = 'suppressor';
      else if (isBipod(nd) && opts.bipod === 'forbid') why = 'bipod';
      else if (nd.norms.includes('ubgl')) why = 'ubgl';
      else if (isMag(nd) && mag.mode === 'id' && nd.id !== mag.id && N[0].slots.some((s) => s.nameId === 'mod_magazine' && s.children.includes(i))) why = 'magazine';
      else if (isMag(nd) && mag.mode === 'auto' && nd.capacity < (mag.minCap || 0)) why = 'magazine';
      else if (isMag(nd) && mag.mode === 'auto' && mag.maxMalf != null && nd.malf > mag.maxMalf + 1e-9) why = 'magazine';
      else if (av.noArena && db.arenaOnly && db.arenaOnly.has(nd.id) && !g.presetParts.has(i) && !pinned.has(i)) why = 'arena';
      else if (av.enabled && !price[i] && !g.presetParts.has(i) && !pinned.has(i)) why = 'avail';
      else if (N[0].conf.has(i)) why = 'weapon';
      if (why) { ban0[i] = 1; banReason[why] = (banReason[why] || 0) + 1; }
    }
    const skipMagSlot = mag.mode === 'none' || !mag.mode;
    const forceMagSlot = mag.mode === 'auto' || mag.mode === 'id';

    // --- Bewertung je Teil (additiv). Kleine Tiebreaker, damit Gleichstände sinnvoll ausgehen.
    const score = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      const nd = N[i];
      const r = -nd.rec * 100, e = nd.ergo, w = -(nd.weight + loadW(nd)) * 10;
      score[i] = wR * r + wE * e + wG * w + 1e-4 * (r + e + w) - 1e-10 * ((price[i] && price[i].price) || 0) - 1e-3 * nd.malf;
    }

    // --- Baum-DP über Feature-Masken bei gegebenen Sperren
    function solve(banI, banS) {
      const val = new Float64Array(n * NM).fill(NEG);
      const choice = new Array(n * NM).fill(null);
      const state = new Uint8Array(n);
      function best(i) {
        if (state[i]) return;
        state[i] = 1;
        let cur = new Float64Array(NM).fill(NEG);
        let curCh = new Array(NM).fill(null);
        cur[feat[i]] = score[i];
        let ok = true;
        const slots = N[i].slots;
        for (let si = 0; si < slots.length && ok; si++) {
          const s = slots[si];
          const magSlot = i === 0 && s.nameId === 'mod_magazine';
          const required = s.required || (magSlot && forceMagSlot);
          if (banS.has(s.id) || (magSlot && skipMagSlot && !s.required)) {
            if (required) ok = false;
            continue;
          }
          const sb = new Float64Array(NM).fill(NEG);
          const sc = new Int32Array(NM).fill(-1);
          for (const c of s.children) {
            if (banI[c]) continue;
            if (state[c] === 1) continue; // Zyklus-Schutz
            best(c);
            const off = c * NM;
            for (let m = 0; m < NM; m++) if (val[off + m] > sb[m]) { sb[m] = val[off + m]; sc[m] = c; }
          }
          const nxt = new Float64Array(NM).fill(NEG);
          const nxtCh = new Array(NM).fill(null);
          for (let m1 = 0; m1 < NM; m1++) {
            if (cur[m1] === NEG) continue;
            if (!required && cur[m1] > nxt[m1]) { nxt[m1] = cur[m1]; nxtCh[m1] = curCh[m1]; }
            for (let m2 = 0; m2 < NM; m2++) {
              if (sb[m2] === NEG || (m1 & m2)) continue;
              const v = cur[m1] + sb[m2];
              if (v > nxt[m1 | m2] + 1e-12) { nxt[m1 | m2] = v; nxtCh[m1 | m2] = { prev: curCh[m1], si, c: sc[m2], m: m2 }; }
            }
          }
          cur = nxt; curCh = nxtCh;
          let any = false;
          for (let m = 0; m < NM; m++) if (cur[m] !== NEG) { any = true; break; }
          if (!any) ok = false;
        }
        if (ok) for (let m = 0; m < NM; m++) { val[i * NM + m] = cur[m]; choice[i * NM + m] = curCh[m]; }
        state[i] = 2;
      }
      best(0);
      const v = val[FULL];
      if (v === NEG) return null;
      const parts = [];
      (function rec(i, m, d) {
        const list = [];
        for (let ch = choice[i * NM + m]; ch; ch = ch.prev) list.push(ch);
        list.sort((a, b) => a.si - b.si);
        for (const ch of list) {
          parts.push({ parent: i, slot: N[i].slots[ch.si], item: ch.c, depth: d });
          rec(ch.c, ch.m, d + 1);
        }
      })(0, FULL, 0);
      return { value: v, parts };
    }

    function findConflict(sol) {
      const inB = new Set(), filled = new Set();
      for (const p of sol.parts) { inB.add(p.item); filled.add(p.slot.id); }
      let pick = null;
      for (const p of sol.parts) {
        const nd = N[p.item];
        for (const sid of nd.slotConf) if (filled.has(sid)) return { pivot: p.item };
        if (pick === null) for (const j of nd.conf) if (inB.has(j)) { pick = N[j].conf.size > nd.conf.size ? j : p.item; break; }
      }
      return pick === null ? null : { pivot: pick };
    }

    // --- Best-first Branch & Bound über die Konflikte
    const maxNodes = opts.maxNodes || 6000, maxMs = opts.maxMs || 4000;
    let explored = 0, incumbent = null, proven = false, infeasible = false;
    const open = [];
    const push = (banI, banS) => {
      explored++;
      const sol = solve(banI, banS);
      if (!sol) return;
      if (incumbent && sol.value <= incumbent.value + 1e-9) return;
      const cf = findConflict(sol);
      if (!cf) { incumbent = sol; return; }
      open.push({ banI, banS, sol, cf });
    };
    push(ban0, new Set());
    for (;;) {
      let bi = -1;
      for (let k = 0; k < open.length; k++) {
        if (incumbent && open[k].sol.value <= incumbent.value + 1e-9) { open[k] = open[open.length - 1]; open.pop(); k--; continue; }
        if (bi < 0 || open[k].sol.value > open[bi].sol.value) bi = k;
      }
      if (bi < 0 || bi >= open.length) { proven = true; break; }
      if (explored >= maxNodes || Date.now() - t0 > maxMs) break;
      const node = open[bi];
      open[bi] = open[open.length - 1]; open.pop();
      const pv = node.cf.pivot;
      // Zweig A: Pivot-Teil verbieten
      const a = node.banI.slice(); a[pv] = 1;
      push(a, node.banS);
      // Zweig B: alles verbieten, was mit dem Pivot-Teil kollidiert
      const b = node.banI.slice();
      for (const j of N[pv].conf) b[j] = 1;
      let bs = node.banS;
      if (N[pv].slotConf.length) { bs = new Set(bs); for (const sid of N[pv].slotConf) bs.add(sid); }
      push(b, bs);
    }
    if (!incumbent && open.length) {
      // Limit erreicht, noch nichts Konfliktfreies: vom besten Knoten aus gierig reparieren
      let node = open.reduce((x, y) => (y.sol.value > x.sol.value ? y : x));
      let banI = node.banI.slice(), banS = node.banS, sol = node.sol, cf = node.cf;
      for (let guard = 0; guard < n && sol && cf; guard++) {
        banI[cf.pivot] = 1;
        sol = solve(banI, banS);
        cf = sol && findConflict(sol);
      }
      if (sol && !cf) incumbent = sol;
    }
    if (!incumbent) infeasible = true;

    const res = {
      ok: !infeasible, proven: proven && !infeasible, explored, ms: Date.now() - t0,
      base: g.base, preset: g.preset, features: feats.map((f) => ({ key: f.key, label: f.label, candidates: f.set.size })),
      banReason, modCount: n - 1,
    };
    if (infeasible) {
      const empty = feats.filter((f) => ![...f.set].some((i) => !ban0[i]));
      res.error = empty.length
        ? 'Keine passenden Teile für: ' + empty.map((f) => f.label).join(', ') + ' (ggf. Verfügbarkeits-Filter lockern).'
        : (proven ? 'Mit diesen Vorgaben gibt es keinen gültigen Build (Pflicht-Slots, Konflikte oder Verfügbarkeit).'
          : 'Suchlimit erreicht, ohne einen konfliktfreien Build zu finden.');
      return res;
    }
    let rec = 0, ergo = 0, weight = g.base.weight, acc = 0, cost = 0, unpriced = 0, coi = g.base.coi || 0, ammoWeight = 0;
    res.parts = incumbent.parts.map((p) => {
      const nd = N[p.item];
      const lw = loadW(nd);
      rec += nd.rec; ergo += nd.ergo; weight += nd.weight + lw; acc += nd.acc; coi += nd.coi; ammoWeight += lw;
      const pr = price[p.item];
      if (pr) cost += pr.price; else unpriced++;
      return {
        id: nd.id, name: nd.name, shortName: nd.shortName, cat: nd.cat, catName: nd.catName,
        slot: p.slot.nameId, required: p.slot.required, parentId: N[p.parent].id, depth: p.depth,
        rec: nd.rec, ergo: nd.ergo, weight: nd.weight + lw, loaded: lw > 0, price: pr, inPreset: g.presetParts.has(p.item),
        feature: feats.filter((f) => f.set.has(p.item)).map((f) => f.key)[0] || null, link: nd.link, icon: nd.icon,
      };
    });
    const ar = ammo ? ammo.rec : 0;
    res.stats = {
      recoilSum: rec, recoilV: g.base.recoilV * (1 + rec + ar), recoilH: g.base.recoilH * (1 + rec + ar),
      ergo: g.base.ergo + ergo, weight, accuracy: acc, moa: coi * MOA_FACTOR, price: cost, unpriced,
      // Munition: Recoil wie ein Teile-Modifier addiert; MOA mit Munition ist eine Näherung (bessere Präzision = kleinere Streuung)
      ammo: ammo ? { id: ammo.id, name: ammo.name, rec: ammo.rec, acc: ammo.acc } : null,
      ammoWeight, moaAmmo: ammo ? coi * MOA_FACTOR * (1 - ammo.acc) : null,
    };
    return res;
  }

  /**
   * Wie optimize, zusätzlich mit harten Grenzen: opts.minErgo (Ergo mindestens) und opts.maxWeight (kg höchstens).
   * Die Grenzen werden über Aufschläge auf die Ergo-/Gewichts-Gewichtung gesucht (Lagrange-Verfahren).
   * Das Ergebnis hält die Grenzen ein; res.constraint.gap sagt, wie weit es höchstens vom Optimum entfernt ist.
   */
  function optimizeConstrained(db, weaponId, opts) {
    opts = Object.assign({}, opts);
    const minE = opts.minErgo, maxW = opts.maxWeight;
    const hasE = typeof minE === 'number' && isFinite(minE), hasW = typeof maxW === 'number' && isFinite(maxW);
    if (!hasE && !hasW) return optimize(db, weaponId, opts);
    const t0 = Date.now();
    opts.graph = opts.graph || buildGraph(db, weaponId);
    const wR = opts.wR == null ? 1 : opts.wR, wE = opts.wE == null ? 1 : opts.wE, wG = opts.wG || 0;
    let runs = 0, best = null, bound = Infinity;
    const f = (s) => wR * (-s.recoilSum * 100) + wE * s.ergo - wG * s.weight * 10;
    const okE = (s) => !hasE || s.ergo >= minE - 1e-9;
    const okW = (s) => !hasW || s.weight <= maxW + 1e-9;
    const run = (le, lw) => {
      runs++;
      const r = optimize(db, weaponId, Object.assign({}, opts, { wE: wE + le, wG: wG + lw, maxMs: 700 }));
      if (!r.ok) return r;
      const s = r.stats, v = f(s);
      if (r.proven) bound = Math.min(bound, v + (hasE ? le * (s.ergo - minE) : 0) + (hasW ? lw * 10 * (maxW - s.weight) : 0));
      if (okE(s) && okW(s) && (!best || v > best.v)) best = { r, v };
      return r;
    };
    const finish = (r, extra) => { r.ms = Date.now() - t0; r.runs = runs; return Object.assign(r, extra); };

    const r0 = run(0, 0);
    if (!r0.ok) return r0;
    if (best) return finish(r0, { constraint: { minErgo: hasE ? minE : null, maxWeight: hasW ? maxW : null, exact: true, gap: 0, gapRecoil: 0 } });

    const BIG = 1e4;
    let maxErgo = null, minWeight = null;
    if (hasE) { const r = run(BIG, 0); if (r.ok) maxErgo = r.stats.ergo; }
    if (hasW) { const r = run(0, BIG); if (r.ok) minWeight = r.stats.weight; }
    const fail = (msg) => finish({ ok: false, proven: false, explored: 0, base: r0.base, preset: r0.preset, modCount: r0.modCount, error: msg }, { limits: { maxErgo, minWeight } });
    const r1 = (x) => Math.round(x * 10) / 10;
    if (hasE && maxErgo != null && maxErgo < minE - 1e-9) return fail('Ergo mindestens ' + minE + ' ist mit diesen Vorgaben nicht erreichbar – maximal möglich: ' + r1(maxErgo) + '.');
    if (hasW && minWeight != null && minWeight > maxW + 1e-9) return fail('Gewicht höchstens ' + maxW + ' kg ist mit diesen Vorgaben nicht erreichbar – minimal möglich: ' + minWeight.toFixed(2) + ' kg.');

    // Kleinsten Aufschlag suchen, bei dem die Grenze gerade eingehalten wird
    const bisect = (test, call) => {
      let lo = 0, hi = 0.5;
      for (let k = 0; k < 12; k++) { const r = call(hi); if (r.ok && test(r.stats)) break; lo = hi; hi *= 4; }
      for (let k = 0; k < 9; k++) { const mid = (lo + hi) / 2; const r = call(mid); if (r.ok && test(r.stats)) hi = mid; else lo = mid; }
    };
    if (hasE && !hasW) bisect(okE, (l) => run(l, 0));
    else if (hasW && !hasE) bisect(okW, (l) => run(0, l));
    else {
      for (const lw of [0, 0.5, 2, 8, 32, 128]) bisect(okE, (l) => run(l, lw));
      if (!best) for (const le of [0.5, 2, 8, 32, 128]) bisect(okW, (l) => run(le, l));
    }
    if (!best) return fail('Kein Build gefunden, der beide Grenzen zugleich einhält (einzeln möglich: Ergo bis ' + r1(maxErgo) + ', Gewicht ab ' + minWeight.toFixed(2) + ' kg).');
    const gap = Math.max(0, bound - best.v);
    return finish(best.r, {
      proven: best.r.proven && gap < 0.02,
      constraint: { minErgo: hasE ? minE : null, maxWeight: hasW ? maxW : null, exact: false, gap, gapRecoil: wR > 0 ? gap / wR / 100 * best.r.base.recoilV : null },
    });
  }

  /** Unabhängige Prüfung eines Ergebnisses (für Tests): Slots, Pflicht-Slots, Konflikte. */
  function validate(db, weaponId, res) {
    const errs = [];
    const items = db.items;
    const present = new Set(res.parts.map((p) => p.id));
    const count = {};
    for (const p of res.parts) count[p.id] = (count[p.id] || 0) + 1;
    const filledByParent = new Map();
    const filledSlotIds = new Set();
    for (const p of res.parts) {
      const parent = items[p.parentId];
      const slot = ((parent.properties || {}).slots || []).find((s) => s.nameId === p.slot && s.filters.allowedItems.includes(p.id));
      if (!slot) { errs.push('Teil passt nicht in Slot: ' + p.name + ' -> ' + p.slot); continue; }
      const key = p.parentId + '|' + slot.id;
      if (filledByParent.has(key)) errs.push('Slot doppelt belegt: ' + p.slot);
      filledByParent.set(key, p.id); filledSlotIds.add(slot.id);
      if (p.parentId !== weaponId && !present.has(p.parentId)) errs.push('Elternteil fehlt: ' + p.name);
    }
    for (const id of [weaponId, ...present]) {
      const it = items[id];
      for (const s of (it.properties || {}).slots || []) if (s.required && !filledByParent.has(id + '|' + s.id)) errs.push('Pflicht-Slot leer: ' + db.t(it.name) + ' / ' + s.nameId);
      if (id === weaponId) continue;
      for (const c of it.conflictingItems || []) if (c === id ? count[id] > 1 : (present.has(c) || c === weaponId)) errs.push('Konflikt: ' + db.t(it.name) + ' <-> ' + db.t(items[c].name));
      for (const sid of it.conflictingSlotIds || []) if (filledSlotIds.has(sid)) errs.push('Slot-Konflikt: ' + db.t(it.name));
    }
    return errs;
  }

  return { prepare, analyze, buildGraph, optimize, optimizeConstrained, validate, priceOf, SIGHT_CATS, TACT_CATS };
});
