// Show/hide load fields on selection
function onLoadTypeChange() {
  let lt = document.getElementById("loadType").value;
  document.getElementById("pointLoadFields").style.display =
    lt === "point" ? "" : "none";
  document.getElementById("udlFields").style.display =
    lt === "udl" ? "" : "none";
  document.getElementById("vdlFields").style.display =
    lt === "vdl" ? "" : "none";
}
// Optionally hide fields for certain beam types (extension point)
function onBeamTypeChange() {
  // For now, all fields always shown
  onLoadTypeChange();
}

let sfdChart, bmdChart, deflChart;

function calculate() {
  const beamType = document.getElementById("beamType").value;
  const loadType = document.getElementById("loadType").value;
  const L = parseFloat(document.getElementById("length").value);
  const E = parseFloat(document.getElementById("E").value) * 1e6; // MPa to Pa
  const I = parseFloat(document.getElementById("I").value);

  // Arrays
  let xs = [],
    sfd = [],
    bmd = [],
    deflection = [],
    summary = "";

  // For plotting
  let n = 80;
  for (let i = 0; i <= n; ++i) xs.push((L * i) / n);

  let valid = true;

  // Get load data
  let P = 0,
    a = 0,
    w = 0,
    wStart = 0,
    wEnd = 0,
    x1 = 0,
    x2 = 0; // for UD/VDL
  if (loadType === "point") {
    P = parseFloat(document.getElementById("pload").value) * 1000; // kN to N
    a = parseFloat(document.getElementById("ploadpos").value);
    if (isNaN(P) || isNaN(a) || a < 0 || a > L) valid = false;
  } else if (loadType === "udl") {
    w = parseFloat(document.getElementById("udl").value) * 1000; // kN/m to N/m
    x1 = parseFloat(document.getElementById("udlStart").value);
    x2 = parseFloat(document.getElementById("udlEnd").value);
    if (isNaN(w) || isNaN(x1) || isNaN(x2) || x1 < 0 || x2 > L || x1 >= x2)
      valid = false;
  } else if (loadType === "vdl") {
    w = parseFloat(document.getElementById("vdl").value) * 1000; // kN/m to N/m
    x1 = parseFloat(document.getElementById("vdlStart").value);
    x2 = parseFloat(document.getElementById("vdlEnd").value);
    if (isNaN(w) || isNaN(x1) || isNaN(x2) || x1 < 0 || x2 > L || x1 >= x2)
      valid = false;
  }

  if (!valid) {
    document.getElementById("summary").textContent =
      "Please enter valid load and position values!";
    [sfdChart, bmdChart, deflChart].forEach((c) => c && c.destroy());
    return;
  }

  // ---- Calculations for Each Beam/Load Type ----
  // For now, only one load type at a time (can be extended to superimpose)
  // [1] Simply Supported
  if (beamType === "simply-supported") {
    if (loadType === "point") {
      const R1 = (P * (L - a)) / L,
        R2 = (P * a) / L;
      summary += `Type: Simply Supported, Load: Point\nR1 = ${(
        R1 / 1000
      ).toFixed(2)} kN, R2 = ${(R2 / 1000).toFixed(2)} kN\n`;
      xs.forEach((x) => {
        let V = x < a ? R1 : R1 - P;
        let M = x < a ? R1 * x : R1 * x - P * (x - a);
        let delta;
        if (x <= a) {
          delta =
            (P * (L - a) * x * (L * L - x * x - (L - a) * (L - a))) /
            (6 * L * E * I);
        } else {
          delta =
            (P * a * (L - x) * (2 * L * x - x * x - a * a)) / (6 * L * E * I);
        }
        sfd.push(V / 1000);
        bmd.push(M / 1000);
        deflection.push(delta * 1000);
      });
    } else if (loadType === "udl") {
      // UDL x1-x2, magnitude w
      // Assuming full-span UDL if x1==0 && x2==L, but handles any segment
      const W = w * (x2 - x1);
      const xc = (x1 + x2) / 2;
      const R1 = (W * (L - xc)) / L;
      const R2 = W - R1;
      summary += `Type: Simply Supported, Load: UDL\nR1 = ${(R1 / 1000).toFixed(
        2
      )} kN, R2 = ${(R2 / 1000).toFixed(2)} kN\n`;
      xs.forEach((x) => {
        // Shear and moment superposed step-wise
        let V = R1,
          M = R1 * x;
        if (x > x1) {
          let effUDL = Math.min(x, x2) - x1;
          if (effUDL > 0) {
            V -= w * effUDL;
            M -= w * effUDL * (x - x1 - effUDL / 2);
          }
        }
        if (x > x2) {
          V -= w * (x2 - x1);
          M -= w * (x2 - x1) * (x - (x1 + x2) / 2);
        }
        // Deflection for full-span UDL only
        let delta = 0;
        if (x1 === 0 && x2 === L) {
          delta = ((w * x) / (24 * E * I)) * (L ** 3 - 2 * L * x ** 2 + x ** 3);
        }
        sfd.push(V / 1000);
        bmd.push(M / 1000);
        deflection.push(delta * 1000);
      });
    } else if (loadType === "vdl") {
      // Triangular load starts at x1, ends at x2, peak w at x2
      // For full-span: R1 = w*L/6, R2 = w*L/3
      if (x1 === 0 && x2 === L) {
        const R1 = (w * L) / 6,
          R2 = (w * L) / 3,
          W = 0.5 * w * L;
        summary += `Type: Simply Supported, Load: VDL triangular from 0 to L, Peak=${(
          w / 1000
        ).toFixed(2)} kN/m\nR1=${(R1 / 1000).toFixed(2)}kN, R2=${(
          R2 / 1000
        ).toFixed(2)}kN\n`;
        xs.forEach((x) => {
          let V = R1 - (w * x ** 2) / (2 * L);
          let M = R1 * x - (w * x ** 3) / (6 * L);
          // Deflection at x for full span triangular VDL
          let delta =
            ((w * x) / (120 * E * I)) * (x ** 4 - 2 * L * x ** 3 + L ** 3 * x);
          sfd.push(V / 1000);
          bmd.push(M / 1000);
          deflection.push(delta * 1000);
        });
      } else {
        // Segment VDL not implemented: would require further integration
        for (let i = 0; i <= n; ++i)
          sfd.push(0), bmd.push(0), deflection.push(0);
        summary += "Partial-span VDL not implemented";
      }
    }
  }
  // [2] Cantilever
  else if (beamType === "cantilever") {
    if (loadType === "point") {
      summary += `Type: Cantilever, Load: Point\n`;
      xs.forEach((x) => {
        let V = x < a ? 0 : -P;
        let M = x < a ? 0 : -P * (x - a);
        let delta =
          x < a ? 0 : (P * (x - a) ** 2 * (3 * L - (x - a))) / (6 * E * I);
        sfd.push(V / 1000);
        bmd.push(M / 1000);
        deflection.push(delta * 1000);
      });
    } else if (loadType === "udl") {
      // Full-span only for formula
      if (x1 === 0 && x2 === L) {
        summary += `Type: Cantilever, Load: UDL\n`;
        xs.forEach((x) => {
          let V = -w * (L - x);
          let M = (-w * (L - x) ** 2) / 2;
          let delta =
            ((w * x ** 2) / (24 * E * I)) * (6 * L ** 2 - 4 * L * x + x ** 2);
          sfd.push(V / 1000);
          bmd.push(M / 1000);
          deflection.push(delta * 1000);
        });
      } else {
        for (let i = 0; i <= n; ++i)
          sfd.push(0), bmd.push(0), deflection.push(0);
        summary += "Partial-span UDL not implemented";
      }
    } else if (loadType === "vdl") {
      // Full-span only, VDL starts at free (0) and max at fixed (L)
      if (x1 === 0 && x2 === L) {
        summary += `Type: Cantilever, Load: VDL\n`;
        xs.forEach((x) => {
          let V = (-w * (L - x) ** 2) / (2 * L);
          let M = (-w * (L - x) ** 3) / (6 * L);
          let delta =
            ((w * x ** 2) / (360 * E * I)) * (15 * L ** 2 - 7 * L * x + x ** 2);
          sfd.push(V / 1000);
          bmd.push(M / 1000);
          deflection.push(delta * 1000);
        });
      }
    }
  }
  // [3] Overhanging
  else if (beamType === "overhanging") {
    // For demonstration: left support at 0, right at L, overhangs not included (basic single-span)
    if (loadType === "point") {
      const R1 = (P * (L - a)) / L,
        R2 = (P * a) / L;
      summary += `Type: Overhanging, Load: Point (using simple span approx)\nR1 = ${(
        R1 / 1000
      ).toFixed(2)} kN, R2 = ${(R2 / 1000).toFixed(2)} kN\n`;
      xs.forEach((x) => {
        let V = x < a ? R1 : R1 - P;
        let M = x < a ? R1 * x : R1 * x - P * (x - a);
        let delta;
        if (x <= a) {
          delta =
            (P * (L - a) * x * (L * L - x * x - (L - a) * (L - a))) /
            (6 * L * E * I);
        } else {
          delta =
            (P * a * (L - x) * (2 * L * x - x * x - a * a)) / (6 * L * E * I);
        }
        sfd.push(V / 1000);
        bmd.push(M / 1000);
        deflection.push(delta * 1000);
      });
    } else if (loadType === "udl") {
      // Partial-span UDL on overhanging (approx as simple supported span formula, for education)
      if (x1 === 0 && x2 === L) {
        const W = w * L,
          R1 = W / 2,
          R2 = W / 2;
        summary += `Type: Overhanging, Load: UDL (as simple supported)\nR1 = ${(
          R1 / 1000
        ).toFixed(2)} kN, R2 = ${(R2 / 1000).toFixed(2)} kN\n`;
        xs.forEach((x) => {
          let V = R1 - w * x;
          let M = R1 * x - (w * x ** 2) / 2;
          let delta =
            ((w * x) / (24 * E * I)) * (L ** 3 - 2 * L * x ** 2 + x ** 3);
          sfd.push(V / 1000);
          bmd.push(M / 1000);
          deflection.push(delta * 1000);
        });
      }
    }
  }
  // [4] Fixed Both Ends (basic cases)
  else if (beamType === "fixed") {
    if (loadType === "point") {
      // Load at distance a from left
      // Formulas from fixed beam tables; only for a/L=0.5 (center) shown for brevity
      if (Math.abs(a - L / 2) < 1e-3) {
        // Load at midspan
        let R = P / 2,
          M0 = (P * L) / 8;
        summary += `Type: Fixed, Point at Center: End Moments = ${(
          M0 / 1000
        ).toFixed(2)} kNm\nR = ${(R / 1000).toFixed(2)} kN each\n`;
        xs.forEach((x) => {
          let V = x < L / 2 ? R : R - P;
          let M = x < L / 2 ? M0 + R * x : M0 + R * x - P * (x - L / 2);
          let delta =
            (P * x * (L ** 3 - 2 * L * x ** 2 + x ** 3)) / (48 * E * I);
          sfd.push(V / 1000);
          bmd.push(M / 1000);
          deflection.push(delta * 1000);
        });
      } else {
        summary +=
          "Fixed beam: Point only supported for midspan (a = L/2) here.";
        xs.forEach(() => {
          sfd.push(0);
          bmd.push(0);
          deflection.push(0);
        });
      }
    } else if (loadType === "udl") {
      if (x1 === 0 && x2 === L) {
        // Full-span UDL only
        let Mo = (-w * L ** 2) / 12;
        summary += `Type: Fixed, UDL full span: End Moments = ${(
          Mo / 1000
        ).toFixed(2)} kNm\n`;
        xs.forEach((x) => {
          let V = w * (L / 2 - x);
          let M = Mo + ((w * x) / 2) * (L - x);
          let delta =
            (w * x * (L ** 3 - 2 * L * x ** 2 + x ** 3)) / (24 * E * I) -
            (w * x * (L - x) ** 2) / (8 * E * I);
          sfd.push(V / 1000);
          bmd.push(M / 1000);
          deflection.push(delta * 1000);
        });
      } else {
        summary += "Fixed: Partial UDL not supported.";
        xs.forEach(() => {
          sfd.push(0);
          bmd.push(0);
          deflection.push(0);
        });
      }
    } else if (loadType === "vdl") {
      summary += "Fixed: VDL not implemented for brevity.";
      xs.forEach(() => {
        sfd.push(0);
        bmd.push(0);
        deflection.push(0);
      });
    }
  }

  // Output summary and draw charts
  document.getElementById("summary").textContent =
    summary + `\nSFD, BMD: units kN and kNm. Deflection: mm (amplified).`;
  drawChart("sfdChart", xs, sfd, "Shear Force Diagram (kN)", "SFD", "#0984e3");
  drawChart(
    "bmdChart",
    xs,
    bmd,
    "Bending Moment Diagram (kNm)",
    "BMD",
    "#00b894"
  );
  drawChart(
    "deflChart",
    xs,
    deflection,
    "Deflected Shape (mm, amplified)",
    "Deflection",
    "#fdcb6e"
  );
}

// Chart.js helper
function drawChart(id, xs, ys, label, legend, color) {
  const ctx = document.getElementById(id).getContext("2d");
  const data = {
    labels: xs.map((x) => x.toFixed(2)),
    datasets: [
      {
        label: legend,
        data: ys,
        borderColor: color,
        borderWidth: 2,
        fill: legend === "Deflection",
        backgroundColor:
          legend === "Deflection" ? "rgba(253,203,110,0.18)" : "rgba(0,0,0,0)",
        pointRadius: 0,
        tension: 0.12,
      },
    ],
  };
  const opts = {
    responsive: true,
    plugins: {
      legend: { display: false },
      title: { display: true, text: label },
    },
    scales: {
      x: { title: { display: true, text: "Position along beam (m)" } },
    },
  };
  if (window[id + "Obj"]) window[id + "Obj"].destroy();
  window[id + "Obj"] = new Chart(ctx, { type: "line", data, options: opts });
  
}
