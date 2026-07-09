const fields = {
  planName: document.getElementById("planName"),
  annualPremium: document.getElementById("annualPremium"),
  premiumFrequency: document.getElementById("premiumFrequency"),
  coverage: document.getElementById("coverage"),
  payYears: document.getElementById("payYears"),
  termYears: document.getElementById("termYears"),
  maturity: document.getElementById("maturity"),
  taxRate: document.getElementById("taxRate"),
  taxCap: document.getElementById("taxCap"),
  paymentTiming: document.getElementById("paymentTiming")
};

const outputs = {
  summaryTitle: document.getElementById("summaryTitle"),
  monthlyPremium: document.getElementById("monthlyPremium"),
  premiumModeText: document.getElementById("premiumModeText"),
  totalPaid: document.getElementById("totalPaid"),
  maturityValue: document.getElementById("maturityValue"),
  gainText: document.getElementById("gainText"),
  irrValue: document.getElementById("irrValue"),
  taxIrrValue: document.getElementById("taxIrrValue"),
  payRange: document.getElementById("payRange"),
  freeRange: document.getElementById("freeRange"),
  finalYear: document.getElementById("finalYear"),
  payDescription: document.getElementById("payDescription"),
  finalDescription: document.getElementById("finalDescription"),
  yearRows: document.getElementById("yearRows"),
  salesScript: document.getElementById("salesScript"),
  printSalesScript: document.getElementById("printSalesScript"),
  surrenderInputs: document.getElementById("surrenderInputs"),
  pdfUpload: document.getElementById("pdfUpload"),
  pdfStatus: document.getElementById("pdfStatus"),
  toast: document.getElementById("toast")
};

if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

const defaultSurrender = {
  1: 0,
  5: 73800,
  10: 205800,
  11: 234000,
  12: 263700,
  13: 294600,
  14: 327000,
  15: 360600,
  16: 376800,
  17: 393900,
  18: 411900,
  19: 430500,
  20: 450000
};

let surrenderValues = { ...defaultSurrender };

const formatter = new Intl.NumberFormat("th-TH", {
  maximumFractionDigits: 0
});

function money(value) {
  return `${formatter.format(Math.round(Number(value) || 0))} บาท`;
}

function pct(value) {
  if (!Number.isFinite(value)) return "-";
  return `${(value * 100).toFixed(2)}%`;
}

function readNumber(input) {
  return Number(input.value) || 0;
}

function premiumFrequencyLabel(paymentsPerYear) {
  const labels = {
    12: "ต่อเดือน",
    4: "ต่อ 3 เดือน",
    2: "ต่อ 6 เดือน",
    1: "ต่อ 1 ปี"
  };
  return labels[paymentsPerYear] || "ตามงวด";
}

function getSurrenderInputYears(termYears) {
  const years = new Set([1, 5]);
  for (let year = 10; year <= Math.max(10, termYears); year += 1) {
    years.add(year);
  }
  return [...years].filter((year) => year <= Math.max(1, termYears)).sort((a, b) => a - b);
}

function ensureSurrenderYears(termYears) {
  const next = {};
  getSurrenderInputYears(termYears).forEach((year) => {
    if (surrenderValues[year] !== undefined) {
      next[year] = surrenderValues[year];
    } else {
      next[year] = Math.round(interpolate(surrenderValues, year)) || "";
    }
  });

  const currentKeys = Object.keys(surrenderValues).map(Number).sort((a, b) => a - b).join(",");
  const nextKeys = Object.keys(next).map(Number).sort((a, b) => a - b).join(",");
  surrenderValues = next;
  return currentKeys !== nextKeys;
}

function parseMoney(value) {
  if (!value) return 0;
  return Number(String(value).replace(/[^\d.-]/g, "")) || 0;
}

function setPdfStatus(message, isError = false) {
  outputs.pdfStatus.innerHTML = message;
  outputs.pdfStatus.classList.toggle("error", isError);
}

function buildCashflows({ annualPremium, payYears, termYears, maturity, taxRate = 0, taxCap = 0, paymentTiming = "beginning", surrenderAt = null }) {
  const years = surrenderAt || termYears;
  const flows = Array.from({ length: years + 1 }, () => 0);

  for (let paymentNo = 1; paymentNo <= Math.min(payYears, years); paymentNo += 1) {
    const index = paymentTiming === "beginning" ? paymentNo - 1 : paymentNo;
    let outflow = -annualPremium;
    if (taxRate > 0) {
      const taxSaving = Math.min(annualPremium, taxCap) * (taxRate / 100);
      outflow += taxSaving;
    }
    flows[index] += outflow;
  }

  if (surrenderAt) {
    flows[years] += getSurrenderValue(surrenderAt, termYears, maturity);
  } else {
    flows[termYears] += maturity;
  }

  return flows;
}

function npv(rate, flows) {
  return flows.reduce((sum, flow, index) => sum + flow / Math.pow(1 + rate, index), 0);
}

function irr(flows) {
  const hasPositive = flows.some((flow) => flow > 0);
  const hasNegative = flows.some((flow) => flow < 0);
  if (!hasPositive || !hasNegative) return NaN;

  let low = -0.9999;
  let high = 1;
  let lowNpv = npv(low, flows);
  let highNpv = npv(high, flows);

  while (lowNpv * highNpv > 0 && high < 100) {
    high *= 2;
    highNpv = npv(high, flows);
  }

  if (lowNpv * highNpv > 0) return NaN;

  for (let i = 0; i < 120; i += 1) {
    const mid = (low + high) / 2;
    const midNpv = npv(mid, flows);
    if (Math.abs(midNpv) < 0.00001) return mid;
    if (lowNpv * midNpv <= 0) {
      high = mid;
      highNpv = midNpv;
    } else {
      low = mid;
      lowNpv = midNpv;
    }
  }

  return (low + high) / 2;
}

function interpolate(points, year) {
  if (points[year] !== undefined) return Number(points[year]) || 0;

  const sorted = Object.keys(points)
    .map(Number)
    .sort((a, b) => a - b);

  const before = sorted.filter((point) => point < year).pop();
  const after = sorted.find((point) => point > year);

  if (before === undefined && after === undefined) return 0;
  if (before === undefined) return Number(points[after]) || 0;
  if (after === undefined) return Number(points[before]) || 0;

  const ratio = (year - before) / (after - before);
  return (Number(points[before]) || 0) + ratio * ((Number(points[after]) || 0) - (Number(points[before]) || 0));
}

function getSurrenderValue(year, termYears, maturity) {
  if (year >= termYears) return Number(fields.maturity.value) || maturity;
  return interpolate(surrenderValues, year);
}

function getInputs() {
  const payYears = Math.max(1, Math.round(readNumber(fields.payYears)));
  const termYears = Math.max(payYears, Math.round(readNumber(fields.termYears)));
  const premiumPerPayment = readNumber(fields.annualPremium);
  const paymentsPerYear = Number(fields.premiumFrequency.value) || 1;

  return {
    planName: fields.planName.value.trim() || "แบบประกัน",
    premiumPerPayment,
    paymentsPerYear,
    annualPremium: premiumPerPayment * paymentsPerYear,
    coverage: readNumber(fields.coverage),
    payYears,
    termYears,
    maturity: readNumber(fields.maturity),
    taxRate: readNumber(fields.taxRate),
    taxCap: readNumber(fields.taxCap),
    paymentTiming: fields.paymentTiming.value
  };
}

function renderSurrenderInputs() {
  outputs.surrenderInputs.innerHTML = "";
  Object.keys(surrenderValues)
    .map(Number)
    .sort((a, b) => a - b)
    .forEach((year) => {
      const row = document.createElement("div");
      row.className = "surrender-row";
      row.innerHTML = `
        <span>ปี ${year}</span>
        <label>
          มูลค่าเวนคืน
          <input data-year="${year}" type="number" min="0" value="${surrenderValues[year]}" />
        </label>
      `;
      outputs.surrenderInputs.appendChild(row);
    });

  outputs.surrenderInputs.querySelectorAll("input").forEach((input) => {
    input.addEventListener("input", () => {
      surrenderValues[Number(input.dataset.year)] = Number(input.value) || 0;
      update();
    });
  });
}

async function extractPdfText(file) {
  if (!window.pdfjsLib) {
    throw new Error("ไม่พบ PDF.js กรุณาเชื่อมต่ออินเทอร์เน็ตแล้วเปิดหน้านี้ใหม่ หรือทำเวอร์ชัน offline bundle");
  }

  const bytes = await file.arrayBuffer();
  const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
  const pages = [];

  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
    const page = await pdf.getPage(pageNo);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => item.str)
      .join(" ")
      .replace(/\s+/g, " ");
    pages.push(text);
  }

  return pages.join("\n");
}

function extractFirstMoneyAfter(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return parseMoney(match[1] || match[2]);
  }
  return 0;
}

function moneyCandidates(text) {
  const matches = text.match(/[\d,]{5,}/g) || [];
  return matches
    .map(parseMoney)
    .filter((value) => value > 0);
}

function extractMaturityValue(text, coverage) {
  const clean = text.replace(/\u00a0/g, " ").replace(/\s+/g, " ");

  const benefitSectionMatch = clean.match(/กรณีครบกำหนดสัญญา(.{0,700}?)(?:กรณีเสียชีวิต|ผลประโยชน์ความคุ้มครองเพิ่มเติม|ข้อยกเว้น|$)/);
  if (benefitSectionMatch) {
    const candidates = moneyCandidates(benefitSectionMatch[1])
      .filter((value) => !coverage || value >= coverage * 0.5)
      .sort((a, b) => b - a);
    if (candidates.length) return candidates[0];
  }

  const percentMatch = clean.match(/รับเงินครบกำหนดสัญญา\s*(\d{2,3})\s*%|ครบกำหนดสัญญา\s*(\d{2,3})\s*%|ครบสัญญา\s*(\d{2,3})\s*%/);
  const maturityPercent = percentMatch ? Number(percentMatch[1] || percentMatch[2] || percentMatch[3]) : 0;
  if (coverage && maturityPercent) {
    return Math.round(coverage * maturityPercent / 100);
  }

  const directMatch = clean.match(/รับเงินครบกำหนดสัญญา(?![^ต]{0,80}ตาราง)[^\d]{0,120}([\d,]{5,})|เงินครบสัญญา(?![^ต]{0,80}ตาราง)[^\d]{0,120}([\d,]{5,})/);
  if (directMatch) {
    const value = parseMoney(directMatch[1] || directMatch[2]);
    if (!coverage || value >= coverage * 0.5) return value;
  }

  return 0;
}

function extractSurrenderValues(text) {
  const values = {};
  const tableSections = [];
  const headingPattern = /สิ้นปีกรมธรรม์|เงินค่าเวนคืน/g;
  let headingMatch;

  while ((headingMatch = headingPattern.exec(text)) !== null) {
    const start = headingMatch.index;
    const tail = text.slice(start);
    const endMatch = tail.match(/หมายเหตุ|ข้อยกเว้น|PrivacyPolicy|ผลประโยชน์ตามกรมธรรม์/);
    tableSections.push(tail.slice(0, endMatch ? endMatch.index : 3000));
  }

  const source = tableSections.length ? tableSections.join("\n") : text;
  const lines = source
    .split(/\n|(?=\s(?:1[0-9]|20|[1-9])\s+[\d,]{2,})/g)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const match = line.match(/^(?:ปี\s*)?(\d{1,2})\s+([\d,]{2,})(?:\s|$)/);
    if (!match) continue;

    const year = Number(match[1]);
    const amount = parseMoney(match[2]);
    if (year < 1 || year > 99 || amount <= 0) continue;

    // Company PDFs often contain both per-1,000 tables and actual sum-assured tables.
    // Keep the larger first money value for each year, which normally represents the actual policy amount.
    if (!values[year] || amount > values[year]) {
      values[year] = amount;
    }
  }

  return values;
}

function parseInsurancePdfText(text, fileName) {
  const clean = text.replace(/\u00a0/g, " ").replace(/\s+/g, " ");
  const detected = {};

  const planMatch = clean.match(/แบบ\s*([ก-๙A-Za-z0-9\s.-]{2,50}?\d{1,2}\s*\/\s*\d{1,2})/);
  if (planMatch) detected.planName = planMatch[1].replace(/\s+/g, " ").trim();
  else detected.planName = fileName.replace(/\.pdf$/i, "");

  const termPayMatch = detected.planName.match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
  if (termPayMatch) {
    detected.termYears = Number(termPayMatch[1]);
    detected.payYears = Number(termPayMatch[2]);
  }

  detected.coverage = extractFirstMoneyAfter(clean, [
    /จำนวนเงินเอาประกันภัย[^\d]{0,80}([\d,]{5,})/,
    /ทุนประกัน[^\d]{0,80}([\d,]{5,})/,
    /ความคุ้มครองชีวิต[^\d]{0,80}([\d,]{5,})/
  ]);

  detected.annualPremium = extractFirstMoneyAfter(clean, [
    /รวมชำระเบี้ยประกันภัยรายปี[^\d]{0,40}([\d,]{3,})/,
    /เบี้ยประกันภัยปีละ[^\d]{0,40}([\d,]{3,})/,
    /เบี้ยประกันภัย[^\d]{0,40}ปีละ[^\d]{0,40}([\d,]{3,})/
  ]);

  detected.maturity = extractMaturityValue(text, detected.coverage);

  detected.surrenderValues = extractSurrenderValues(text);
  return detected;
}

function applyDetectedPdfValues(detected) {
  if (detected.planName) fields.planName.value = detected.planName;
  if (detected.annualPremium) fields.annualPremium.value = detected.annualPremium;
  fields.premiumFrequency.value = "1";
  if (detected.coverage) fields.coverage.value = detected.coverage;
  if (detected.payYears) fields.payYears.value = detected.payYears;
  if (detected.termYears) fields.termYears.value = detected.termYears;
  if (detected.maturity) fields.maturity.value = detected.maturity;

  const usefulYears = getSurrenderInputYears(Number(fields.termYears.value));
  const nextSurrender = {};
  for (const year of usefulYears) {
    if (!year) continue;
    const detectedValue = detected.surrenderValues?.[year];
    nextSurrender[year] = detectedValue || getSurrenderValue(year, Number(fields.termYears.value), Number(fields.maturity.value));
  }

  surrenderValues = nextSurrender;
  renderSurrenderInputs();
  update();
}

async function handlePdfUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    setPdfStatus(`กำลังอ่าน <strong>${file.name}</strong>...`);
    const text = await extractPdfText(file);
    const detected = parseInsurancePdfText(text, file.name);
    applyDetectedPdfValues(detected);

    const found = [
      detected.planName ? "ชื่อแบบ" : "",
      detected.annualPremium ? "เบี้ย" : "",
      detected.coverage ? "ทุนชีวิต" : "",
      detected.maturity ? "เงินครบสัญญา" : "",
      Object.keys(detected.surrenderValues || {}).length ? "ตารางเวนคืน" : ""
    ].filter(Boolean);

    setPdfStatus(`อ่าน PDF แล้ว: <strong>${found.join(", ") || "ยังจับค่าไม่ได้"}</strong><br>กรุณาตรวจตัวเลขอีกครั้งก่อนส่งให้ลูกค้า`);
  } catch (error) {
    setPdfStatus(error.message || "อ่าน PDF ไม่สำเร็จ", true);
  }
}

function drawChart(data, inputs) {
  const canvas = document.getElementById("valueChart");
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const width = rect.width;
  const height = rect.height;
  const pad = { top: 22, right: 24, bottom: 44, left: 74 };
  const chartW = width - pad.left - pad.right;
  const chartH = height - pad.top - pad.bottom;
  const maxY = Math.max(inputs.maturity, ...data.map((row) => row.paid), ...data.map((row) => row.surrender)) * 1.12 || 1;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "#dce3ec";
  ctx.lineWidth = 1;
  ctx.fillStyle = "#6b7789";
  ctx.font = "12px Arial";

  for (let i = 0; i <= 4; i += 1) {
    const y = pad.top + chartH - (chartH * i) / 4;
    const value = (maxY * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.fillText(formatter.format(Math.round(value)), 8, y + 4);
  }

  const x = (year) => pad.left + ((year - 1) / Math.max(1, inputs.termYears - 1)) * chartW;
  const y = (value) => pad.top + chartH - (value / maxY) * chartH;

  function line(key, color, widthPx = 3) {
    ctx.beginPath();
    data.forEach((row, index) => {
      const px = x(row.year);
      const py = y(row[key]);
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = widthPx;
    ctx.stroke();
  }

  line("paid", "#173a5e", 3);
  line("surrender", "#0f9f95", 3);

  ctx.strokeStyle = "#c47a12";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(x(inputs.termYears), y(0));
  ctx.lineTo(x(inputs.termYears), y(inputs.maturity));
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#c47a12";
  ctx.beginPath();
  ctx.arc(x(inputs.termYears), y(inputs.maturity), 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = "700 12px Arial";
  ctx.fillText("ครบสัญญา " + formatter.format(inputs.maturity), Math.max(pad.left, x(inputs.termYears) - 132), y(inputs.maturity) - 12);

  ctx.fillStyle = "#6b7789";
  ctx.font = "12px Arial";
  for (let year = 1; year <= inputs.termYears; year += 1) {
    if (year === 1 || year === inputs.payYears || year === inputs.termYears || year % 5 === 0) {
      ctx.fillText(String(year), x(year) - 4, height - 18);
    }
  }
}

function makeRows(inputs) {
  const rows = [];
  for (let year = 1; year <= inputs.termYears; year += 1) {
    const paid = Math.min(year, inputs.payYears) * inputs.annualPremium;
    const surrender = getSurrenderValue(year, inputs.termYears, inputs.maturity);
    const yearIrr = irr(buildCashflows({ ...inputs, surrenderAt: year }));
    rows.push({ year, paid, surrender, yearIrr });
  }
  return rows;
}

function renderTable(rows, inputs) {
  outputs.yearRows.innerHTML = rows
    .filter((row) => row.year === 1 || row.year === 5 || row.year >= 10)
    .map((row) => {
      const positive = Number.isFinite(row.yearIrr) && row.yearIrr >= 0;
      const status = row.year === inputs.termYears ? "ถือครบ" : positive ? "เริ่มเป็นบวก" : "ยังไม่คุ้มยกเลิก";
      const printKeyYear = row.year === 1 || row.year === 5 || row.year === 10 || row.year === inputs.payYears || row.year === inputs.termYears;
      return `
        <tr class="${printKeyYear ? "print-key-row" : "print-detail-row"}">
          <td>ปี ${row.year}</td>
          <td>${money(row.paid)}</td>
          <td>${money(row.surrender)}</td>
          <td class="irr-column ${positive ? "status-positive" : "status-negative"}">${pct(row.yearIrr)}</td>
          <td class="status-column ${positive ? "status-positive" : "status-negative"}">${status}</td>
        </tr>
      `;
    })
    .join("");
}

function makeScript(inputs, fullIrr, taxIrr, totalPaid, gain) {
  const timingText = inputs.paymentTiming === "beginning" ? "จ่ายต้นปี" : "จ่ายปลายปี";
  const frequencyText = premiumFrequencyLabel(inputs.paymentsPerYear);
  return `แผนนี้คือ ${inputs.planName}

จ่ายเบี้ย ${money(inputs.premiumPerPayment)} ${frequencyText} คิดเป็นเบี้ยรวมต่อปี ${money(inputs.annualPremium)} จ่ายทั้งหมด ${inputs.payYears} ปี แต่มีความคุ้มครองรวม ${inputs.termYears} ปี

ถ้าถือครบสัญญา ลูกค้าจะได้รับเงินครบสัญญา ${money(inputs.maturity)} จากเบี้ยรวม ${money(totalPaid)} ส่วนต่างเงินครบสัญญาประมาณ ${money(gain)}

ถ้ามองเป็นผลตอบแทนจากกระแสเงินสด IRR ถือครบอยู่ที่ประมาณ ${pct(fullIrr)} ต่อปี โดยใช้สมมติฐาน ${timingText}${inputs.taxRate > 0 ? ` และหากรวมผลประหยัดภาษีตามสมมติฐาน จะอยู่ที่ประมาณ ${pct(taxIrr)} ต่อปี` : ""}

จุดสำคัญคือแผนนี้ควรถือยาวจนถึงครบสัญญา เพราะถ้ายกเลิกช่วงต้น มูลค่าเวนคืนอาจต่ำกว่าเบี้ยที่จ่ายไป และ IRR ช่วงต้นมักติดลบ

ระหว่างทางยังมีความคุ้มครองชีวิต ${money(inputs.coverage)} ตามเงื่อนไขกรมธรรม์ จึงควรพิจารณาทั้งผลตอบแทน ความคุ้มครอง และความสามารถในการจ่ายเบี้ยต่อเนื่อง`;
}

function update() {
  const isEmptyForm = !fields.planName.value.trim()
    && !fields.annualPremium.value
    && !fields.coverage.value
    && !fields.payYears.value
    && !fields.termYears.value
    && !fields.maturity.value;

  if (isEmptyForm) {
    renderEmptyState();
    return;
  }

  const inputs = getInputs();
  const rerenderSurrenderInputs = ensureSurrenderYears(inputs.termYears);
  fields.termYears.value = inputs.termYears;

  const totalPaid = inputs.annualPremium * inputs.payYears;
  const gain = inputs.maturity - totalPaid;
  const fullIrr = irr(buildCashflows(inputs));
  const taxIrr = irr(buildCashflows({ ...inputs, taxRate: inputs.taxRate, taxCap: inputs.taxCap }));
  const rows = makeRows(inputs);

  outputs.summaryTitle.textContent = inputs.planName;
  outputs.monthlyPremium.textContent = money(inputs.premiumPerPayment);
  outputs.premiumModeText.textContent = `${premiumFrequencyLabel(inputs.paymentsPerYear)} | ต่อปี ${money(inputs.annualPremium)}`;
  outputs.totalPaid.textContent = money(totalPaid);
  outputs.maturityValue.textContent = money(inputs.maturity);
  outputs.gainText.textContent = `ส่วนต่าง ${money(gain)}`;
  outputs.irrValue.textContent = pct(fullIrr);
  outputs.taxIrrValue.textContent = inputs.taxRate > 0 ? `หลังภาษี ${pct(taxIrr)}` : "หลังภาษี: ยังไม่ใส่";
  outputs.payRange.textContent = `ปี 1-${inputs.payYears}`;
  outputs.freeRange.textContent = inputs.termYears > inputs.payYears ? `ปี ${inputs.payYears + 1}-${inputs.termYears}` : "ไม่มีช่วงปลอดเบี้ย";
  outputs.finalYear.textContent = `ปี ${inputs.termYears}`;
  outputs.payDescription.textContent = `จ่าย ${money(inputs.premiumPerPayment)} ${premiumFrequencyLabel(inputs.paymentsPerYear)}`;
  outputs.finalDescription.textContent = `รับ ${money(inputs.maturity)}`;
  const script = makeScript(inputs, fullIrr, taxIrr, totalPaid, gain);
  outputs.salesScript.value = script;
  outputs.printSalesScript.textContent = script;

  if (rerenderSurrenderInputs) renderSurrenderInputs();
  renderTable(rows, inputs);
  drawChart(rows, inputs);
}

function clearChart() {
  const canvas = document.getElementById("valueChart");
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function renderEmptyState() {
  outputs.summaryTitle.textContent = "ยังไม่ได้เลือกแบบประกัน";
  outputs.monthlyPremium.textContent = "-";
  outputs.premiumModeText.textContent = "ตามความถี่ชำระเบี้ย";
  outputs.totalPaid.textContent = "-";
  outputs.maturityValue.textContent = "-";
  outputs.gainText.textContent = "ส่วนต่าง -";
  outputs.irrValue.textContent = "-";
  outputs.taxIrrValue.textContent = "หลังภาษี -";
  outputs.payRange.textContent = "ปี -";
  outputs.freeRange.textContent = "ปี -";
  outputs.finalYear.textContent = "ปี -";
  outputs.payDescription.textContent = "รอกรอกข้อมูล";
  outputs.finalDescription.textContent = "รอกรอกข้อมูล";
  outputs.yearRows.innerHTML = "";
  outputs.salesScript.value = "";
  outputs.printSalesScript.textContent = "";
  clearChart();
}

function resetDefaults() {
  fields.planName.value = "";
  fields.annualPremium.value = "";
  fields.premiumFrequency.value = "1";
  fields.coverage.value = "";
  fields.payYears.value = "";
  fields.termYears.value = "";
  fields.maturity.value = "";
  fields.taxRate.value = "";
  fields.taxCap.value = "";
  fields.paymentTiming.value = "beginning";
  outputs.pdfUpload.value = "";
  setPdfStatus("ยังไม่ได้เลือกไฟล์");
  surrenderValues = { 1: "", 5: "", 10: "", 11: "", 12: "", 13: "", 14: "", 15: "", 16: "", 17: "", 18: "", 19: "", 20: "" };
  renderSurrenderInputs();
  renderEmptyState();
}

Object.values(fields).forEach((input) => input.addEventListener("input", update));
outputs.pdfUpload.addEventListener("change", handlePdfUpload);
document.getElementById("resetBtn").addEventListener("click", resetDefaults);
document.getElementById("printBtn").addEventListener("click", () => window.print());
document.getElementById("copyBtn").addEventListener("click", async () => {
  await navigator.clipboard.writeText(outputs.salesScript.value);
  outputs.toast.classList.add("show");
  setTimeout(() => outputs.toast.classList.remove("show"), 1600);
});

window.addEventListener("resize", update);

renderSurrenderInputs();
update();
