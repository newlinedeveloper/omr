/**
 * Interactive UPSC OMR Answer Sheet Generator
 * Vanilla JS architecture:
 * - State-decoupled answer storage { [questionNumber]: "A" | "B" | "C" | "D" | "E" }
 * - Drift-resistant Exam Clock (120m GS-I countdown, custom countdown, stopwatch)
 * - Dynamic CSS Grid & sizing engine preventing overlaps across 1-4 columns & 4-5 options
 * - Vector A4 Portrait PDF generator via jsPDF with automatic multi-page overflow handling
 */
(function () {
  "use strict";

  const OPTION_LETTERS = ["A", "B", "C", "D", "E"];
  const DEFAULT_GS1_SECONDS = 120 * 60; // 120 minutes (UPSC GS Paper-I)

  // Application State
  const state = {
    questionCount: 100,
    optionCount: 4,
    columnCount: 4,
    answers: {}, // e.g. { 1: "B", 2: "D" }
    clock: {
      mode: "countdown-120", // "countdown-120" | "countdown-custom" | "stopwatch"
      customMinutes: 60,
      elapsedSeconds: 0,
      remainingSeconds: DEFAULT_GS1_SECONDS,
      targetDurationSeconds: DEFAULT_GS1_SECONDS,
      running: false,
      lastTickMs: null,
      intervalId: null,
      expiredAlertShown: false
    }
  };

  // DOM References
  const dom = {
    questionSelect: document.getElementById("questionCount"),
    optionSelect: document.getElementById("optionCount"),
    columnSelect: document.getElementById("columnCount"),
    generateBtn: document.getElementById("generateBtn"),
    clearSheetBtn: document.getElementById("clearSheetBtn"),
    printBtn: document.getElementById("printBtn"),
    downloadPdfBtn: document.getElementById("downloadPdfBtn"),
    omrSheet: document.getElementById("omrSheet"),
    omrGrid: document.getElementById("omrGrid"),
    attemptedCounter: document.getElementById("attemptedCounter"),
    sheetAttemptedBox: document.getElementById("sheetAttemptedBox"),
    layoutSummary: document.getElementById("layoutSummary"),
    footerConfigStamp: document.getElementById("footerConfigStamp"),
    candidateName: document.getElementById("candidateName"),
    rollNumber: document.getElementById("rollNumber"),
    examDate: document.getElementById("examDate"),
    subjectName: document.getElementById("subjectName"),
    // Exam Clock DOM
    examClock: document.getElementById("examClock"),
    clockMode: document.getElementById("clockMode"),
    customMinutesInput: document.getElementById("customMinutesInput"),
    clockDisplay: document.getElementById("clockDisplay"),
    clockStartBtn: document.getElementById("clockStartBtn"),
    clockPauseBtn: document.getElementById("clockPauseBtn"),
    clockResetBtn: document.getElementById("clockResetBtn")
  };

  /* ========================================================================
     EXAM CLOCK MODULE (DRIFT-RESISTANT WALL-CLOCK DELTA)
     ======================================================================== */
  function formatSecondsToHMS(totalSec) {
    const safeSec = Math.max(0, Math.floor(totalSec));
    const hrs = Math.floor(safeSec / 3600);
    const mins = Math.floor((safeSec % 3600) / 60);
    const secs = safeSec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }

  function getConfiguredCountdownSeconds() {
    if (state.clock.mode === "countdown-120") {
      return DEFAULT_GS1_SECONDS;
    }
    const rawMin = parseInt(dom.customMinutesInput.value, 10);
    const validMin = Number.isFinite(rawMin) ? Math.min(300, Math.max(1, rawMin)) : 60;
    state.clock.customMinutes = validMin;
    dom.customMinutesInput.value = String(validMin);
    return validMin * 60;
  }

  function updateClockUI() {
    const { mode, remainingSeconds, elapsedSeconds, running } = state.clock;
    const isCountdown = mode === "countdown-120" || mode === "countdown-custom";

    dom.clockDisplay.textContent = formatSecondsToHMS(
      isCountdown ? remainingSeconds : elapsedSeconds
    );

    dom.examClock.classList.remove("is-warning", "is-expired");

    if (isCountdown) {
      if (remainingSeconds === 0) {
        dom.examClock.classList.add("is-expired");
      } else if (remainingSeconds <= 10 * 60) {
        // Subtle amber alert in final 10 minutes
        dom.examClock.classList.add("is-warning");
      }
    }

    dom.clockStartBtn.disabled = running;
    dom.clockPauseBtn.disabled = !running;
    dom.clockMode.disabled = running;
    dom.customMinutesInput.disabled = running;
  }

  function stopClockInterval() {
    if (state.clock.intervalId !== null) {
      clearInterval(state.clock.intervalId);
      state.clock.intervalId = null;
    }
    state.clock.running = false;
    state.clock.lastTickMs = null;
  }

  function tickClock() {
    if (!state.clock.running || state.clock.lastTickMs === null) return;

    const now = Date.now();
    const deltaSec = Math.floor((now - state.clock.lastTickMs) / 1000);
    if (deltaSec < 1) return;

    state.clock.lastTickMs += deltaSec * 1000;

    if (state.clock.mode === "stopwatch") {
      state.clock.elapsedSeconds += deltaSec;
    } else {
      state.clock.remainingSeconds = Math.max(0, state.clock.remainingSeconds - deltaSec);
      state.clock.elapsedSeconds += deltaSec;

      if (state.clock.remainingSeconds === 0) {
        stopClockInterval();
        updateClockUI();
        if (!state.clock.expiredAlertShown) {
          state.clock.expiredAlertShown = true;
          alert("Exam time is up! Your OMR sheet and marked answers remain ready for review or PDF export.");
        }
        return;
      }
    }

    updateClockUI();
  }

  function startClock() {
    if (state.clock.running) return;

    const isCountdown =
      state.clock.mode === "countdown-120" || state.clock.mode === "countdown-custom";

    if (isCountdown && state.clock.remainingSeconds <= 0) {
      resetClock();
    }

    state.clock.running = true;
    state.clock.lastTickMs = Date.now();
    state.clock.intervalId = setInterval(tickClock, 250);
    updateClockUI();
  }

  function pauseClock() {
    if (!state.clock.running) return;
    tickClock();
    stopClockInterval();
    updateClockUI();
  }

  function resetClock() {
    stopClockInterval();
    state.clock.elapsedSeconds = 0;
    state.clock.expiredAlertShown = false;

    if (state.clock.mode === "stopwatch") {
      state.clock.remainingSeconds = 0;
      state.clock.targetDurationSeconds = 0;
    } else {
      const duration = getConfiguredCountdownSeconds();
      state.clock.targetDurationSeconds = duration;
      state.clock.remainingSeconds = duration;
    }

    updateClockUI();
  }

  function handleClockModeChange() {
    state.clock.mode = dom.clockMode.value;
    dom.customMinutesInput.hidden = state.clock.mode !== "countdown-custom";
    resetClock();
  }

  /* ========================================================================
     ANSWER STATE & LAYOUT ENGINE
     ======================================================================== */
  function sanitizeAnswers(maxQuestions, maxOptions) {
    const validLetters = OPTION_LETTERS.slice(0, maxOptions);
    const cleaned = {};

    Object.keys(state.answers).forEach((key) => {
      const qNum = Number(key);
      const chosen = state.answers[key];
      if (qNum >= 1 && qNum <= maxQuestions && validLetters.includes(chosen)) {
        cleaned[qNum] = chosen;
      }
    });

    state.answers = cleaned;
  }

  function applyDynamicLayoutMetrics(cols, opts) {
    const sheetWidth = dom.omrGrid.clientWidth || 880;
    const colGap = cols === 4 ? 10 : cols === 3 ? 14 : 20;
    const totalGap = colGap * (cols - 1);
    const singleColWidth = (sheetWidth - totalGap) / cols;

    const rowPadX = cols >= 4 ? 5 : cols === 3 ? 7 : 10;
    const qNumWidth = cols >= 4 ? 26 : cols === 3 ? 30 : 36;
    const usableBubbleArea = Math.max(80, singleColWidth - rowPadX * 2 - qNumWidth - 6);

    const targetBubble = cols === 1 ? 26 : cols === 2 ? 24 : cols === 3 ? 21 : 18;
    const targetGap = cols === 1 ? 12 : cols === 2 ? 9 : cols === 3 ? 6 : 4;

    let bubbleGap = targetGap;
    let maxPossibleBubble = Math.floor((usableBubbleArea - bubbleGap * (opts - 1)) / opts);

    if (maxPossibleBubble < 14) {
      bubbleGap = 2;
      maxPossibleBubble = Math.floor((usableBubbleArea - bubbleGap * (opts - 1)) / opts);
    }

    const bubbleSize = Math.max(13, Math.min(targetBubble, maxPossibleBubble));
    const bubbleFont = bubbleSize <= 16 ? 9 : bubbleSize <= 20 ? 10 : 11;
    const qNumFont = cols >= 4 ? 11 : cols === 3 ? 12 : 13;
    const rowPadY = cols >= 4 ? 4 : cols === 3 ? 5 : 6;

    const root = dom.omrSheet.style;
    root.setProperty("--omr-cols", String(cols));
    root.setProperty("--col-gap", `${colGap}px`);
    root.setProperty("--row-pad-x", `${rowPadX}px`);
    root.setProperty("--row-pad-y", `${rowPadY}px`);
    root.setProperty("--qnum-width", `${qNumWidth}px`);
    root.setProperty("--qnum-font", `${qNumFont}px`);
    root.setProperty("--bubble-size", `${bubbleSize}px`);
    root.setProperty("--bubble-gap", `${bubbleGap}px`);
    root.setProperty("--bubble-font", `${bubbleFont}px`);

    dom.omrSheet.dataset.cols = String(cols);
    dom.omrSheet.dataset.opts = String(opts);
  }

  function updateAttemptedDisplay() {
    const answeredCount = Object.keys(state.answers).length;
    const label = `Answered: ${answeredCount} / ${state.questionCount}`;
    dom.attemptedCounter.textContent = label;
    dom.sheetAttemptedBox.textContent = `${answeredCount} / ${state.questionCount}`;
  }

  function handleBubbleClick(questionNum, optionLetter, rowElement) {
    const currentSelection = state.answers[questionNum];
    const buttons = rowElement.querySelectorAll(".omr-bubble");

    if (currentSelection === optionLetter) {
      delete state.answers[questionNum];
      buttons.forEach((btn) => {
        btn.classList.remove("selected");
        btn.setAttribute("aria-checked", "false");
      });
    } else {
      state.answers[questionNum] = optionLetter;
      buttons.forEach((btn) => {
        const isTarget = btn.dataset.option === optionLetter;
        btn.classList.toggle("selected", isTarget);
        btn.setAttribute("aria-checked", isTarget ? "true" : "false");
      });
    }

    updateAttemptedDisplay();
  }

  function renderOMRSheet() {
    const { questionCount, optionCount, columnCount } = state;
    const letters = OPTION_LETTERS.slice(0, optionCount);

    applyDynamicLayoutMetrics(columnCount, optionCount);
    dom.omrGrid.innerHTML = "";

    const questionsPerColumn = Math.ceil(questionCount / columnCount);
    const fragment = document.createDocumentFragment();

    for (let colIdx = 0; colIdx < columnCount; colIdx++) {
      const startQ = colIdx * questionsPerColumn + 1;
      const endQ = Math.min(questionCount, (colIdx + 1) * questionsPerColumn);

      const colDiv = document.createElement("div");
      colDiv.className = "omr-column";

      const colHeader = document.createElement("div");
      colHeader.className = "omr-col-header";

      const qLabel = document.createElement("span");
      qLabel.textContent = "Q.NO";
      colHeader.appendChild(qLabel);

      const headerLetters = document.createElement("div");
      headerLetters.className = "omr-col-header-labels";
      letters.forEach((letter) => {
        const span = document.createElement("span");
        span.textContent = letter;
        headerLetters.appendChild(span);
      });
      colHeader.appendChild(headerLetters);
      colDiv.appendChild(colHeader);

      for (let q = startQ; q <= endQ; q++) {
        const row = document.createElement("div");
        row.className = "omr-row";
        row.setAttribute("role", "radiogroup");
        row.setAttribute("aria-label", `Question ${q}`);

        const qNumSpan = document.createElement("span");
        qNumSpan.className = "q-num";
        qNumSpan.textContent = `${q}.`;
        row.appendChild(qNumSpan);

        const bubbleGroup = document.createElement("div");
        bubbleGroup.className = "bubble-group";

        const savedAnswer = state.answers[q];

        letters.forEach((letter) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "omr-bubble";
          btn.dataset.question = String(q);
          btn.dataset.option = letter;
          btn.textContent = letter;
          btn.setAttribute("role", "radio");
          btn.setAttribute("aria-label", `Question ${q} Option ${letter}`);

          if (savedAnswer === letter) {
            btn.classList.add("selected");
            btn.setAttribute("aria-checked", "true");
          } else {
            btn.setAttribute("aria-checked", "false");
          }

          btn.addEventListener("click", () => handleBubbleClick(q, letter, row));
          bubbleGroup.appendChild(btn);
        });

        row.appendChild(bubbleGroup);
        colDiv.appendChild(row);
      }

      fragment.appendChild(colDiv);
    }

    dom.omrGrid.appendChild(fragment);

    const colLabel = columnCount === 1 ? "1 Column" : `${columnCount} Columns`;
    dom.layoutSummary.textContent = `${questionCount} Questions • ${optionCount} Options • ${colLabel}`;
    dom.footerConfigStamp.textContent = `${questionCount} Qs | ${optionCount} Options | ${colLabel}`;
    updateAttemptedDisplay();
  }

  function applyConfigurationAndRender() {
    const newQuestions = parseInt(dom.questionSelect.value, 10);
    const newOptions = parseInt(dom.optionSelect.value, 10);
    const newColumns = parseInt(dom.columnSelect.value, 10);

    state.questionCount = newQuestions;
    state.optionCount = newOptions;
    state.columnCount = newColumns;

    sanitizeAnswers(newQuestions, newOptions);
    renderOMRSheet();
  }

  /* ========================================================================
     A4 PORTRAIT PDF GENERATOR (jsPDF)
     ======================================================================== */
  function generateAndDownloadPDF() {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      alert("PDF engine is still loading. Please try again in a moment.");
      return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4"
    });

    const pageW = 210;
    const pageH = 297;
    const margin = 10;
    const contentW = pageW - margin * 2;

    const { questionCount, optionCount, columnCount, answers } = state;
    const letters = OPTION_LETTERS.slice(0, optionCount);
    const attemptedCount = Object.keys(answers).length;

    const candidateName = dom.candidateName.value.trim() || "____________________________";
    const rollNumber = dom.rollNumber.value.trim() || "__________________";
    const examDate = dom.examDate.value.trim() || "____ / ____ / ______";
    const subjectName = dom.subjectName.value.trim() || "______________________";

    function drawFiducials() {
      doc.setFillColor(0, 0, 0);
      const size = 3.2;
      doc.rect(4, 4, size, size, "F");
      doc.rect(pageW - 4 - size, 4, size, size, "F");
      doc.rect(4, pageH - 4 - size, size, size, "F");
      doc.rect(pageW - 4 - size, pageH - 4 - size, size, size, "F");
    }

    function drawSheetHeader(pageNumber, totalPages) {
      drawFiducials();

      doc.setDrawColor(17, 24, 39);
      doc.setLineWidth(0.5);
      doc.rect(margin, margin, contentW, pageH - margin * 2);

      let y = margin + 7;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(17, 24, 39);
      doc.text("OMR ANSWER SHEET", margin + 4, y);

      doc.setFontSize(8);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(55, 65, 81);
      doc.text("CIVIL SERVICES PRELIMINARY EXAMINATION — RESPONSE RECORD", margin + 4, y + 4.2);

      doc.setDrawColor(17, 24, 39);
      doc.setLineWidth(0.35);
      doc.rect(pageW - margin - 38, margin + 2.5, 34, 10.5);
      doc.setFontSize(6.5);
      doc.setFont("helvetica", "bold");
      doc.text("ATTEMPTED", pageW - margin - 21, margin + 6, { align: "center" });
      doc.setFontSize(9.5);
      doc.text(`${attemptedCount} / ${questionCount}`, pageW - margin - 21, margin + 11, {
        align: "center"
      });

      y += 7;
      doc.setLineWidth(0.45);
      doc.line(margin, y, pageW - margin, y);

      if (pageNumber === 1) {
        y += 3;
        const boxW = (contentW - 8) / 2;
        const boxH = 7.5;
        doc.setLineWidth(0.25);
        doc.setFontSize(7.5);

        doc.rect(margin + 3, y, boxW, boxH);
        doc.setFont("helvetica", "bold");
        doc.text("CANDIDATE NAME:", margin + 5, y + 4.8);
        doc.setFont("helvetica", "normal");
        doc.text(candidateName.slice(0, 32), margin + 33, y + 4.8);

        doc.rect(margin + 5 + boxW, y, boxW, boxH);
        doc.setFont("helvetica", "bold");
        doc.text("ROLL NUMBER:", margin + 7 + boxW, y + 4.8);
        doc.setFont("helvetica", "normal");
        doc.text(rollNumber.slice(0, 22), margin + 31 + boxW, y + 4.8);

        y += boxH + 2;

        doc.rect(margin + 3, y, boxW, boxH);
        doc.setFont("helvetica", "bold");
        doc.text("DATE:", margin + 5, y + 4.8);
        doc.setFont("helvetica", "normal");
        doc.text(examDate.slice(0, 22), margin + 16, y + 4.8);

        doc.rect(margin + 5 + boxW, y, boxW, boxH);
        doc.setFont("helvetica", "bold");
        doc.text("TEST / SUBJECT:", margin + 7 + boxW, y + 4.8);
        doc.setFont("helvetica", "normal");
        doc.text(subjectName.slice(0, 30), margin + 33 + boxW, y + 4.8);

        y += boxH + 2.5;

        doc.setFillColor(248, 250, 252);
        doc.rect(margin + 3, y, contentW - 6, 7, "FD");
        doc.setFontSize(6.8);
        doc.setFont("helvetica", "bold");
        doc.text("INSTRUCTIONS:", margin + 5, y + 4.5);
        doc.setFont("helvetica", "normal");
        doc.text(
          "1. Darken the selected circle completely.  2. Mark only one option per question.  3. Unmarked circles indicate unattempted questions.",
          margin + 26,
          y + 4.5
        );

        y += 9.5;
      } else {
        y += 4;
        doc.setFontSize(7.5);
        doc.setFont("helvetica", "bold");
        doc.text(`CONTINUATION SHEET (PAGE ${pageNumber} OF ${totalPages})`, margin + 4, y);
        y += 3;
      }

      return y;
    }

    const innerPad = 3;
    const gridAreaW = contentW - innerPad * 2;
    const colGap = columnCount === 4 ? 3 : columnCount === 3 ? 4 : 6;
    const colW = (gridAreaW - colGap * (columnCount - 1)) / columnCount;

    const qNumColW = columnCount === 4 ? 7.5 : columnCount === 3 ? 8.5 : 10;
    const colSidePad = columnCount === 4 ? 1.5 : 2.5;
    const bubbleZoneW = colW - qNumColW - colSidePad * 2;

    const maxRadiusByWidth = (bubbleZoneW / optionCount) * 0.36;
    const baseRadius =
      columnCount === 1 ? 2.6 : columnCount === 2 ? 2.4 : columnCount === 3 ? 2.1 : 1.75;
    const radius = Math.max(1.45, Math.min(baseRadius, maxRadiusByWidth));
    const bubbleStep = bubbleZoneW / optionCount;

    const firstPageStartY = 54;
    const footerReserve = 12;
    const totalRowsPerCol = Math.ceil(questionCount / columnCount);

    const availableFirstPageH = pageH - margin - footerReserve - firstPageStartY;
    let rowPitch = availableFirstPageH / totalRowsPerCol;

    let rowsPerPage = totalRowsPerCol;
    if (rowPitch < 4.25) {
      rowPitch = 4.55;
      rowsPerPage = Math.floor(availableFirstPageH / rowPitch);
    } else {
      rowPitch = Math.min(7.8, rowPitch);
    }

    const totalPages = Math.max(1, Math.ceil(totalRowsPerCol / rowsPerPage));

    for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
      if (pageIdx > 0) {
        doc.addPage();
      }

      const startY = drawSheetHeader(pageIdx + 1, totalPages);
      const rowOffsetStart = pageIdx * rowsPerPage;
      const rowOffsetEnd = Math.min(totalRowsPerCol, (pageIdx + 1) * rowsPerPage);
      const sliceRowCount = rowOffsetEnd - rowOffsetStart;

      for (let c = 0; c < columnCount; c++) {
        const colBaseQ = c * totalRowsPerCol;
        const firstQInSlice = colBaseQ + rowOffsetStart + 1;
        if (firstQInSlice > questionCount) continue;

        const actualRowsInCol = Math.min(
          sliceRowCount,
          questionCount - (colBaseQ + rowOffsetStart)
        );
        if (actualRowsInCol <= 0) continue;

        const colX = margin + innerPad + c * (colW + colGap);
        const colHeaderH = 5.2;
        const colBoxH = colHeaderH + actualRowsInCol * rowPitch;

        doc.setDrawColor(55, 65, 81);
        doc.setLineWidth(0.3);
        doc.rect(colX, startY, colW, colBoxH);

        doc.setFillColor(243, 244, 246);
        doc.rect(colX, startY, colW, colHeaderH, "FD");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(columnCount === 4 ? 6 : 6.8);
        doc.setTextColor(17, 24, 39);
        doc.text("Q.NO", colX + colSidePad, startY + 3.6);

        letters.forEach((letter, optIdx) => {
          const cx =
            colX + colSidePad + qNumColW + optIdx * bubbleStep + bubbleStep / 2;
          doc.text(letter, cx, startY + 3.6, { align: "center" });
        });

        for (let r = 0; r < actualRowsInCol; r++) {
          const qNum = colBaseQ + rowOffsetStart + r + 1;
          const rowTopY = startY + colHeaderH + r * rowPitch;
          const centerY = rowTopY + rowPitch / 2;

          if (r % 2 === 1) {
            doc.setFillColor(250, 250, 250);
            doc.rect(colX + 0.15, rowTopY, colW - 0.3, rowPitch, "F");
          }
          if (r < actualRowsInCol - 1) {
            doc.setDrawColor(229, 231, 235);
            doc.setLineWidth(0.15);
            doc.line(colX, rowTopY + rowPitch, colX + colW, rowTopY + rowPitch);
          }

          doc.setFont("helvetica", "bold");
          doc.setFontSize(columnCount === 4 ? 6.8 : 7.8);
          doc.setTextColor(17, 24, 39);
          doc.text(`${qNum}.`, colX + colSidePad, centerY + 1);

          const selectedOption = answers[qNum];

          letters.forEach((letter, optIdx) => {
            const cx =
              colX + colSidePad + qNumColW + optIdx * bubbleStep + bubbleStep / 2;
            const isSelected = selectedOption === letter;

            if (isSelected) {
              doc.setFillColor(0, 0, 0);
              doc.setDrawColor(0, 0, 0);
              doc.setLineWidth(0.3);
              doc.circle(cx, centerY, radius, "FD");
            } else {
              doc.setFillColor(255, 255, 255);
              doc.setDrawColor(17, 24, 39);
              doc.setLineWidth(0.28);
              doc.circle(cx, centerY, radius, "FD");

              doc.setFont("helvetica", "bold");
              doc.setFontSize(radius < 1.7 ? 5 : 6);
              doc.setTextColor(31, 41, 55);
              doc.text(letter, cx, centerY + (radius < 1.7 ? 0.65 : 0.8), {
                align: "center"
              });
            }
          });
        }
      }

      const footerY = pageH - margin - 3;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(75, 85, 99);
      doc.text(
        `UPSC OMR PRACTICE SHEET  |  ${questionCount} QUESTIONS • ${optionCount} OPTIONS • ${columnCount} COLUMNS`,
        margin + 3,
        footerY
      );
      doc.text(`Page ${pageIdx + 1} of ${totalPages}`, pageW - margin - 3, footerY, {
        align: "right"
      });
    }

    const safeSubject = (dom.subjectName.value.trim() || "UPSC_OMR")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    doc.save(`${safeSubject}_${questionCount}Q_AnswerSheet.pdf`);
  }

  /* ========================================================================
     EVENT BINDINGS & INITIALIZATION
     ======================================================================== */
  dom.clockMode.addEventListener("change", handleClockModeChange);
  dom.customMinutesInput.addEventListener("change", () => {
    if (!state.clock.running && state.clock.mode === "countdown-custom") {
      resetClock();
    }
  });
  dom.clockStartBtn.addEventListener("click", startClock);
  dom.clockPauseBtn.addEventListener("click", pauseClock);
  dom.clockResetBtn.addEventListener("click", resetClock);

  dom.generateBtn.addEventListener("click", applyConfigurationAndRender);
  dom.questionSelect.addEventListener("change", applyConfigurationAndRender);
  dom.optionSelect.addEventListener("change", applyConfigurationAndRender);
  dom.columnSelect.addEventListener("change", applyConfigurationAndRender);

  dom.clearSheetBtn.addEventListener("click", () => {
    if (Object.keys(state.answers).length === 0) return;
    state.answers = {};
    renderOMRSheet();
  });

  dom.printBtn.addEventListener("click", () => {
    window.print();
  });

  dom.downloadPdfBtn.addEventListener("click", generateAndDownloadPDF);

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      applyDynamicLayoutMetrics(state.columnCount, state.optionCount);
    }, 80);
  });

  updateClockUI();
  renderOMRSheet();
})();
