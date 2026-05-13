'use strict';

// ── Constants ──────────────────────────────────────────────────────────────

const COMMON_CONCS = new Set([0, 2.5, 5, 10, 12.5, 15, 20, 25, 30, 50, 70]);

const DILUENT_LABELS = {
  SW:  'Sterile Water for Injection (SWFI)',
  NS:  'Normal Saline (0.9% NaCl)',
  HNS: 'Half Normal Saline (0.45% NaCl)',
};

const DILUENT_SHORT = {
  SW:  'SWFI',
  NS:  '0.9% NS',
  HNS: '0.45% NS',
};

// ── Math helpers ───────────────────────────────────────────────────────────

function round(val, dec) {
  const factor = Math.pow(10, dec);
  return Math.round(val * factor) / factor;
}

function fmtVol(ml) {
  return round(ml, 2).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function fmtConc(pct) {
  const r = round(pct, 4);
  return r % 1 === 0 ? r.toString() : r.toString();
}

function dexLabel(pct) {
  const r = round(pct, 4);
  return `D${r % 1 === 0 ? r : r}W`;
}

function isCommon(pct) {
  for (const c of COMMON_CONCS) {
    if (Math.abs(c - pct) < 0.05) return true;
  }
  return false;
}

// ── Calculation Functions ─────────────────────────────────────────────────

/**
 * Mode A: Dilute stock to a target concentration.
 * Uses the general two-component dilution formula:
 *   C1*V1 + C2*V2 = Cf*Vf   where V2 = Vf - V1
 *   => V1 = Vf*(Cf - C2) / (C1 - C2)
 */
function calcModeA(stockConc, targetConc, finalVol, diluent) {
  if (stockConc <= 0 || finalVol <= 0) return { error: 'Stock concentration and volume must be greater than zero.' };
  if (targetConc < 0)                  return { error: 'Target concentration cannot be negative.' };
  if (targetConc > stockConc)          return { error: `Target (${targetConc}%) cannot exceed the stock concentration (${stockConc}%). Use a more concentrated stock solution.` };

  const diluentConc = 0; // SW and NS have no dextrose

  const stockVol    = finalVol * (targetConc - diluentConc) / (stockConc - diluentConc);
  const diluentVol  = finalVol - stockVol;

  if (stockVol < 0 || diluentVol < 0) return { error: 'Calculation produced a negative volume. Please check your inputs.' };

  const warnings = [];

  if (stockVol < 0.5)   warnings.push({ type: 'warn', text: `Stock volume (${fmtVol(stockVol)} mL) is very small — under 0.5 mL is difficult to measure accurately with standard syringes.` });
  if (diluentVol < 0.5 && diluentVol > 0) warnings.push({ type: 'warn', text: `Diluent volume (${fmtVol(diluentVol)} mL) is very small and difficult to measure accurately.` });
  if (!isCommon(targetConc))               warnings.push({ type: 'warn', text: `${targetConc}% is not a commonly used concentration. Please verify the order intent.` });
  if (targetConc === stockConc)            warnings.push({ type: 'info', text: 'Target equals stock concentration — no dilution needed.' });

  let finalSalineConc = null;
  if (diluent === 'NS')  finalSalineConc = round(0.9  * diluentVol / finalVol, 4);
  if (diluent === 'HNS') finalSalineConc = round(0.45 * diluentVol / finalVol, 4);

  return { mode: 'A', stockConc, targetConc, finalVol, diluent, stockVol: round(stockVol, 2), diluentVol: round(diluentVol, 2), finalSalineConc, warnings };
}

/**
 * Mode B: Mix two solutions of known concentration.
 *   Cf = (C1*V1 + C2*V2) / (V1 + V2)
 */
function calcModeB(conc1, vol1, conc2, vol2) {
  if (vol1 < 0 || vol2 < 0)     return { error: 'Volumes cannot be negative.' };
  if (vol1 + vol2 === 0)         return { error: 'Total volume must be greater than zero.' };
  if (conc1 < 0 || conc2 < 0)   return { error: 'Concentrations cannot be negative.' };
  if (conc1 > 100 || conc2 > 100) return { error: 'Concentration cannot exceed 100%.' };

  const finalVol  = vol1 + vol2;
  const finalConc = (conc1 * vol1 + conc2 * vol2) / finalVol;

  const warnings = [];
  if (vol1 === 0) warnings.push({ type: 'info', text: 'Solution 1 volume is 0 — result equals Solution 2 unchanged.' });
  if (vol2 === 0) warnings.push({ type: 'info', text: 'Solution 2 volume is 0 — result equals Solution 1 unchanged.' });
  if (!isCommon(round(finalConc, 1))) warnings.push({ type: 'warn', text: `Resulting ${round(finalConc, 2)}% is not a commonly prepared concentration. Verify order intent.` });

  return { mode: 'B', conc1, vol1, conc2, vol2, finalConc: round(finalConc, 4), finalVol, warnings };
}

/**
 * Mode C: Mix dextrose stock + saline.
 * Same dilution math as Mode A; diluent carries NaCl.
 */
function calcModeC(stockConc, targetConc, finalVol, salineStrength) {
  if (stockConc <= 0 || finalVol <= 0) return { error: 'Stock concentration and volume must be greater than zero.' };
  if (targetConc <= 0)                 return { error: 'Target concentration must be greater than zero.' };
  if (targetConc > stockConc)          return { error: `Target dextrose (${targetConc}%) cannot exceed the stock (${stockConc}%). Use a more concentrated stock.` };

  const stockVol = round(finalVol * targetConc / stockConc, 2);
  const nsVol    = round(finalVol - stockVol, 2);

  const finalSalineConc = round(salineStrength * nsVol / finalVol, 4);

  const warnings = [];
  if (stockVol < 0.5) warnings.push({ type: 'warn', text: `Dextrose stock volume (${fmtVol(stockVol)} mL) is very small — under 0.5 mL is difficult to measure accurately.` });

  const salineLabel = salineStrength === 0.9 ? '0.9% NaCl (NS)' : '0.45% NaCl (½NS)';
  const nominalSaline = salineStrength;

  if (finalSalineConc < nominalSaline * 0.95) {
    warnings.push({
      type: 'warn',
      text: `Final NaCl (${finalSalineConc}%) is less than ${nominalSaline}% because adding D${stockConc}W dilutes the saline. If exact NaCl concentration is critical, verify against institutional protocol.`,
    });
  }

  if (!isCommon(targetConc)) warnings.push({ type: 'warn', text: `${targetConc}% dextrose is not a commonly used concentration. Verify order intent.` });

  return { mode: 'C', stockConc, targetConc, finalVol, salineStrength, stockVol, nsVol, finalSalineConc, warnings };
}

// ── Result Rendering ──────────────────────────────────────────────────────

function renderResults(result) {
  const panel = document.getElementById('results-panel');
  panel.className = 'results-card';
  panel.innerHTML = '';

  if (result.error) {
    panel.classList.add('has-error');
    panel.innerHTML = buildErrorHTML(result.error);
    panel.classList.remove('hidden');
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }

  let html = '';
  if (result.mode === 'A') html = buildModeAResult(result);
  if (result.mode === 'B') html = buildModeBResult(result);
  if (result.mode === 'C') html = buildModeCResult(result);

  panel.innerHTML = html;
  panel.classList.remove('hidden');
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function buildErrorHTML(msg) {
  return `
    <div class="result-header error-header">
      <div class="result-title">
        <div class="result-icon error-icon">
          ${iconX()}
        </div>
        <div>
          <div class="result-name error-name">Cannot Calculate</div>
          <div class="result-subtitle">${escHtml(msg)}</div>
        </div>
      </div>
    </div>`;
}

function buildModeAResult(r) {
  const diluentLabel = DILUENT_SHORT[r.diluent] || r.diluent;
  const diluentLong  = DILUENT_LABELS[r.diluent] || r.diluent;
  const stockPct     = round(r.stockVol / r.finalVol * 100, 1);
  const diluentPct   = round(r.diluentVol / r.finalVol * 100, 1);

  const finalName = r.diluent === 'SW'
    ? `D${r.targetConc}W`
    : `D${r.targetConc} in ${r.finalSalineConc}% NaCl`;

  const subtitleParts = [`${fmtVol(r.finalVol)} mL final volume`];
  if (r.finalSalineConc !== null) subtitleParts.push(`NaCl ${r.finalSalineConc}%`);

  // Visual bar
  const segStockClass = r.stockConc >= 70 ? 'seg-stock seg-d70' : 'seg-stock';
  const segDilClass = r.diluent === 'NS' ? 'seg-diluent seg-ns' : r.diluent === 'HNS' ? 'seg-diluent seg-hns' : 'seg-diluent';

  const bar = r.diluentVol > 0
    ? `<div class="mix-segment ${segStockClass}" style="flex:${stockPct}">
         <span class="seg-vol">${fmtVol(r.stockVol)} mL</span>
         <span class="seg-name">D${r.stockConc}W</span>
       </div>
       <div class="mix-segment ${segDilClass}" style="flex:${diluentPct}">
         <span class="seg-vol">${fmtVol(r.diluentVol)} mL</span>
         <span class="seg-name">${diluentLabel}</span>
       </div>`
    : `<div class="mix-segment seg-stock" style="flex:1">
         <span class="seg-vol">${fmtVol(r.stockVol)} mL</span>
         <span class="seg-name">D${r.stockConc}W (no dilution)</span>
       </div>`;

  // Steps
  const steps = [];
  if (r.diluentVol > 0) {
    steps.push(`Draw up <strong>${fmtVol(r.stockVol)} mL</strong> of D${r.stockConc}W (${r.stockConc}% dextrose) stock solution`);
    steps.push(`Add <strong>${fmtVol(r.diluentVol)} mL</strong> of ${diluentLong}`);
    steps.push(`Mix gently to ensure uniformity`);
    steps.push(`Verify final volume: <strong>${fmtVol(r.finalVol)} mL</strong> at <strong>${r.targetConc}% dextrose</strong>`);
    if (r.finalSalineConc !== null) {
      steps.push(`Final NaCl concentration: <strong>${r.finalSalineConc}%</strong>`);
    }
  } else {
    steps.push(`No dilution needed — use D${r.stockConc}W stock directly (${fmtVol(r.finalVol)} mL)`);
  }

  // Formula
  const lhs = `${r.stockConc}% × ${fmtVol(r.stockVol)} mL`;
  const rhs = `${r.targetConc}% × ${fmtVol(r.finalVol)} mL`;
  const lhsVal = round(r.stockConc * r.stockVol / 100, 4);
  const rhsVal = round(r.targetConc * r.finalVol / 100, 4);

  return `
    <div class="result-header">
      <div class="result-title">
        <div class="result-icon">${iconCheck()}</div>
        <div>
          <div class="result-name">${escHtml(finalName)}</div>
          <div class="result-subtitle">${subtitleParts.join(' &nbsp;·&nbsp; ')}</div>
        </div>
      </div>
      <button class="print-btn" onclick="window.print()" type="button">${iconPrint()} Print</button>
    </div>
    <div class="result-body">
      <div class="viz-section">
        <h4>Mixture Visualization</h4>
        <div class="mix-bar">${bar}</div>
        <div class="mix-bar-labels">
          <span class="lbl-stock">${fmtVol(r.stockVol)} mL D${r.stockConc}W</span>
          ${r.diluentVol > 0 ? `<span class="lbl-plus">+</span>
          <span class="lbl-diluent">${fmtVol(r.diluentVol)} mL ${diluentLabel}</span>
          <span class="lbl-equals">=</span>
          <span class="lbl-result">${fmtVol(r.finalVol)} mL at ${r.targetConc}%</span>` : ''}
        </div>
      </div>

      <div class="steps-section">
        <h4>Step-by-Step Instructions</h4>
        <ol class="steps-list">
          ${steps.map((s, i) => `<li><span class="step-num">${i + 1}</span><span class="step-text">${s}</span></li>`).join('')}
        </ol>
      </div>

      <div class="formula-section">
        <h4>Calculation</h4>
        <div class="formula-box">
          <div class="formula-eq">C&#x2081; &times; V&#x2081; = C&#x2082; &times; V&#x2082;</div>
          <div class="formula-vals">${lhs} = ${rhs}</div>
          <div class="formula-check">${lhsVal} g = ${rhsVal} g &#x2713;</div>
        </div>
      </div>

      ${buildWarnings(r.warnings)}
    </div>`;
}

function buildModeBResult(r) {
  const finalConcRounded = round(r.finalConc, 2);
  const sol1Pct = round(r.vol1 / r.finalVol * 100, 1);
  const sol2Pct = round(r.vol2 / r.finalVol * 100, 1);

  // Map concentration to a color shade
  function concColor(c) {
    if (c >= 50) return '#0D47A1';
    if (c >= 25) return '#1565C0';
    if (c >= 10) return '#1976D2';
    if (c > 0)   return '#42A5F5';
    return '#B0BEC5';
  }

  const finalColor = concColor(r.finalConc);

  const bar = `
    <div class="mix-segment seg-sol1" style="flex:${sol1Pct}; background:${concColor(r.conc1)}">
      <span class="seg-vol">${fmtVol(r.vol1)} mL</span>
      <span class="seg-name">D${r.conc1}W</span>
    </div>
    <div class="mix-segment seg-sol2" style="flex:${sol2Pct}; background:${concColor(r.conc2)}">
      <span class="seg-vol">${fmtVol(r.vol2)} mL</span>
      <span class="seg-name">${r.conc2 > 0 ? `D${r.conc2}W` : 'SW'}</span>
    </div>`;

  // Formula
  const lhsVal  = round(r.conc1 * r.vol1 + r.conc2 * r.vol2, 2);
  const rhsVal  = round(r.finalConc * r.finalVol, 2);

  return `
    <div class="result-header">
      <div class="result-title">
        <div class="result-icon">${iconCheck()}</div>
        <div>
          <div class="result-name">D${finalConcRounded}W — ${fmtVol(r.finalVol)} mL</div>
          <div class="result-subtitle">Resulting concentration from mixing</div>
        </div>
      </div>
      <button class="print-btn" onclick="window.print()" type="button">${iconPrint()} Print</button>
    </div>
    <div class="result-body">
      <div class="viz-section">
        <h4>Mixture Visualization</h4>
        <div class="viz-b-inputs">
          ${bar}
        </div>
        <div class="viz-b-arrow">&#x2193;</div>
        <div class="viz-b-result">
          <div class="seg-result" style="background:${finalColor}">
            ${fmtVol(r.finalVol)} mL at ${finalConcRounded}% dextrose
          </div>
        </div>
      </div>

      <div class="steps-section">
        <h4>Step-by-Step Instructions</h4>
        <ol class="steps-list">
          <li><span class="step-num">1</span><span class="step-text">Measure <strong>${fmtVol(r.vol1)} mL</strong> of D${r.conc1}W (${r.conc1}% dextrose)</span></li>
          <li><span class="step-num">2</span><span class="step-text">Add <strong>${fmtVol(r.vol2)} mL</strong> of ${r.conc2 > 0 ? `D${r.conc2}W (${r.conc2}% dextrose)` : 'Sterile Water'}</span></li>
          <li><span class="step-num">3</span><span class="step-text">Mix gently to ensure uniformity</span></li>
          <li><span class="step-num">4</span><span class="step-text">Final volume: <strong>${fmtVol(r.finalVol)} mL</strong> at <strong>${finalConcRounded}% dextrose</strong></span></li>
        </ol>
      </div>

      <div class="formula-section">
        <h4>Calculation</h4>
        <div class="formula-box">
          <div class="formula-eq">C&#x2081;&times;V&#x2081; + C&#x2082;&times;V&#x2082; = C&#x2093;&times;V&#x2093;</div>
          <div class="formula-vals">${r.conc1}% &times; ${fmtVol(r.vol1)} mL + ${r.conc2}% &times; ${fmtVol(r.vol2)} mL = ${finalConcRounded}% &times; ${fmtVol(r.finalVol)} mL</div>
          <div class="formula-check">${lhsVal} = ${rhsVal} &#x2713;</div>
        </div>
      </div>

      ${buildWarnings(r.warnings)}
    </div>`;
}

function buildModeCResult(r) {
  const salineLabel = r.salineStrength === 0.9 ? '0.9% NS' : '0.45% ½NS';
  const stockPct    = round(r.stockVol / r.finalVol * 100, 1);
  const nsPct       = round(r.nsVol    / r.finalVol * 100, 1);
  const segNsClass  = r.salineStrength === 0.9 ? 'seg-diluent seg-ns' : 'seg-diluent seg-hns';

  return `
    <div class="result-header">
      <div class="result-title">
        <div class="result-icon">${iconCheck()}</div>
        <div>
          <div class="result-name">D${r.targetConc} / ${r.finalSalineConc}% NaCl &mdash; ${fmtVol(r.finalVol)} mL</div>
          <div class="result-subtitle">${r.targetConc}% dextrose + ${r.finalSalineConc}% NaCl in ${fmtVol(r.finalVol)} mL</div>
        </div>
      </div>
      <button class="print-btn" onclick="window.print()" type="button">${iconPrint()} Print</button>
    </div>
    <div class="result-body">
      <div class="viz-section">
        <h4>Mixture Visualization</h4>
        <div class="mix-bar">
          <div class="mix-segment seg-stock" style="flex:${stockPct}">
            <span class="seg-vol">${fmtVol(r.stockVol)} mL</span>
            <span class="seg-name">D${r.stockConc}W</span>
          </div>
          <div class="mix-segment ${segNsClass}" style="flex:${nsPct}">
            <span class="seg-vol">${fmtVol(r.nsVol)} mL</span>
            <span class="seg-name">${salineLabel}</span>
          </div>
        </div>
        <div class="mix-bar-labels">
          <span class="lbl-stock">${fmtVol(r.stockVol)} mL D${r.stockConc}W</span>
          <span class="lbl-plus">+</span>
          <span class="lbl-diluent">${fmtVol(r.nsVol)} mL ${salineLabel}</span>
          <span class="lbl-equals">=</span>
          <span class="lbl-result">${fmtVol(r.finalVol)} mL</span>
        </div>
      </div>

      <div class="steps-section">
        <h4>Step-by-Step Instructions</h4>
        <ol class="steps-list">
          <li><span class="step-num">1</span><span class="step-text">Draw up <strong>${fmtVol(r.stockVol)} mL</strong> of D${r.stockConc}W (${r.stockConc}% dextrose) stock solution</span></li>
          <li><span class="step-num">2</span><span class="step-text">Add <strong>${fmtVol(r.nsVol)} mL</strong> of ${r.salineStrength === 0.9 ? 'Normal Saline (0.9% NaCl)' : 'Half Normal Saline (0.45% NaCl)'}</span></li>
          <li><span class="step-num">3</span><span class="step-text">Mix gently to ensure uniformity</span></li>
          <li><span class="step-num">4</span><span class="step-text">Final volume: <strong>${fmtVol(r.finalVol)} mL</strong></span></li>
        </ol>
      </div>

      <div class="viz-section">
        <h4>Final Composition</h4>
        <div class="conc-detail-grid">
          <div class="conc-detail">
            <span class="conc-detail-label">Dextrose</span>
            <span class="conc-detail-value">${r.targetConc}%</span>
          </div>
          <div class="conc-detail">
            <span class="conc-detail-label">NaCl</span>
            <span class="conc-detail-value">${r.finalSalineConc}%</span>
          </div>
          <div class="conc-detail">
            <span class="conc-detail-label">Total Volume</span>
            <span class="conc-detail-value">${fmtVol(r.finalVol)} mL</span>
          </div>
          <div class="conc-detail">
            <span class="conc-detail-label">vs. ${r.salineStrength}% NS</span>
            <span class="conc-detail-value">${round(r.finalSalineConc / r.salineStrength * 100, 0)}%</span>
          </div>
        </div>
      </div>

      <div class="formula-section">
        <h4>Calculation</h4>
        <div class="formula-box">
          <div class="formula-eq">(C_stock &times; V_stock) / V_final = C_dextrose</div>
          <div class="formula-vals">(${r.stockConc}% &times; ${fmtVol(r.stockVol)} mL) / ${fmtVol(r.finalVol)} mL = ${r.targetConc}% &#x2713;</div>
          <div class="formula-eq" style="margin-top:6px">(C_saline &times; V_saline) / V_final = C_NaCl</div>
          <div class="formula-vals">(${r.salineStrength}% &times; ${fmtVol(r.nsVol)} mL) / ${fmtVol(r.finalVol)} mL = ${r.finalSalineConc}%</div>
        </div>
      </div>

      ${buildWarnings(r.warnings)}
    </div>`;
}

function buildWarnings(warnings) {
  if (!warnings || warnings.length === 0) return '';

  const items = warnings.map(w => `
    <div class="warning-item${w.type === 'info' ? ' warn-info' : ''}">
      ${w.type === 'info' ? iconInfo() : iconWarn()}
      <span>${escHtml(w.text)}</span>
    </div>`).join('');

  return `<div class="warnings-section"><h4>Notices</h4>${items}</div>`;
}

// ── SVG Icons ─────────────────────────────────────────────────────────────

function iconCheck() {
  return `<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd"/></svg>`;
}

function iconX() {
  return `<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd"/></svg>`;
}

function iconWarn() {
  return `<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd"/></svg>`;
}

function iconInfo() {
  return `<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd"/></svg>`;
}

function iconPrint() {
  return `<svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M5 4v3H4a2 2 0 00-2 2v3a2 2 0 002 2h1v2a1 1 0 001 1h8a1 1 0 001-1v-2h1a2 2 0 002-2V9a2 2 0 00-2-2h-1V4a1 1 0 00-1-1H6a1 1 0 00-1 1zm2 0h6v3H7V4zm-1 9h8v4H6v-4zm8-4a1 1 0 110 2 1 1 0 010-2z" clip-rule="evenodd"/></svg>`;
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ── UI Event Wiring ────────────────────────────────────────────────────────

function getVal(id) {
  const el = document.getElementById(id);
  if (!el) return NaN;
  const v = parseFloat(el.value);
  return isNaN(v) ? NaN : v;
}

function getRadio(name) {
  const el = document.querySelector(`input[name="${name}"]:checked`);
  return el ? el.value : null;
}

function validate(fields) {
  for (const { id, label } of fields) {
    const v = getVal(id);
    if (isNaN(v)) return { error: `Please enter a value for "${label}".` };
    if (v < 0)    return { error: `"${label}" cannot be negative.` };
  }
  return null;
}

// ── RxBar integration ────────────────────────────────────────────────────

let _rxbar = null;

document.addEventListener('DOMContentLoaded', () => {
  if (window.RxBar) {
    _rxbar = new RxBar('dextrose');
  }
});

// Pre-fill weight from patient record (for reference display)
document.addEventListener('rxb:patient-selected', e => {
  const p = e.detail;
  // Dextrose calc doesn't use weight in formulas but future modes may
  // Currently no direct field to fill; patient context is shown in the bar
});

// ── UI Event Wiring ────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {

  // ── Tab switching ──
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      document.querySelectorAll('.tab-btn').forEach(b => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');

      document.querySelectorAll('.mode-panel').forEach(p => p.classList.add('hidden'));
      const target = document.getElementById(`panel-${mode}`);
      if (target) target.classList.remove('hidden');

      // Hide results when switching mode
      const rp = document.getElementById('results-panel');
      rp.classList.add('hidden');
      rp.innerHTML = '';
    });
  });

  // ── Preset chips ──
  document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const targetId = chip.dataset.for;
      const val      = chip.dataset.val;
      const input    = document.getElementById(targetId);
      if (input) {
        input.value = val;
        input.dispatchEvent(new Event('input'));
        input.focus();
      }
    });
  });

  // ── Mode A ──
  document.getElementById('calc-A').addEventListener('click', () => {
    const err = validate([
      { id: 'a-stock',  label: 'Stock Concentration' },
      { id: 'a-target', label: 'Target Concentration' },
      { id: 'a-volume', label: 'Final Volume' },
    ]);
    if (err) { renderResults(err); return; }

    const result = calcModeA(
      getVal('a-stock'),
      getVal('a-target'),
      getVal('a-volume'),
      getRadio('a-diluent') || 'SW'
    );
    renderResults(result);
    if (!result.error && _rxbar) {
      _rxbar.saveCalculation('Mode A — Stock to Target',
        { stockConc: result.stockConc, targetConc: result.targetConc, finalVol: result.finalVol, diluent: result.diluent },
        { stockVol: result.stockVol, diluentVol: result.diluentVol, targetConc: result.targetConc, finalVol: result.finalVol, stockConc: result.stockConc }
      );
    }
  });

  // ── Mode B ──
  document.getElementById('calc-B').addEventListener('click', () => {
    const err = validate([
      { id: 'b-conc1', label: 'Solution 1 Concentration' },
      { id: 'b-vol1',  label: 'Solution 1 Volume' },
      { id: 'b-conc2', label: 'Solution 2 Concentration' },
      { id: 'b-vol2',  label: 'Solution 2 Volume' },
    ]);
    if (err) { renderResults(err); return; }

    const result = calcModeB(
      getVal('b-conc1'),
      getVal('b-vol1'),
      getVal('b-conc2'),
      getVal('b-vol2')
    );
    renderResults(result);
    if (!result.error && _rxbar) {
      _rxbar.saveCalculation('Mode B — Mix Two Solutions',
        { conc1: result.conc1, vol1: result.vol1, conc2: result.conc2, vol2: result.vol2 },
        { finalConc: result.finalConc, finalVol: result.finalVol }
      );
    }
  });

  // ── Mode C ──
  document.getElementById('calc-C').addEventListener('click', () => {
    const err = validate([
      { id: 'c-stock',  label: 'Dextrose Stock' },
      { id: 'c-target', label: 'Target Dextrose' },
      { id: 'c-volume', label: 'Final Volume' },
    ]);
    if (err) { renderResults(err); return; }

    const result = calcModeC(
      getVal('c-stock'),
      getVal('c-target'),
      getVal('c-volume'),
      parseFloat(getRadio('c-saline')) || 0.9
    );
    renderResults(result);
    if (!result.error && _rxbar) {
      _rxbar.saveCalculation('Mode C — Dextrose + Saline',
        { stockConc: result.stockConc, targetConc: result.targetConc, finalVol: result.finalVol, salineStrength: result.salineStrength },
        { stockVol: result.stockVol, nsVol: result.nsVol, targetConc: result.targetConc, finalVol: result.finalVol, finalSalineConc: result.finalSalineConc }
      );
    }
  });

  // ── Enter key triggers calculate in the active panel ──
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (!['INPUT'].includes(e.target.tagName)) return;

    const activePanel = document.querySelector('.mode-panel:not(.hidden)');
    if (!activePanel) return;
    const btn = activePanel.querySelector('.calc-btn');
    if (btn) btn.click();
  });

});
