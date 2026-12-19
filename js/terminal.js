/* ============================================================
   DIKA/OS — terminal
   A constrained, read-only navigation surface.
   No eval, no fetch, no shell, no filesystem access.
   ============================================================ */
(function () {
  "use strict";

  var root = document.querySelector("[data-terminal]");
  if (!root) return;

  var form = root.querySelector("[data-term-form]");
  var input = root.querySelector("[data-term-input]");
  var log = root.querySelector("[data-term-log]");
  var dataEl = document.getElementById("term-data");
  if (!form || !input || !log) return;

  var LANG = document.documentElement.lang === "id" ? "id" : "en";
  var PREFIX = LANG === "id" ? "/id" : "";
  function t(en, id) {
    return LANG === "id" ? id : en;
  }

  var data = { projects: [], stack: [], site: {} };
  if (dataEl) {
    try {
      data = JSON.parse(dataEl.textContent);
    } catch (error) {
      data = { projects: [], stack: [], site: {} };
    }
  }

  var projects = Array.isArray(data.projects) ? data.projects : [];
  var bySlug = {};
  projects.forEach(function (project) {
    bySlug[project.slug] = project;
  });

  var history = [];
  var cursor = -1;
  var hasGreeted = false;

  /* ---------- output helpers ---------- */

  function addLine(text, className, href) {
    var line = document.createElement("span");
    line.className = "term-line" + (className ? " " + className : "");

    if (href) {
      var link = document.createElement("a");
      link.href = href;
      link.textContent = text;
      line.appendChild(link);
    } else {
      line.textContent = text === "" ? "\u00a0" : text;
    }

    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
    return line;
  }

  function addCommandLine(command) {
    addLine(command, "term-line--cmd");
  }

  function addTable(rows) {
    rows.forEach(function (row) {
      var line = document.createElement("span");
      line.className = "term-line";

      var key = document.createElement("span");
      key.className = "term-key";
      key.textContent = String(row[0]).padEnd(18, " ");
      line.appendChild(key);

      if (row[2]) {
        var link = document.createElement("a");
        link.href = row[2];
        link.textContent = row[1];
        line.appendChild(link);
      } else {
        line.appendChild(document.createTextNode(row[1]));
      }

      log.appendChild(line);
    });
    log.scrollTop = log.scrollHeight;
  }

  /* ---------- command handlers ---------- */

  function cmdHelp() {
    addLine(t("Available commands:", "Perintah yang tersedia:"));
    addTable([
      ["help", t("show this list", "tampilkan daftar ini")],
      ["about", t("portfolio overview", "ringkasan portofolio")],
      ["projects", t("list published projects", "daftar proyek yang terbit")],
      ["stack", t("technologies used", "teknologi yang digunakan")],
      ["contact", t("contact details", "detail kontak")],
      ["open <slug>", t("open a project case study", "buka studi kasus proyek")],
      ["clear", t("clear the console", "bersihkan konsol")]
    ]);
    addLine("");
    addLine(
      t("The same links are available on the page.", "Tautan yang sama tersedia di halaman."),
      "term-line--ok"
    );
  }

  function cmdAbout() {
    if (LANG === "id") {
      addLine("DIKA/OS adalah portofolio Dika, software engineer yang membangun", "term-line--value");
      addLine("aplikasi web dan situs statis.", "term-line--value");
      addLine("Fokus: antarmuka React dan TypeScript, static export, dan pengujian otomatis.");
    } else {
      addLine("DIKA/OS is the portfolio of Dika, a software engineer building", "term-line--value");
      addLine("web applications and static sites.", "term-line--value");
      addLine("Focus: React and TypeScript interfaces, static exports, and automated testing.");
    }
    addLine("");
    addLine(t("Read more", "Baca selengkapnya"), null, PREFIX + "/#about");
  }

  function cmdProjects() {
    if (!projects.length) {
      addLine(t("No published projects yet.", "Belum ada proyek yang terbit."), "term-line--err");
      return;
    }

    addLine(t("Published projects (", "Proyek terbit (") + projects.length + "):");
    projects.forEach(function (project, index) {
      var label =
        (index + 1 < 10 ? "0" : "") + (index + 1) + "  " + project.name + " — " +
        (project.statusLabel || project.status);
      addLine(label + "  " + project.tagline, null, PREFIX + "/projects/" + project.slug + "/");
    });
    addLine("");
    addLine(t("Open a project with: open <slug>", "Buka proyek dengan: open <slug>"), "term-line--ok");
    addLine("Slugs: " + projects.map(function (p) { return p.slug; }).join(", "));
  }

  function cmdStack() {
    if (!Array.isArray(data.stack) || !data.stack.length) {
      addLine(t("Stack data unavailable.", "Data stack tidak tersedia."), "term-line--err");
      return;
    }

    addLine(t("Technologies:", "Teknologi:"));
    data.stack.forEach(function (group) {
      addLine(group.group + ": " + group.items.join(", "));
    });
  }

  function cmdContact() {
    var site = data.site || {};
    addLine(t("Contact:", "Kontak:"));
    if (site.email) addLine("email     " + site.email, null, "mailto:" + site.email);
    if (site.github) addLine("github    " + site.github, null, site.github);
    if (site.instagram) addLine("instagram " + site.instagram, null, site.instagram);
    addLine("");
    addLine(
      t("Direct links. No forms or tracking.", "Tautan langsung. Tanpa formulir atau pelacakan."),
      "term-line--ok"
    );
  }

  function cmdClear() {
    log.textContent = "";
  }

  function cmdOpen(argument) {
    if (!argument) {
      addLine(t("Usage: open <slug>", "Pemakaian: open <slug>"), "term-line--err");
      addLine("Slugs: " + projects.map(function (p) { return p.slug; }).join(", "));
      return;
    }

    var slug = argument.toLowerCase();
    if (!bySlug[slug]) {
      addLine(t("Project not published: ", "Proyek belum terbit: ") + slug, "term-line--err");
      addLine(t("Try: ", "Coba: ") + projects.map(function (p) { return p.slug; }).join(", "));
      return;
    }

    addLine(t("Opening ", "Membuka ") + bySlug[slug].name + "…", "term-line--ok");
    window.location.href = PREFIX + "/projects/" + slug + "/";
  }

  var commands = {
    help: cmdHelp,
    about: cmdAbout,
    projects: cmdProjects,
    stack: cmdStack,
    contact: cmdContact,
    clear: cmdClear,
    open: cmdOpen
  };

  /* ---------- execution ---------- */

  function run(raw) {
    var value = String(raw || "").trim();
    addCommandLine(value);

    if (!value) return;

    var parts = value.split(/\s+/);
    var name = parts[0].toLowerCase();
    var argument = parts.slice(1).join(" ");

    if (!Object.prototype.hasOwnProperty.call(commands, name)) {
      addLine(
        t('command not found: "' + name + '". Type "help" for available commands.',
          'perintah tidak ditemukan: "' + name + '". Ketik "help" untuk daftar perintah.'),
        "term-line--err"
      );
      return;
    }

    commands[name](argument);
  }

  /* ---------- events ---------- */

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var value = input.value;
    input.value = "";

    if (value.trim()) {
      history.push(value.trim());
      cursor = history.length;
    }

    run(value);
  });

  input.addEventListener("keydown", function (event) {
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!history.length) return;
      cursor = Math.max(0, cursor - 1);
      input.value = history[cursor] || "";
      input.setSelectionRange(input.value.length, input.value.length);
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!history.length) return;
      cursor = Math.min(history.length, cursor + 1);
      input.value = history[cursor] || "";
      input.setSelectionRange(input.value.length, input.value.length);
      return;
    }

    if (event.key === "Escape") {
      input.blur();
    }
  });

  /* ---------- Cmd/Ctrl+K jumps to the terminal ---------- */

  document.addEventListener("keydown", function (event) {
    if (!(event.key === "k" || event.key === "K")) return;
    if (!(event.metaKey || event.ctrlKey)) return;

    var active = document.activeElement;
    var tag = active ? active.tagName : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || (active && active.isContentEditable)) return;

    event.preventDefault();
    root.scrollIntoView({ block: "center", behavior: "smooth" });
    input.focus({ preventScroll: true });

    if (!hasGreeted) {
      cmdHelp();
      hasGreeted = true;
    }
  });

  /* ---------- greeting ---------- */

  if (!hasGreeted) {
    addLine(t("DIKA/OS terminal. Read-only navigation interface.", "Terminal DIKA/OS. Antarmuka navigasi read-only."), "term-line--ok");
    addLine(t('Type "help" to list commands.', 'Ketik "help" untuk melihat daftar perintah.'));
    addLine("");
    hasGreeted = true;
  }
})();
