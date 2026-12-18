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
      ["about", t("who is behind DIKA/OS", "siapa di balik DIKA/OS")],
      ["projects", t("list published builds", "daftar karya yang terbit")],
      ["stack", t("verified tools and platforms", "alat dan platform terverifikasi")],
      ["contact", t("approved contact channels", "kanal kontak yang tersedia")],
      ["open <slug>", t("open a project case study", "buka studi kasus proyek")],
      ["clear", t("clear the console", "bersihkan konsol")]
    ]);
    addLine("");
    addLine(
      t("Every command also has a regular link on the page.", "Setiap perintah juga punya tautan biasa di halaman."),
      "term-line--ok"
    );
  }

  function cmdAbout() {
    if (LANG === "id") {
      addLine("DIKA/OS adalah portofolio kerja Dika — pembangun sistem yang bekerja", "term-line--value");
      addLine("di titik temu rekayasa perangkat lunak dan hukum.", "term-line--value");
      addLine("Fokus: rekayasa antarmuka, sistem statis, dan UI yang bisa diuji.");
    } else {
      addLine("DIKA/OS is the working portfolio of Dika — a systems builder working", "term-line--value");
      addLine("where software engineering meets law and technology.", "term-line--value");
      addLine("Focus: interface engineering, static systems, and testable UI.");
    }
    addLine("");
    addLine(t("Read more", "Baca selengkapnya"), null, PREFIX + "/#about");
  }

  function cmdProjects() {
    if (!projects.length) {
      addLine(t("No published builds yet.", "Belum ada karya yang terbit."), "term-line--err");
      return;
    }

    addLine(t("Published builds (", "Karya yang terbit (") + projects.length + "):");
    projects.forEach(function (project, index) {
      var label =
        (index + 1 < 10 ? "0" : "") + (index + 1) + "  " + project.name + " — " +
        (project.statusLabel || project.status);
      addLine(label + "  " + project.tagline, null, PREFIX + "/projects/" + project.slug + "/");
    });
    addLine("");
    addLine(t("Open one with: open <slug>", "Buka salah satu dengan: open <slug>"), "term-line--ok");
    addLine("Slugs: " + projects.map(function (p) { return p.slug; }).join(", "));
  }

  function cmdStack() {
    if (!Array.isArray(data.stack) || !data.stack.length) {
      addLine(t("Stack data unavailable.", "Data stack tidak tersedia."), "term-line--err");
      return;
    }

    addLine(t("Verified stack:", "Stack terverifikasi:"));
    data.stack.forEach(function (group) {
      addLine(group.group + ": " + group.items.join(", "));
    });
  }

  function cmdContact() {
    var site = data.site || {};
    addLine(t("Approved contact channels:", "Kanal kontak yang tersedia:"));
    if (site.email) addLine("email     " + site.email, null, "mailto:" + site.email);
    if (site.github) addLine("github    " + site.github, null, site.github);
    if (site.instagram) addLine("instagram " + site.instagram, null, site.instagram);
    addLine("");
    addLine(
      t("No forms, no tracking — these are plain links.", "Tanpa formulir, tanpa pelacakan — ini tautan biasa."),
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
        t('command not found: "' + name + '" — type "help" for available commands.',
          'perintah tidak ditemukan: "' + name + '" — ketik "help" untuk daftar perintah.'),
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
    addLine(t("DIKA/OS shell — read-only navigation layer.", "Shell DIKA/OS — lapisan navigasi read-only."), "term-line--ok");
    addLine(t('Type "help" and press Enter. Nothing here touches a server.', 'Ketik "help" lalu Enter. Tidak ada yang menyentuh server di sini.'));
    addLine("");
    hasGreeted = true;
  }
})();
