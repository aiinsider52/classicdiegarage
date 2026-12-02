(() => {
  /* ---------- Suchauftrag: epoch ruler ---------- */
  const search = document.querySelector("#search-form");
  if (search) {
    const segments = [...search.querySelectorAll(".ep-seg")];
    const picked = search.querySelector(".ep-picked");
    const note = search.querySelector('input[name="note"]');
    const budget = search.querySelector('select[name="budget"]');
    const sync = () => {
      const chosen = segments.filter((segment) => segment.getAttribute("aria-pressed") === "true");
      const labels = chosen.map((segment) => segment.querySelector(".ep-label").textContent);
      picked.textContent = labels.length ? DG_T("Gewählt: {list}", { list: labels.join(", ") }) : DG_T("Noch keine Epoche gewählt.");
      const epochs = chosen.map((segment) => segment.dataset.epoch);
      note.value = `Epoche: ${epochs.length ? epochs.join(", ") : "offen"}. ${budget.value}.`;
    };
    segments.forEach((segment) => segment.addEventListener("click", () => {
      segment.setAttribute("aria-pressed", String(segment.getAttribute("aria-pressed") !== "true"));
      sync();
    }));
    budget.addEventListener("change", sync);
    search.addEventListener("reset", () => {
      segments.forEach((segment) => segment.setAttribute("aria-pressed", "false"));
      window.setTimeout(sync);
    });
    sync();
  }

  /* ---------- Bewertung: three-step wizard ---------- */
  const wizard = document.querySelector("#sell-form");
  if (!wizard) return;
  const steps = [...wizard.querySelectorAll(".sw-step")];
  const progress = [...wizard.querySelectorAll(".sw-progress li")];
  const back = wizard.querySelector(".sw-back");
  const next = wizard.querySelector(".sw-next");
  const submit = wizard.querySelector(".sw-submit");
  const error = wizard.querySelector(".sw-error");
  const summary = wizard.querySelector(".sw-summary strong");
  const photoInput = wizard.querySelector('input[name="photos"]');
  const photoHint = wizard.querySelector(".sw-drop-hint");
  const photoHintDefault = photoHint.textContent;
  let current = 1;

  const show = (step, focus = true) => {
    current = step;
    steps.forEach((fieldset) => { fieldset.hidden = Number(fieldset.dataset.step) !== step; });
    progress.forEach((item, index) => {
      item.classList.toggle("is-active", index + 1 === step);
      item.classList.toggle("is-done", index + 1 < step);
      if (index + 1 === step) item.setAttribute("aria-current", "step");
      else item.removeAttribute("aria-current");
    });
    back.hidden = step === 1;
    next.hidden = step === steps.length;
    submit.hidden = step !== steps.length;
    error.hidden = true;
    if (focus) steps[step - 1].querySelector("input:not([type=radio]):not([type=hidden]), textarea, input[type=radio]:checked")?.focus({ preventScroll: true });
  };

  const validate = (step) => {
    const invalid = [...steps[step - 1].querySelectorAll("input, select, textarea")].find((field) => !field.checkValidity());
    if (!invalid) return true;
    const label = invalid.closest("label")?.childNodes[0]?.textContent?.trim() || DG_T("Dieses Feld");
    error.textContent = invalid.validity.valueMissing ? DG_T("Bitte {field} angeben.", { field: label }) : DG_T("Bitte {field} prüfen.", { field: label });
    error.hidden = false;
    invalid.focus();
    return false;
  };

  const value = (name) => (wizard.elements[name]?.value || "").trim();
  const updateSummary = () => {
    const mileage = value("mileage");
    const parts = [
      [value("year"), value("brand"), value("model")].filter(Boolean).join(" "),
      mileage && (/^\d[\d\s'.]*$/.test(mileage) ? `${mileage} km` : mileage),
      current > 1 && wizard.querySelector('input[name="condition"]:checked')?.value
    ].filter(Boolean);
    summary.textContent = parts.length ? parts.join(", ") : DG_T("Noch keine Angaben");
  };

  next.addEventListener("click", () => {
    if (!validate(current)) return;
    show(current + 1);
    updateSummary();
  });
  back.addEventListener("click", () => { show(current - 1); updateSummary(); });
  wizard.addEventListener("input", updateSummary);
  wizard.addEventListener("change", updateSummary);

  // Registered before lead.js: stop early submits (Enter key) and invalid final steps.
  wizard.addEventListener("submit", (event) => {
    if (current < steps.length) {
      event.preventDefault();
      event.stopImmediatePropagation();
      next.click();
      return;
    }
    if (!validate(current)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  });

  photoInput.addEventListener("change", () => {
    const count = photoInput.files.length;
    photoHint.textContent = count ? `${DG_T(count === 1 ? "{n} Foto ausgewählt" : "{n} Fotos ausgewählt", { n: count })}${count > 6 ? DG_T(", bitte höchstens 6") : ""}.` : photoHintDefault;
  });

  wizard.addEventListener("reset", () => {
    window.setTimeout(() => {
      show(1, false);
      photoHint.textContent = photoHintDefault;
      updateSummary();
    });
  });

  show(1, false);
})();
