/*
 * REPORT CARD — D3 data joins with read-only experiment snapshots.
 * app.js measures the simulation; this file only turns those measurements
 * into HTML and SVG. Keeping those jobs separate makes each easier to learn.
 */

function formatReportTime(seconds) {
  return seconds < 60 ? `${seconds.toFixed(1)}s` : `${(seconds / 60).toFixed(1)} min`;
}

function renderReportCard() {
  const report = state.report;
  document.querySelector("#report-empty").hidden = Boolean(report);
  document.querySelector("#report-results").hidden = !report;
  document.querySelector("#report-status").textContent = report
    ? `${report.status === "complete" ? "Final report" : report.status === "paused" ? "Paused snapshot — return to Test and Resume to continue" : "Stopped early — partial results"} · ${formatReportTime(report.elapsedMs / 1000)} simulated · ${report.crowdCount} visitors`
    : "Run a simulation to see your report.";
  if (!report) return;

  const cards = [
    { label: "Visitor rating", value: report.rating.count ? `${report.rating.mean.toFixed(2)} / 5` : "—", detail: `${report.rating.count} submitted reviews` },
    { label: "Successful visits", value: `${report.served} / ${report.crowdCount}`, detail: `${report.failed} failed · ${report.recovered ?? 0} recovered · ${report.unfinished} still in progress` },
    { label: "Batch throughput", value: `${report.throughput.toFixed(1)} / min`, detail: "Successful visits per simulated minute" },
    { label: "95th percentile wait", value: report.waits.count ? formatReportTime(report.waits.p95) : "—", detail: report.waits.count
      ? `Mean ${formatReportTime(report.waits.mean)} · median ${formatReportTime(report.waits.median)} · n=${report.waits.count}` : "No visitor has reached first service" },
  ];
  const stats = d3.select("#report-stats").selectAll(".report-stat").data(cards).join("article").attr("class", "report-stat");
  // Nested joins are a small, useful D3 pattern: each card owns three children.
  stats.selectAll("span").data(card => [card.label]).join("span").text(value => value);
  stats.selectAll("strong").data(card => [card.value]).join("strong").text(value => value);
  stats.selectAll("small").data(card => [card.detail]).join("small").text(value => value);

  renderUtilizationMap(report);
  renderRatingChart(report);
  renderReportComplaints(report);
  renderReportReviews(report);
  renderReportDiagnostics(report);
}

function renderReportDiagnostics(report) {
  const events = report.diagnostics ?? [];
  const removals = events.filter(event => event.action === "removed");
  document.querySelector("#report-diagnostics-summary").textContent =
    `${removals.length} visitors removed by the stuck-person safeguard · ${events.filter(e=>e.action === "repath").length} route retries. `
    + `Hand washing: ${report.completedWashes ?? 0} of ${report.plannedWashes ?? 0} planned washes completed. `
    + `Route cache: ${report.routeCacheSize ?? 0} / 2048 entries.`;
  document.querySelector("#report-diagnostics-warning").textContent = removals.length
    ? "Safeguard removals are excluded from ratings and complaint counts, and are not successful visits. Removed bodies can affect later throughput: treat this run as a diagnostic, not a clean design comparison."
    : "No safeguard removals. Diagnostics do not add review penalties. Normal queue waits and timed stall/sink use are not classified as frozen.";
  d3.select("#report-diagnostics").selectAll("li").data(events).join("li")
    .text(event => `Person ${event.personId} · ${event.action === "removed" ? "Removed" : "Route retried"} at ${formatReportTime(event.atSeconds)} · ${event.status} · ${event.reason} · ${formatReportTime(event.stalledSeconds)} without progress · location ${Math.round(event.position.x)}, ${Math.round(event.position.y)}`);
}

function renderUtilizationMap(report) {
  const measure = document.querySelector("#report-measure").value;
  const withDemand = measure === "demandUtilization";
  // The color scale maps a fraction (0–1) to an SVG fill. It does not scale
  // relative to the best fixture: 100% always means continuous actual use.
  const color = d3.scaleSequential(d3.interpolateRgb("#f1dfb3", "#17675f")).domain([0, 1]);
  const valueFor = fixture => withDemand && !report[`${fixture.type}DemandMs`] ? null : fixture[measure];
  const percent = value => value === null ? "N/A" : `${(value * 100).toFixed(1)}%`;
  document.querySelector("#report-utilization-description").textContent = withDemand
    ? `Only periods with someone still waiting, searching, or approaching that fixture type. Stall demand: ${formatReportTime(report.stallDemandMs / 1000)}; sink demand: ${formatReportTime(report.sinkDemandMs / 1000)}. Demand is site-wide, not room-specific.`
    : "Actual service time divided by the entire test duration, including startup and the final departures.";
  const map = d3.select("#utilization-map");
  map.selectAll(".report-floor").data([FLOOR]).join("rect").attr("class", "report-floor")
    .attr("x", d => d.x).attr("y", d => d.y).attr("width", d => d.width).attr("height", d => d.height);
  map.selectAll(".report-site-boundary").data(CLOSED_SITE_AREAS).join("rect").attr("class", "report-site-boundary")
    .attr("x", d => d.x).attr("y", d => d.y).attr("width", d => d.width).attr("height", d => d.height)
    .attr("fill", "url(#closed-site-hatch)");
  map.selectAll(".report-wall").data(report.walls).join("rect").attr("class", "report-wall")
    .attr("x", d => d.x).attr("y", d => d.y).attr("width", d => d.width).attr("height", d => d.height);
  const fixtures = map.selectAll(".report-fixture").data(report.fixtures, d => `${d.type}:${d.id}`)
    .join(enter => {
      const group = enter.append("g").attr("class", "report-fixture").attr("tabindex", 0);
      group.append("rect"); group.append("text"); group.append("title");
      return group;
    });
  fixtures.attr("transform", d => `translate(${d.x} ${d.y})`)
    .attr("aria-label", d => `${d.name}: ${percent(valueFor(d))} utilization, ${d.visits} completed services`);
  fixtures.select("rect").attr("width", d => d.width).attr("height", d => d.height)
    .attr("rx", d => d.type === "sink" ? 5 : 0)
    .attr("fill", d => valueFor(d) === null ? "#d4d9d7" : color(valueFor(d)));
  fixtures.select("text").attr("x", d => d.width / 2).attr("y", d => d.height / 2 + 4)
    .attr("fill", d => valueFor(d) > 0.6 ? "white" : "#18352e")
    .text(d => `${d.type === "stall" ? "S" : "K"}${d.id}`);
  fixtures.select("title").text(d => `${d.name}\n${percent(valueFor(d))} utilization\n${d.visits} completed services\n${formatReportTime(d.serviceMs / 1000)} in use`);

  // Wayfinding changed this experiment's behavior, so keep its original
  // arrows on the map even after the next layout is edited in Room.
  const signs = map.selectAll(".report-sign").data(report.signs ?? [], sign => sign.id)
    .join(enter => {
      const group = enter.append("g").attr("class", "report-sign").attr("role", "img");
      group.append("rect").attr("rx", 4).attr("stroke", "white").attr("stroke-width", 1.5);
      group.append("text").attr("class", "report-sign-arrow").attr("x", 14).attr("y", 19)
        .attr("fill", "white").attr("font-size", 22).attr("text-anchor", "middle");
      group.append("text").attr("class", "report-sign-label").attr("x", 28).attr("y", 18)
        .attr("fill", "white").attr("font-size", 10).attr("font-weight", 700);
      return group;
    });
  signs.attr("transform", sign => `translate(${sign.x} ${sign.y})`)
    .attr("aria-label", sign => `${sign.kind === "exit" ? "Exit" : "To stalls"} arrow ${["right", "down", "left", "up"][(sign.rotation ?? 0) / 90]}`)
    .raise();
  signs.select("rect").attr("width", sign => sign.width ?? SIGN_WIDTH)
    .attr("height", sign => sign.height ?? SIGN_HEIGHT)
    .attr("fill", sign => sign.kind === "exit" ? "#18734a" : "#254a76");
  signs.select(".report-sign-arrow").text(sign => ["→", "↓", "←", "↑"][(sign.rotation ?? 0) / 90]);
  signs.select(".report-sign-label").text(sign => sign.kind === "exit" ? "EXIT" : "STALLS");

  const rows = d3.select("#fixture-metrics").selectAll("tr").data(report.fixtures, d => `${d.type}:${d.id}`).join("tr");
  rows.selectAll("td").data(d => [d.name, d.visits, formatReportTime(d.serviceMs / 1000), percent(d.utilization),
    percent(report[`${d.type}DemandMs`] ? d.demandUtilization : null)])
    .join("td").text(value => value);
}

function renderRatingChart(report) {
  const ratings = d3.range(1, 6).map(stars => ({ stars, count: report.reviews.filter(r => r.stars === stars).length }));
  const x = d3.scaleBand().domain(ratings.map(d => d.stars)).range([35, 365]).padding(0.25);
  const y = d3.scaleLinear().domain([0, Math.max(1, d3.max(ratings, d => d.count))]).nice().range([156, 24]);
  const chart = d3.select("#rating-chart");
  chart.selectAll(".rating-bar").data(ratings).join("rect").attr("class", "rating-bar")
    .attr("x", d => x(d.stars)).attr("width", x.bandwidth())
    .attr("y", d => y(d.count)).attr("height", d => y(0) - y(d.count))
    .attr("fill", d => d.stars < 3 ? "#b76645" : "#17675f");
  chart.selectAll(".rating-count").data(ratings).join("text").attr("class", "rating-count")
    .attr("x", d => x(d.stars) + x.bandwidth() / 2).attr("y", d => y(d.count) - 7).text(d => d.count);
  chart.selectAll(".rating-label").data(ratings).join("text").attr("class", "rating-label")
    .attr("x", d => x(d.stars) + x.bandwidth() / 2).attr("y", 179).text(d => `${d.stars} ★`);
  document.querySelector("#report-rating-summary").textContent = report.reviews.length
    ? `${report.reviews.length} submitted reviews, including failures. ${ratings.map(r => `${r.stars} star: ${r.count}`).join(" · ")}.`
    : "No submitted reviews yet. Live reviews remain available by hovering over visitors in Test.";
}

function renderReportComplaints(report) {
  const labels = { wait: "Long waits", squeezing: "Crowded aisles",
    exit: "Slow exits", lost: "Could not complete the route", privacy: "Exposed stall doorway" };
  const complaints = Object.entries(report.complaints)
    .filter(([reason]) => Object.hasOwn(labels, reason))
    .sort((a, b) => b[1] - a[1]);
  const container = d3.select("#report-complaints");
  container.selectAll(".complaint-empty").data(complaints.length ? [] : [1]).join("p").attr("class", "complaint-empty")
    .text(report.reviews.length ? "No complaints in submitted reviews." : "Complaints appear after visitors finish.");
  const rows = container.selectAll(".complaint-row").data(complaints, d => d[0]).join("div").attr("class", "complaint-row");
  rows.selectAll("span").data(d => [`${labels[d[0]]} · ${d[1]} (${Math.round(d[1] / report.reviews.length * 100)}%)`])
    .join("span").text(d => d);
  rows.selectAll("i").data(d => [d[1] / report.reviews.length]).join("i").style("width", d => `${d * 100}%`);
}

function renderReportReviews(report) {
  const filter = document.querySelector("#report-review-filter").value;
  const reviews = report.reviews.filter(r => filter === "low" ? r.stars <= 2 : filter === "high" ? r.stars >= 4
    : filter === "failed" ? r.failed : true).sort((a, b) => a.stars - b.stars || a.id - b.id);
  const list = d3.select("#report-reviews");
  list.selectAll(".report-no-reviews").data(reviews.length ? [] : [1]).join("p").attr("class", "report-no-reviews")
    .text("No submitted reviews match this filter.");
  const rows = list.selectAll(".report-review").data(reviews, r => r.id).join("article").attr("class", "report-review");
  rows.selectAll("strong").data(r => [`${r.stars} / 5 ★ · Person ${r.id}${r.failed ? " · Failed visit" : ""}`]).join("strong").text(d => d);
  rows.selectAll("p").data(r => [r.message]).join("p").text(d => d);
}

// These handlers run after parsing the report's HTML but before app.js starts.
document.querySelector('[data-action="report-to-test"]').addEventListener("click", () => setMode("test"));
document.querySelector("#report-measure").addEventListener("change", () => state.report && renderUtilizationMap(state.report));
document.querySelector("#report-review-filter").addEventListener("change", () => state.report && renderReportReviews(state.report));
