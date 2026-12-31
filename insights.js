// =========================================================
// 📊 LIVE INSIGHTS MODULE (АНАЛІТИКА + НАВІГАЦІЯ ПО ДАТАХ)
// =========================================================
window.isInsightsOpen = false;
let insightsRange = 'today';
let insightsAnchorDate = null; // null = сьогодні (локальна північ)
let showInsightsGuides = false;

function escapeInsightsHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function normInsightsMod(m) {
    return String(m || '').replace(/[\uFE0E\uFE0F]/g, '').trim();
}

function cleanInsightsName(name) {
    return String(name || '').replace(/[⭑★]/g, '').trim();
}

function splitInsightsChordSyms(raw) {
    const str = String(raw || '').trim();
    if (!str) return [];
    let parts;
    if (str.includes(',')) {
        parts = str.split(',');
    } else if (str === '+') {
        parts = ['+'];
    } else if (str.includes('++')) {
        const fixed = str
            .replace(/\+\+\+/g, ',\u0002,')
            .replace(/^\+\+/, '\u0002,')
            .replace(/\+\+$/, ',\u0002')
            .replace(/\+/g, ',');
        parts = fixed.split(',').map(s => s.replace(/\u0002/g, '+'));
    } else {
        parts = str.split('+');
    }
    return parts.map(s => s.replace(/[\uFE0E\uFE0F]/g, '').replace(/[−-]/g, '–').trim()).filter(Boolean);
}

function renderInsightsChordHtml(syms, cat = '') {
    const arr = Array.isArray(syms) ? syms : [];
    const cLow = String(cat || '').toLowerCase().trim();
    const isTight = ['emotions', 'body', 'needs', 'boundaries'].includes(cLow);

    const joiner = isTight ? '' : `<span class="ins-chord-plus">${arr.includes('+') ? '·' : '+'}</span>`;

    return arr
        .map(s => typeof renderQuickSymbol === 'function'
            ? `<span class="ins-q-svg">${renderQuickSymbol(s)}</span>`
            : escapeInsightsHtml(s))
        .join(joiner);
}

function renderInsightsLinkHtml(steps) {
    const labels = { now: 'N', body: 'B', emotions: 'E', thoughts: 'T', doing: 'D', do: 'D', needs: 'Nd', boundaries: 'Bd' };
    return (Array.isArray(steps) ? steps : []).map(st => {
        const k = String(st.cat || '').toLowerCase().trim() === 'do' ? 'doing' : String(st.cat || '').toLowerCase().trim();
        const code = labels[k] || String(st.cat || '?').slice(0, 2);
        return `<span class="ins-link-step"><span class="qcb-badge qcb-${k}">${escapeInsightsHtml(code)}</span>${renderInsightsChordHtml(st.syms, k)}</span>`;
    }).join(`<span class="ins-link-sep">${window.QUICK_LINK_SEP || '›'}</span>`);
}




function getInsightsDeltaTone(delta, scaleKey = '') {
    if (delta === null || delta === undefined || isNaN(delta) || delta === 0) return 'eq';
    const isSuds = String(scaleKey || '').toLowerCase() === 'suds';
    const goodDelta = isSuds ? -delta : delta;
    const abs = Math.abs(goodDelta);

    if (goodDelta > 0) {
        if (abs >= 3.5) return 'warm-3'; // бурштин / помаранчевий (прорив)
        if (abs >= 2) return 'warm-2';   // сонячне золото (помітний зсув)
        return 'warm-1';                 // салатовий (м’який плюс)
    }

    const negFamily = isSuds ? 'heat' : 'cool';
    if (abs >= 3.5) return `${negFamily}-3`;
    if (abs >= 2) return `${negFamily}-2`;
    return `${negFamily}-1`;
}

function getInsightsValueTone(scaleKey, val) {
    if (val === null || val === undefined || isNaN(val)) return 'eq';
    const keyLow = String(scaleKey || '').toLowerCase();
    const isBipolar = !['suds', 'arsl', 'vitl'].includes(keyLow);
    if (typeof getScaleSemanticTone === 'function') {
        return getScaleSemanticTone({ title: scaleKey, isBipolar }, Math.round(val));
    }
    return val > 0 ? 'warm-1' : (val < 0 ? 'cool-1' : 'eq');
}

function getStatCount(key, range) {
    const st = trackerStats && trackerStats[key];
    if (!st) return 0;
    if (range === 'today') return st.today || 0;
    if (range === 'week') return st.week || 0;
    if (range === 'all') return st.all || 0;
    return st.month || 0;
}

function getInsightsHistory() {
    try {
        const raw = JSON.parse(localStorage.getItem('trackerHistory') || '[]');
        return Array.isArray(raw) ? raw.filter(e => e && typeof e === 'object') : [];
    } catch (e) {
        return [];
    }
}

function toLocalDateStr(d) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

function getTodayMidnight() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function getEffectiveAnchorDate() {
    const today = getTodayMidnight();
    if (!insightsAnchorDate) return today;
    const d = new Date(insightsAnchorDate.getFullYear(), insightsAnchorDate.getMonth(), insightsAnchorDate.getDate());
    return d.getTime() > today.getTime() ? today : d;
}

function formatShortUkrDate(d) {
    const months = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'груд'];
    return `${d.getDate()} ${months[d.getMonth()]}`;
}

function getInsightsWindow() {
    const today = getTodayMidnight();
    const anchor = getEffectiveAnchorDate();
    const isCurrentPeriod = anchor.getTime() === today.getTime();
    const y = anchor.getFullYear();
    const m = anchor.getMonth();
    const day = anchor.getDate();

    const anchorStart = anchor.getTime();
    const winEnd = new Date(y, m, day + 1).getTime();

    if (insightsRange === 'all') {
        return {
            winStart: null,
            winEnd: null,
            isCurrentPeriod: true,
            anchor,
            todayStr: toLocalDateStr(today),
            anchorStr: toLocalDateStr(anchor),
            navLabel: 'Весь час',
            metaLabel: 'весь час',
            digestTitle: 'Що трекнуто'
        };
    }

    if (insightsRange === 'today') {
        const diffDays = Math.round((today.getTime() - anchorStart) / (24 * 60 * 60 * 1000));
        const shortD = formatShortUkrDate(anchor);
        const navLabel = diffDays === 0
            ? `Сьогодні, ${shortD}`
            : (diffDays === 1 ? `Вчора, ${shortD}` : `${shortD} ${y !== today.getFullYear() ? y : ''}`.trim());
        const metaLabel = diffDays === 0 ? 'сьогодні' : (diffDays === 1 ? 'вчора' : shortD);
        const digestTitle = diffDays === 0
            ? 'Сьогодні · Що трекнуто'
            : (diffDays === 1 ? 'Вчора · Що трекнуто' : `${shortD} · Що трекнуто`);

        return {
            winStart: anchorStart,
            winEnd,
            isCurrentPeriod,
            anchor,
            todayStr: toLocalDateStr(today),
            anchorStr: toLocalDateStr(anchor),
            navLabel,
            metaLabel,
            digestTitle
        };
    }

    const spanDays = insightsRange === 'week' ? 7 : 30;
    const startD = new Date(y, m, day - (spanDays - 1));
    const winStart = startD.getTime();
    const sameMonth = startD.getMonth() === anchor.getMonth() && startD.getFullYear() === anchor.getFullYear();
    const rangeTxt = sameMonth
        ? `${startD.getDate()}–${formatShortUkrDate(anchor)}`
        : `${formatShortUkrDate(startD)} – ${formatShortUkrDate(anchor)}`;

    return {
        winStart,
        winEnd,
        isCurrentPeriod,
        anchor,
        todayStr: toLocalDateStr(today),
        anchorStr: toLocalDateStr(anchor),
        navLabel: rangeTxt,
        metaLabel: isCurrentPeriod ? `${spanDays} днів` : rangeTxt,
        digestTitle: isCurrentPeriod ? `За ${spanDays} днів · Що трекнуто` : `${rangeTxt} · Що трекнуто`
    };
}

function parseEntryTime(entry) {
    const t = String(entry.time || '').trim();
    let dateObj = null;

    if (t.includes('T')) {
        const m = t.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
        if (m) dateObj = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
    } else if (/^\d{1,2}:\d{2}/.test(t)) {
        const [hh, mm] = t.split(':').map(n => parseInt(n, 10));
        if (!isNaN(hh) && !isNaN(mm)) {
            dateObj = new Date();
            if (typeof entry.dateOffset === 'number') dateObj.setDate(dateObj.getDate() + entry.dateOffset);
            dateObj.setHours(hh, mm, 0, 0);
        }
    }

    const hhmm = dateObj
        ? `${String(dateObj.getHours()).padStart(2, '0')}:${String(dateObj.getMinutes()).padStart(2, '0')}`
        : '';

    return {
        ts: dateObj ? dateObj.getTime() : null,
        hour: dateObj ? dateObj.getHours() : null,
        hhmm
    };
}

function extractSessionData(entry) {
    const itemsObj = (entry && entry.items && typeof entry.items === 'object') ? entry.items : {};
    const { ts, hour, hhmm } = parseEntryTime(entry);

    const channels = new Set();
    const channelCounts = { now: 0, body: 0, emotions: 0, thoughts: 0, doing: 0 };
    const itemNames = [];
    const practices = [];
    const factors = [];
    const emotions = [];
    const parts = [];
    const thoughts = [];
    const needs = [];
    const unmetNeeds = [];
    const needsQuick = { met: 0, unmet: 0 };
    const doingQuick = { impulse: 0, contain: 0, auto: 0, fact: 0 };
    const scales = {};
    const trackedLog = [];
        const nowChords = [];
            const catChords = {};
    const quickLinks = [];



    Object.entries(itemsObj).forEach(([key, val]) => {
        if (!val || typeof val !== 'object') return;

        if (key.startsWith('deltaCat_')) {
            const rawCat = String(val.category || key.replace('deltaCat_', '')).trim();
            const name = rawCat.toLowerCase();
            const inVal = parseInt(String(val.inText ?? '').replace(/\s+/g, ''), 10);
            const outVal = val.outTouched ? parseInt(String(val.outText ?? '').replace(/\s+/g, ''), 10) : null;
            if (!isNaN(inVal)) {
                scales[name] = {
                    rawCat,
                    inVal,
                    outVal: (outVal !== null && !isNaN(outVal)) ? outVal : null,
                    delta: (outVal !== null && !isNaN(outVal)) ? (outVal - inVal) : null
                };
                const valStr = (val.outTouched && val.outText !== undefined)
                    ? `${val.inText} → ${val.outText}`
                    : String(val.inText ?? '').trim();
                trackedLog.push({
                    cat: 'Scales',
                    label: rawCat,
                    dayLabel: valStr ? `${rawCat} ${valStr}` : rawCat,
                    count: 1
                });
            }
            return;
        }

        if (key.startsWith('scaleCat_')) {
            const rawCat = String(val.category || key.replace('scaleCat_', '')).trim();
            const name = rawCat.toLowerCase();
            const inVal = parseInt(String(val.text ?? '').replace(/\s+/g, ''), 10);
            if (!isNaN(inVal)) {
                scales[name] = { rawCat, inVal, outVal: null, delta: null };
                const valStr = String(val.text ?? '').trim();
                trackedLog.push({
                    cat: 'Scales',
                    label: rawCat,
                    dayLabel: valStr ? `${rawCat} ${valStr}` : rawCat,
                    count: 1
                });
            }
            return;
        }

                if (key === 'quick_links' && Array.isArray(val.links)) {
            val.links.forEach(rawLk => {
                const steps = String(rawLk || '')
                    .split('›')
                    .map(part => {
                        const sep = part.indexOf('::');
                        if (sep === -1) return null;
                        const cat = part.slice(0, sep).trim();
                        const syms = splitInsightsChordSyms(part.slice(sep + 2));
                        return (cat && syms.length) ? { cat, syms } : null;
                    })
                    .filter(Boolean);
                if (steps.length >= 2) {
                    const normKey = steps.map(st => `${st.cat}::${st.syms.join(',')}`).join('›');
                    quickLinks.push({ key: normKey, steps });
                }
            });
            return;
        }


        if (key.startsWith('quick_') && val.counts) {
            const rawCat = String(val.quickCat || key.replace('quick_', '')).trim();
            const cat = rawCat.toLowerCase();
            const normCat = cat === 'do' ? 'doing' : cat;
            channels.add(normCat);
            Object.entries(val.counts).forEach(([rawSym, cnt]) => {
                const c = Number(cnt) || 0;
                if (c <= 0) return;
                if (normCat in channelCounts) channelCounts[normCat] += c;
                const sym = rawSym.replace(/[\uFE0E\uFE0F]/g, '').replace(/[−-]/g, '–').trim();
                trackedLog.push({ cat: rawCat, label: sym, count: c, isQuick: true });
                if (normCat === 'doing') {
                    if (sym === '⊡') doingQuick.contain += c;
                    else if (sym === '↻' || sym === '✘') doingQuick.auto += c;
                    else if (sym === '•') doingQuick.fact += c;
                    else if (['+', '–', '→', '←', '~'].includes(sym)) doingQuick.impulse += c;
                }
                if (normCat === 'needs') {
                    if (sym === '✓') needsQuick.met += c;
                    else if (sym === '✘' || sym === '×') needsQuick.unmet += c;
                }
            });
                        if (Array.isArray(val.chords)) {
                val.chords.forEach(rawCh => {
                    const parts = splitInsightsChordSyms(rawCh);
                    if (parts.length >= 2) {
                        const item = { key: parts.join(','), syms: parts, width: parts.length };
                        if (!catChords[normCat]) catChords[normCat] = [];
                        catChords[normCat].push(item);
                        if (normCat === 'now') nowChords.push(item);
                    }
                });
            }


            return;
        }


        if (key.startsWith('custom_') || key === 'energy_glyph_entry' || key === 'glyph_entry') return;

        const cat = String(val.category || '').toLowerCase();
        const normCat = cat === 'do' ? 'doing' : cat;
        const name = String(val.name || '').trim();
        const mods = Array.isArray(val.mods) ? val.mods : [];
        const normMods = mods.map(normInsightsMod);
        if (!name) return;

        channels.add(normCat);
        if (normCat in channelCounts) channelCounts[normCat] += 1;
        trackedLog.push({ cat: String(val.category || 'Інше').trim(), label: cleanInsightsName(name), count: 1 });
        if (normCat === 'practices' || normCat === 'now') {
            practices.push({ name, cat: normCat, mods: normMods });
        } else {
            itemNames.push({ name, cat: normCat, mods: normMods });
        }

        if (normCat.includes('factor')) factors.push(name);
        if (normCat === 'emotions') {
            emotions.push({
                name: cleanInsightsName(name),
                suppressed: normMods.includes('×'),
                inward: normMods.includes('↙'),
                outward: normMods.includes('↗'),
                contained: normMods.includes('⊡'),
                expressed: normMods.includes('≈')
            });
        }
        if (normCat === 'thoughts') thoughts.push(cleanInsightsName(name));
        if (normCat === 'parts') parts.push(cleanInsightsName(name));
        if (normCat === 'needs') {
            const cleanNeed = cleanInsightsName(name);
            const isMet = normMods.includes('✓');
            const isUnmet = normMods.includes('✘') || normMods.includes('×');
            needs.push({ name: cleanNeed, met: isMet, unmet: isUnmet });
            if (isUnmet) unmetNeeds.push(cleanNeed);
        }
        if (normCat === 'doing') {
            if (normMods.includes('⊡')) doingQuick.contain += 1;
            if (normMods.includes('↻') || normMods.includes('✘')) doingQuick.auto += 1;
            if (normMods.includes('~')) doingQuick.impulse += 1;
        }
    });

    let energyZones = null;
    if (itemsObj.energy_glyph_entry && itemsObj.energy_glyph_entry.zones) {
        energyZones = normalizeEnergyGlyphs(itemsObj.energy_glyph_entry.zones);
    } else if (entry.energyGlyphs && typeof entry.energyGlyphs === 'object') {
        energyZones = normalizeEnergyGlyphs(entry.energyGlyphs);
    }

    const awrsIn = scales.awrs ? scales.awrs.inVal : null;
    const sudsIn = scales.suds ? scales.suds.inVal : null;
    const isStress = (awrsIn !== null && awrsIn <= -1) || (sudsIn !== null && sudsIn >= 5) || doingQuick.auto > 0;

    return {
        sessionId: entry.sessionId || '',
        ts, hour, hhmm, channels, channelCounts, itemNames, practices, factors, emotions, thoughts,
        parts, needs, unmetNeeds, needsQuick, doingQuick, scales, energyZones, awrsIn, isStress, trackedLog, nowChords, catChords, quickLinks
    };


}

function updateInsightsNavBar(win, earliestTs) {
    const navBar = document.getElementById('insights-date-nav');
    if (!navBar) return;

    if (insightsRange === 'all') {
        navBar.style.display = 'none';
        return;
    }

    navBar.style.display = 'flex';
    const prevBtn = document.getElementById('ins-nav-prev');
    const nextBtn = document.getElementById('ins-nav-next');
    const resetBtn = document.getElementById('ins-nav-reset');
    const labelEl = document.getElementById('ins-nav-label');
    const pickerEl = document.getElementById('ins-nav-picker');

    if (labelEl) labelEl.textContent = win.navLabel;
    if (pickerEl) {
        pickerEl.max = win.todayStr;
        pickerEl.value = win.anchorStr;
    }
    if (prevBtn) prevBtn.disabled = (earliestTs === null || win.winStart <= earliestTs);
    if (nextBtn) nextBtn.disabled = win.isCurrentPeriod;
    if (resetBtn) resetBtn.style.display = win.isCurrentPeriod ? 'none' : 'inline-flex';
}

function buildWeeklyScalesSummaryHtml(sessions) {
    const scaleAgg = {};
    sessions.forEach(s => {
        Object.entries(s.scales || {}).forEach(([key, sc]) => {
            if (!sc || typeof sc.inVal !== 'number') return;
            if (!scaleAgg[key]) {
                scaleAgg[key] = { label: sc.rawCat || key.toUpperCase(), inSum: 0, n: 0, deltaSum: 0, deltaN: 0 };
            }
            const a = scaleAgg[key];
            a.inSum += sc.inVal;
            a.n += 1;
            if (typeof sc.delta === 'number') {
                a.deltaSum += sc.delta;
                a.deltaN += 1;
            }
        });
    });

    const entries = Object.values(scaleAgg).sort((a, b) => {
        if (a.label.toLowerCase() === 'awrs') return -1;
        if (b.label.toLowerCase() === 'awrs') return 1;
        return b.n - a.n;
    });
    if (entries.length === 0) return '';

    const chips = entries.map(a => {
        const avgIn = a.inSum / a.n;
        const inSign = avgIn > 0 ? '+' : '';
        let deltaPart = '';
        let tone = getInsightsValueTone(a.label, avgIn);
        if (a.deltaN > 0) {
            const avgD = a.deltaSum / a.deltaN;
            const dSign = avgD > 0 ? '+' : '';
            tone = getInsightsDeltaTone(avgD, a.label);
            deltaPart = ` <span class="ins-scale-delta ins-tone tone-${tone}">Δ${dSign}${avgD.toFixed(1)}</span>`;
        }
        return `<span class="ins-chip ins-scale-chip ins-tone tone-${tone}" title="Замірів: ${a.n}">${escapeInsightsHtml(a.label)} <b>${inSign}${avgIn.toFixed(1)}</b>${deltaPart}</span>`;
     }).join('');

    return `
        <div class="ins-chip-group">
            <div class="ins-cat-head"><span class="ins-chip-label">Scales · середнє</span></div>
            <div class="ins-chips-row">${chips}</div>
        </div>`;
}

function buildDayTimelineHtml(sessions) {
    if (!sessions || sessions.length === 0) return '';
    const ordered = [...sessions].sort((a, b) => (a.ts || 0) - (b.ts || 0));
    const canEdit = typeof openHistorySessionForEdit === 'function';

    const rows = ordered.map(s => {
        const scaleBadges = [];
        const scOrder = ['awrs', ...Object.keys(s.scales || {}).filter(k => k !== 'awrs')];
        scOrder.forEach(k => {
            const sc = s.scales && s.scales[k];
            if (!sc) return;
            const inTxt = sc.inVal > 0 ? `+${sc.inVal}` : `${sc.inVal}`;
            const valTxt = sc.outVal !== null
                ? `${inTxt}→${sc.outVal > 0 ? `+${sc.outVal}` : sc.outVal}`
                : inTxt;
            const tone = sc.delta !== null
                ? getInsightsDeltaTone(sc.delta, k)
                : getInsightsValueTone(k, sc.inVal);
            const cls = `ins-tone tone-${tone}`;
            scaleBadges.push(`<span class="ins-tl-scale ${cls}">${escapeInsightsHtml(sc.rawCat || k.toUpperCase())} ${valTxt}</span>`);
        });

        const wordItems = [];
        const seen = new Set();
        (s.trackedLog || []).forEach(it => {
            if (it.isQuick || it.cat === 'Scales') return;
            if (!seen.has(it.label)) {
                seen.add(it.label);
                wordItems.push(it.label);
            }
        });

        const sessChordMap = {};
        Object.entries(s.catChords || {}).forEach(([cKey, arr]) => {
            (arr || []).forEach(c => {
                const mapKey = `${cKey}:${c.key}`;
                if (!sessChordMap[mapKey]) sessChordMap[mapKey] = { cat: cKey, syms: c.syms, count: 0 };
                sessChordMap[mapKey].count += 1;
            });
        });
        const sessChordsHtml = Object.values(sessChordMap).map(c => {
            const cls = c.cat === 'now' ? 'ins-tl-chord' : 'ins-tl-link';
            return `<span class="${cls}">(${renderInsightsChordHtml(c.syms, c.cat)})${c.count > 1 ? `×${c.count}` : ''}</span>`;
        }).join(' ');



        const sessLinkMap = {};
        (s.quickLinks || []).forEach(l => {
            if (!sessLinkMap[l.key]) sessLinkMap[l.key] = { steps: l.steps, count: 0 };
            sessLinkMap[l.key].count += 1;
        });
        const sessLinksHtml = Object.values(sessLinkMap).map(l =>
            `<span class="ins-tl-link">(${renderInsightsLinkHtml(l.steps)})${l.count > 1 ? `×${l.count}` : ''}</span>`
        ).join(' ');

        const sessCombosHtml = [sessChordsHtml, sessLinksHtml].filter(Boolean).join(' ');

        let previewHtml = '';
        if (wordItems.length > 0) {
            const shown = wordItems.slice(0, 4).map(escapeInsightsHtml).join(', ');
            const more = wordItems.length > 4 ? ` <span class="ins-tl-more">+${wordItems.length - 4}</span>` : '';
            previewHtml = sessCombosHtml ? `${sessCombosHtml} · ${shown}${more}` : `${shown}${more}`;
        } else if (sessCombosHtml) {
            previewHtml = sessCombosHtml;
        } else {


            const quickOnly = (s.trackedLog || []).filter(it => it.isQuick).slice(0, 5);
            if (quickOnly.length > 0) {
                previewHtml = quickOnly.map(it => {
                    const sym = typeof renderQuickSymbol === 'function'
                        ? `<span class="ins-q-svg">${renderQuickSymbol(it.label)}</span>`
                        : escapeInsightsHtml(it.label);
                    return `${sym}${it.count > 1 ? `×${it.count}` : ''}`;
                }).join(' ');
            } else {
                previewHtml = `<span class="ins-tl-more">шкали / тіло</span>`;
            }
        }

        const editBtn = (canEdit && s.sessionId)
            ? `<button type="button" class="ins-tl-edit" onclick="openSessionFromInsights('${escapeInsightsHtml(s.sessionId)}', event)" title="Редагувати сесію">✎</button>`
            : '';

        return `
            <div class="ins-tl-row">
                <span class="ins-tl-time">${s.hhmm || '--:--'}</span>
                <div class="ins-tl-body">
                    ${scaleBadges.length ? `<div class="ins-tl-scales">${scaleBadges.join('')}</div>` : ''}
                    <div class="ins-tl-tags">${previewHtml}</div>
                </div>
                ${editBtn}
            </div>`;
    }).join('');

    return `
        <div class="ins-timeline">
            <div class="ins-subhead" style="margin-top:0; margin-bottom:4px;">Хронологія дня</div>
            ${rows}
        </div>`;
}

function renderInsightsPanel() {
    const body = document.getElementById('insights-body');
    const metaEl = document.getElementById('insights-meta');
    const rangeBtn = document.getElementById('insights-range-btn');
    if (!body) return;

    const history = getInsightsHistory();
    const allSessions = history.map(extractSessionData);
    const datedTs = allSessions.map(s => s.ts).filter(t => t !== null);
    const earliestTs = datedTs.length > 0 ? Math.min(...datedTs) : null;

    const win = getInsightsWindow();
    updateInsightsNavBar(win, earliestTs);

    const sessions = insightsRange === 'all'
        ? allSessions
        : allSessions.filter(s => s.ts !== null && s.ts >= win.winStart && s.ts < win.winEnd);

    const totalStatKeys = Object.keys(trackerStats || {}).length;
    const useServerStatsForAll = (insightsRange === 'all' && totalStatKeys > 0);

    const rangeLabels = { today: '1D', week: '7D', month: '30D', all: 'ALL' };
    if (rangeBtn) rangeBtn.textContent = rangeLabels[insightsRange] || '30D';
    if (metaEl) metaEl.textContent = `${sessions.length} сесій · ${win.metaLabel}`;

        const nowChordsAgg = {};
    let totalChords = 0;
    let chords2 = 0;
    let chords3Plus = 0;
    sessions.forEach(s => {
        (s.nowChords || []).forEach(c => {
            totalChords += 1;
            if (c.width >= 3) chords3Plus += 1;
            else chords2 += 1;
            if (!nowChordsAgg[c.key]) nowChordsAgg[c.key] = { syms: c.syms, count: 0, width: c.width };
            nowChordsAgg[c.key].count += 1;
        });
    });
    const sortedNowChords = Object.values(nowChordsAgg).sort((a, b) => (b.count - a.count) || (b.width - a.width));

    const chordsByCatAgg = {};
    const quickLinksAgg = {};
    sessions.forEach(s => {
        Object.entries(s.catChords || {}).forEach(([cKey, arr]) => {
            if (!chordsByCatAgg[cKey]) chordsByCatAgg[cKey] = {};
            arr.forEach(c => {
                if (!chordsByCatAgg[cKey][c.key]) chordsByCatAgg[cKey][c.key] = { syms: c.syms, count: 0, width: c.width };
                chordsByCatAgg[cKey][c.key].count += 1;
            });
        });
        (s.quickLinks || []).forEach(l => {
            if (!quickLinksAgg[l.key]) quickLinksAgg[l.key] = { steps: l.steps, count: 0 };
            quickLinksAgg[l.key].count += 1;
        });
    });
    const sortedQuickLinks = Object.values(quickLinksAgg).sort((a, b) => b.count - a.count);


    // ---------------------------------------------------------
    // МОДУЛЬ 0: ЗРІЗ «ЩО ТРЕКНУТО» (для 1D та 7D)
    // ---------------------------------------------------------
    let digestSectionHtml = '';
    if (insightsRange === 'today' || insightsRange === 'week') {
        const isWeek = insightsRange === 'week';
        const byCat = {};
        let totalMarks = 0;
        let energyMarks = 0;
        const activeChannelsSet = new Set();

        sessions.forEach(s => {
            (s.trackedLog || []).forEach(entry => {
                totalMarks += entry.count;
                activeChannelsSet.add(entry.cat.toLowerCase());
                if (entry.cat === 'Scales') return; // Шкали виводимо окремо (хронологія в 1D, середні в 7D)
                if (!byCat[entry.cat]) byCat[entry.cat] = {};
                const lbl = entry.label;
                if (!byCat[entry.cat][lbl]) {
                    byCat[entry.cat][lbl] = { count: 0, isQuick: !!entry.isQuick };
                }
                byCat[entry.cat][lbl].count += entry.count;
            });
            if (s.energyZones) {
                const hasE = ENERGY_ZONES.some(z => {
                    const st = s.energyZones[z];
                    return st && (st.glyphs || st.focus || (st.note && st.note.trim()));
                });
                if (hasE) {
                    energyMarks++;
                    totalMarks++;
                    activeChannelsSet.add('energy_pad');
                }
            }
        });

        const catOrder = ['now', 'body', 'emotions', 'thoughts', 'doing', 'factors', 'practices', 'parts', 'needs', 'boundaries', 'inbox'];
        const sortedCats = Object.keys(byCat).sort((a, b) => {
            const ia = catOrder.indexOf(a.toLowerCase());
            const ib = catOrder.indexOf(b.toLowerCase());
            return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
        });

        let digestInner = '';
        if (sessions.length === 0) {
            digestInner = `<div class="ins-muted">За вибраний період (${escapeInsightsHtml(win.navLabel)}) збережених записів немає.</div>`;
        } else {
            const groupsHtml = sortedCats.map(cat => {
                const entries = Object.entries(byCat[cat]).sort((a, b) => b[1].count - a[1].count);
                const quickEntries = entries.filter(([, info]) => info.isQuick);
                const cardEntries = entries.filter(([, info]) => !info.isQuick);

                const quickInlineHtml = quickEntries.length > 0
                    ? `<div class="ins-quick-inline">${quickEntries.map(([lbl, info]) => {
                        const sym = typeof renderQuickSymbol === 'function'
                            ? `<span class="ins-q-svg">${renderQuickSymbol(lbl)}</span>`
                            : escapeInsightsHtml(lbl);
                        return `<span class="ins-qi-item">${sym}${info.count > 1 ? `<b>×${info.count}</b>` : ''}</span>`;
                    }).join('')}</div>`
                    : '';

                const catKeyLow = cat.toLowerCase();
                const catChordList = chordsByCatAgg[catKeyLow]
                    ? Object.values(chordsByCatAgg[catKeyLow]).sort((a, b) => (b.count - a.count) || (b.width - a.width))
                    : [];
                const chordChipsHtml = catChordList.length > 0
                    ? catChordList.map(c =>
                        `<span class="ins-chip ${catKeyLow === 'now' ? 'is-chord' : 'is-emo-chord'}">(${renderInsightsChordHtml(c.syms, catKeyLow)})${c.count > 1 ? ` <b>×${c.count}</b>` : ''}</span>`
                    ).join('')
                    : '';



                let cardsRowHtml = '';
                if (cardEntries.length > 0 || chordChipsHtml) {
                    if (isWeek) {
                        const mainCards = cardEntries.filter(([, info]) => info.count >= 2);
                        const tailCards = cardEntries.filter(([, info]) => info.count < 2);

                        const mainHtml = mainCards.map(([lbl, info]) =>
                            `<span class="ins-chip">${escapeInsightsHtml(lbl)} <b>×${info.count}</b></span>`
                        ).join('');

                        const tailHtml = tailCards.map(([lbl]) =>
                            `<span class="ins-chip is-tail">${escapeInsightsHtml(lbl)}</span>`
                        ).join('');

                        const btnLbl = mainCards.length > 0
                            ? `+ ще ${tailCards.length}`
                            : `+ ${tailCards.length} од.`;
                        const tailBtn = tailCards.length > 0
                            ? `<button type="button" class="ins-chip ins-tail-btn" data-more="${btnLbl}" data-less="згорнути" onclick="toggleInsTail(this, event)">${btnLbl}</button>`
                            : '';

                        cardsRowHtml = `<div class="ins-chips-row">${chordChipsHtml}${mainHtml}${tailHtml}${tailBtn}</div>`;
                    } else {
                        const allCardsHtml = cardEntries.map(([lbl, info]) =>
                            `<span class="ins-chip">${escapeInsightsHtml(lbl)}${info.count > 1 ? ` <b>×${info.count}</b>` : ''}</span>`
                        ).join('');
                        cardsRowHtml = `<div class="ins-chips-row">${chordChipsHtml}${allCardsHtml}</div>`;
                    }
                }


                return `
                    <div class="ins-chip-group">
                        <div class="ins-cat-head">
                            <span class="ins-chip-label">${escapeInsightsHtml(cat)}</span>
                            ${quickInlineHtml}
                        </div>
                        ${cardsRowHtml}
                    </div>`;
            }).join('');

            const weeklyScalesHtml = isWeek ? buildWeeklyScalesSummaryHtml(sessions) : '';
            const dayTimelineHtml = !isWeek ? buildDayTimelineHtml(sessions) : '';

            const energyChip = energyMarks > 0
                ? `<div class="ins-chip-group"><div class="ins-cat-head"><span class="ins-chip-label">Energy Pad</span><div class="ins-quick-inline"><span class="ins-qi-item">⌖ зріз тіла <b>×${energyMarks}</b></span></div></div></div>`
                : '';

            const quickLinksChip = sortedQuickLinks.length > 0
                ? `<div class="ins-chip-group"><div class="ins-cat-head"><span class="ins-chip-label">Links</span></div><div class="ins-chips-row">${sortedQuickLinks.map(l =>
                    `<span class="ins-chip is-qlink">${renderInsightsLinkHtml(l.steps)}${l.count > 1 ? ` <b>×${l.count}</b>` : ''}</span>`
                ).join('')}</div></div>`
                : '';

            digestInner = `
                <div class="ins-kpi-row" style="margin-bottom:8px;">
                    <div class="ins-kpi"><span class="ins-kpi-num">${sessions.length}</span><span class="ins-kpi-lbl">сесій</span></div>
                    <div class="ins-kpi"><span class="ins-kpi-num">${totalMarks}</span><span class="ins-kpi-lbl">позначок усього</span></div>
                    <div class="ins-kpi"><span class="ins-kpi-num">${activeChannelsSet.size}</span><span class="ins-kpi-lbl">активних каналів</span></div>
                </div>
                ${dayTimelineHtml}
                ${dayTimelineHtml ? '<div class="ins-divider"></div>' : ''}
                <div class="ins-chips-wrap" style="margin-top:0; padding-top:0; border-top:none;">${groupsHtml}${quickLinksChip}${weeklyScalesHtml}${energyChip}</div>`;

        }

        digestSectionHtml = `
            <section class="ins-card">
                <div class="ins-card-title">${escapeInsightsHtml(win.digestTitle)}${isWeek && sessions.length > 0 ? ' <span class="ins-title-hint">· повтори ≥ 2×</span>' : ''}</div>
                ${digestInner}
            </section>`;
    }

    // ---------------------------------------------------------
    // МОДУЛЬ 1: БАЛАНС 5 КАНАЛІВ, «М'ЯЗ ПАУЗИ» ТА РИТМ AWRS (IN → OUT)
    // ---------------------------------------------------------
    const coreChannels = ['now', 'body', 'emotions', 'thoughts', 'doing'];
    const chCounts = { now: 0, body: 0, emotions: 0, thoughts: 0, doing: 0 };

    if (useServerStatsForAll) {
        parsedBlocks.forEach(b => {
            if (b.type !== 'category') return;
            const cKey = String(b.title || '').toLowerCase();
            if (!(cKey in chCounts)) return;
            b.items.forEach(it => {
                if (it.type === 'item' && it.name) chCounts[cKey] += getStatCount(it.name, 'all');
            });
            if (Array.isArray(b.quick)) {
                b.quick.forEach(sym => {
                    chCounts[cKey] += getStatCount(`${b.title}:${sym}`, 'all');
                });
            }
        });
    } else {
        sessions.forEach(s => {
            coreChannels.forEach(ch => { chCounts[ch] += (s.channelCounts[ch] || 0); });
        });
    }

    const totalCoreClicks = Object.values(chCounts).reduce((a, b) => a + b, 0);

    let histContain = 0, histAuto = 0, histImpulse = 0;
    sessions.forEach(s => {
        histContain += s.doingQuick.contain;
        histAuto += s.doingQuick.auto;
        histImpulse += s.doingQuick.impulse;
    });

    let totalContain = histContain;
    let totalAuto = histAuto;
    let totalImpulse = histImpulse;

    if (useServerStatsForAll) {
        const doingBlock = parsedBlocks.find(b => b.type === 'category' && String(b.title).toLowerCase() === 'doing');
        const doingTitle = doingBlock ? doingBlock.title : 'doing';
        const statContain = getStatCount(`${doingTitle}:⊡`, 'all');
        const statAuto = getStatCount(`${doingTitle}:↻`, 'all') + getStatCount(`${doingTitle}:✘`, 'all');
        const statImpulse = ['+', '–', '→', '←', '~'].reduce((s, sym) => s + getStatCount(`${doingTitle}:${sym}`, 'all'), 0);
        totalContain = Math.max(statContain, histContain);
        totalAuto = Math.max(statAuto, histAuto);
        totalImpulse = Math.max(statImpulse, histImpulse);
    }

    const pauseDenom = totalContain + totalAuto;
    const pauseRatio = pauseDenom > 0 ? Math.round((totalContain / pauseDenom) * 100) : null;

    const timeBuckets = [
        { label: 'Ранок', inSum: 0, finalSum: 0, n: 0, outN: 0 },
        { label: 'День', inSum: 0, finalSum: 0, n: 0, outN: 0 },
        { label: 'Вечір', inSum: 0, finalSum: 0, n: 0, outN: 0 },
        { label: 'Ніч', inSum: 0, finalSum: 0, n: 0, outN: 0 }
    ];
    sessions.forEach(s => {
        if (s.hour === null || !s.scales.awrs) return;
        const h = s.hour;
        const idx = (h >= 6 && h <= 11) ? 0 : (h >= 12 && h <= 17) ? 1 : (h >= 18 && h <= 22) ? 2 : 3;
        const sc = s.scales.awrs;
        timeBuckets[idx].inSum += sc.inVal;
        timeBuckets[idx].finalSum += (sc.outVal !== null ? sc.outVal : sc.inVal);
        timeBuckets[idx].n += 1;
        if (sc.outVal !== null) timeBuckets[idx].outN += 1;
    });
    const hasAwrsRhythm = timeBuckets.some(b => b.n > 0);

    const channelsHtml = totalCoreClicks > 0
        ? coreChannels.map(ch => {
            const pct = Math.round((chCounts[ch] / totalCoreClicks) * 100);
            return `
                <div class="ins-bar-row">
                    <span class="ins-bar-lbl">${ch}</span>
                    <div class="ins-bar-track"><div class="ins-bar-fill" style="width:${pct}%"></div></div>
                    <span class="ins-bar-val">${pct}%</span>
                </div>`;
        }).join('')
        : `<div class="ins-muted">Ще замало кліків у 5 каналах за вибраний період.</div>`;

    const pauseHtml = pauseDenom > 0
        ? `
            <div class="ins-kpi-row">
                <div class="ins-kpi">
                    <span class="ins-kpi-num">${pauseRatio}%</span>
                    <span class="ins-kpi-lbl">контейнер ⊡ (${totalContain} / ${pauseDenom})</span>
                </div>
                <div class="ins-kpi">
                    <span class="ins-kpi-num">${totalAuto}</span>
                    <span class="ins-kpi-lbl">автопілот ↻</span>
                </div>
                <div class="ins-kpi">
                    <span class="ins-kpi-num">${totalImpulse}</span>
                    <span class="ins-kpi-lbl">помічено імпульсів</span>
                </div>
            </div>`
        : `<div class="ins-muted">Починай позначати <b>⊡</b> та <b>↻</b> у Doing – тут з’явиться індекс утримання паузи.</div>`;

    const rhythmHtml = hasAwrsRhythm
        ? `<div class="ins-rhythm-grid">${timeBuckets.map(b => {
            if (b.n === 0) {
                return `<div class="ins-rhythm-row is-empty"><span class="ins-r-lbl">${b.label}</span><div class="ins-r-track"><span class="ins-r-zero"></span></div><span class="ins-r-val">·</span></div>`;
            }
            const avgIn = b.inSum / b.n;
            const avgOut = b.finalSum / b.n;
            const inPos = Math.max(2, Math.min(98, 50 + (avgIn / 5) * 50));
            const outPos = Math.max(2, Math.min(98, 50 + (avgOut / 5) * 50));
            const pct = Math.min(50, Math.abs(avgIn) / 5 * 50);
            const left = avgIn >= 0 ? 50 : (50 - pct);
            const signIn = avgIn > 0 ? '+' : '';
            const signOut = avgOut > 0 ? '+' : '';

            let shiftVisual = '';
            let valText = `${signIn}${avgIn.toFixed(1)}`;
            if (b.outN > 0) {
                valText = `${signIn}${avgIn.toFixed(1)}<span class="ins-r-arr">→</span><span class="${avgOut > avgIn ? 'is-pos' : avgOut < avgIn ? 'is-neg' : ''}">${signOut}${avgOut.toFixed(1)}</span>`;
                if (Math.abs(avgOut - avgIn) >= 0.05) {
                    const vLeft = Math.min(inPos, outPos);
                    const vWidth = Math.max(2, Math.abs(outPos - inPos));
                    const vCls = avgOut >= avgIn ? 'is-pos' : 'is-neg';
                    shiftVisual = `<div class="ins-r-vector ${vCls}" style="left:${vLeft}%;width:${vWidth}%"></div><span class="ins-r-dot ${vCls}" style="left:${outPos}%"></span>`;
                }
            }

            return `
                <div class="ins-rhythm-row">
                    <span class="ins-r-lbl">${b.label} <small>(${b.n})</small></span>
                    <div class="ins-r-track">
                        <span class="ins-r-zero"></span>
                        <div class="ins-r-fill ${avgIn < 0 ? 'is-neg' : ''} ${b.outN > 0 ? 'has-shift' : ''}" style="left:${left}%;width:${Math.max(4, pct)}%"></div>
                        ${shiftVisual}
                    </div>
                    <span class="ins-r-val">${valText}</span>
                </div>`;
        }).join('')}</div>`
        : `<div class="ins-muted">Фіксуй шкалу <b>AWRS</b> у різний час доби, щоб побачити карту ясності та спадів.</div>`;

    // ---------------------------------------------------------
    // ПОПЕРЕДНІЙ ПІДРАХУНОК 11 ЗОН ТІЛА (ДЛЯ БЛОКУ 2 І БЛОКУ 5)
    // ---------------------------------------------------------
    const zoneAgg = {};
    ENERGY_ZONES.forEach(z => { zoneAgg[z] = { count: 0, focus: 0, glyphs: {}, lastNote: '' }; });
    let energySessionsCount = 0;

    sessions.forEach(s => {
        if (!s.energyZones) return;
        let hasAnyInSession = false;
        ENERGY_ZONES.forEach(z => {
            const st = s.energyZones[z];
            if (!st) return;
            const g = (st.glyphs || '').replace(/[\uFE0E\uFE0F]/g, '').trim();
            const n = (st.note || '').trim();
            if (g || st.focus || n) {
                hasAnyInSession = true;
                zoneAgg[z].count += 1;
                if (st.focus) zoneAgg[z].focus += 1;
                if (n) zoneAgg[z].lastNote = n;
                Array.from(g).forEach(ch => {
                    zoneAgg[z].glyphs[ch] = (zoneAgg[z].glyphs[ch] || 0) + 1;
                });
            }
        });
        if (hasAnyInSession) energySessionsCount++;
    });

    // ---------------------------------------------------------
    // МОДУЛЬ 2: ДЕТЕКТОР СЛІПИХ ЗОН
    // ---------------------------------------------------------
    const blindSpots = [];

    if (totalCoreClicks >= 10) {
        const fourCenters = ['body', 'emotions', 'thoughts', 'doing'];
        const quietCenter = fourCenters
            .map(c => ({ c, pct: Math.round((chCounts[c] / totalCoreClicks) * 100) }))
            .sort((a, b) => a.pct - b.pct)[0];
        const loudCenter = fourCenters
            .map(c => ({ c, pct: Math.round((chCounts[c] / totalCoreClicks) * 100) }))
            .sort((a, b) => b.pct - a.pct)[0];

        if (quietCenter && quietCenter.pct <= 10 && loudCenter.pct >= 30) {
            blindSpots.push({
                tag: 'Перекіс центрів',
                text: `Канал <b>${quietCenter.c}</b> отримує лише ${quietCenter.pct}% уваги, тоді як <b>${loudCenter.c}</b> забирає ${loudCenter.pct}%. Спробуй 2 дні починати чек-ін саме з <b>${quietCenter.c} •</b>.`
            });
        }
    }

    const stressSessions = sessions.filter(s => s.isStress);
    if (stressSessions.length >= 3) {
        const noEmoInStress = stressSessions.filter(s => !s.channels.has('emotions') && (s.channels.has('thoughts') || s.channels.has('doing'))).length;
        const noBodyInStress = stressSessions.filter(s => !s.channels.has('body') && (s.channels.has('thoughts') || s.channels.has('doing'))).length;
        if (noEmoInStress / stressSessions.length >= 0.6) {
            blindSpots.push({
                tag: 'Витіснення в напрузі',
                text: `У ${noEmoInStress} із ${stressSessions.length} напружених сесій є думки чи дії, але <b>emotions</b> не зафіксовані – можливий відкладений емоційний відгук (emotional-lag).`
            });
        } else if (noBodyInStress / stressSessions.length >= 0.6) {
            blindSpots.push({
                tag: 'Виліт із тіла',
                text: `У ${noBodyInStress} із ${stressSessions.length} напружених сесій канал <b>body</b> лишається порожнім – увага йде в голову.`
            });
        }
    }

    if (totalAuto >= 3 && totalImpulse < Math.ceil(totalAuto * 0.5)) {
        blindSpots.push({
            tag: 'Запізнілий спостерігач',
            text: `Автопілот (<b>↻</b>: ${totalAuto}) фіксується значно частіше, ніж ранні потяги (<b>→ / ←</b>: ${totalImpulse}). Свідомість вмикається вже після дії – лови сам момент імпульсу.`
        });
    }

    if (energySessionsCount >= 5) {
        const silentZones = ENERGY_ZONES.filter(z => zoneAgg[z].count === 0);
        const loudZones = ENERGY_ZONES.filter(z => zoneAgg[z].count >= Math.ceil(energySessionsCount * 0.5));
        if (silentZones.length > 0 && silentZones.length <= 4 && loudZones.length >= 2) {
            blindSpots.push({
                tag: 'Німі зони тіла',
                text: `У ${energySessionsCount} тілесних зрізах зони <b>${silentZones.join(', ')}</b> жодного разу не потрапили у фокус – перевір їх м’якою увагою під час наступного скану.`
            });
        }
    }

    const practicesBlock = parsedBlocks.find(b => b.type === 'category' && String(b.title).toLowerCase() === 'practices');
    if (practicesBlock) {
        const excludeNames = new Set(['awrs', 'routine', 'mibo', 'arsl', 'flow', 'valn', 'ctrl', 'intn', 'suds', 'vitl']);
        const practiceSet = new Set(practicesBlock.items.filter(i => i.type === 'item').map(i => i.name.toLowerCase()));
        const usedPracticesEver = new Set();
        allSessions.forEach(s => s.practices.forEach(p => usedPracticesEver.add(cleanInsightsName(p.name).toLowerCase())));

        let topTriggers = [];
        if (useServerStatsForAll) {
            topTriggers = Object.keys(trackerStats)
                .filter(k => !k.includes(':') && !excludeNames.has(k.toLowerCase()) && !practiceSet.has(k.toLowerCase()))
                .map(k => ({ name: k, clean: k.toLowerCase().replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\s]+/u, '').trim(), count: getStatCount(k, 'all') }))
                .filter(x => x.count >= 2 && x.clean.length > 2)
                .sort((a, b) => b.count - a.count)
                .slice(0, 10);
        } else {
            const trigFreq = {};
            sessions.forEach(s => {
                s.itemNames.forEach(it => {
                    const clean = cleanInsightsName(it.name).toLowerCase().replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\s]+/u, '').trim();
                    if (!clean || clean.length <= 2 || excludeNames.has(clean) || practiceSet.has(clean)) return;
                    trigFreq[clean] = (trigFreq[clean] || 0) + 1;
                });
            });
            topTriggers = Object.entries(trigFreq)
                .filter(([, c]) => c >= 2)
                .map(([clean, count]) => ({ name: clean, clean, count }))
                .sort((a, b) => b.count - a.count)
                .slice(0, 10);
        }

        const unusedGolden = [];
        practicesBlock.items.forEach(p => {
            if (p.type !== 'item' || !p.name) return;
            const stars = (p.name.match(/[⭑★]/g) || []).length;
            if (stars < 2) return;
            const cleanP = cleanInsightsName(p.name);
            const used = getStatCount(p.name, 'all') + getStatCount(cleanP, 'all') + (usedPracticesEver.has(cleanP.toLowerCase()) ? 1 : 0);
            if (used > 0) return;

            const pTrigs = (p.triggers || []).map(t => t.toLowerCase().replace(/\*+$/, '').trim());
            const hits = topTriggers.filter(tt => pTrigs.includes(tt.clean));
            if (hits.length > 0) {
                unusedGolden.push({ name: cleanP, hits: hits.map(h => h.clean), score: hits.length * 10 + stars });
            }
        });
        unusedGolden.sort((a, b) => b.score - a.score);
        if (unusedGolden.length > 0) {
            const topU = unusedGolden.slice(0, 2);
            blindSpots.push({
                tag: 'Забутий арсенал',
                text: `Під твої часті тригери (${escapeInsightsHtml(topU[0].hits.slice(0, 2).join(', '))}) ще жодного разу не запускалися сильні практики: <b>${topU.map(u => escapeInsightsHtml(u.name)).join('</b>, <b>')}</b>.`
            });
        }
    }

    const fauxMap = new Map();
    const fauxAgg = {};
    const fauxLensAgg = {};
    let fauxSessionsTotal = 0;
    let fauxTranslatedSessions = 0;

    const thoughtsBlock = parsedBlocks.find(b => b.type === 'category' && String(b.title).toLowerCase() === 'thoughts');
    if (thoughtsBlock) {
        let inBuffers = false;
        let inFaux = false;
        let currentFauxLens = 'Інтерпретації';
        const bufferNames = new Set();
        thoughtsBlock.items.forEach(it => {
            if (it.type === 'subheader') {
                const tLow = String(it.title || '').toLowerCase();
                inBuffers = tLow.includes('buffer');
                inFaux = tLow.includes('faux');
                currentFauxLens = 'Інтерпретації';
            } else if (inFaux && it.type === 'mini-header' && it.title) {
                currentFauxLens = String(it.title).replace(/\*/g, '').replace(/[«»]/g, '').trim() || 'Інтерпретації';
            } else if (it.type === 'item' && it.name) {
                if (inBuffers) bufferNames.add(it.name.toLowerCase());
                if (inFaux) fauxMap.set(it.name.toLowerCase(), { name: cleanInsightsName(it.name), lens: currentFauxLens });
            }
        });

        const hitBuffers = {};
        sessions.forEach(s => {
            s.itemNames.forEach(it => {
                if (bufferNames.has(it.name.toLowerCase())) {
                    hitBuffers[it.name] = (hitBuffers[it.name] || 0) + 1;
                }
            });

            let hasFauxInSession = false;
            (s.thoughts || []).forEach(th => {
                const fInfo = fauxMap.get(th.toLowerCase());
                if (fInfo) {
                    hasFauxInSession = true;
                    fauxAgg[fInfo.name] = (fauxAgg[fInfo.name] || 0) + 1;
                    fauxLensAgg[fInfo.lens] = (fauxLensAgg[fInfo.lens] || 0) + 1;
                }
            });
            if (hasFauxInSession) {
                fauxSessionsTotal += 1;
                if ((s.emotions && s.emotions.length > 0) || (s.needs && s.needs.length > 0)) {
                    fauxTranslatedSessions += 1;
                }
            }
        });

        const topBuf = Object.entries(hitBuffers).sort((a, b) => b[1] - a[1])[0];
        if (topBuf) {
            blindSpots.push({
                tag: 'Фраза сну (Buffer)',
                text: `Найчастіше свідомість заколисує буфер <b>${escapeInsightsHtml(topBuf[0])}</b> (${topBuf[1]}× в історії).`
            });
        }

        const untranslatedFaux = fauxSessionsTotal - fauxTranslatedSessions;
        if (fauxSessionsTotal >= 3 && untranslatedFaux / fauxSessionsTotal >= 0.6) {
            const topLens = Object.entries(fauxLensAgg).sort((a, b) => b[1] - a[1])[0];
            const lensHint = topLens ? ` (найчастіше – «${escapeInsightsHtml(topLens[0])}»)` : '';
            blindSpots.push({
                tag: 'Застрягання в інтерпретації',
                text: `У ${untranslatedFaux} із ${fauxSessionsTotal} сесій із псевдопочуттями${lensHint} не зафіксовано реальних емоцій чи потреб – перевіряй підсвічені картки в <b>emotions</b> та <b>needs</b>.`
            });
        }
    }

    const blindSpotsHtml = blindSpots.length > 0
        ? blindSpots.map(bs => `
            <div class="ins-spot-item">
                <span class="ins-spot-tag">${bs.tag}</span>
                <div class="ins-spot-text">${bs.text}</div>
            </div>`).join('')
        : `<div class="ins-muted">Поки явних сліпих зон не виявлено (потрібно ~10–15 різноманітних сесій для глибшого сканування).</div>`;

    // ---------------------------------------------------------
    // МОДУЛЬ 3: ФАКТОРИ → СТАН, МІЖКАНАЛЬНІ ЗВ'ЯЗКИ (БЕЗ ДУБЛІВ) & ПЕРЕДВІСНИКИ
    // ---------------------------------------------------------

    // 3A. Фактори (тригери контексту) -> середній AWRS + найчастіший супутник
    const factorNamesSet = new Set();
    const factorsBlock = parsedBlocks.find(b => b.type === 'category' && String(b.title || '').toLowerCase().includes('factor'));
    if (factorsBlock) {
        factorsBlock.items.forEach(it => {
            if (it.type === 'item' && it.name) factorNamesSet.add(cleanInsightsName(it.name).toLowerCase());
        });
    }

    const factorAgg = {};
    sessions.forEach(s => {
        const uniqFactors = [...new Set(s.factors.map(cleanInsightsName))];
        if (uniqFactors.length === 0) return;

        const companions = [...new Set(
            s.itemNames
                .filter(it => ['emotions', 'doing', 'body', 'thoughts'].includes(it.cat))
                .map(it => cleanInsightsName(it.name))
                .filter(n => n.toLowerCase() !== 'routine')
        )];

        uniqFactors.forEach(f => {
            if (!f || f.toLowerCase() === 'routine') return;
            factorNamesSet.add(f.toLowerCase());
            if (!factorAgg[f]) {
                factorAgg[f] = { name: f, count: 0, stress: 0, awrsSum: 0, awrsN: 0, comp: {} };
            }
            const fa = factorAgg[f];
            fa.count += 1;
            if (s.isStress) fa.stress += 1;
            if (s.awrsIn !== null) { fa.awrsSum += s.awrsIn; fa.awrsN += 1; }
            companions.forEach(c => { fa.comp[c] = (fa.comp[c] || 0) + 1; });
        });
    });

    const topFactors = Object.values(factorAgg)
        .filter(f => f.count >= 2)
        .sort((a, b) => {
            const aRate = a.stress / a.count;
            const bRate = b.stress / b.count;
            if (bRate !== aRate) return bRate - aRate;
            const aAwrs = a.awrsN ? a.awrsSum / a.awrsN : 0;
            const bAwrs = b.awrsN ? b.awrsSum / b.awrsN : 0;
            if (aAwrs !== bAwrs) return aAwrs - bAwrs;
            return b.count - a.count;
        })
        .slice(0, 4);

    const factorsHtml = topFactors.length > 0
        ? `<div class="ins-subhead" style="margin-top:0">Фактори → Стан</div>` +
          topFactors.map(f => {
            const topComp = Object.entries(f.comp).sort((a, b) => b[1] - a[1])[0];
            const compStr = (topComp && topComp[1] >= 2) ? ` <span class="ins-factor-sub">· ${escapeInsightsHtml(topComp[0])}</span>` : '';
            const stressPct = Math.round((f.stress / f.count) * 100);
            let badgeHtml = '';
            if (f.awrsN > 0) {
                const avg = f.awrsSum / f.awrsN;
                const tone = getInsightsValueTone('AWRS', avg);
                badgeHtml = `<span class="ins-delta-pill ins-tone tone-${tone}">${avg > 0 ? '+' : ''}${avg.toFixed(1)} AWRS</span>`;
            } else {
                badgeHtml = `<span class="ins-delta-pill ${stressPct >= 60 ? 'is-neg' : ''}">${stressPct}% спад</span>`;
            }
            return `
                <div class="ins-pair-row">
                    <span class="ins-pair-names">${escapeInsightsHtml(f.name)} <small class="ins-count-muted">×${f.count}</small>${compStr}</span>
                    <span class="ins-prac-badges">${badgeHtml}</span>
                </div>`;
        }).join('')
        : '';

    // 3B. Внутрішні міжканальні зв'язки (Lift; factors виключено, щоб не дублювати 3A)
    const linkChannels = new Set(['body', 'emotions', 'thoughts', 'doing']);
    const itemFreq = {};
    const itemCatMap = {};
    const pairFreq = {};
    const validSessCount = sessions.length;

    sessions.forEach(s => {
        const uniqMap = new Map();
        s.itemNames.forEach(it => {
            if (!linkChannels.has(it.cat)) return;
            const clean = cleanInsightsName(it.name);
            const key = clean.toLowerCase();
            if (!clean || key === 'routine' || key === 'awrs') return;
            if (!uniqMap.has(key)) uniqMap.set(key, { key, label: clean, cat: it.cat });
        });

        const arr = Array.from(uniqMap.values());
        arr.forEach(x => {
            itemFreq[x.key] = (itemFreq[x.key] || 0) + 1;
            if (!itemCatMap[x.key]) itemCatMap[x.key] = { label: x.label, cat: x.cat };
        });

        for (let i = 0; i < arr.length; i++) {
            for (let j = i + 1; j < arr.length; j++) {
                if (arr[i].cat === arr[j].cat) continue;
                const [first, second] = arr[i].key < arr[j].key ? [arr[i], arr[j]] : [arr[j], arr[i]];
                const pKey = `${first.key}||${second.key}`;
                if (!pairFreq[pKey]) {
                    pairFreq[pKey] = { a: first.key, b: second.key, count: 0 };
                }
                pairFreq[pKey].count += 1;
            }
        }
    });

    let localLinks = [];
    if (validSessCount >= 5) {
        const allPairs = Object.values(pairFreq)
            .filter(p => p.count >= 2)
            .map(p => {
                const fa = itemFreq[p.a] || 1;
                const fb = itemFreq[p.b] || 1;
                const lift = (p.count * validSessCount) / (fa * fb);
                const condPct = Math.round((p.count / Math.min(fa, fb)) * 100);
                const infoA = itemCatMap[p.a];
                const infoB = itemCatMap[p.b];
                const rank = (c) => c === 'body' ? 1 : c === 'emotions' ? 2 : c === 'thoughts' ? 3 : 4;
                const [left, right] = rank(infoA.cat) <= rank(infoB.cat) ? [infoA, infoB] : [infoB, infoA];
                return {
                    a: left.label,
                    b: right.label,
                    count: p.count,
                    lift,
                    condPct,
                    score: lift * Math.log2(p.count + 1)
                };
            })
            .filter(p => p.lift >= 1.15 && p.condPct >= 35);

        const strongPairs = allPairs.filter(p => p.count >= 3);
        localLinks = (strongPairs.length >= 3 ? strongPairs : allPairs)
            .sort((a, b) => (b.score - a.score) || (b.count - a.count))
            .slice(0, 5);
    }

    if (localLinks.length === 0 && useServerStatsForAll) {
        const isQuickKey = (str) => {
            const s = String(str || '').trim();
            return s.includes(':') || /^(now|body|emotions|thoughts|doing|do)\s+[^\wа-яіїєґ]{1,3}$/i.test(s);
        };
        const seenPairs = new Set();
        Object.entries(trackerStats || {}).forEach(([k, st]) => {
            const kLow = cleanInsightsName(k).toLowerCase();
            const cnt = getStatCount(k, 'all');
            if (cnt < 3 || isQuickKey(k) || kLow === 'routine' || k === 'AWRS' || factorNamesSet.has(kLow) || !st || !Array.isArray(st.links)) return;
            st.links.forEach(l => {
                const lLow = l && l.name ? cleanInsightsName(l.name).toLowerCase() : '';
                if (!l || !l.name || isQuickKey(l.name) || lLow === 'routine' || l.name === 'AWRS' || factorNamesSet.has(lLow)) return;
                const pairId = [kLow, lLow].sort().join('||');
                if (seenPairs.has(pairId)) return;
                seenPairs.add(pairId);
                localLinks.push({ a: k, b: l.name, count: cnt, lift: 0, condPct: Number(l.percent) || 0 });
            });
        });
        localLinks.sort((a, b) => (b.condPct - a.condPct) || (b.count - a.count));
        localLinks = localLinks.slice(0, 5);
    }

    const linksHtml = localLinks.length > 0
        ? `<div class="ins-subhead" ${factorsHtml ? '' : 'style="margin-top:0"'}>Внутрішні міжканальні зв’язки</div>` +
          localLinks.map(l => {
            const liftTitle = l.lift > 0 ? ` title="Lift ×${l.lift.toFixed(1)} понад фон"` : '';
            const metaVal = l.lift > 0 ? `${l.count}× · ${l.condPct}%` : `${l.condPct}%`;
            return `
                <div class="ins-pair-row"${liftTitle}>
                    <span class="ins-pair-names">${escapeInsightsHtml(l.a)} <span class="ins-arrow">↔</span> ${escapeInsightsHtml(l.b)}</span>
                    <span class="ins-pair-val">${metaVal}</span>
                </div>`;
        }).join('')
        : `<div class="ins-muted">Щойно накопичиться ≥ 2–3 повторення внутрішніх міжканальних пар, тут з’являться сильні зв’язки.</div>`;

    // 3C. Часові передвісники (T-1 -> T0 протягом 0.5–8 годин перед спадом)
    const dated = sessions.filter(s => s.ts !== null).sort((a, b) => a.ts - b.ts);
    const precursorMap = {};
    let stressTransitions = 0;
    for (let i = 1; i < dated.length; i++) {
        const prev = dated[i - 1];
        const curr = dated[i];
        const diffH = (curr.ts - prev.ts) / (1000 * 60 * 60);
        if (diffH >= 0.5 && diffH <= 8 && curr.isStress) {
            stressTransitions++;
            const seenInPrev = new Set();
            prev.itemNames.forEach(it => {
                const clean = cleanInsightsName(it.name);
                if (!clean || clean.toLowerCase() === 'routine') return;
                if (!seenInPrev.has(clean)) {
                    seenInPrev.add(clean);
                    precursorMap[clean] = (precursorMap[clean] || 0) + 1;
                }
            });
        }
    }
    const topPrecursors = Object.entries(precursorMap)
        .filter(([, c]) => c >= 2)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);

    const precursorsHtml = topPrecursors.length > 0
        ? `<div class="ins-subhead">Передвісники спаду (за 0.5–8 год до напруги)</div>` +
          topPrecursors.map(([name, cnt]) => `
            <div class="ins-pair-row">
                <span class="ins-pair-names">${escapeInsightsHtml(name)} <span class="ins-arrow">→</span> спад / ↻</span>
                <span class="ins-pair-val">${cnt}/${stressTransitions}</span>
            </div>`).join('')
        : `<div class="ins-subhead">Передвісники спаду (T₋₁ → T₀)</div><div class="ins-muted">Знайдено переходів із часовими мітками: ${stressTransitions}. Потрібно хоча б 2 повтори сигналу перед напругою.</div>`;

    // ---------------------------------------------------------
    // МОДУЛЬ 4: ЛАБОРАТОРІЯ ПРАКТИК (ROI + ДЕЛЬТА IN → OUT)
    // ---------------------------------------------------------
    const pracStats = {};
    sessions.forEach(s => {
        const awrsDelta = s.scales.awrs ? s.scales.awrs.delta : null;
        const sudsDelta = s.scales.suds ? s.scales.suds.delta : null;
        s.practices.forEach(p => {
            const clean = cleanInsightsName(p.name);
            if (!pracStats[clean]) {
                pracStats[clean] = { name: clean, runs: 0, awrsSum: 0, awrsN: 0, sudsSum: 0, sudsN: 0, love: 0, ok: 0, bad: 0 };
            }
            const ps = pracStats[clean];
            ps.runs += 1;
            if (awrsDelta !== null) { ps.awrsSum += awrsDelta; ps.awrsN += 1; }
            if (sudsDelta !== null) { ps.sudsSum += sudsDelta; ps.sudsN += 1; }
            if (p.mods.includes('♥')) ps.love += 1;
            if (p.mods.includes('✓')) ps.ok += 1;
            if (p.mods.includes('✘') || p.mods.includes('↯')) ps.bad += 1;
        });
    });

    const pracList = Object.values(pracStats).sort((a, b) => {
        const aScore = (a.awrsN ? a.awrsSum / a.awrsN : 0) * 10 + a.love * 3 + a.runs;
        const bScore = (b.awrsN ? b.awrsSum / b.awrsN : 0) * 10 + b.love * 3 + b.runs;
        return bScore - aScore;
    });

    const chordRoiAll = { runs: 0, awrsSum: 0, awrsN: 0, sudsSum: 0, sudsN: 0 };
    const chordRoi2 = { runs: 0, awrsSum: 0, awrsN: 0, sudsSum: 0, sudsN: 0 };
    const chordRoi3 = { runs: 0, awrsSum: 0, awrsN: 0, sudsSum: 0, sudsN: 0 };
    sessions.forEach(s => {
        if (!s.nowChords || s.nowChords.length === 0) return;
        const maxW = Math.max(...s.nowChords.map(c => c.width));
        const awrsDelta = s.scales.awrs ? s.scales.awrs.delta : null;
        const sudsDelta = s.scales.suds ? s.scales.suds.delta : null;
        const addRoi = (bucket) => {
            bucket.runs += 1;
            if (awrsDelta !== null) { bucket.awrsSum += awrsDelta; bucket.awrsN += 1; }
            if (sudsDelta !== null) { bucket.sudsSum += sudsDelta; bucket.sudsN += 1; }
        };
        addRoi(chordRoiAll);
        addRoi(maxW >= 3 ? chordRoi3 : chordRoi2);
    });

    const formatChordRoiRow = (title, bucket) => {
        const badges = [];
        if (bucket.awrsN > 0) {
            const avg = bucket.awrsSum / bucket.awrsN;
            badges.push(`<span class="ins-delta-pill ins-tone tone-${getInsightsDeltaTone(avg, 'AWRS')}">${avg > 0 ? '+' : ''}${avg.toFixed(1)} AWRS</span>`);
        }
        if (bucket.sudsN > 0) {
            const avgS = bucket.sudsSum / bucket.sudsN;
            badges.push(`<span class="ins-delta-pill ins-tone tone-${getInsightsDeltaTone(avgS, 'SUDS')}">${avgS > 0 ? '+' : ''}${avgS.toFixed(1)} SUDS</span>`);
        }
        return `
            <div class="ins-pair-row is-chord-roi">
                <span class="ins-pair-names"><span class="ins-chord-mark">⊕</span> ${title} <small class="ins-count-muted">×${bucket.runs}</small></span>
                <span class="ins-prac-badges">${badges.length ? badges.join(' ') : 'без дельти'}</span>
            </div>`;
    };

    let chordRoiHtml = '';
    if (chordRoiAll.runs > 0) {
        chordRoiHtml = (chordRoi2.runs > 0 && chordRoi3.runs > 0)
            ? formatChordRoiRow('Панорама Now (3+ кан.)', chordRoi3) + formatChordRoiRow('Акорд Now (2 кан.)', chordRoi2)
            : formatChordRoiRow('Одночасна присутність (Now)', chordRoiAll);
    }

    const pracRowsHtml = pracList.slice(0, 6).map(p => {
        const badges = [];
        if (p.awrsN > 0) {
            const avg = p.awrsSum / p.awrsN;
            const tone = getInsightsDeltaTone(avg, 'AWRS');
            badges.push(`<span class="ins-delta-pill ins-tone tone-${tone}">${avg > 0 ? '+' : ''}${avg.toFixed(1)} AWRS</span>`);
        }
        if (p.sudsN > 0) {
            const avgS = p.sudsSum / p.sudsN;
            const toneS = getInsightsDeltaTone(avgS, 'SUDS');
            badges.push(`<span class="ins-delta-pill ins-tone tone-${toneS}">${avgS > 0 ? '+' : ''}${avgS.toFixed(1)} SUDS</span>`);
        }
        if (p.love > 0) badges.push(`♥${p.love}`);
        if (p.ok > 0) badges.push(`✓${p.ok}`);
        if (p.bad > 0) badges.push(`✘${p.bad}`);
        return `
            <div class="ins-pair-row">
                <span class="ins-pair-names">${escapeInsightsHtml(p.name)} <small class="ins-count-muted">×${p.runs}</small></span>
                <span class="ins-prac-badges">${badges.length ? badges.join(' ') : 'без дельти'}</span>
            </div>`;
    }).join('');

    const pracHtml = (pracRowsHtml || chordRoiHtml)
        ? `${pracRowsHtml}${pracRowsHtml && chordRoiHtml ? '<div class="ins-divider"></div>' : ''}${chordRoiHtml}`
        : `<div class="ins-muted">Відмічай практики (Now / Practices) і зсувай <b>OUT</b> на шкалі AWRS після виконання – тут збереться рейтинг їхньої реальної ефективності.</div>`;


    // ---------------------------------------------------------
    // МОДУЛЬ 5: АТЛАС ТІЛА (11 ЗОН) ТА ЧАСТИНИ (IFS)
    // ---------------------------------------------------------
    const maxZoneCount = Math.max(1, ...ENERGY_ZONES.map(z => zoneAgg[z].count));
    const isAtlasSnapshot = energySessionsCount > 0 && energySessionsCount < 3;

    const atlasHtml = energySessionsCount > 0
        ? `<div class="ins-atlas ${isAtlasSnapshot ? 'is-snapshot' : ''}">${ENERGY_ZONES.map(z => {
            const za = zoneAgg[z];
            const pct = Math.round((za.count / maxZoneCount) * 100);
            const topGlyphs = Object.entries(za.glyphs)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 3)
                .map(([ch]) => typeof toMonochromeGlyph === 'function' ? toMonochromeGlyph(ch) : ch)
                .join('');

            if (isAtlasSnapshot) {
                const noteTxt = (energySessionsCount === 1 && za.lastNote)
                    ? `<span class="ins-a-note">${escapeInsightsHtml(za.lastNote)}</span>`
                    : '';
                return `
                    <div class="ins-atlas-row is-snap-row ${za.count === 0 ? 'is-empty' : ''}">
                        <span class="ins-a-zone">${z}</span>
                        <span class="ins-a-focus">${za.focus > 0 ? `⌖${energySessionsCount > 1 ? za.focus : ''}` : ''}</span>
                        <span class="ins-a-leader">${noteTxt}</span>
                        <span class="ins-a-glyphs">${topGlyphs || '·'}</span>
                        ${energySessionsCount > 1 ? `<span class="ins-a-cnt">${za.count > 0 ? `${za.count}/${energySessionsCount}` : ''}</span>` : ''}
                    </div>`;
            }

            return `
                <div class="ins-atlas-row ${za.count === 0 ? 'is-empty' : ''}">
                    <span class="ins-a-zone">${z}</span>
                    <span class="ins-a-focus">${za.focus > 0 ? `⌖${za.focus}` : ''}</span>
                    <div class="ins-a-track"><div class="ins-a-fill" style="width:${pct}%"></div></div>
                    <span class="ins-a-glyphs">${topGlyphs || '·'}</span>
                    <span class="ins-a-cnt">${za.count > 0 ? za.count : ''}</span>
                </div>`;
        }).join('')}</div>`
        : `<div class="ins-muted">Заповнюй <b>⌖ Energy Pad</b> – тут з’явиться 11-зонна теплова карта тіла й головні фокуси.</div>`;

    let topParts = [];
    if (useServerStatsForAll) {
        const partsBlock = parsedBlocks.find(b => b.type === 'category' && String(b.title).toLowerCase() === 'parts');
        topParts = partsBlock
            ? partsBlock.items
                .filter(i => i.type === 'item' && getStatCount(i.name, 'all') > 0)
                .map(i => ({ name: cleanInsightsName(i.name), cnt: getStatCount(i.name, 'all') }))
                .sort((a, b) => b.cnt - a.cnt)
                .slice(0, 5)
            : [];
    } else {
        const partsFreq = {};
        sessions.forEach(s => {
            (s.parts || []).forEach(p => {
                if (p) partsFreq[p] = (partsFreq[p] || 0) + 1;
            });
        });
        topParts = Object.entries(partsFreq)
            .map(([name, cnt]) => ({ name, cnt }))
            .sort((a, b) => b.cnt - a.cnt)
            .slice(0, 5);
    }

    const partsChipsHtml = topParts.length > 0
        ? `
            <div class="ins-chip-group">
                <div class="ins-chip-label">Активні частини (IFS)</div>
                <div class="ins-chips-row">
                    ${topParts.map(p => `<span class="ins-chip">${escapeInsightsHtml(p.name)} <b>${p.cnt}</b></span>`).join('')}
                </div>
            </div>`
        : '';

    // ---------------------------------------------------------
    // МОДУЛЬ 6: ЕМОЦІЇ, ПОТРЕБИ & ЛІНЗИ (ННС-КОНТУР)
    // ---------------------------------------------------------
    const emoAgg = {};
    let emoOpenFlow = 0;  // ≈ + ⊡
    let emoTightFlow = 0; // × + ↙
    sessions.forEach(s => {
        (s.emotions || []).forEach(em => {
            if (!em.name) return;
            if (!emoAgg[em.name]) emoAgg[em.name] = { name: em.name, cnt: 0, sup: 0, inw: 0, exp: 0, con: 0 };
            const ea = emoAgg[em.name];
            ea.cnt += 1;
            if (em.suppressed) { ea.sup += 1; emoTightFlow += 1; }
            if (em.inward) { ea.inw += 1; emoTightFlow += 1; }
            if (em.expressed) { ea.exp += 1; emoOpenFlow += 1; }
            if (em.contained) { ea.con += 1; emoOpenFlow += 1; }
        });
    });
    const topEmotions = Object.values(emoAgg)
        .sort((a, b) => b.cnt - a.cnt)
        .slice(0, 6);

    const needGroupMap = new Map();
    const needsBlock = parsedBlocks.find(b => b.type === 'category' && String(b.title).toLowerCase() === 'needs');
    if (needsBlock) {
        let curGroup = 'Інше';
        needsBlock.items.forEach(it => {
            if (it.type === 'subheader' && it.title) {
                curGroup = String(it.title).replace(/^[^\wа-яА-ЯіІїЇєЄґҐ]+/, '').split('&')[0].trim() || 'Інше';
            } else if (it.type === 'item' && it.name) {
                needGroupMap.set(cleanInsightsName(it.name).toLowerCase(), curGroup);
            }
        });
    }

    const unmetMap = {};
    const metMap = {};
    const neutralNeedMap = {};
    const unmetGroupCounts = {};
    const allGroupCounts = {};
    let metTotal = 0;
    let unmetTotal = 0;

    sessions.forEach(s => {
        if (s.needsQuick) {
            metTotal += s.needsQuick.met || 0;
            unmetTotal += s.needsQuick.unmet || 0;
        }
        (s.needs || []).forEach(n => {
            const lowName = n.name.toLowerCase();
            const grp = needGroupMap.get(lowName)
                || (lowName.includes('/') && needGroupMap.get(lowName.split('/')[0].trim()))
                || (lowName.includes('/') && needGroupMap.get(lowName.split('/')[1].trim()))
                || 'Інше';
            allGroupCounts[grp] = (allGroupCounts[grp] || 0) + 1;
            if (n.unmet) {
                unmetTotal += 1;
                unmetMap[n.name] = (unmetMap[n.name] || 0) + 1;
                unmetGroupCounts[grp] = (unmetGroupCounts[grp] || 0) + 1;
            } else if (n.met) {
                metTotal += 1;
                metMap[n.name] = (metMap[n.name] || 0) + 1;
            } else {
                neutralNeedMap[n.name] = (neutralNeedMap[n.name] || 0) + 1;
            }
        });
    });

    const topUnmet = Object.entries(unmetMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const topMet = Object.entries(metMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const topNeutralNeeds = Object.entries(neutralNeedMap).sort((a, b) => b[1] - a[1]).slice(0, 5);

    const hasUnmetGroups = Object.keys(unmetGroupCounts).length > 0;
    const activeNeedGroups = Object.entries(hasUnmetGroups ? unmetGroupCounts : allGroupCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);
    const totalGroupHits = activeNeedGroups.reduce((sum, [, c]) => sum + c, 0);

    const nvcBlocks = [];

    if (topEmotions.length > 0) {
        const emoFlowTotal = emoOpenFlow + emoTightFlow;
        const emoFlowHint = emoFlowTotal >= 2
            ? ` · прожито ${Math.round((emoOpenFlow / emoFlowTotal) * 100)}% (≈/⊡ ${emoOpenFlow} vs ×/↙ ${emoTightFlow})`
            : '';
        nvcBlocks.push(`
            <div class="ins-chip-group">
                <div class="ins-chip-label">Емоції${emoFlowHint}</div>
                <div class="ins-chips-row">
                    ${topEmotions.map(e => {
                        const marks = [];
                        if (e.sup > 0) marks.push(`<span class="ins-sup-tag" title="Пригнічено (×)">×${e.sup}</span>`);
                        if (e.inw > 0) marks.push(`<span class="ins-sup-tag" title="Всередину (↙)">↙${e.inw}</span>`);
                        if (e.exp > 0) marks.push(`<span class="ins-sup-tag" title="Виражено (≈)" style="color: var(--accent); opacity: 0.9;">≈${e.exp}</span>`);
                        return `<span class="ins-chip is-emo">${escapeInsightsHtml(e.name)} <b>${e.cnt}</b>${marks.join('')}</span>`;
                    }).join('')}
                </div>
            </div>`);
    }

    const needsTotalSigned = metTotal + unmetTotal;
    if (needsTotalSigned > 0 || activeNeedGroups.length > 0 || topNeutralNeeds.length > 0) {
        let needsSection = '';
        if (needsTotalSigned > 0) {
            const metPct = Math.round((metTotal / needsTotalSigned) * 100);
            needsSection += `
                <div class="ins-kpi-row" style="margin: 10px 0;">
                    <div class="ins-kpi"><span class="ins-kpi-num">${metTotal}</span><span class="ins-kpi-lbl">✓ закрито</span></div>
                    <div class="ins-kpi"><span class="ins-kpi-num">${unmetTotal}</span><span class="ins-kpi-lbl">✘ дефіцит</span></div>
                    <div class="ins-kpi"><span class="ins-kpi-num">${metPct}%</span><span class="ins-kpi-lbl">баланс ✓</span></div>
                </div>`;
        }
        if (activeNeedGroups.length > 0 && totalGroupHits > 0) {
            needsSection += `<div class="ins-subhead" style="margin-top:2px;">${hasUnmetGroups ? 'Зони дефіциту потреб (✘)' : 'Фокус потреб по групах'}</div>`;
            needsSection += activeNeedGroups.map(([grp, cnt]) => {
                const pct = Math.round((cnt / totalGroupHits) * 100);
                return `
                    <div class="ins-bar-row">
                        <span class="ins-bar-lbl">${escapeInsightsHtml(grp)}</span>
                        <div class="ins-bar-track"><div class="ins-bar-fill" style="width:${pct}%"></div></div>
                        <span class="ins-bar-val">${cnt}×</span>
                    </div>`;
            }).join('');
        }
        if (topUnmet.length > 0) {
            needsSection += `
                <div class="ins-chip-group" style="margin-top:8px;">
                    <div class="ins-chip-label">Незакриті потреби (✘)</div>
                    <div class="ins-chips-row">
                        ${topUnmet.map(([n, c]) => `<span class="ins-chip is-unmet">✘ ${escapeInsightsHtml(n)} <b>${c}</b></span>`).join('')}
                    </div>
                </div>`;
        }
        if (topMet.length > 0) {
            needsSection += `
                <div class="ins-chip-group" style="margin-top:8px;">
                    <div class="ins-chip-label">Ресурсні потреби (✓)</div>
                    <div class="ins-chips-row">
                        ${topMet.map(([n, c]) => `<span class="ins-chip">✓ ${escapeInsightsHtml(n)} <b>${c}</b></span>`).join('')}
                    </div>
                </div>`;
        }
        if (topUnmet.length === 0 && topMet.length === 0 && topNeutralNeeds.length > 0) {
            needsSection += `
                <div class="ins-chip-group" style="margin-top:8px;">
                    <div class="ins-chip-label">Помічені потреби</div>
                    <div class="ins-chips-row">
                        ${topNeutralNeeds.map(([n, c]) => `<span class="ins-chip">${escapeInsightsHtml(n)} <b>${c}</b></span>`).join('')}
                    </div>
                </div>`;
        }
        nvcBlocks.push(needsSection);
    }

    if (fauxSessionsTotal > 0) {
        const topLenses = Object.entries(fauxLensAgg).sort((a, b) => b[1] - a[1]).slice(0, 2);
        const topFauxWords = Object.entries(fauxAgg).sort((a, b) => b[1] - a[1]).slice(0, 5);
        const transPct = Math.round((fauxTranslatedSessions / fauxSessionsTotal) * 100);
        const transCls = transPct >= 60 ? 'is-pos' : (fauxSessionsTotal >= 3 && transPct <= 40 ? 'is-neg' : '');

        const lensesRows = topLenses.map(([lens, cnt]) => `
            <div class="ins-pair-row">
                <span class="ins-pair-names">«${escapeInsightsHtml(lens)}»</span>
                <span class="ins-pair-val">${cnt}×</span>
            </div>`).join('');

        const fauxChips = topFauxWords
            .map(([w, c]) => `<span class="ins-chip">${escapeInsightsHtml(w)} <b>${c}</b></span>`)
            .join('');

        nvcBlocks.push(`
            <div class="ins-divider"></div>
            <div class="ins-pair-row" style="margin-bottom:4px;">
                <span class="ins-subhead" style="margin:0;">Псевдопочуття · лінзи</span>
                <span class="ins-delta-pill ${transCls}" title="Сесії з псевдопочуттям, де поруч зафіксовано реальну емоцію або потребу">ННС ${fauxTranslatedSessions}/${fauxSessionsTotal}</span>
            </div>
            ${lensesRows}
            <div class="ins-chips-row" style="margin-top:6px;">${fauxChips}</div>`);
    }

    const nvcHtml = nvcBlocks.length > 0
        ? nvcBlocks.join('')
        : `<div class="ins-muted">Позначай емоції (↗ ↙ ⊡ × ≈) та потреби (✓ / ✘) – тут з’явиться твій ННС-профіль і домінуючі лінзи.</div>`;

    const isDayView = insightsRange === 'today';
    const cards = [];

    if (digestSectionHtml) cards.push(digestSectionHtml);

    if (isDayView) {
        const compactChannelsHtml = totalCoreClicks > 0
            ? `<div class="ins-compact-channels">${coreChannels.map(ch => {
                const pct = Math.round((chCounts[ch] / totalCoreClicks) * 100);
                return `
                    <div class="ins-cc-item">
                        <div class="ins-cc-head"><span>${ch}</span><b>${pct}%</b></div>
                        <div class="ins-cc-track"><div class="ins-cc-fill" style="width:${pct}%"></div></div>
                    </div>`;
            }).join('')}</div>`
            : `<div class="ins-muted">Ще замало кліків у 5 каналах за вибраний день.</div>`;

        const compactPauseHtml = pauseDenom > 0
            ? `<div class="ins-compact-pause">Пауза <b>${pauseRatio}%</b> <span>(⊡ ${totalContain} · ↻ ${totalAuto}${totalImpulse > 0 ? ` · імпульси ${totalImpulse}` : ''})</span></div>`
            : '';

        const compactChordsHtml = totalChords > 0
            ? `<div class="ins-compact-pause"><span class="ins-chord-mark">⊕</span> Акорди <b>${totalChords}</b> <span>(2 кан. ${chords2}${chords3Plus > 0 ? ` · 3+ кан. ${chords3Plus}` : ''})</span></div>`
            : '';

        cards.push(`
            <section class="ins-card">
                <div class="ins-card-title">Баланс & Ритм AWRS</div>
                ${compactChannelsHtml}
                ${compactPauseHtml}
                ${compactChordsHtml}
                <div class="ins-subhead">Ритм AWRS (IN → OUT)</div>
                ${rhythmHtml}
                <div class="ins-guide">Показує розподіл уваги між 5 каналами за обраний день, ширину одночасної присутності (⊕) та рух AWRS.</div>
            </section>
        `);


        if (energySessionsCount > 0) {
            cards.push(`
                <section class="ins-card">
                    <div class="ins-card-title">Атлас тіла (${energySessionsCount})</div>
                    ${atlasHtml}
                    <div class="ins-guide">Зріз тілесних патернів із Energy Pad за вибраний день (⌖ – фокус уваги).</div>
                </section>
            `);
        }
    } else {
        let chordsModule1Html = '';
        if (totalChords > 0) {
            const topChordsPreview = (!digestSectionHtml && sortedNowChords.length > 0)
                ? `<div class="ins-chips-row" style="margin-top:6px;">${sortedNowChords.slice(0, 4).map(c =>
                    `<span class="ins-chip is-chord">(${renderInsightsChordHtml(c.syms)})${c.count > 1 ? ` <b>×${c.count}</b>` : ''}</span>`
                ).join('')}</div>`
                : '';
            chordsModule1Html = `
                <div class="ins-chord-summary">
                    <div class="ins-cs-row">
                        <span class="ins-cs-title"><span class="ins-chord-mark">⊕</span> Ширина присутності</span>
                        <span class="ins-cs-stats"><b>${totalChords}</b> · 2 кан. <b>${chords2}</b> · 3+ кан. <b>${chords3Plus}</b></span>
                    </div>
                    ${topChordsPreview}
                </div>`;
        }

        cards.push(`
            <section class="ins-card">
                <div class="ins-card-title">1. Баланс центрів & М’яз паузи</div>
                ${channelsHtml}
                <div class="ins-divider"></div>
                ${pauseHtml}
                ${chordsModule1Html}
                <div class="ins-subhead">Ритм AWRS за часом доби (IN → OUT)</div>
                ${rhythmHtml}
                <div class="ins-guide">Показує розподіл уваги між 5 каналами, частку втриманих пауз (⊡ проти ↻) та ширину одночасної присутності (⊕ 2 vs 3+ канали). Смужка – середній вхід AWRS, крапка – фінал після практики.</div>
            </section>
        `);


        cards.push(`
            <section class="ins-card">
                <div class="ins-card-title">2. Детектор сліпих зон</div>
                ${blindSpotsHtml}
                <div class="ins-guide">Автоматично ловить перекоси системи: канали й зони тіла, які випадають із поля зору, запізніле помічання імпульсів та сильні практики, що досі не запускалися.</div>
            </section>
        `);

        const quickLinksMod3Html = sortedQuickLinks.length > 0
            ? `<div class="ins-subhead">Швидкі зв’язки (quick)</div>` +
              sortedQuickLinks.slice(0, 5).map(l => `
                <div class="ins-pair-row">
                    <span class="ins-pair-names ins-link-row-val">${renderInsightsLinkHtml(l.steps)}</span>
                    <span class="ins-pair-val">${l.count}×</span>
                </div>`).join('')
            : '';

        cards.push(`
            <section class="ins-card">
                <div class="ins-card-title">3. Фактори, Зв’язки & Передвісники</div>
                ${factorsHtml}
                ${linksHtml}
                ${quickLinksMod3Html}
                ${precursorsHtml}
                <div class="ins-guide">Відсіває випадковий шум і показує стабільні петлі: які фактори просаджують стан, які внутрішні міжканальні пари тримаються разом (відсортовано за Lift) і які сигнали з’являються за 0.5–8 год до спаду.</div>
            </section>
        `);


        cards.push(`
            <section class="ins-card">
                <div class="ins-card-title">4. Лабораторія практик (ROI)</div>
                ${pracHtml}
                <div class="ins-guide">Порівнює реальний зсув шкал IN → OUT після кожної практики. Шукай інструменти з найстабільнішим плюсом AWRS або мінусом SUDS – це твій перевірений набір швидкої допомоги.</div>
            </section>
        `);

        cards.push(`
            <section class="ins-card">
                <div class="ins-card-title">5. Атлас тіла${energySessionsCount ? ` (${energySessionsCount})` : ''} & Частини</div>
                ${atlasHtml}
                ${partsChipsHtml ? `<div class="ins-chips-wrap">${partsChipsHtml}</div>` : ''}
                <div class="ins-guide">Карта тілесних патернів із Energy Pad (при 3+ зрізах смужка показує частоту, ⌖ – фокус уваги) та найчастіші субособистості (IFS).</div>
            </section>
        `);

        cards.push(`
            <section class="ins-card">
                <div class="ins-card-title">6. Емоції, Потреби & Лінзи</div>
                ${nvcHtml}
                <div class="ins-guide">ННС-контур за період: рух емоційної енергії (≈/⊡ проти ×/↙), баланс закритих і незакритих потреб по 8 макрогрупах та автоматичний зріз псевдопочуттів із індикатором перекладу в живий стан.</div>
            </section>
        `);
    }

    body.innerHTML = cards.join('');
}

function toggleInsTail(btn, event) {
    if (event) event.stopPropagation();
    const row = btn && btn.closest('.ins-chips-row');
    if (!row) return;
    const isOpen = row.classList.toggle('tail-open');
    btn.textContent = isOpen ? (btn.dataset.less || 'згорнути') : (btn.dataset.more || '+ ще');
    if (typeof haptic === 'function') haptic();
}

function stepInsightsDate(dir, event) {
    if (event) event.stopPropagation();
    if (insightsRange === 'all') return;
    const stepDays = insightsRange === 'today' ? 1 : (insightsRange === 'week' ? 7 : 30);
    const cur = getEffectiveAnchorDate();
    const next = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + dir * stepDays);
    const today = getTodayMidnight();
    insightsAnchorDate = next.getTime() >= today.getTime() ? null : next;
    if (typeof haptic === 'function') haptic();
    renderInsightsPanel();
}

function setInsightsDateFromPicker(val) {
    if (!val) return;
    const parts = String(val).split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return;
    const picked = new Date(parts[0], parts[1] - 1, parts[2]);
    const today = getTodayMidnight();
    insightsAnchorDate = picked.getTime() >= today.getTime() ? null : picked;
    if (typeof haptic === 'function') haptic();
    renderInsightsPanel();
}

function resetInsightsDate(event) {
    if (event) event.stopPropagation();
    insightsAnchorDate = null;
    if (typeof haptic === 'function') haptic();
    renderInsightsPanel();
}

function openSessionFromInsights(sessionId, event) {
    if (event) event.stopPropagation();
    if (!sessionId || typeof openHistorySessionForEdit !== 'function') return;
    closeInsightsPanel(true);
    openHistorySessionForEdit(sessionId, event);
}

function toggleInsightsRange(event) {
    if (event) event.stopPropagation();
    const order = ['today', 'week', 'month', 'all'];
    const nextIdx = (order.indexOf(insightsRange) + 1) % order.length;
    insightsRange = order[nextIdx];
    if (typeof haptic === 'function') haptic();
    renderInsightsPanel();
}

function toggleInsightsGuides(event) {
    if (event) event.stopPropagation();
    showInsightsGuides = !showInsightsGuides;
    const panel = document.getElementById('insights-panel');
    const btn = document.getElementById('insights-guide-btn');
    if (panel) panel.classList.toggle('show-guides', showInsightsGuides);
    if (btn) btn.classList.toggle('active', showInsightsGuides);
    if (typeof haptic === 'function') haptic();
}

function closeInsightsPanel(restoreFab = true) {
    const panel = document.getElementById('insights-panel');
    const backdrop = document.getElementById('insights-backdrop');
    const fab = document.getElementById('report-fab');

    window.isInsightsOpen = false;
    if (panel) {
        panel.classList.remove('open');
        panel.setAttribute('aria-hidden', 'true');
    }
    if (backdrop) {
        backdrop.classList.remove('open');
        backdrop.setAttribute('aria-hidden', 'true');
    }
    document.body.classList.remove('insights-scroll-lock');

    const reportPanel = document.getElementById('report-panel');
    const energyPanel = document.getElementById('energy-pad-panel');
    const bestNowSheet = document.getElementById('best-now-sheet');
    const otherOpen =
        (reportPanel && reportPanel.classList.contains('open')) ||
        (energyPanel && energyPanel.classList.contains('open')) ||
        (bestNowSheet && bestNowSheet.classList.contains('open'));
    if (restoreFab && fab && !otherOpen) fab.classList.remove('hidden');
}

function toggleInsightsPanel(event) {
    if (event) event.stopPropagation();
    initInsightsPanel();
    const panel = document.getElementById('insights-panel');
    const backdrop = document.getElementById('insights-backdrop');
    const fab = document.getElementById('report-fab');
    if (!panel) return;

    if (!window.isInsightsOpen) {
        if (typeof closeHeaderMoreMenu === 'function') closeHeaderMoreMenu();
        if (typeof closeClimatePad === 'function') closeClimatePad(false);
        if (typeof closeEnergyPad === 'function') closeEnergyPad(false);
        if (typeof closeBestNowSheet === 'function') closeBestNowSheet(false);
        const reportPanel = document.getElementById('report-panel');
        if (reportPanel && reportPanel.classList.contains('open')) reportPanel.classList.remove('open');
        if (fab) fab.classList.add('hidden');

        insightsRange = 'today';
        insightsAnchorDate = null;
        renderInsightsPanel();

        window.isInsightsOpen = true;
        panel.classList.add('open');
        panel.setAttribute('aria-hidden', 'false');
        if (backdrop) {
            backdrop.classList.add('open');
            backdrop.setAttribute('aria-hidden', 'false');
        }
        document.body.classList.add('insights-scroll-lock');
        if (typeof haptic === 'function') haptic();
    } else {
        closeInsightsPanel(true);
    }
}

function initInsightsPanel() {
    if (!document.getElementById('insights-backdrop')) {
        const bd = document.createElement('div');
        bd.id = 'insights-backdrop';
        bd.className = 'insights-backdrop';
        bd.setAttribute('aria-hidden', 'true');
        document.body.appendChild(bd);
    }

    if (!document.getElementById('insights-panel')) {
        const pnl = document.createElement('div');
        pnl.id = 'insights-panel';
        pnl.className = 'insights-panel';
        pnl.setAttribute('aria-hidden', 'true');
        pnl.setAttribute('role', 'dialog');
        pnl.setAttribute('aria-label', 'Insights');
        pnl.innerHTML = `
            <div class="insights-header">
                <div class="insights-title-group">
                    <span class="insights-title">Insights</span>
                    <span id="insights-meta" class="insights-meta"></span>
                </div>
                <div class="insights-head-actions">
                    <button type="button" id="insights-range-btn" class="insights-range-btn" onclick="toggleInsightsRange(event)">1D</button>
                    <button type="button" class="best-now-close-btn" onclick="closeInsightsPanel(true)" aria-label="Закрити">✕</button>
                </div>
            </div>
            <div id="insights-date-nav" class="insights-date-nav">
                <button type="button" id="ins-nav-prev" class="ins-nav-btn" onclick="stepInsightsDate(-1, event)" aria-label="Попередній період">‹</button>
                <div class="ins-date-picker-wrap" title="Обрати дату">
                    <span id="ins-nav-label" class="ins-nav-label">Сьогодні</span>
                    <input type="date" id="ins-nav-picker" class="ins-date-native" aria-label="Обрати дату" onchange="setInsightsDateFromPicker(this.value)">
                </div>
                <div class="ins-nav-right">
                    <button type="button" id="ins-nav-reset" class="ins-nav-reset" onclick="resetInsightsDate(event)" title="Повернутися на сьогодні" style="display:none;">↺</button>
                    <button type="button" id="ins-nav-next" class="ins-nav-btn" onclick="stepInsightsDate(1, event)" aria-label="Наступний період">›</button>
                </div>
            </div>
            <div id="insights-body" class="insights-body"></div>
        `;
        document.body.appendChild(pnl);
    }

    const panel = document.getElementById('insights-panel');
    const backdrop = document.getElementById('insights-backdrop');
    if (!panel || panel.dataset.bound === 'true') return;
    const actionsEl = panel.querySelector('.insights-head-actions');
    if (actionsEl && !document.getElementById('insights-guide-btn')) {
        const gBtn = document.createElement('button');
        gBtn.type = 'button';
        gBtn.id = 'insights-guide-btn';
        gBtn.className = 'insights-range-btn';
        gBtn.textContent = '?';
        gBtn.title = 'Пояснення модулів';
        gBtn.onclick = toggleInsightsGuides;
        actionsEl.insertBefore(gBtn, actionsEl.firstChild);
    }

    if (!document.getElementById('insights-date-nav')) {
        const nav = document.createElement('div');
        nav.id = 'insights-date-nav';
        nav.className = 'insights-date-nav';
        nav.innerHTML = `
            <button type="button" id="ins-nav-prev" class="ins-nav-btn" onclick="stepInsightsDate(-1, event)" aria-label="Попередній період">‹</button>
            <div class="ins-date-picker-wrap" title="Обрати дату">
                <span id="ins-nav-label" class="ins-nav-label">Сьогодні</span>
                <input type="date" id="ins-nav-picker" class="ins-date-native" aria-label="Обрати дату" onclick="if (this.showPicker) try { this.showPicker(); } catch(e) {}" onchange="setInsightsDateFromPicker(this.value)">
            </div>
            <div class="ins-nav-right">
                <button type="button" id="ins-nav-reset" class="ins-nav-reset" onclick="resetInsightsDate(event)" title="Повернутися на сьогодні" style="display:none;">↺</button>
                <button type="button" id="ins-nav-next" class="ins-nav-btn" onclick="stepInsightsDate(1, event)" aria-label="Наступний період">›</button>
            </div>
        `;
        const bodyEl = document.getElementById('insights-body');
        if (bodyEl && bodyEl.parentNode === panel) {
            panel.insertBefore(nav, bodyEl);
        } else {
            panel.appendChild(nav);
        }
    }


    panel.dataset.bound = 'true';

    panel.addEventListener('click', (e) => e.stopPropagation());
    ['touchstart', 'touchmove', 'touchend'].forEach(evt => {
        panel.addEventListener(evt, (e) => e.stopPropagation(), { passive: true });
    });
    if (backdrop) {
        backdrop.addEventListener('click', (e) => {
            e.stopPropagation();
            closeInsightsPanel(true);
        });
        backdrop.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && window.isInsightsOpen) closeInsightsPanel(true);
    });
}

window.toggleInsightsPanel = toggleInsightsPanel;
window.closeInsightsPanel = closeInsightsPanel;
window.toggleInsightsRange = toggleInsightsRange;
window.stepInsightsDate = stepInsightsDate;
window.setInsightsDateFromPicker = setInsightsDateFromPicker;
window.resetInsightsDate = resetInsightsDate;
window.toggleInsTail = toggleInsTail;
window.openSessionFromInsights = openSessionFromInsights;

initInsightsPanel();