// ── Toast helper ─────────────────────────────────────────────────────────────
function showToast(msg, type, duration) {
  const t = document.getElementById("qtp-toast");
  if (!t) return;
  t.textContent = msg;
  t.className = "show" + (type ? " " + type : "");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => { t.className = ""; }, duration || 3000);
}

// HTML-escape user content before inserting via innerHTML
function _escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

// Detect AE evalScript error response — JSX threw or panel sandbox error
function _isEvalError(res) {
  return typeof res === "string" && (
    res.indexOf("EvalScript error") === 0 || res === "EvalScript error."
  );
}

window.addEventListener("DOMContentLoaded", () => {
  const cs = new CSInterface();

  // Load JSX on startup
  cs.evalScript('$.evalFile(new File("' + cs.getSystemPath(SystemPath.EXTENSION) + '/jsx/QuickToolsPro2.0.jsx"));');

  // ── Debounce helper ──────────────────────────────────────────────────────
  function debounce(fn, ms) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), ms);
    };
  }

  // ── Cross-platform folder picker ────────────────────────────────────────
  const _isMac = cep_node['require']('os').platform() === 'darwin';

  function pickFolder(description) {
    // Native CEP dialog first: same on Mac and Windows, no timeout.
    try {
      const r = window.cep.fs.showOpenDialogEx(false, true, description, "");
      if (r && r.err === 0) return (r.data && r.data.length) ? r.data[0] : null;
    } catch (e) { /* fall back below */ }
    const { execSync } = cep_node['require']('child_process');
    const fs   = cep_node['require']('fs');
    const os   = cep_node['require']('os');
    const path = cep_node['require']('path');

    if (_isMac) {
      // macOS: use osascript
      const script = `osascript -e 'POSIX path of (choose folder with prompt "${description}")'`;
      try {
        const result = execSync(script, { timeout: 600000, encoding: 'utf8' }).trim();
        return result || null;
      } catch(e) {
        return null; // user cancelled
      }
    } else {
      // Windows: use PowerShell FolderBrowserDialog
      const tmpFile   = path.join(os.tmpdir(), 'qtp_pick_' + Date.now() + '.txt');
      const tmpFilePS = tmpFile.replace(/\\/g, '/');

      const psLines = [
        'Add-Type -AssemblyName System.Windows.Forms',
        '[System.Windows.Forms.Application]::EnableVisualStyles()',
        '$d = New-Object System.Windows.Forms.FolderBrowserDialog',
        `$d.Description = '${description}'`,
        '$d.UseDescriptionForTitle = $true',
        '$d.ShowNewFolderButton = $true',
        `$_out = '${tmpFilePS}'`,
        '$_r = $d.ShowDialog()',
        'if ($_r -eq [System.Windows.Forms.DialogResult]::OK) { [IO.File]::WriteAllText($_out, $d.SelectedPath, [Text.Encoding]::UTF8) } else { [IO.File]::WriteAllText($_out, [string]::Empty, [Text.Encoding]::UTF8) }'
      ].join('; ');

      const encoded = Buffer.from(psLines, 'utf16le').toString('base64');
      try {
        execSync(`powershell -NoProfile -NonInteractive -EncodedCommand ${encoded}`, { timeout: 600000 });
        if (fs.existsSync(tmpFile)) {
          const chosen = fs.readFileSync(tmpFile, 'utf8').trim();
          try { fs.unlinkSync(tmpFile); } catch(e) {}
          return chosen || null;
        }
      } catch(e) {
        try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch(e2) {}
      }
      return null;
    }
  }

  const evalAE = (cmd) => {
    console.log("▶ AE:", cmd);
    cs.evalScript(cmd);
  };

  // ── Quick Tool Panel ─────────────────────────────────────────────────────

  // Simple tool buttons: [aria-label, jsx function, toast message]
  const simpleTools = [
    ["Purge",        "app.purge(PurgeTarget.ALL_CACHES)", "Cache purged"],
    ["Sort",         "sortProject()",         "Project sorted"],
    ["Reduce",       "reduceProject()"],
    ["Set Null",     "quickSetNull()"],
  ];

  simpleTools.forEach(([label, jsx, toast]) => {
    const btn = document.querySelector(`[aria-label="${label}"]`);
    if (!btn) return;
    btn.addEventListener("click", () => {
      cs.evalScript(jsx, (res) => {
        if (toast && !_isEvalError(res)) showToast(toast, "ok");
      });
    });
  });

  // ── Collect Files ────────────────────────────────────────────────────────
  const collectBtn = document.querySelector('[aria-label="Collect"]');
  if (collectBtn) collectBtn.addEventListener("click", () => {
    const overlay      = document.getElementById("collect-overlay");
    const modeSection  = document.getElementById("collect-mode-section");
    const progSection  = document.getElementById("collect-progress-section");
    const phaseLabel   = document.getElementById("collect-phase-label");
    const fileList     = document.getElementById("collect-file-list");
    const overallCount = document.getElementById("collect-overall-count");
    const startBtn     = document.getElementById("collect-start-btn");
    const cancelBtn    = document.getElementById("collect-cancel-btn");
    const cancelProgressBtn = document.getElementById("collect-cancel-progress-btn");

    modeSection.style.display       = "";
    progSection.style.display       = "none";
    fileList.innerHTML               = "";
    startBtn.disabled                = false;
    cancelBtn.textContent            = "Cancel";
    cancelProgressBtn.textContent    = "Cancel";
    cancelProgressBtn.disabled       = false;
    overlay.style.display            = "flex";

    cancelBtn.onclick = () => { overlay.style.display = "none"; };

    startBtn.onclick = () => {
      const isMove = document.querySelector('input[name="collect-mode"]:checked').value === "move";

      modeSection.style.display = "none";
      progSection.style.display = "";
      phaseLabel.textContent    = "Building file list...";
      fileList.innerHTML        = "";
      overallCount.textContent  = "";

      let cancelRequested = false;
      let activeAbort     = null;

      cancelProgressBtn.disabled  = false;
      cancelProgressBtn.textContent = "Cancel";
      cancelProgressBtn.onclick = () => {
        cancelRequested = true;
        cancelProgressBtn.disabled = true;
        cancelProgressBtn.textContent = "Cancelling...";
        if (activeAbort) activeAbort();
      };

      const _customDir = (startBtn._getCustomFolder && startBtn._getCustomFolder()) || "";
      const _dirArg = _customDir ? `, ${JSON.stringify(_customDir.replace(/\\/g, "/"))}` : "";
      cs.evalScript(`buildCollectManifest(${isMove ? 1 : 0}${_dirArg})`, async (json) => {
        if (!json || json === "null") { overlay.style.display = "none"; return; }

        let manifest;
        try { manifest = JSON.parse(json); } catch(e) {
          alert("Error: " + e.message); overlay.style.display = "none"; return;
        }
        if (manifest.error) { alert(manifest.error); overlay.style.display = "none"; return; }
        if (!manifest.items || manifest.items.length === 0) {
          alert("Nothing to collect — all footage is already in the target folder.");
          overlay.style.display = "none"; return;
        }

        const fs   = cep_node['require']('fs');
        const path = cep_node['require']('path');

        if (!fs.existsSync(manifest.footageDir)) {
          fs.mkdirSync(manifest.footageDir, { recursive: true });
        }

        function copyWithProgress(src, dest, onProgress) {
          return new Promise((resolve, reject) => {
            let size = 0;
            try { size = fs.statSync(src).size; } catch(e) {}

            if (size === 0) {
              try { fs.copyFileSync(src, dest); onProgress(100); resolve(); }
              catch(e) { reject(e); }
              return;
            }

            let copied = 0, lastPct = 0;
            const CHUNK = 1024 * 512;
            const rs = fs.createReadStream(src, { highWaterMark: CHUNK });
            const ws = fs.createWriteStream(dest);

            activeAbort = () => {
              activeAbort = null;
              rs.destroy();
              ws.destroy();
              setTimeout(() => {
                try { if (fs.existsSync(dest)) fs.unlinkSync(dest); } catch(e) {}
              }, 150);
              reject(new Error('cancelled'));
            };

            rs.on('data', chunk => {
              copied += chunk.length;
              const pct = Math.min(99, Math.round((copied / size) * 100));
              if (pct !== lastPct) { lastPct = pct; onProgress(pct); }
            });
            rs.on('error', e => { activeAbort = null; ws.destroy(); reject(e); });
            ws.on('error', e => { activeAbort = null; reject(e); });
            ws.on('finish', () => { activeAbort = null; onProgress(100); resolve(); });
            rs.pipe(ws);
          });
        }

        const total   = manifest.items.length;
        let collected = 0;
        const errors  = [];

        phaseLabel.textContent = isMove ? "Moving files..." : "Copying files...";

        for (let i = 0; i < total; i++) {
          if (cancelRequested) break;

          const item = manifest.items[i];
          const row = document.createElement("div");
          row.className = "cfi";
          const safeName = _escapeHtml(item.name);
          row.innerHTML = `
            <div class="cfi-name" title="${safeName}">${safeName}</div>
            <div class="cfi-row">
              <div class="cfi-bar-wrap"><div class="cfi-bar"></div></div>
              <div class="cfi-pct">0%</div>
            </div>`;
          fileList.appendChild(row);
          fileList.scrollTop = fileList.scrollHeight;

          const bar = row.querySelector(".cfi-bar");
          const pct = row.querySelector(".cfi-pct");

          overallCount.textContent = `${i + 1} / ${total} files`;
          await new Promise(r => setTimeout(r, 0));

          try {
            if (item.skip) {
              bar.style.width      = "100%";
              bar.style.background = "#557799";
              pct.textContent      = "=";
              row.classList.add("done");
              row.style.opacity    = "0.6";
              collected++;
            } else if (isMove) {
              let moved = false;
              try { fs.renameSync(item.src, item.dest); moved = true; } catch(e) {}
              if (moved) {
                bar.style.width = "100%"; pct.textContent = "100%";
              } else {
                await copyWithProgress(item.src, item.dest, p => {
                  bar.style.width = p + "%"; pct.textContent = p + "%";
                });
                fs.unlinkSync(item.src);
              }
              row.classList.add("done");
              pct.textContent = "\u2713";
              collected++;
            } else {
              await copyWithProgress(item.src, item.dest, p => {
                bar.style.width = p + "%"; pct.textContent = p + "%";
              });
              row.classList.add("done");
              pct.textContent = "\u2713";
              collected++;
            }
          } catch(e) {
            if (e.message === 'cancelled' || cancelRequested) {
              bar.style.background = "#666";
              bar.style.width      = "100%";
              pct.textContent      = "\u2717";
              break;
            }
            bar.style.background = "#cc4444";
            pct.textContent      = "\u2717";
            errors.push(item.name + ": " + e.message);
          }

          await new Promise(r => setTimeout(r, 0));
        }

        if (cancelRequested) {
          phaseLabel.textContent        = `Cancelled \u2014 ${collected} / ${total} files processed.`;
          cancelProgressBtn.disabled    = false;
          cancelProgressBtn.textContent = "Close";
          cancelProgressBtn.onclick     = () => { overlay.style.display = "none"; };
          return;
        }

        cancelProgressBtn.disabled  = true;
        phaseLabel.textContent      = "Relinking in After Effects...";
        overallCount.textContent    = `${collected} / ${total} files copied`;
        await new Promise(r => setTimeout(r, 0));

        const relinkItems = manifest.items.filter(it => fs.existsSync(it.dest));
        const relinkJson  = JSON.stringify(relinkItems.map(it => ({
          id:         it.id,
          dest:       it.dest,
          isLayered:  !!it.isLayered,
          isSequence: !!it.isSequence,
          isSeqExtra: !!it.isSeqExtra
        })));

        cs.evalScript(`applyCollectRelink(${JSON.stringify(relinkJson)})`, (json) => {
          phaseLabel.textContent        = `Done! ${collected} / ${total} files collected.`;
          cancelProgressBtn.disabled    = false;
          cancelProgressBtn.textContent = "Close";
          cancelProgressBtn.onclick     = () => { overlay.style.display = "none"; };

          let layeredWarning = "";
          if (json) {
            try {
              const r = JSON.parse(json);
              if (r.layeredFileCount > 0) {
                layeredWarning =
                  `\n\nNote: ${r.layeredFileCount} layered file(s) (PSD/AI/PSB) ` +
                  `were copied to the new folder but not auto-relinked, because ` +
                  `relinking would flatten the layers.\n\n` +
                  `If you move the .aep project, manually re-import these files ` +
                  `(File > Import) in After Effects.`;
              }
            } catch(e) {}
          }

          if (errors.length > 0 || layeredWarning) {
            const errMsg = errors.length > 0
              ? `\n\nErrors (${errors.length}):\n${errors.slice(0, 10).join("\n")}`
              : "";
            alert(`Collected ${collected} / ${total} files${layeredWarning}${errMsg}`);
          }
        });
      });
    };
  });

  // ── Time Remap ───────────────────────────────────────────────────────────
  const remapApplyBtn  = document.getElementById("btn-remap-apply");
  const remapDeleteBtn = document.getElementById("btn-remap-delete");
  const remapMinusFrame = document.getElementById("remap-minus-frame");

  function getRadioValue(name) {
    const el = document.querySelector(`input[name="${name}"]:checked`);
    return el ? el.value : "";
  }

  if (remapApplyBtn) remapApplyBtn.addEventListener("click", () => {
    const minusFrame = remapMinusFrame.checked;
    const loopDir = getRadioValue("remap-loop");
    const loopType = getRadioValue("remap-type");
    let expr = "";
    if (loopDir && loopDir !== "off") {
      expr = loopDir + "(type = '" + loopType + "', numKeyframes = 0)";
    }
    cs.evalScript(`applyTimeRemap(${minusFrame}, "${expr}")`);
  });

  if (remapDeleteBtn) remapDeleteBtn.addEventListener("click", () => {
    cs.evalScript("deleteTimeRemap()");
  });

  // ── Relink (cross-platform with toast feedback) ──────────────────────────
  const relinkBtn = document.querySelector('[aria-label="Relink"]');
  if (relinkBtn) relinkBtn.addEventListener("click", () => {
    function handleRelinkResult(json) {
      if (!json) return;
      try {
        const r = JSON.parse(json);
        if (r.relinked !== undefined) {
          const extra = r.notFound && r.notFound.length
            ? ` (${r.notFound.length + (r.notFoundMore || 0)} not found)` : "";
          showToast(`Relinked ${r.relinked} / ${r.total}${extra}`, r.notFound && r.notFound.length > 0 ? "warn" : "ok", 5000);
        }
      } catch(e) {}
    }

    // Check for missing footage first, so nobody is asked for a folder for nothing.
    cs.evalScript('countMissingFootage()', (n) => {
      if (String(n) === "0") { showToast("No missing footage in this project", "ok", 3000); return; }
      const folderPath = pickFolder('Select folder to search for missing footage');
      if (folderPath) {
        const jsxPath = folderPath.replace(/\\/g, '/').replace(/"/g, '\\"');
        cs.evalScript(`relinkMissingFootage("${jsxPath}")`, handleRelinkResult);
      } else {
        cs.evalScript('relinkMissingFootage()', handleRelinkResult);
      }
    });
  });

  // ── Graph Tools ──────────────────────────────────────────────────────────
  const getFlag = () => document.getElementById("affect-layer")?.checked ? "true" : "false";

  // ── Sliders (with debounce) ──────────────────────────────────────────────
  const bindSlider = (sliderId, inputId, jsxFn) => {
    const slider = document.getElementById(sliderId);
    const input  = document.getElementById(inputId);
    if (!slider || !input) return;

    const apply = (val, shift = false) => {
      val = Math.max(0, Math.min(100, parseFloat(val) || 0));
      slider.value = val;
      input.value = val;
      const v = parseFloat(val);
      if (isNaN(v)) return;
      evalAE(`${jsxFn}(${v}, ${getFlag()})`);
      if (shift) evalAE(`applySpeed(0, ${getFlag()})`);
    };

    // Debounced apply for realtime dragging — 60ms
    const debouncedApply = debounce((val, shift) => apply(val, shift), 60);

    // Realtime slider drag — sync input value immediately, debounce AE call
    slider.addEventListener("input", (e) => {
      input.value = slider.value;
      debouncedApply(slider.value, e.shiftKey);
    });

    // Final value on release
    slider.addEventListener("change", (e) => apply(slider.value, e.shiftKey));

    // Input field changes
    input.addEventListener("change", () => {
      slider.value = input.value;
      apply(input.value, false);
    });

    // Enter key in input
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        slider.value = input.value;
        apply(input.value, e.shiftKey);
        input.blur();
      }
    });
  };

  bindSlider("ease-in-slider", "ease-in-input", "applyInfluenceIn");
  bindSlider("ease-out-slider", "ease-out-input", "applyInfluenceOut");
  bindSlider("both-slider", "both-input", "applyInfluenceBoth");

  // ── Anchor / Null Controls ───────────────────────────────────────────────
  const modeDropdown      = document.getElementById("mode-select");
  const ignoreMaskCheckbox = document.querySelector('[aria-label="Ignore Mask"]');
  const anchorButtons     = document.querySelectorAll(".anchor-pad .pad-btn");

  const labelToXY = {
    "Top Left": [0, 0],    "Top Center": [0.5, 0],    "Top Right": [1, 0],
    "Middle Left": [0, 0.5], "Center": [0.5, 0.5],    "Middle Right": [1, 0.5],
    "Bottom Left": [0, 1],  "Bottom Center": [0.5, 1], "Bottom Right": [1, 1]
  };

  anchorButtons.forEach(btn => {
    btn.addEventListener("click", (e) => {
      const label = btn.getAttribute("aria-label");
      const [xx, yy] = labelToXY[label] || [0.5, 0.5];
      const moveTypeIndex = modeDropdown ? (modeDropdown.selectedIndex || 0) : 0; // 0 = Selection
      const ignoreMasks = ignoreMaskCheckbox ? ignoreMaskCheckbox.checked : false;

      if (!e.shiftKey) {
        cs.evalScript(`findAndMoveAnchor(${xx}, ${yy}, 0, ${moveTypeIndex}, ${ignoreMasks}, true)`);
      } else {
        cs.evalScript(`findAndSetNull(${xx}, ${yy}, 0, ${moveTypeIndex}, ${ignoreMasks}, true)`);
      }
    });
  });

  // ── Project Stats ────────────────────────────────────────────────────────
  const statsBtn = document.querySelector('[aria-label="Stats"]');
  if (statsBtn) {
    const statsOverlay  = document.getElementById("stats-overlay");
    const statsContent  = document.getElementById("stats-content");
    const statsCloseBtn = document.getElementById("stats-close-btn");

    statsCloseBtn.onclick = () => { statsOverlay.style.display = "none"; };

    statsBtn.addEventListener("click", () => {
      statsContent.innerHTML = "<div class='stats-label' style='color:#666;grid-column:1/-1'>Loading...</div>";
      statsOverlay.style.display = "flex";

      cs.evalScript("getProjectStats()", (json) => {
        if (!json) { statsContent.innerHTML = "<div class='stats-label'>No project open.</div>"; return; }
        let s;
        try { s = JSON.parse(json); } catch(e) { return; }

        function fmtSize(bytes) {
          if (!bytes) return "0 B";
          if (bytes < 1024*1024) return (bytes/1024).toFixed(1) + " KB";
          if (bytes < 1024*1024*1024) return (bytes/1024/1024).toFixed(1) + " MB";
          return (bytes/1024/1024/1024).toFixed(2) + " GB";
        }

        const rows = [
          ["Compositions",   s.comps,   false],
          ["Video Footage",  s.footage, false],
          ["Audio",          s.audio,   false],
          ["Images",         s.images,  false],
          ["Solids / Nulls", s.solids,  false],
          ["Folders",        s.folders, false],
          null,
          ["Missing",        s.missing, s.missing > 0],
          null,
          ["Total Items",    s.totalItems,           false],
          ["Footage Size",   fmtSize(s.totalBytes),  false],
        ];

        statsContent.innerHTML = rows.map(r => {
          if (!r) return `<div class="stats-divider"></div><div class="stats-divider"></div>`;
          const val = typeof r[1] === "number" ? r[1].toLocaleString() : r[1];
          return `<div class="stats-label">${r[0]}</div><div class="stats-value${r[2]?" warn":""}">${val}</div>`;
        }).join("");
      });
    });
  }

  // ── Find & Replace Expressions ───────────────────────────────────────────
  const findReplaceBtn = document.querySelector('[aria-label="Find Replace"]');
  if (findReplaceBtn) {
    const fnrOverlay   = document.getElementById("fnr-overlay");
    const fnrApplyBtn  = document.getElementById("fnr-apply-btn");
    const fnrCancelBtn = document.getElementById("fnr-cancel-btn");
    const fnrFind      = document.getElementById("fnr-find");
    const fnrReplace   = document.getElementById("fnr-replace");
    const fnrResult    = document.getElementById("fnr-result");

    findReplaceBtn.addEventListener("click", () => {
      fnrResult.style.display = "none";
      fnrOverlay.style.display = "flex";
    });
    fnrCancelBtn.onclick = () => { fnrOverlay.style.display = "none"; };
    fnrApplyBtn.onclick = () => {
      const find = fnrFind.value;
      const replace = fnrReplace.value;
      if (!find) { showToast("Find field is empty", "warn"); return; }
      fnrApplyBtn.disabled = true;
      fnrApplyBtn.textContent = "Working...";
      cs.evalScript(`findReplaceExpressions(${JSON.stringify(find)}, ${JSON.stringify(replace)})`, (json) => {
        fnrApplyBtn.disabled = false;
        fnrApplyBtn.textContent = "Replace All";
        if (!json) return;
        try {
          const res = JSON.parse(json);
          if (res.error) { showToast(res.error, "err"); return; }
          fnrResult.textContent = `Replaced ${res.count} expression${res.count !== 1 ? "s" : ""}`;
          fnrResult.style.display = "block";
          fnrResult.style.color = res.count > 0 ? "#44aa66" : "#888";
        } catch(e) {}
      });
    };
  }

  // ── Collect custom folder (cross-platform) ───────────────────────────────
  const folderBtn   = document.getElementById("collect-folder-btn");
  const folderLabel = document.getElementById("collect-folder-label");
  if (folderBtn) {
    let customFolder = "";

    folderBtn.addEventListener("click", () => {
      const chosen = pickFolder('Choose output folder for collected footage');
      if (chosen) {
        customFolder = chosen;
        const short = chosen.length > 34 ? "..." + chosen.slice(-31) : chosen;
        folderLabel.textContent = short;
        folderLabel.title = chosen;
      }
    });

    const startBtn = document.getElementById("collect-start-btn");
    if (startBtn) startBtn._getCustomFolder = () => customFolder;
  }

  // ── Stagger Layers ───────────────────────────────────────────────────────
  const staggerNumInput  = document.getElementById("stagger-num");
  const staggerStepInput = document.getElementById("stagger-step");

  function getStaggerParams() {
    return {
      num:  parseInt(staggerNumInput?.value)  || 1,
      step: parseInt(staggerStepInput?.value) || 1,
    };
  }

  [["Stagger Forward","forward"],["Stagger Backward","backward"],["Stagger Center","center"],["Stagger Random","random"]].forEach(([label, mode]) => {
    const btn = document.querySelector(`[aria-label="${label}"]`);
    if (!btn) return;
    btn.addEventListener("click", () => {
      const { num, step } = getStaggerParams();
      cs.evalScript(`staggerLayers(${num}, ${step}, "${mode}")`);
    });
  });

  const alignTimeBtn = document.querySelector('[aria-label="Align Time"]');
  if (alignTimeBtn) {
    alignTimeBtn.addEventListener("click", () => {
      cs.evalScript("alignLayersToCurrentTime()", (res) => {
        if (!_isEvalError(res)) showToast("Layers aligned", "ok");
      });
    });
  }

  // ── Wiggle ───────────────────────────────────────────────────────────────
  function showResult(res, okDefault) {
    if (_isEvalError(res)) { showToast("Something went wrong in After Effects", "err", 4000); return; }
    if (!res) { if (okDefault) showToast(okDefault, "ok"); return; }
    if (res.indexOf("ERR:") === 0)  showToast(res.slice(4), "err", 4000);
    else if (res.indexOf("WARN:") === 0) showToast(res.slice(5), "warn", 5000);
    else showToast(res, "ok");
  }

  function numVal(id, fallback) {
    const v = parseFloat(document.getElementById(id)?.value);
    return isNaN(v) || v < 0 ? fallback : v;
  }

  function wigAmp(key, fallback) {
    return document.getElementById(`wig-${key}-on`)?.checked ? numVal(`wig-${key}`, fallback) : -1;
  }

  const wigApply  = document.getElementById("wig-apply");
  const wigRemove = document.getElementById("wig-remove");
  if (wigApply) wigApply.addEventListener("click", () => {
    const freq = numVal("wig-freq", 2);
    const loop = document.getElementById("wig-loop")?.checked ? numVal("wig-loop-sec", 10) : 0;
    const args = [freq, loop, wigAmp("pos", 20), wigAmp("rot", 10), wigAmp("scale", 5), wigAmp("opac", 20)];
    cs.evalScript(`applyWiggle(${args.join(", ")})`, (res) => showResult(res));
  });
  if (wigRemove) wigRemove.addEventListener("click", () => {
    cs.evalScript("removeWiggle()", (res) => showResult(res));
  });

  // ── Loop Keys ────────────────────────────────────────────────────────────
  document.getElementById("loop-apply")?.addEventListener("click", () => {
    const dir  = getRadioValue("loop-dir") || "out";
    const type = getRadioValue("loop-type") || "cycle";
    cs.evalScript(`loopKeys("${dir}", "${type}")`, (res) => showResult(res));
  });
  document.getElementById("loop-remove")?.addEventListener("click", () => {
    cs.evalScript("removeLoopKeys()", (res) => showResult(res));
  });

  // ── Audio guides (Push / Refresh / Delete, Add here / Remove) ───────────
  const audOpts = () => {
    const on = document.getElementById("aud-wave")?.checked ? 1 : 0;
    const top = (getRadioValue("aud-pos") || "top") === "top" ? 1 : 0;
    const n = (id, d) => { const v = parseFloat(document.getElementById(id)?.value); return isNaN(v) ? d : v; };
    return `${on}, ${top}, ${n("aud-h", 20)}, ${n("aud-op", 50)}, ${n("aud-dur", 1)}`;
  };
  const audCall = (fn, withOpts) => {
    showToast("Working…", "ok", 60000);
    cs.evalScript(`${fn}(${withOpts ? audOpts() : ""})`, (res) => showResult(res, "Done"));
  };
  document.getElementById("aud-push")?.addEventListener("click", () => audCall("pushAudioGuides", true));
  document.getElementById("aud-refresh")?.addEventListener("click", () => audCall("refreshPushedAudio", true));
  document.getElementById("aud-delete")?.addEventListener("click", () => audCall("deletePushedAudio", false));
  document.getElementById("aud-bring")?.addEventListener("click", () => audCall("bringAudioRef", true));
  document.getElementById("aud-remove")?.addEventListener("click", () => audCall("removeAudioRef", false));
  const audSetBtn = document.getElementById("aud-settings");
  const audSetBox = document.getElementById("aud-settings-box");
  audSetBtn?.addEventListener("click", () => {
    if (!audSetBox) return;
    audSetBox.hidden = !audSetBox.hidden;
    audSetBtn.classList.toggle("on", !audSetBox.hidden);
  });

  // ── Comp Setter ──────────────────────────────────────────────────────────
  document.getElementById("cs-apply")?.addEventListener("click", () => {
    const pick = (key) => {
      if (!document.getElementById(`cs-${key}-on`)?.checked) return -1;
      const v = parseFloat(document.getElementById(`cs-${key}`)?.value);
      return isNaN(v) ? NaN : v;
    };
    const vals = [pick("w"), pick("h"), pick("fps"), pick("dur")];
    if (vals.some((v) => isNaN(v))) { showToast("Fill in a number for every ticked setting", "err", 4000); return; }
    const unit = getRadioValue("cs-unit") || "frames";
    const fit = getRadioValue("cs-fit") || "none";
    cs.evalScript(`setCompSettings(${vals.join(", ")}, "${unit}", "${fit}")`, (res) => showResult(res));
  });

  // ── Project / Comp extras ─────────────────────────────────────────────────
  [["Trim Comp", "trimComp()"], ["Precompose Each", "precomposeEach()"]].forEach(([label, jsx]) => {
    document.querySelector(`[aria-label="${label}"]`)?.addEventListener("click", () => {
      cs.evalScript(jsx, (res) => showResult(res));
    });
  });

  // Crop Comp: AE renders the frame at the playhead (Alt+click: frames across
  // the whole comp) to temporary PNGs, the panel finds the pixels that show
  // (alpha > 0) and AE then crops to them.
  let cropBusy = false;
  document.querySelector('[aria-label="Crop Comp"]')?.addEventListener("click", (e) => {
    if (cropBusy) return;
    cropBusy = true;
    const done = (r) => { cropBusy = false; showResult(r); };
    showToast(e.altKey ? "Rendering frames…" : "Rendering the frame…", "ok", 120000);
    cs.evalScript(`qtpCropPrepare(${e.altKey ? 0 : 1})`, (res) => {
      if (!res || res.charAt(0) !== "{") { done(res); return; }
      let job, fs, zlib;
      try {
        job = JSON.parse(res);
        fs = cep_node['require']('fs');
        zlib = cep_node['require']('zlib');
      } catch (err) { done("ERR:Could not read the rendered frames"); return; }
      const files = [];
      job.targets.forEach((t) => t.files.forEach((f) => files.push(f)));
      const cleanup = () => {
        files.forEach((f) => { try { fs.unlinkSync(f); } catch (err) {} });
        try { fs.rmdirSync(job.folder); } catch (err) {}
      };
      const spec = [];
      let ti = 0, read = 0;
      const nextTarget = () => {
        if (ti >= job.targets.length) {
          cleanup();
          cs.evalScript(`qtpCropApply("${jsxStr(spec.join(";"))}", "${jsxStr(job.skipped)}", 0)`, done);
          return;
        }
        const t = job.targets[ti++];
        let box = null, fi = 0;
        const nextFile = () => {
          if (fi >= t.files.length) { spec.push(t.id + "," + (box ? box.join(",") : "none")); nextTarget(); return; }
          window.qtpPngFlat.alphaBoxFile(t.files[fi++], fs, zlib, (err, r) => {
            if (err) { cleanup(); done("ERR:Could not read a rendered frame (" + err + ")"); return; }
            showToast(`Reading frames… ${++read} / ${files.length}`, "ok", 120000);
            if (r.box) {
              // PNG pixels -> comp pixels (lower resolution renders are smaller)
              const sx = t.w / r.w, sy = t.h / r.h;
              const b = [r.box[0] * sx, r.box[1] * sy, r.box[2] * sx, r.box[3] * sy];
              box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b;
            }
            nextFile();
          });
        };
        nextFile();
      };
      nextTarget();
    });
  });

  // ── Snap (save frame as PNG, no dialogs) ─────────────────────────────────
  const jsxStr = (v) => String(v == null ? "" : v).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const snapFolderKey = "qtp_snap_folder";
  const getSnapFolder = () => { try { return localStorage.getItem(snapFolderKey) || ""; } catch (e) { return ""; } };
  const snapPick = document.getElementById("snap-pick");
  const refreshSnapPick = () => { if (snapPick) snapPick.dataset.tooltipInfo = getSnapFolder() ? "Custom folder: " + getSnapFolder() : "Choose the custom folder"; };
  refreshSnapPick();
  function chooseFolder(title) {
    try {
      const r = window.cep.fs.showOpenDialogEx(false, true, title, getSnapFolder() || "");
      if (r && r.err === 0) return (r.data && r.data.length) ? r.data[0] : null;
    } catch (e) {}
    return pickFolder(title);
  }
  snapPick?.addEventListener("click", () => {
    const f = chooseFolder("Folder for Snap PNGs");
    if (!f) return;
    try { localStorage.setItem(snapFolderKey, f); } catch (e) {}
    const custom = document.querySelector('input[name="snap-dest"][value="custom"]');
    if (custom) { custom.checked = true; custom.dispatchEvent(new Event("change")); }
    refreshSnapPick();
    showToast("Snap folder: " + f, "ok");
  });
  const snapArgs = () => {
    const dest = getRadioValue("snap-dest") || "project";
    return { dest, folder: dest === "custom" ? getSnapFolder() : "" };
  };
  document.getElementById("snap-open")?.addEventListener("click", () => {
    const a = snapArgs();
    cs.evalScript(`snapFolderPath("${a.dest}", "${jsxStr(a.folder)}")`, (res) => {
      if (!res || res.indexOf("ERR:") === 0 || _isEvalError(res)) { showResult(res || "ERR:Could not open the folder"); return; }
      try {
        const cp = cep_node['require']('child_process');
        if (_isMac) cp.exec(`open "${res}"`); else cp.exec(`explorer "${res}"`);
      } catch (e) { showToast(res, "ok", 5000); }
    });
  });
  document.getElementById("snap-btn")?.addEventListener("click", () => {
    const a = snapArgs();
    if (a.dest === "custom" && !a.folder) { showToast("Choose a custom folder first (… button)", "warn", 4000); return; }
    const name = document.getElementById("snap-name")?.value.trim() || "";
    const imp = document.getElementById("snap-import")?.checked ? 1 : 0;
    const add = document.getElementById("snap-add")?.checked ? 1 : 0;
    const alpha = document.getElementById("snap-alpha")?.checked === false ? 0 : 1;
    cs.evalScript(`saveFramePng("${jsxStr(name)}", "${a.dest}", "${jsxStr(a.folder)}", ${imp}, ${imp && add ? 1 : 0}, ${alpha})`, (res) => {
      if (!res || res.indexOf("PNG:") !== 0) { showResult(res); return; }
      // "PNG:<keep alpha>|r,g,b|path": take the comp background out of the
      // colours (alpha on) or drop the alpha (alpha off), then import if asked.
      const keep = res.charAt(4) === "1";
      const cut = res.indexOf("|", 6);
      const bg = res.slice(6, cut).split(",").map(Number);
      const file = res.slice(cut + 1);
      const parts = file.split(/[\\/]/), shown = parts.pop();
      const folder = parts.join(file.indexOf("\\") >= 0 ? "\\" : "/");
      const finish = (warn) => {
        if (imp) cs.evalScript(`qtpSnapImport("${jsxStr(file)}", ${add})`, (r) => showResult(warn && r.indexOf("Saved") === 0 ? warn : r));
        else showResult(warn || `Saved ${shown} to ${folder}`);
      };
      const failed = (e) => finish(`WARN:Saved ${shown}, but the PNG could not be cleaned up (${e})`);
      try {
        window.qtpPngFlat.fixFile(file, bg, keep, cep_node['require']('fs'), cep_node['require']('zlib'), (err) => {
          if (err) failed(err); else finish();
        });
      } catch (e) { failed(e); }
    });
  });

  // ── Settings persistence (localStorage) ────────────────────────────────
  const fields = [
    { id: "ease-in-input",  key: "qtp_ease_in"   },
    { id: "ease-out-input", key: "qtp_ease_out"  },
    { id: "both-input",     key: "qtp_ease_both" },
    { id: "stagger-num",    key: "qtp_stagger_num" },
    { id: "stagger-step",   key: "qtp_stagger_step" },
    { id: "wig-freq",       key: "qtp_wig_freq"  },
    { id: "wig-loop-sec",   key: "qtp_wig_loop_sec" },
    { id: "wig-pos",        key: "qtp_wig_pos"   },
    { id: "wig-rot",        key: "qtp_wig_rot"   },
    { id: "wig-scale",      key: "qtp_wig_scale" },
    { id: "wig-opac",       key: "qtp_wig_opac"  },
    { id: "cs-w",           key: "qtp_cs_w"      },
    { id: "cs-h",           key: "qtp_cs_h"      },
    { id: "cs-fps",         key: "qtp_cs_fps"    },
    { id: "cs-dur",         key: "qtp_cs_dur"    },
    { id: "snap-name",      key: "qtp_snap_name" },
    { id: "aud-h",          key: "qtp_aud_h"     },
    { id: "aud-op",         key: "qtp_aud_op"    },
    { id: "aud-dur",        key: "qtp_aud_dur"   },
  ];
  const checks = [
    { selector: '#affect-layer',              key: "qtp_affect_layer" },
    { selector: '#wig-loop',                  key: "qtp_wig_loop"     },
    { selector: '#wig-pos-on',                key: "qtp_wig_pos_on"   },
    { selector: '#wig-rot-on',                key: "qtp_wig_rot_on"   },
    { selector: '#wig-scale-on',              key: "qtp_wig_scale_on" },
    { selector: '#wig-opac-on',               key: "qtp_wig_opac_on"  },
    { selector: '#cs-w-on',                   key: "qtp_cs_w_on"      },
    { selector: '#cs-h-on',                   key: "qtp_cs_h_on"      },
    { selector: '#cs-fps-on',                 key: "qtp_cs_fps_on"    },
    { selector: '#cs-dur-on',                 key: "qtp_cs_dur_on"    },
    { selector: '#snap-import',               key: "qtp_snap_import" },
    { selector: '#snap-add',                  key: "qtp_snap_add"    },
    { selector: '#snap-alpha',                key: "qtp_snap_alpha"  },
    { selector: '#aud-wave',                  key: "qtp_aud_wave"    },
  ];
  fields.forEach(({ id, key }) => {
    const el = document.getElementById(id);
    if (!el) return;
    const v = localStorage.getItem(key);
    if (v !== null) {
      el.value = v;
      const slider = document.getElementById(id.replace("-input", "-slider"));
      if (slider) slider.value = v;
    }
    el.addEventListener("change", () => localStorage.setItem(key, el.value));
    el.addEventListener("input",  () => localStorage.setItem(key, el.value));
  });
  checks.forEach(({ selector, key }) => {
    const el = document.querySelector(selector);
    if (!el) return;
    const v = localStorage.getItem(key);
    if (v !== null) el.checked = v === "true";
    el.addEventListener("change", () => localStorage.setItem(key, el.checked));
  });

  ["remap-loop", "remap-type", "loop-dir", "loop-type", "cs-unit", "snap-dest", "aud-pos"].forEach((name) => {
    const key = "qtp_radio_" + name;
    let v = null;
    try { v = localStorage.getItem(key); } catch (e) {}
    if (v) {
      const el = document.querySelector(`input[name="${name}"][value="${v}"]`);
      if (el) el.checked = true;
    }
    document.querySelectorAll(`input[name="${name}"]`).forEach((el) => {
      el.addEventListener("change", () => { try { localStorage.setItem(key, el.value); } catch (e) {} });
    });
  });

}); // end DOMContentLoaded
