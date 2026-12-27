// =========================================================
// ◈ CLIMATE CONSOLE (WAVE MIXER + CRYSTAL RADAR + CORE/ALL + BEST NOW)
// =========================================================
window.isClimatePadOpen = false;
let climateViewMode = localStorage.getItem('trackerClimateView_v1') || 'wave'; // 'wave' | 'crystal'
let climateScopeMode = localStorage.getItem('trackerClimateScope_v1') || 'all'; // 'core' | 'all'
let climateDeltaLayer = 'IN'; // 'IN' | 'OUT'
let climateFocusedTitle = null;
let climatePadDirty = false;
let climateCurrentMeta = null;
let climateCurrentScales = [];
let climateDragIdx = -1;
let climatePreviewItem = null; // { category, name }
let climateBestNowExpanded = false;

// Ручний порядок усіх шкал у пульті (нові з database.md автоматично додадуться в кінець)
const CLIMATE_CUSTOM_ORDER = [
    'AWRS', 'MIBO', 'INTN',
    'VALN', 'FLOW', 'CORE', 'SENS', 'CTRL',
    'VITL', 'ARSL', 'SUDS'
];

// Компактний набір для прогулянки (режим Core)
const CLIMATE_CORE_SCALES = ['AWRS', 'MIBO', 'VALN', 'FLOW', 'ARSL'];

function getAllClimateScales(ignoreScope = false) {
    const all = [];
    if (typeof parsedBlocks === 'undefined' || !Array.isArray(parsedBlocks)) return [];

    const pushScale = (title, isDelta, items) => {
        all.push({
            title,
            isDelta,
            isBipolar: items.some(i => i.number < 0),
            items,
            originIdx: getScaleOriginIdx(items)
        });
    };

    parsedBlocks.forEach(block => {
        if (block.type === 'scale-category' || block.type === 'delta-category') {
            const items = block.items.filter(i => i.type === 'scale-item');
            if (items.length > 0) pushScale(block.title, block.type === 'delta-category', items);
        } else if (block.type === 'category' && Array.isArray(block.items)) {
            block.items.forEach(it => {
                if ((it.type === 'inline-scale' || it.type === 'inline-delta') && it.items && it.items.length > 0) {
                    pushScale(it.title, it.type === 'inline-delta', it.items);
                }
            });
        }
    });

    let ordered = all;
    if (Array.isArray(CLIMATE_CUSTOM_ORDER) && CLIMATE_CUSTOM_ORDER.length > 0) {
        const orderMap = new Map(CLIMATE_CUSTOM_ORDER.map((name, idx) => [String(name).toLowerCase().trim(), idx]));
        ordered = all.slice().sort((a, b) => {
            const ia = orderMap.has(a.title.toLowerCase()) ? orderMap.get(a.title.toLowerCase()) : 9999;
            const ib = orderMap.has(b.title.toLowerCase()) ? orderMap.get(b.title.toLowerCase()) : 9999;
            return ia - ib;
        });
    } else {
        ordered = [...all.filter(s => s.isBipolar), ...all.filter(s => !s.isBipolar)];
    }

    if (!ignoreScope && climateScopeMode === 'core') {
        const coreSet = new Set(CLIMATE_CORE_SCALES.map(s => s.toLowerCase()));
        const filtered = ordered.filter(s => coreSet.has(s.title.toLowerCase()));
        if (filtered.length >= 2) return filtered;
    }

    return ordered;
}

function getScaleSemanticTone(scale, itemNumber) {
    const t = String(scale.title || '').toUpperCase().trim();
    const num = Number(itemNumber);
    if (!Number.isFinite(num)) return 'eq';

    if (t === 'SUDS') {
        if (num >= 7) return 'heat-3';
        if (num >= 5) return 'heat-2';
        if (num >= 2) return 'heat-1';
        return 'eq';
    }

    if (t === 'ARSL') {
        if (num >= 5) return 'heat-3';
        if (num === 4) return 'warm-2';
        if (num === 3) return 'warm-1';
        if (num === 2) return 'eq';
        if (num === 1) return 'cool-1';
        return 'cool-2';
    }

    if (t === 'VITL') {
        if (num >= 9) return 'warm-3';
        if (num >= 7) return 'warm-2';
        if (num === 6) return 'warm-1';
        if (num >= 4) return 'eq';
        if (num === 3) return 'cool-1';
        if (num === 2) return 'cool-2';
        return 'cool-3';
    }

    if (scale.isBipolar) {
        if (num === 0) return 'eq';
        if (t === 'AWRS') {
            if (num >= 4) return 'warm-3';
            if (num >= 2) return 'warm-2';
            if (num === 1) return 'warm-1';
            if (num === -1) return 'cool-1';
            if (num >= -3) return 'cool-2';
            return 'cool-3';
        }
        if (num >= 3) return 'warm-3';
        if (num === 2) return 'warm-2';
        if (num === 1) return 'warm-1';
        if (num === -1) return 'cool-1';
        if (num === -2) return 'cool-2';
        return 'cool-3';
    }

    return 'eq';
}

function getClimateScaleState(scale) {
    const key = scale.isDelta ? `deltaCat_${scale.title}` : `scaleCat_${scale.title}`;
    const st = selectedItems[key];
    const maxIdx = Math.max(0, scale.items.length - 1);
    const clamp = i => Math.max(0, Math.min(maxIdx, Number.isFinite(i) ? i : scale.originIdx));

    if (!st) {
        return {
            key,
            active: false,
            inIdx: scale.originIdx,
            outIdx: scale.originIdx,
            outTouched: false,
            editIdx: scale.originIdx
        };
    }

    if (!scale.isDelta) {
        const idx = clamp(st.index);
        return { key, active: true, inIdx: idx, outIdx: idx, outTouched: false, editIdx: idx };
    }

    const inIdx = clamp(st.inIdx);
    const outIdx = st.outTouched ? clamp(st.outIdx) : inIdx;
    const editIdx = (climateDeltaLayer === 'OUT' && st.outTouched) ? outIdx : inIdx;
    return { key, active: true, inIdx, outIdx, outTouched: !!st.outTouched, editIdx };
}

function hasAnyActiveClimateScale() {
    return Object.keys(selectedItems || {}).some(k => k.startsWith('scaleCat_') || k.startsWith('deltaCat_'));
}

function hasHiddenNonCoreActive() {
    if (climateScopeMode !== 'core') return false;
    const coreSet = new Set(CLIMATE_CORE_SCALES.map(s => s.toLowerCase()));
    return Object.keys(selectedItems || {}).some(k => {
        if (!k.startsWith('scaleCat_') && !k.startsWith('deltaCat_')) return false;
        const name = k.replace(/^(scaleCat_|deltaCat_)/, '').toLowerCase();
        return !coreSet.has(name);
    });
}

function updateClimateToggleUI() {
    const btn = document.getElementById('climate-pad-toggle');
    if (!btn) return;
    btn.classList.toggle('has-content', hasAnyActiveClimateScale());
}

function applyClimateScaleIdx(scale, nextIdx) {
    const maxIdx = Math.max(0, scale.items.length - 1);
    const idx = Math.max(0, Math.min(maxIdx, nextIdx));
    const it = scale.items[idx];
    const numStr = formatScaleNum(it.number, scale.items);
    const key = scale.isDelta ? `deltaCat_${scale.title}` : `scaleCat_${scale.title}`;
    const prev = selectedItems[key];

    let changed = false;

    if (!scale.isDelta) {
        if (!prev || prev.index !== idx) {
            selectedItems[key] = {
                category: scale.title,
                index: idx,
                text: numStr,
                note: prev ? (prev.note || '') : ''
            };
            changed = true;
        }
    } else {
        if (climateDeltaLayer === 'OUT') {
            const originNum = formatScaleNum(scale.items[scale.originIdx].number, scale.items);
            const inIdx = prev ? prev.inIdx : scale.originIdx;
            const inText = prev ? prev.inText : originNum;
            if (!prev || !prev.outTouched || prev.outIdx !== idx) {
                selectedItems[key] = {
                    category: scale.title,
                    inIdx,
                    outIdx: idx,
                    inText,
                    outText: numStr,
                    note: prev ? (prev.note || '') : '',
                    outTouched: true,
                    lastActive: 'OUT'
                };
                changed = true;
            }
        } else {
            const keepOut = prev && prev.outTouched;
            if (!prev || prev.inIdx !== idx) {
                selectedItems[key] = {
                    category: scale.title,
                    inIdx: idx,
                    outIdx: keepOut ? prev.outIdx : idx,
                    inText: numStr,
                    outText: keepOut ? prev.outText : numStr,
                    note: prev ? (prev.note || '') : '',
                    outTouched: !!keepOut,
                    lastActive: 'IN'
                };
                changed = true;
            }
        }
    }

    climateFocusedTitle = scale.title;

    if (changed) {
        climatePadDirty = true;
        isEdited = true;
        if (typeof haptic === 'function') haptic();
        saveData();
        updateReport();
        renderClimatePad();
    } else {
        updateClimateReadout(getAllClimateScales());
    }
}

function clearSingleClimateScale(title, event) {
    if (event) event.stopPropagation();
    delete selectedItems[`scaleCat_${title}`];
    delete selectedItems[`deltaCat_${title}`];
    climatePadDirty = true;
    if (typeof haptic === 'function') haptic();
    saveData();
    updateReport();
    renderClimatePad();
}

function clearAllClimateScales(event) {
    if (event) event.stopPropagation();
    let removed = false;
    Object.keys(selectedItems).forEach(k => {
        if (k.startsWith('scaleCat_') || k.startsWith('deltaCat_')) {
            delete selectedItems[k];
            removed = true;
        }
    });
    if (!removed) return;
    climateDeltaLayer = 'IN';
    climateFocusedTitle = null;
    climatePadDirty = true;
    if (typeof haptic === 'function') haptic();
    saveData();
    updateReport();
    renderClimatePad();
}

function setClimateViewMode(mode, event) {
    if (event) event.stopPropagation();
    if (mode !== 'wave' && mode !== 'crystal') return;
    climateViewMode = mode;
    localStorage.setItem('trackerClimateView_v1', mode);
    if (typeof haptic === 'function') haptic();
    renderClimatePad();
}

function setClimateScopeMode(scope, event) {
    if (event) event.stopPropagation();
    if (scope !== 'core' && scope !== 'all') return;
    climateScopeMode = scope;
    localStorage.setItem('trackerClimateScope_v1', scope);
    if (typeof haptic === 'function') haptic();
    renderClimatePad();
}

function setClimateDeltaLayer(layer, event) {
    if (event) event.stopPropagation();
    climateDeltaLayer = layer === 'OUT' ? 'OUT' : 'IN';
    if (typeof haptic === 'function') haptic();
    renderClimatePad();
}

function buildSmoothWavePath(pts) {
    if (!pts || pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const mx = (p0.x + p1.x) / 2;
        d += ` C ${mx.toFixed(1)} ${p0.y.toFixed(1)}, ${mx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
}

function cleanClimateLabel(raw) {
    if (!raw) return '';
    return String(raw)
        .replace(/^[-—–:]\s*/, '')
        .replace(/\s*\*?\([^)]*\)\*?\s*$/, '')
        .replace(/\*/g, '')
        .trim();
}

function updateClimateReadout(scales) {
    const readoutEl = document.getElementById('climate-readout');
    if (!readoutEl) return;

    const target = scales.find(s => s.title === climateFocusedTitle)
        || scales.find(s => getClimateScaleState(s).active)
        || scales[0];

    if (!target) {
        readoutEl.innerHTML = `<span class="cl-readout-empty">Шкал у базі не знайдено</span>`;
        return;
    }

    const st = getClimateScaleState(target);
    if (!st.active) {
        readoutEl.innerHTML = `
            <span class="cl-readout-title">${target.title}</span>
            <span class="cl-readout-empty">проведи по ${climateViewMode === 'wave' ? 'рейці' : 'променю'}, щоб зафіксувати</span>
        `;
        return;
    }

    const inIt = target.items[st.inIdx];
    const outIt = target.items[st.outIdx];
    const inStr = formatScaleNum(inIt.number, target.items);
    const outStr = formatScaleNum(outIt.number, target.items);
    const showOut = target.isDelta && st.outTouched;
    const numStr = showOut ? `${inStr} → ${outStr}` : inStr;
    const activeIt = (showOut && climateDeltaLayer === 'OUT') ? outIt : inIt;
    const tone = getScaleSemanticTone(target, activeIt.number);
    const lbl = cleanClimateLabel(activeIt && activeIt.label);

    readoutEl.innerHTML = `
        <span class="cl-readout-title">${target.title}</span>
        <span class="cl-readout-num tone-${tone}">${numStr}</span>
        ${lbl ? `<span class="cl-readout-lbl">· ${lbl}</span>` : ''}
        <button type="button" class="cl-readout-reset" title="Скинути ${target.title}" onclick="clearSingleClimateScale('${target.title.replace(/'/g, "\\'")}', event)">✕</button>
    `;
}

function getOverallShapeTone(activeStates) {
    if (!activeStates.length) return 'eq';
    const weights = {
        'warm-3': 3, 'warm-2': 2, 'warm-1': 1,
        'eq': 0,
        'cool-1': -1, 'cool-2': -2, 'cool-3': -3,
        'heat-1': -1, 'heat-2': -2, 'heat-3': -3
    };

    let sum = 0;
    let heatScore = 0;
    let isAcuteHeat = false;

    activeStates.forEach(s => {
        sum += (weights[s.tone] ?? 0);
        if (s.tone.startsWith('heat-')) {
            heatScore += Number(s.tone.split('-')[1]) || 1;
        }
        const t = s.sc.title.toUpperCase();
        if ((t === 'SUDS' && s.displayNum >= 7) || (t === 'ARSL' && s.displayNum >= 5)) {
            isAcuteHeat = true;
        }
    });

    if (isAcuteHeat || heatScore >= 4) return 'heat';
    const avg = sum / activeStates.length;
    if (avg >= 0.6) return 'warm';
    if (avg <= -0.6) return 'cool';
    return 'eq';
}

function renderWaveSVG(scales) {
    const W = 360;
    const H = 224;
    const topY = 30;
    const botY = 186;
    const trackH = botY - topY;

    const firstUniIdx = scales.findIndex(s => !s.isBipolar);
    const hasSplit = firstUniIdx > 0 && scales.slice(firstUniIdx).every(s => !s.isBipolar);
    const bipolarCount = hasSplit ? firstUniIdx : (scales.every(s => s.isBipolar) ? scales.length : 0);

    const padX = scales.length <= 3 ? 64 : (scales.length <= 5 ? 46 : 22);
    const sepGap = hasSplit ? (scales.length <= 5 ? 24 : 14) : 0;
    const stepX = scales.length > 1 ? (W - padX * 2 - sepGap) / (scales.length - 1) : 0;

    const getY = (idx, maxIdx) => maxIdx > 0 ? botY - (idx / maxIdx) * trackH : (topY + botY) / 2;

    const states = scales.map((sc, i) => {
        const st = getClimateScaleState(sc);
        const maxIdx = Math.max(1, sc.items.length - 1);
        const extra = (hasSplit && i >= bipolarCount) ? sepGap : 0;
        const x = scales.length === 1 ? W / 2 : padX + i * stepX + extra;
        const originY = getY(sc.originIdx, maxIdx);
        const inY = getY(st.inIdx, maxIdx);
        const curY = getY(st.outTouched ? st.outIdx : st.inIdx, maxIdx);
        const displayIdx = (sc.isDelta && climateDeltaLayer === 'IN') ? st.inIdx : (st.outTouched ? st.outIdx : st.inIdx);
        const displayY = (sc.isDelta && climateDeltaLayer === 'IN') ? inY : curY;
        const ghostY = (sc.isDelta && climateDeltaLayer === 'IN') ? curY : inY;
        const displayNum = sc.items[displayIdx] ? sc.items[displayIdx].number : 0;
        const tone = st.active ? getScaleSemanticTone(sc, displayNum) : 'idle';
        return { sc, st, x, maxIdx, originY, inY, curY, displayIdx, displayY, ghostY, displayNum, tone };
    });

    const activeStates = states.filter(s => s.st.active);
    const hasAnyOut = activeStates.some(s => s.sc.isDelta && s.st.outTouched);
    const shapeTone = getOverallShapeTone(activeStates);

    let svg = `<svg id="climate-svg" class="climate-svg" viewBox="0 0 ${W} ${H}" role="application" aria-label="Climate Wave Mixer">`;

    const midY = (topY + botY) / 2;
    if (bipolarCount > 0) {
        const bx1 = states[0].x - 10;
        const bx2 = states[bipolarCount - 1].x + 10;
        svg += `<line class="cl-horizon" x1="${bx1.toFixed(1)}" y1="${midY}" x2="${bx2.toFixed(1)}" y2="${midY}"/>`;
    }
    if (hasSplit) {
        const sepX = (states[bipolarCount - 1].x + states[bipolarCount].x) / 2;
        svg += `<line class="cl-group-sep" x1="${sepX.toFixed(1)}" y1="${topY}" x2="${sepX.toFixed(1)}" y2="${botY}"/>`;
        const ux1 = states[bipolarCount].x - 10;
        const ux2 = states[states.length - 1].x + 10;
        svg += `<line class="cl-horizon" x1="${ux1.toFixed(1)}" y1="${botY}" x2="${ux2.toFixed(1)}" y2="${botY}"/>`;
    } else if (bipolarCount === 0 && states.length > 0) {
        svg += `<line class="cl-horizon" x1="12" y1="${botY}" x2="${W - 12}" y2="${botY}"/>`;
    }

    if (hasAnyOut && activeStates.length > 1) {
        const ghostPts = activeStates.map(s => ({ x: s.x, y: s.ghostY }));
        svg += `<path class="cl-wave-ghost" d="${buildSmoothWavePath(ghostPts)}"/>`;
    }

    if (activeStates.length > 1) {
        const mainPts = activeStates.map(s => ({ x: s.x, y: s.displayY }));
        svg += `<path class="cl-wave-main is-active shape-${shapeTone}" d="${buildSmoothWavePath(mainPts)}"/>`;
    }

    states.forEach((s, idx) => {
        const { sc, st, x, originY, displayIdx, displayY, ghostY, tone } = s;
        const isFocused = sc.title === climateFocusedTitle;
        const valIt = sc.items[displayIdx];
        const valStr = st.active ? formatScaleNum(valIt.number, sc.items) : '';

        svg += `<g class="cl-rail ${st.active ? 'is-active' : ''} ${isFocused ? 'is-focused' : ''} tone-${tone}" data-scale-idx="${idx}">`;
        svg += `<line class="cl-track" x1="${x.toFixed(1)}" y1="${topY}" x2="${x.toFixed(1)}" y2="${botY}"/>`;
        svg += `<line class="cl-zero-tick" x1="${(x - 5).toFixed(1)}" y1="${originY.toFixed(1)}" x2="${(x + 5).toFixed(1)}" y2="${originY.toFixed(1)}"/>`;

        if (st.active) {
            if (sc.isDelta && st.outTouched) {
                svg += `<line class="cl-fill-in" x1="${x.toFixed(1)}" y1="${originY.toFixed(1)}" x2="${x.toFixed(1)}" y2="${ghostY.toFixed(1)}"/>`;
                svg += `<circle class="cl-knob-ghost" cx="${x.toFixed(1)}" cy="${ghostY.toFixed(1)}" r="4.2"/>`;
            }
            svg += `<line class="cl-fill-main" x1="${x.toFixed(1)}" y1="${originY.toFixed(1)}" x2="${x.toFixed(1)}" y2="${displayY.toFixed(1)}"/>`;
            svg += `<circle class="cl-knob-halo" cx="${x.toFixed(1)}" cy="${displayY.toFixed(1)}" r="${isFocused ? 14 : 11}"/>`;
            svg += `<circle class="cl-knob" cx="${x.toFixed(1)}" cy="${displayY.toFixed(1)}" r="6.5"/>`;
        }

        if (valStr) {
            svg += `<text class="cl-val-top" x="${x.toFixed(1)}" y="${topY - 12}">${valStr}</text>`;
        }
        const shortName = sc.title.length > 7 ? sc.title.slice(0, 6) + '…' : sc.title;
        svg += `<text class="cl-rail-lbl" x="${x.toFixed(1)}" y="${H - 12}">${shortName}</text>`;
        svg += `</g>`;
    });

    svg += `</svg>`;
    return { svg, states, W, H, topY, botY };
}

function getClimateToneHex(tone) {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const palette = isDark ? {
        'eq': '#6BC287',
        'warm-1': '#A8DC6B', 'warm-2': '#F5CC47', 'warm-3': '#FF9E3B',
        'cool-1': '#7693A8', 'cool-2': '#5887B3', 'cool-3': '#3E7EC2',
        'heat-1': '#BD7E6E', 'heat-2': '#D96B52', 'heat-3': '#EB5340'
    } : {
        'eq': '#3A8759',
        'warm-1': '#67A832', 'warm-2': '#E0A100', 'warm-3': '#EB7E10',
        'cool-1': '#56758C', 'cool-2': '#336796', 'cool-3': '#1C5694',
        'heat-1': '#A86254', 'heat-2': '#C44A31', 'heat-3': '#D63322'
    };
    return palette[tone] || palette['eq'];
}

function renderCrystalSVG(scales) {
    const W = 368;
    const H = 286;
    const cx = W / 2;
    const cy = 143;
    const rMin = 14;
    const rMax = 104;
    const n = scales.length;

    const getPoint = (i, idx, maxIdx, invert = false) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, n);
        const rawRatio = maxIdx > 0 ? idx / maxIdx : 0.5;
        const ratio = invert ? (1 - rawRatio) : rawRatio;
        const r = rMin + ratio * (rMax - rMin);
        return {
            angle,
            r,
            x: cx + Math.cos(angle) * r,
            y: cy + Math.sin(angle) * r
        };
    };

    const states = scales.map((sc, i) => {
        const st = getClimateScaleState(sc);
        const maxIdx = Math.max(1, sc.items.length - 1);
        const inv = sc.title.toUpperCase() === 'SUDS';
        const originPt = getPoint(i, sc.originIdx, maxIdx, inv);
        const inPt = getPoint(i, st.inIdx, maxIdx, inv);
        const curPt = getPoint(i, st.outTouched ? st.outIdx : st.inIdx, maxIdx, inv);
        const displayIdx = (sc.isDelta && climateDeltaLayer === 'IN') ? st.inIdx : (st.outTouched ? st.outIdx : st.inIdx);
        const displayPt = (sc.isDelta && climateDeltaLayer === 'IN') ? inPt : curPt;
        const ghostPt = (sc.isDelta && climateDeltaLayer === 'IN') ? curPt : inPt;
        const displayNum = sc.items[displayIdx] ? sc.items[displayIdx].number : 0;
        const tone = st.active ? getScaleSemanticTone(sc, displayNum) : 'idle';
        const endPt = getPoint(i, maxIdx, maxIdx, false);
        const lblR = rMax + 16;
        const lblX = cx + Math.cos(endPt.angle) * lblR;
        const lblY = cy + Math.sin(endPt.angle) * lblR;
        return { sc, st, maxIdx, originPt, inPt, curPt, displayIdx, displayPt, ghostPt, displayNum, tone, endPt, lblX, lblY };
    });

    const activeStates = states.filter(s => s.st.active);
    const hasAnyOut = activeStates.some(s => s.sc.isDelta && s.st.outTouched);
    const shapeTone = getOverallShapeTone(activeStates);
    const toPoly = pts => pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

    // Градієнти для ребер між активними точками
    let defs = '';
    const segLines = [];
    if (activeStates.length >= 2) {
        const edges = [];
        if (activeStates.length === 2) {
            edges.push([activeStates[0], activeStates[1]]);
        } else {
            for (let i = 0; i < activeStates.length; i++) {
                edges.push([activeStates[i], activeStates[(i + 1) % activeStates.length]]);
            }
        }

        edges.forEach(([a, b], idx) => {
            const c1 = getClimateToneHex(a.tone);
            const c2 = getClimateToneHex(b.tone);
            const p1 = a.displayPt;
            const p2 = b.displayPt;
            const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
            let strokeAttr = c1;

            if (c1 !== c2 && dist > 1) {
                const gid = `cl-seg-${idx}`;
                defs += `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient>`;
                strokeAttr = `url(#${gid})`;
            }
            segLines.push(`<line class="cl-seg-edge" x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="${strokeAttr}"/>`);
        });
    }

    let svg = `<svg id="climate-svg" class="climate-svg" viewBox="0 0 ${W} ${H}" role="application" aria-label="Climate Crystal Radar">`;
    if (defs) svg += `<defs>${defs}</defs>`;

    [0.25, 0.5, 0.75, 1].forEach((f, idx) => {
        const r = rMin + f * (rMax - rMin);
        svg += `<circle class="cl-ring ${idx === 1 ? 'is-zero' : ''}" cx="${cx}" cy="${cy}" r="${r.toFixed(1)}"/>`;
    });

    states.forEach(s => {
        svg += `<line class="cl-spoke" x1="${cx}" y1="${cy}" x2="${s.endPt.x.toFixed(1)}" y2="${s.endPt.y.toFixed(1)}"/>`;
        svg += `<circle class="cl-origin-dot" cx="${s.originPt.x.toFixed(1)}" cy="${s.originPt.y.toFixed(1)}" r="2"/>`;
    });

    if (hasAnyOut && activeStates.length >= 2) {
        const gPts = activeStates.map(s => s.ghostPt);
        svg += activeStates.length >= 3
            ? `<polygon class="cl-poly-ghost" points="${toPoly(gPts)}"/>`
            : `<line class="cl-poly-ghost" x1="${gPts[0].x.toFixed(1)}" y1="${gPts[0].y.toFixed(1)}" x2="${gPts[1].x.toFixed(1)}" y2="${gPts[1].y.toFixed(1)}"/>`;
    }

    if (activeStates.length >= 3) {
        const mPts = activeStates.map(s => s.displayPt);
        svg += `<polygon class="cl-poly-fill shape-${shapeTone}" points="${toPoly(mPts)}"/>`;
        svg += segLines.join('');
    } else if (activeStates.length === 2) {
        svg += segLines.join('');
    } else if (activeStates.length === 1) {
        const s0 = activeStates[0];
        svg += `<line class="cl-fill-main tone-${s0.tone}" x1="${s0.originPt.x.toFixed(1)}" y1="${s0.originPt.y.toFixed(1)}" x2="${s0.displayPt.x.toFixed(1)}" y2="${s0.displayPt.y.toFixed(1)}"/>`;
    }

    states.forEach((s, idx) => {
        const { sc, st, displayIdx, displayPt, ghostPt, tone, lblX, lblY } = s;
        const isFocused = sc.title === climateFocusedTitle;
        const valIt = sc.items[displayIdx];
        const valStr = st.active ? ` ${formatScaleNum(valIt.number, sc.items)}` : '';

        svg += `<g class="cl-vertex ${st.active ? 'is-active' : ''} ${isFocused ? 'is-focused' : ''} tone-${tone}" data-scale-idx="${idx}">`;
        if (st.active) {
            if (sc.isDelta && st.outTouched) {
                svg += `<circle class="cl-knob-ghost" cx="${ghostPt.x.toFixed(1)}" cy="${ghostPt.y.toFixed(1)}" r="4"/>`;
            }
            svg += `<circle class="cl-knob-halo" cx="${displayPt.x.toFixed(1)}" cy="${displayPt.y.toFixed(1)}" r="${isFocused ? 13 : 10}"/>`;
            svg += `<circle class="cl-knob" cx="${displayPt.x.toFixed(1)}" cy="${displayPt.y.toFixed(1)}" r="6.5"/>`;
        }

        const cos = Math.cos(s.endPt.angle);
        const sin = Math.sin(s.endPt.angle);
        const anchor = Math.abs(cos) < 0.25 ? 'middle' : (cos > 0 ? 'start' : 'end');
        const dy = sin < -0.7 ? -1 : (sin > 0.7 ? 7 : 3.5);
        const shortName = sc.title.length > 8 ? sc.title.slice(0, 7) + '…' : sc.title;
        svg += `<text class="cl-spoke-lbl" x="${lblX.toFixed(1)}" y="${(lblY + dy).toFixed(1)}" text-anchor="${anchor}">${shortName}${valStr}</text>`;
        svg += `</g>`;
    });

    svg += `</svg>`;
    return { svg, states, W, H, cx, cy, rMin, rMax };
}

// =========================================================
// ✦ ЖИВИЙ РЯДОК BEST NOW УНИЗУ ПУЛЬТА
// =========================================================
function getClimateActiveScaleValues() {
    const map = {};
    getAllClimateScales(true).forEach(sc => {
        const st = getClimateScaleState(sc);
        if (!st.active) return;
        const idx = (sc.isDelta && st.outTouched && climateDeltaLayer === 'OUT') ? st.outIdx : st.inIdx;
        if (sc.items[idx]) map[sc.title.toUpperCase()] = sc.items[idx].number;
    });
    return map;
}

function getClimateBestNowCandidates() {
    if (typeof parsedBlocks === 'undefined' || !Array.isArray(parsedBlocks)) return { items: [], hasDynamicState: false };

    const activeScaleVals = [];
    const activeScaleMap = {};
    Object.keys(selectedItems || {}).forEach(k => {
        if (k.toLowerCase().startsWith('scalecat_')) {
            const sName = k.split('_')[1].toLowerCase();
            const sVal = parseInt(selectedItems[k].text, 10);
            if (!isNaN(sVal)) {
                activeScaleVals.push({ name: sName, val: sVal });
                activeScaleMap[sName] = sVal;
            }
        } else if (k.toLowerCase().startsWith('deltacat_')) {
            const sName = k.split('_')[1].toLowerCase();
            const isOut = selectedItems[k].outTouched && selectedItems[k].lastActive === 'OUT';
            const valText = isOut ? selectedItems[k].outText : selectedItems[k].inText;
            const sVal = parseInt(valText, 10);
            if (!isNaN(sVal)) {
                activeScaleVals.push({ name: sName, val: sVal });
                activeScaleMap[sName] = sVal;
            }
        }
    });

    const globalRawTriggersSet = new Set();
    const addGlobalTrigger = (t) => {
        const clean = String(t || '').toLowerCase().replace(/["']/g, '').trim();
        if (clean) globalRawTriggersSet.add(clean);
    };

    const BODY_MOD_TO_TAGS = {
        '⚡': ['tensions', 'tension'],
        '💢': ['pain'],
        '🪨': ['pressure', 'tensions'],
        '🕸': ['mud'],
        '🌀': ['static'],
        '⚪': ['numb', 'vacuum'],
        '🌫': ['fog'],
        '🔥': ['hot'],
        '❄': ['cold']
    };

    const ENERGY_GLYPH_TO_TAGS = {
        '×': ['tensions', 'knot'],
        '━': ['tensions', 'pressure'],
        '■': ['pressure', 'tensions'],
        '●': ['pressure', 'knot'],
        '○': ['numb', 'vacuum'],
        '░': ['fog', 'numb'],
        '▒': ['fog'],
        '▓': ['mud'],
        '↯': ['static', 'wire'],
        '⤢': ['pressure'],
        '✹': ['hot'],
        '☼': ['hot'],
        '♨': ['hot'],
        '❆': ['cold'],
        '⊘': ['tensions']
    };

    Object.values(selectedItems || {}).forEach(i => {
        if (!i || !i.category || !i.name) return;
        const catStr = String(i.category).toLowerCase();
        if (catStr.includes('practice') || catStr.includes('практик') || catStr.includes('part') || catStr.includes('presence') || catStr === 'now') return;

        const n = String(i.name).toLowerCase().replace(/["']/g, '').trim();
        if (!n) return;
        const cleanWord = n.replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0E\uFE0F\u200D\s\-:\u2013\u2014]+/u, '').trim();

        if (i.mods && i.mods.length > 0) {
            i.mods.forEach(mod => {
                const plainMod = String(mod).replace(/[\uFE0E\uFE0F]/g, '').trim();
                addGlobalTrigger(`${mod}.${n}`);
                if (cleanWord && cleanWord !== n) addGlobalTrigger(`${mod}.${cleanWord}`);
                if (catStr.includes('body')) {
                    addGlobalTrigger(mod);
                    if (plainMod) addGlobalTrigger(plainMod);
                    if (BODY_MOD_TO_TAGS[plainMod]) BODY_MOD_TO_TAGS[plainMod].forEach(addGlobalTrigger);
                }
            });
            if (!catStr.includes('need') && !catStr.includes('boundar')) {
                addGlobalTrigger(n);
                if (cleanWord.length > 2 && cleanWord !== n) addGlobalTrigger(cleanWord);
            }
        } else {
            addGlobalTrigger(n);
            if (cleanWord.length > 2 && cleanWord !== n) addGlobalTrigger(cleanWord);
        }
    });

    if (typeof hasEnergyGlyphs === 'function' && hasEnergyGlyphs() && typeof ENERGY_ZONES !== 'undefined' && typeof energyGlyphs !== 'undefined') {
        ENERGY_ZONES.forEach(zone => {
            const st = energyGlyphs[zone];
            if (!st) return;
            const rawGlyphs = typeof st === 'string' ? st.trim() : (st.glyphs || '').trim();
            const hasNote = typeof st === 'object' && !!(st.note && st.note.trim());
            const hasFocus = typeof st === 'object' && !!st.focus;
            if (!rawGlyphs && !hasNote && !hasFocus) return;

            addGlobalTrigger(zone);
            Array.from(rawGlyphs.replace(/[\uFE0E\uFE0F]/g, '')).forEach(ch => {
                addGlobalTrigger(`${zone} ${ch}`);
                if (ENERGY_GLYPH_TO_TAGS[ch]) ENERGY_GLYPH_TO_TAGS[ch].forEach(addGlobalTrigger);
            });
        });
    }

    let globalRawTriggers = Array.from(globalRawTriggersSet);
    const autoPartTriggersSet = new Set();

    // Автовизначення Parts (як у renderApp)
    parsedBlocks.forEach(block => {
        if (block.type !== 'category' || !block.title || !String(block.title).toLowerCase().includes('parts')) return;
        (block.items || []).forEach(i => {
            if (i.type !== 'item') return;
            let triggerMatches = 0;
            let scaleMatches = 0;
            let scaleMismatch = false;

            if (Array.isArray(i.triggers)) {
                i.triggers.forEach(t => {
                    const tLower = String(t).toLowerCase().replace(/[\*\"']/g, '').trim();
                    if (tLower.length > 1 || /[\p{Emoji_Presentation}\p{Extended_Pictographic}]/u.test(tLower)) {
                        if (globalRawTriggers.includes(tLower)) triggerMatches++;
                    }
                });
            }
            if (Array.isArray(i.ranges) && i.ranges.length > 0 && activeScaleVals.length > 0) {
                i.ranges.forEach(r => {
                    if (activeScaleMap[r.scale] !== undefined) {
                        const v = activeScaleMap[r.scale];
                        if (v >= r.min && v <= r.max) scaleMatches++;
                        else scaleMismatch = true;
                    }
                });
            }

            let score = 0;
            if (triggerMatches > 0) {
                score = triggerMatches * 30 + scaleMatches * 15;
                if (scaleMismatch) score = Math.max(0, score - 20);
            } else if (scaleMatches >= 2 && !scaleMismatch && i.ranges && scaleMatches === i.ranges.length) {
                score = 30;
            }
            if (Math.min(100, score) >= 30) {
                autoPartTriggersSet.add(String(i.name).toLowerCase().trim());
                addGlobalTrigger(i.name);
            }
        });
    });

    Object.values(selectedItems || {}).forEach(i => {
        if (i && i.category && i.name && String(i.category).toLowerCase().includes('parts')) {
            addGlobalTrigger(i.name);
        }
    });
    globalRawTriggers = Array.from(globalRawTriggersSet);

    const hasExactWord = (haystack, needle) => {
        if (!haystack || !needle) return false;
        const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(^|[^a-zа-яіїєґ0-9_-])${escaped}([^a-zа-яіїєґ0-9_-]|$)`, 'i').test(haystack);
    };

    const scoreCategoryBlock = (blockData) => {
        if (!blockData || !Array.isArray(blockData.items)) return [];
        const catLower = String(blockData.title || '').toLowerCase();

        const practiceScaleNames = new Set();
        blockData.items.forEach(i => {
            if (i.type === 'item' && i.ranges) i.ranges.forEach(r => practiceScaleNames.add(r.scale));
        });
        const relevantActiveScales = activeScaleVals.filter(s => practiceScaleNames.has(s.name));

        const matchedTriggerSet = new Set();
        globalRawTriggers.forEach(t => {
            const hasMatch = blockData.items.some(p => {
                if (p.type !== 'item') return false;
                if (p.triggers && p.triggers.some(trig => trig.toLowerCase().replace(/\*+$/, '').trim() === t)) return true;
                if (t.length > 3 && hasExactWord(p.name, t)) return true;
                return false;
            });
            if (hasMatch) matchedTriggerSet.add(t);
        });
        const activeTriggers = Array.from(matchedTriggerSet);

        if (relevantActiveScales.length === 0 && activeTriggers.length === 0) return [];

        const isCrisisState =
            (activeScaleMap['suds'] !== undefined && activeScaleMap['suds'] >= 8) ||
            (activeScaleMap['awrs'] !== undefined && activeScaleMap['awrs'] <= -4);
        const isLowVitality = activeScaleMap['vitl'] !== undefined && activeScaleMap['vitl'] <= 2;

        const scored = [];
        let currentSub = 'Інше';

        blockData.items.forEach(i => {
            if (i.type === 'subheader' || (i.type === 'mini-header' && i.title && i.title.trim() !== '&nbsp;')) {
                currentSub = i.title;
            }
            if (i.type !== 'item') return;

            let triggerScore = 0;
            let exactTriggerHits = 0;
            let hasSniperMatch = false;

            if (activeTriggers.length > 0) {
                const itemTriggers = Array.isArray(i.triggers) ? i.triggers.map(tr => tr.toLowerCase().trim()) : [];
                activeTriggers.forEach(t => {
                    const isRoutine = (t === 'routine');
                    const isAutoPart = autoPartTriggersSet.has(t);
                    if (itemTriggers.includes(t + '**')) {
                        triggerScore += isAutoPart ? 45 : 120;
                        if (!isAutoPart) { exactTriggerHits++; hasSniperMatch = true; }
                    } else if (itemTriggers.includes(t + '*')) {
                        triggerScore += isAutoPart ? 25 : 70;
                        if (!isAutoPart) { exactTriggerHits++; hasSniperMatch = true; }
                    } else if (itemTriggers.includes(t)) {
                        triggerScore += isRoutine ? 10 : (isAutoPart ? 20 : 40);
                        if (!isRoutine && !isAutoPart) exactTriggerHits++;
                    } else if (t.length > 3 && hasExactWord(i.name, t)) {
                        triggerScore += 18;
                    } else if (t.length > 4 && hasExactWord(i.desc, t)) {
                        triggerScore += 5;
                    }
                });
            }

            let scaleScore = 0;
            let isMismatch = false;
            if (i.ranges && i.ranges.length > 0 && relevantActiveScales.length > 0) {
                relevantActiveScales.forEach(activeScale => {
                    const range = i.ranges.find(r => r.scale === activeScale.name);
                    if (!range) return;

                    if (activeScale.val >= range.min && activeScale.val <= range.max) {
                        scaleScore += 14;
                        const rSize = range.max - range.min;
                        if (rSize <= 1) scaleScore += 6;
                        else if (rSize <= 2) scaleScore += 3;

                        const center = (range.min + range.max) / 2;
                        const distRatio = rSize > 0 ? Math.abs(activeScale.val - center) / (rSize / 2) : 0;
                        scaleScore += Math.round((1 - distRatio) * 4);
                        if (range.scale === 'suds' && activeScale.val >= 7 && range.min >= 5) scaleScore += 35;
                    } else {
                        const diff = activeScale.val < range.min ? (range.min - activeScale.val) : (activeScale.val - range.max);
                        const isSafetyScale = (range.scale === 'suds' || range.scale === 'vitl' || (range.scale === 'awrs' && isCrisisState));
                        if (diff === 1 && !isSafetyScale && (hasSniperMatch || exactTriggerHits >= 2)) {
                            scaleScore -= 12;
                        } else {
                            isMismatch = true;
                        }
                    }
                });
            }
            if (isMismatch) return;

            let score = scaleScore + triggerScore;
            if (isCrisisState && catLower === 'practices') {
                const subUpper = String(currentSub).toUpperCase();
                const isCognitiveSub = subUpper.includes('COGNITIVE') || subUpper.includes('CREATION') || subUpper.includes('PRE-FILTER');
                const hasHighSudsTag = i.ranges && i.ranges.some(r => r.scale === 'suds' && r.max >= 8);
                const hasDeepAwrsTag = i.ranges && i.ranges.some(r => r.scale === 'awrs' && r.min <= -4);
                if (isCognitiveSub && !hasHighSudsTag && !hasDeepAwrsTag && !hasSniperMatch) score -= 25;
            }
            if (isLowVitality && catLower === 'practices' && String(currentSub).toUpperCase().includes('CREATION')) return;

            if (score > 0) {
                const starsCount = (String(i.name).match(/[⭑★]/g) || []).length;
                if (starsCount >= 3) score += 18;
                else if (starsCount === 2) score += 8;
                else if (starsCount === 1) score += 3;
                scored.push({ name: i.name, score, sub: currentSub });
            }
        });

        scored.sort((a, b) => b.score - a.score);
        const finalSelection = [];
        const subCount = {};
        scored.forEach(p => {
            if (!subCount[p.sub]) subCount[p.sub] = 0;
            if (subCount[p.sub] < 3 || p.score >= 80) {
                finalSelection.push(p.name);
                subCount[p.sub]++;
            }
        });
        return finalSelection.slice(0, 15);
    };

    const practicesBlock = parsedBlocks.find(b => b.type === 'category' && b.title && (b.title.toLowerCase().includes('practice') || b.title.toLowerCase().includes('практик')));
    const practicesCatName = practicesBlock ? practicesBlock.title : 'Practices';
    const nowBlock = parsedBlocks.find(b => b.type === 'category' && b.title && b.title.toLowerCase() === 'now');
    const nowCatName = nowBlock ? nowBlock.title : 'now';

    const hasDynamicState = (activeScaleVals.length > 0 || globalRawTriggers.length > 0);
    let hubNowList = [];
    let hubPracticeList = [];

    if (hasDynamicState) {
        hubNowList = scoreCategoryBlock(nowBlock).slice(0, 2);
        hubPracticeList = scoreCategoryBlock(practicesBlock).slice(0, 5);
    } else {
        const countStars = (name) => (String(name || '').match(/[⭑★]/g) || []).length;
        const shuffle = typeof shuffleIdleList === 'function' ? shuffleIdleList : (arr) => arr.slice();
        if (nowBlock) {
            const oneStarNow = nowBlock.items.filter(i => i.type === 'item' && countStars(i.name) === 1).map(i => i.name);
            hubNowList = shuffle(oneStarNow, 17).slice(0, 3);
        }
        if (practicesBlock) {
            const threeStarPractices = practicesBlock.items.filter(i => i.type === 'item' && countStars(i.name) === 3).map(i => i.name);
            hubPracticeList = shuffle(threeStarPractices, 97);
        }
    }

    // Той самий порядок прев’ю, що й у верхній смужці: 1 Now + 1 Practice, далі решта
    const ordered = [];
    const used = new Set();
    const pushItem = (category, name) => {
        const key = `${category}|${name}`;
        if (used.has(key)) return;
        used.add(key);
        ordered.push({ category, name });
    };

    if (hubNowList.length > 0) pushItem(nowCatName, hubNowList[0]);
    if (hubPracticeList.length > 0) pushItem(practicesCatName, hubPracticeList[0]);
    hubNowList.slice(1).forEach(n => pushItem(nowCatName, n));
    hubPracticeList.slice(1).forEach(p => pushItem(practicesCatName, p));

    return { items: ordered, hasDynamicState };
}

function toggleClimateBestNowItem(category, name, event) {
    if (event) event.stopPropagation();
    const id = `${category}|${name}`;
    if (selectedItems[id]) {
        delete selectedItems[id];
    } else {
        selectedItems[id] = { category, name, parent: null, scale: null, mods: [] };
    }
    climatePadDirty = true;
    isEdited = true;
    if (typeof haptic === 'function') haptic();
    saveData();
    updateReport();
    renderClimateBestNow();
}

function openBestNowFromClimate(event) {
    if (event) event.stopPropagation();
    closeClimatePad(false);
    if (typeof toggleBestNowSheet === 'function') toggleBestNowSheet(event);
}

function findClimatePracticeMeta(category, name) {
    if (typeof parsedBlocks === 'undefined' || !Array.isArray(parsedBlocks)) return null;
    const block = parsedBlocks.find(b => b.type === 'category' && b.title === category);
    if (!block || !Array.isArray(block.items)) return null;
    return block.items.find(i => i.type === 'item' && i.name === name) || null;
}

function escapeClimateHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function toggleClimateBestNowPreview(category, name, event) {
    if (event) event.stopPropagation();
    const isSame = climatePreviewItem && climatePreviewItem.category === category && climatePreviewItem.name === name;
    climatePreviewItem = isSame ? null : { category, name };
    if (typeof haptic === 'function') haptic();
    renderClimateBestNow();
}

function renderClimateBestNowPreview() {
    const box = document.getElementById('climate-bn-preview');
    if (!box) return;

    if (!climatePreviewItem) {
        box.hidden = true;
        box.innerHTML = '';
        return;
    }

    const meta = findClimatePracticeMeta(climatePreviewItem.category, climatePreviewItem.name);
    const cleanTitle = String(climatePreviewItem.name || '').replace(/[⭑★]/g, '').trim();
    const rawDesc = meta ? String(meta.desc || '').trim() : '';
    const rawInfo = meta ? String(meta.info || '').trim() : '';

    const fmt = (txt) => typeof renderInlineMarkdown === 'function'
        ? renderInlineMarkdown(escapeClimateHtml(txt))
        : escapeClimateHtml(txt).replace(/\s*\|\|BR\|\|\s*/g, '<br>').replace(/\n/g, '<br>');

    const bodyParts = [];
    if (rawDesc) bodyParts.push(`<div class="cl-bn-prev-desc">${fmt(rawDesc)}</div>`);
    if (rawInfo) bodyParts.push(`<div class="cl-bn-prev-info">${fmt(rawInfo)}</div>`);
    if (!bodyParts.length) bodyParts.push(`<div class="cl-bn-prev-empty">Опис для цієї практики ще не додано.</div>`);

    box.hidden = false;
    box.innerHTML = `
        <div class="cl-bn-prev-head">
            <span class="cl-bn-prev-title">${escapeClimateHtml(cleanTitle)}</span>
            <button type="button" class="cl-readout-reset" onclick="toggleClimateBestNowPreview('${climatePreviewItem.category.replace(/'/g, "\\'")}', '${climatePreviewItem.name.replace(/'/g, "\\'")}', event)" aria-label="Закрити опис">✕</button>
        </div>
        <div class="cl-bn-prev-body">${bodyParts.join('')}</div>
    `;
}

function toggleClimateBestNowDrawer(event) {
    if (event) event.stopPropagation();
    climateBestNowExpanded = !climateBestNowExpanded;
    if (typeof haptic === 'function') haptic();
    renderClimateBestNow();
}

function createClimateBnPill(item) {
    const id = `${item.category}|${item.name}`;
    const isActive = !!selectedItems[id];
    const isPreviewOpen = climatePreviewItem && climatePreviewItem.category === item.category && climatePreviewItem.name === item.name;

    const pill = document.createElement('div');
    pill.className = `cl-bn-pill ${isActive ? 'active' : ''} ${isPreviewOpen ? 'is-preview' : ''}`;

    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'cl-bn-chip';
    mainBtn.textContent = String(item.name || '').replace(/[⭑★]/g, '').trim();
    mainBtn.onclick = (e) => toggleClimateBestNowItem(item.category, item.name, e);

    const dotsBtn = document.createElement('button');
    dotsBtn.type = 'button';
    dotsBtn.className = 'cl-bn-dots';
    dotsBtn.title = 'Показати опис';
    dotsBtn.textContent = '⋮';
    dotsBtn.onclick = (e) => toggleClimateBestNowPreview(item.category, item.name, e);

    pill.appendChild(mainBtn);
    pill.appendChild(dotsBtn);
    return pill;
}

function renderClimateBestNow() {
    const bar = document.getElementById('climate-best-now');
    const drawer = document.getElementById('climate-bn-drawer');
    if (!bar) return;

    const { items: list, hasDynamicState } = getClimateBestNowCandidates();
    if (list.length <= 2) climateBestNowExpanded = false;

    bar.innerHTML = '';

    const starBtn = document.createElement('button');
    starBtn.type = 'button';
    starBtn.className = 'cl-bn-star';
    starBtn.title = 'Відкрити повний Best Now';
    starBtn.textContent = '✦';
    starBtn.onclick = openBestNowFromClimate;
    bar.appendChild(starBtn);

    const chipsWrap = document.createElement('div');
    chipsWrap.className = 'cl-bn-chips';

    if (!list.length) {
        const empty = document.createElement('span');
        empty.className = 'cl-bn-empty';
        empty.textContent = hasDynamicState ? 'немає точних збігів під поточні шкали' : 'рухай шкали для підбору практик';
        chipsWrap.appendChild(empty);
    } else {
        list.slice(0, 2).forEach(item => chipsWrap.appendChild(createClimateBnPill(item)));
    }
    bar.appendChild(chipsWrap);

    if (list.length > 2) {
        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = `cl-bn-more ${climateBestNowExpanded ? 'active' : ''}`;
        moreBtn.textContent = climateBestNowExpanded ? '▴' : `+${list.length - 2}`;
        moreBtn.title = climateBestNowExpanded ? 'Згорнути список' : 'Показати решту практик тут';
        moreBtn.onclick = toggleClimateBestNowDrawer;
        bar.appendChild(moreBtn);
    }

    if (drawer) {
        if (climateBestNowExpanded && list.length > 2) {
            drawer.hidden = false;
            drawer.innerHTML = '';
            list.slice(2).forEach(item => drawer.appendChild(createClimateBnPill(item)));
        } else {
            drawer.hidden = true;
            drawer.innerHTML = '';
        }
    }

    renderClimateBestNowPreview();
}

function bindClimateCanvasOnce(canvasWrap) {
    if (!canvasWrap || canvasWrap.dataset.dragBound === 'true') return;
    canvasWrap.dataset.dragBound = 'true';

    const clientToSvg = (e) => {
        const svg = document.getElementById('climate-svg');
        if (!svg || !climateCurrentMeta) return null;
        const rect = svg.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        return {
            x: ((e.clientX - rect.left) / rect.width) * climateCurrentMeta.W,
            y: ((e.clientY - rect.top) / rect.height) * climateCurrentMeta.H
        };
    };

    const pickScale = (p) => {
        const meta = climateCurrentMeta;
        if (climateViewMode === 'wave') {
            let best = 0, bestDist = Infinity;
            meta.states.forEach((s, i) => {
                const d = Math.abs(p.x - s.x);
                if (d < bestDist) { bestDist = d; best = i; }
            });
            return best;
        } else {
            let nearIdx = -1, nearDist = 22;
            meta.states.forEach((s, i) => {
                if (!s.st.active) return;
                const d = Math.hypot(p.x - s.displayPt.x, p.y - s.displayPt.y);
                if (d < nearDist) { nearDist = d; nearIdx = i; }
            });
            if (nearIdx !== -1) return nearIdx;

            const tapAngle = Math.atan2(p.y - meta.cy, p.x - meta.cx);
            let best = 0, bestDiff = Infinity;
            meta.states.forEach((s, i) => {
                const diff = Math.abs(Math.atan2(Math.sin(tapAngle - s.endPt.angle), Math.cos(tapAngle - s.endPt.angle)));
                if (diff < bestDiff) { bestDiff = diff; best = i; }
            });
            return best;
        }
    };

    const pointToIdx = (scaleIdx, p) => {
        const meta = climateCurrentMeta;
        const s = meta.states[scaleIdx];
        const maxIdx = Math.max(0, s.sc.items.length - 1);
        if (maxIdx === 0) return 0;

        let ratio = 0;
        if (climateViewMode === 'wave') {
            ratio = (meta.botY - p.y) / (meta.botY - meta.topY);
        } else {
            const dx = p.x - meta.cx;
            const dy = p.y - meta.cy;
            const proj = dx * Math.cos(s.endPt.angle) + dy * Math.sin(s.endPt.angle);
            ratio = (proj - meta.rMin) / (meta.rMax - meta.rMin);
        }
        ratio = Math.max(0, Math.min(1, ratio));
        const isInverted = climateViewMode === 'crystal' && s.sc.title.toUpperCase() === 'SUDS';
        const finalRatio = isInverted ? (1 - ratio) : ratio;
        return Math.round(finalRatio * maxIdx);

        return Math.round(ratio * maxIdx);
    };

    canvasWrap.addEventListener('pointerdown', (e) => {
        if (!climateCurrentMeta || !climateCurrentScales.length) return;
        e.preventDefault();
        e.stopPropagation();
        const p = clientToSvg(e);
        if (!p) return;
        climateDragIdx = pickScale(p);
        try { canvasWrap.setPointerCapture(e.pointerId); } catch (err) {}
        applyClimateScaleIdx(climateCurrentScales[climateDragIdx], pointToIdx(climateDragIdx, p));
    });

    canvasWrap.addEventListener('pointermove', (e) => {
        if (climateDragIdx === -1 || !climateCurrentMeta || !climateCurrentScales[climateDragIdx]) return;
        e.preventDefault();
        const p = clientToSvg(e);
        if (!p) return;
        applyClimateScaleIdx(climateCurrentScales[climateDragIdx], pointToIdx(climateDragIdx, p));
    });

    const endDrag = (e) => {
        if (climateDragIdx === -1) return;
        try { canvasWrap.releasePointerCapture(e.pointerId); } catch (err) {}
        climateDragIdx = -1;
    };

    canvasWrap.addEventListener('pointerup', endDrag);
    canvasWrap.addEventListener('pointercancel', endDrag);
}

function renderClimatePad() {
    const canvasWrap = document.getElementById('climate-canvas-wrap');
    const modeWaveBtn = document.getElementById('climate-mode-wave');
    const modeCrystalBtn = document.getElementById('climate-mode-crystal');
    const scopeCoreBtn = document.getElementById('climate-scope-core');
    const scopeAllBtn = document.getElementById('climate-scope-all');
    const deltaWrap = document.getElementById('climate-delta-switch');
    const inBtn = document.getElementById('climate-layer-in');
    const outBtn = document.getElementById('climate-layer-out');
    if (!canvasWrap) return;

    const scales = getAllClimateScales();
    const hasDelta = scales.some(s => s.isDelta);

    if (modeWaveBtn) modeWaveBtn.classList.toggle('active', climateViewMode === 'wave');
    if (modeCrystalBtn) modeCrystalBtn.classList.toggle('active', climateViewMode === 'crystal');
    if (scopeCoreBtn) scopeCoreBtn.classList.toggle('active', climateScopeMode === 'core');
    if (scopeAllBtn) {
        scopeAllBtn.classList.toggle('active', climateScopeMode === 'all');
        scopeAllBtn.classList.toggle('has-hidden', hasHiddenNonCoreActive());
    }
    if (deltaWrap) deltaWrap.style.display = hasDelta ? 'inline-flex' : 'none';
    if (inBtn) inBtn.classList.toggle('active', climateDeltaLayer === 'IN');
    if (outBtn) outBtn.classList.toggle('active', climateDeltaLayer === 'OUT');

    updateClimateReadout(scales);
    updateClimateToggleUI();

    const clearAllBtn = document.getElementById('climate-clear-all');
    if (clearAllBtn) {
        const anyActive = hasAnyActiveClimateScale();
        clearAllBtn.disabled = !anyActive;
        clearAllBtn.classList.toggle('is-ready', anyActive);
    }

    if (scales.length === 0) {
        climateCurrentMeta = null;
        climateCurrentScales = [];
        canvasWrap.innerHTML = `<div class="cl-empty-box">У базі не знайдено жодної шкали.</div>`;
    } else {
        const meta = climateViewMode === 'crystal' ? renderCrystalSVG(scales) : renderWaveSVG(scales);
        climateCurrentMeta = meta;
        climateCurrentScales = scales;
        canvasWrap.innerHTML = meta.svg;
        bindClimateCanvasOnce(canvasWrap);
    }

    renderClimateBestNow();
}

function closeClimatePad(restoreFab = true) {
    const panel = document.getElementById('climate-pad-panel');
    const backdrop = document.getElementById('climate-pad-backdrop');
    const toggleBtn = document.getElementById('climate-pad-toggle');
    const fab = document.getElementById('report-fab');

    window.isClimatePadOpen = false;
    climateDragIdx = -1;
    climatePreviewItem = null;
    climateBestNowExpanded = false;
    if (panel) {
        panel.classList.remove('open');
        panel.setAttribute('aria-hidden', 'true');
    }
    if (backdrop) {
        backdrop.classList.remove('open');
        backdrop.setAttribute('aria-hidden', 'true');
    }
    document.body.classList.remove('climate-scroll-lock');
    if (toggleBtn) {
        toggleBtn.classList.remove('is-open');
        toggleBtn.setAttribute('aria-expanded', 'false');
    }

    const otherOpen =
        document.getElementById('report-panel')?.classList.contains('open') ||
        document.getElementById('energy-pad-panel')?.classList.contains('open') ||
        document.getElementById('best-now-sheet')?.classList.contains('open') ||
        document.getElementById('insights-panel')?.classList.contains('open');
    if (restoreFab && fab && !otherOpen) fab.classList.remove('hidden');

    if (climatePadDirty) {
        climatePadDirty = false;
        saveAndRender();
    }
}

function toggleClimatePad(event) {
    if (event) event.stopPropagation();
    initClimatePad();
    const panel = document.getElementById('climate-pad-panel');
    const backdrop = document.getElementById('climate-pad-backdrop');
    const toggleBtn = document.getElementById('climate-pad-toggle');
    const fab = document.getElementById('report-fab');
    if (!panel) return;

    if (!window.isClimatePadOpen) {
        if (typeof closeHeaderMoreMenu === 'function') closeHeaderMoreMenu();
        if (typeof closeEnergyPad === 'function') closeEnergyPad(false);
        if (typeof closeBestNowSheet === 'function') closeBestNowSheet(false);
        if (typeof closeInsightsPanel === 'function') closeInsightsPanel(false);
        const reportPanel = document.getElementById('report-panel');
        if (reportPanel && reportPanel.classList.contains('open')) reportPanel.classList.remove('open');
        if (fab) fab.classList.add('hidden');

        window.isClimatePadOpen = true;
        renderClimatePad();
        panel.classList.add('open');
        panel.setAttribute('aria-hidden', 'false');
        if (backdrop) {
            backdrop.classList.add('open');
            backdrop.setAttribute('aria-hidden', 'false');
        }
        document.body.classList.add('climate-scroll-lock');
        if (toggleBtn) {
            toggleBtn.classList.add('is-open');
            toggleBtn.setAttribute('aria-expanded', 'true');
        }
        if (typeof haptic === 'function') haptic();
    } else {
        closeClimatePad(true);
    }
}

function initClimatePad() {
    if (!document.getElementById('climate-pad-backdrop')) {
        const bd = document.createElement('div');
        bd.id = 'climate-pad-backdrop';
        bd.className = 'climate-pad-backdrop';
        bd.setAttribute('aria-hidden', 'true');
        document.body.appendChild(bd);
    }

    if (!document.getElementById('climate-pad-panel')) {
        const pnl = document.createElement('div');
        pnl.id = 'climate-pad-panel';
        pnl.className = 'climate-pad-panel';
        pnl.setAttribute('aria-hidden', 'true');
        pnl.setAttribute('role', 'dialog');
        pnl.setAttribute('aria-label', 'Climate Console');
        pnl.innerHTML = `
            <div class="cl-header">
                <div class="cl-header-left">
                    <div class="cl-seg" role="group" aria-label="Режим відображення">
                        <button type="button" id="climate-mode-wave" class="cl-seg-btn cl-seg-icon" onclick="setClimateViewMode('wave', event)" title="Wave (Мікшер)" aria-label="Wave">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 13.5c2.2-5 4.6-5 6.8 0s4.6 5 6.8 0 2.4-3.5 4.4-3.5"/></svg>
                        </button>
                        <button type="button" id="climate-mode-crystal" class="cl-seg-btn cl-seg-icon" onclick="setClimateViewMode('crystal', event)" title="Crystal (Кристал)" aria-label="Crystal">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 3.5 19.5 9.5 16.5 19 7.5 19 4.5 9.5"/></svg>
                        </button>
                    </div>
                    <div class="cl-seg" role="group" aria-label="Набір шкал">
                        <button type="button" id="climate-scope-core" class="cl-seg-btn" onclick="setClimateScopeMode('core', event)" title="5 ключових шкал">Base</button>
                        <button type="button" id="climate-scope-all" class="cl-seg-btn" onclick="setClimateScopeMode('all', event)" title="Усі шкали">All</button>
                    </div>
                </div>
                <div class="cl-header-right">
                    <div class="cl-seg" id="climate-delta-switch" role="group" aria-label="Шар дельти">
                        <button type="button" id="climate-layer-in" class="cl-seg-btn" onclick="setClimateDeltaLayer('IN', event)">IN</button>
                        <button type="button" id="climate-layer-out" class="cl-seg-btn" onclick="setClimateDeltaLayer('OUT', event)">OUT</button>
                    </div>
                    <button type="button" id="climate-clear-all" class="cl-clear-btn" onclick="clearAllClimateScales(event)" title="Обнулити всі шкали">× all</button>
                    <button type="button" class="cl-icon-btn" onclick="closeClimatePad(true)" title="Закрити" aria-label="Закрити">▼</button>
                </div>
            </div>
            <div id="climate-readout" class="cl-readout"></div>
            <div id="climate-canvas-wrap" class="cl-canvas-wrap"></div>
            <div id="climate-bn-preview" class="cl-bn-preview" hidden></div>
            <div id="climate-bn-drawer" class="cl-bn-drawer" hidden></div>
            <div id="climate-best-now" class="cl-best-now"></div>
        `;
        document.body.appendChild(pnl);
    }

    const panel = document.getElementById('climate-pad-panel');
    const backdrop = document.getElementById('climate-pad-backdrop');
    if (!panel || panel.dataset.bound === 'true') return;
    panel.dataset.bound = 'true';

    panel.addEventListener('click', (e) => e.stopPropagation());
    if (backdrop) {
        backdrop.addEventListener('click', (e) => {
            e.stopPropagation();
            closeClimatePad(true);
        });
        backdrop.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
        backdrop.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && window.isClimatePadOpen) closeClimatePad(true);
    });

    updateClimateToggleUI();
}

window.toggleClimatePad = toggleClimatePad;
window.closeClimatePad = closeClimatePad;
window.updateClimateToggleUI = updateClimateToggleUI;
window.renderClimateBestNow = renderClimateBestNow;

initClimatePad();