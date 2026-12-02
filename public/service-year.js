(() => {
  const board = document.querySelector(".service-year .sy-board");
  if (!board) return;

  const lang = window.DG_I18N.lang;
  const monthNames = (month) => Array.from({ length: 12 }, (_, index) => new Intl.DateTimeFormat(lang, { month }).format(new Date(2024, index, 15)).replace(/\.$/, ""));
  const SHORT = lang === "de" ? ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"] : monthNames("short");
  const LONG = lang === "de" ? ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"] : monthNames("long");
  const AND = ` ${DG_T("und")} `;
  const now = new Date().getMonth() + 1;

  // "3,4,10,11" -> "Mär–Apr und Okt–Nov"
  const describe = (months) => {
    if (!months.length) return DG_T("Ganzjährig");
    const ranges = [];
    months.forEach((month) => {
      const last = ranges[ranges.length - 1];
      if (last && month === last[1] + 1) last[1] = month;
      else ranges.push([month, month]);
    });
    return ranges.map(([from, to]) => (from === to ? SHORT[from - 1] : `${SHORT[from - 1]}–${SHORT[to - 1]}`)).join(AND);
  };

  board.querySelector(`.sy-months [data-m="${now}"]`)?.classList.add("is-now");

  const rows = [...board.querySelectorAll(".sy-row")].map((row) => {
    const peaks = (row.dataset.peak || "").split(",").filter(Boolean).map(Number);
    row.querySelectorAll(".sy-track i").forEach((cell) => {
      const month = Number(cell.dataset.m);
      cell.dataset.l = SHORT[month - 1].charAt(0);
      cell.style.setProperty("--d", `${(month - 1) * 45}ms`);
      if (month === now) cell.classList.add("is-now");
    });
    const current = peaks.includes(now);
    row.classList.toggle("is-current", current);
    const season = row.querySelector(".sy-season");
    season.textContent = current ? DG_T("Jetzt: {season}", { season: describe(peaks) }) : describe(peaks);
    return { name: row.querySelector(".sy-name").textContent, peaks, current };
  });

  const note = board.querySelector(".sy-now");
  const currentNames = rows.filter((row) => row.current).map((row) => row.name);
  if (currentNames.length) {
    note.textContent = DG_T("Im {month} aktuell: {list}.", { month: LONG[now - 1], list: currentNames.join(", ") });
  } else {
    for (let step = 1; step <= 12; step += 1) {
      const month = ((now - 1 + step) % 12) + 1;
      const upcoming = rows.filter((row) => row.peaks.includes(month)).map((row) => row.name);
      if (upcoming.length) {
        const yearRound = rows.filter((row) => !row.peaks.length).map((row) => row.name);
        note.textContent = DG_T("{month}: {yearRound} wie immer. Ab {next} beginnt die Saison für {upcoming}.", { month: LONG[now - 1], yearRound: yearRound.join(AND), next: LONG[month - 1], upcoming: upcoming.join(AND) });
        break;
      }
    }
  }
  note.hidden = !note.textContent;

  // A single "Heute" line runs through every row at the current month.
  const list = board.querySelector(".sy-list");
  const nowLabel = board.querySelector(`.sy-months [data-m="${now}"]`);
  const today = document.createElement("span");
  today.className = "sy-today";
  today.setAttribute("aria-hidden", "true");
  board.appendChild(today);
  const placeToday = () => {
    if (!nowLabel || !nowLabel.offsetParent) { today.hidden = true; return; }
    const boardBox = board.getBoundingClientRect();
    const labelBox = nowLabel.getBoundingClientRect();
    today.hidden = false;
    today.style.left = `${labelBox.left - boardBox.left + labelBox.width / 2}px`;
    today.style.top = `${list.offsetTop}px`;
    today.style.height = `${list.offsetHeight}px`;
  };
  placeToday();
  if ("ResizeObserver" in window) new ResizeObserver(placeToday).observe(board);
  else window.addEventListener("resize", placeToday);

  const reveal = () => board.classList.add("is-in");
  if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    reveal();
    return;
  }
  board.classList.add("will-reveal");
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      reveal();
      observer.disconnect();
    }
  }, { threshold: 0.25 });
  observer.observe(board);
})();
