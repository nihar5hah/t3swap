// Copy buttons, shelf filters and the submit form. No dependencies.
const flash = (btn, text = "Copied") => {
  const label = btn.innerHTML;
  btn.classList.add("copied");
  btn.textContent = text;
  setTimeout(() => {
    btn.classList.remove("copied");
    btn.innerHTML = label;
  }, 1600);
};

async function copy(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    flash(btn);
  } catch {
    // Clipboard blocked (insecure context or permissions): select the text for a manual copy.
    flash(btn, "Press ⌘C");
    const area = Object.assign(document.createElement("textarea"), { value: text });
    document.body.append(area);
    area.select();
    setTimeout(() => area.remove(), 1600);
  }
}

document.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-copy], [data-copy-text]");
  if (!btn) return;
  event.preventDefault();
  if (btn.dataset.copyText) return copy(btn.dataset.copyText, btn);
  const source = document.getElementById(btn.dataset.copy);
  if (!source) return;
  copy(source.tagName === "TEMPLATE" ? source.content.textContent : source.textContent, btn);
});

// Shelf: one kind filter plus free-text search.
const grid = document.querySelector("[data-grid]");
if (grid) {
  const cards = [...grid.querySelectorAll(".card")];
  const empty = document.querySelector("[data-empty]");
  const search = document.querySelector("[data-search]");
  let kind = "all";
  const apply = () => {
    const q = search.value.trim().toLowerCase();
    let shown = 0;
    for (const card of cards) {
      const visible = (kind === "all" || card.dataset.kind === kind) && (!q || card.dataset.text.includes(q));
      card.hidden = !visible;
      if (visible) shown += 1;
    }
    empty.hidden = shown > 0;
  };
  document.querySelectorAll("[data-filter]").forEach((chip) =>
    chip.addEventListener("click", () => {
      kind = chip.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach((c) => {
        c.classList.toggle("on", c === chip);
        c.setAttribute("aria-pressed", String(c === chip));
      });
      apply();
    }),
  );
  search.addEventListener("input", apply);
}

// Submit: build a listing from the form and open it as a prefilled GitHub issue.
const form = document.querySelector("[data-submit-form]");
if (form) {
  const status = form.querySelector("[data-form-status]");
  const listing = () => {
    const f = new FormData(form);
    const get = (k) => String(f.get(k) ?? "").trim();
    return {
      title: get("title"),
      author: get("author").replace(/^@/, ""),
      kind: get("kind"),
      summary: get("summary"),
      install: { type: "branch", repo: get("repo").replace(/\/$/, ""), branch: get("branch") },
      baseVersion: get("base"),
      notes: get("notes") ? [get("notes")] : [],
    };
  };
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const l = listing();
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(l.install.repo)) {
      status.textContent = "Use a GitHub repository URL, like https://github.com/you/t3code.";
      return;
    }
    const body = `A new listing for T3 Swap.\n\n\`\`\`json\n${JSON.stringify(l, null, 2)}\n\`\`\`\n\n- [ ] Changes only the web UI\n- [ ] Applies on the T3 Code version above`;
    const url = `https://github.com/${form.dataset.repo}/issues/new?title=${encodeURIComponent(`Listing: ${l.title}`)}&body=${encodeURIComponent(body)}&labels=listing`;
    window.open(url, "_blank", "noopener");
    status.textContent = "Opened GitHub in a new tab. Submit the issue there.";
  });
  form.querySelector("[data-copy-form]").addEventListener("click", (event) => {
    if (!form.reportValidity()) return;
    copy(JSON.stringify(listing(), null, 2), event.currentTarget);
  });
}
