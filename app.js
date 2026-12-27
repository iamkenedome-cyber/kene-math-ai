(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const ICON = {
    sun: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg> ',
    moon: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg> '
  };

  const authScreen = $("authScreen");
  const appShell = $("appShell");
  const signupForm = $("signupForm");
  const loginForm = $("loginForm");
  const authMessage = $("authMessage");

  let supabaseClient = null;
  let currentUser = null;
  let currentPage = "dashboard";
  let suppressPop = 0; // history steps we undo ourselves (closing the menu) must not trigger navigation
  history.replaceState({ page: "dashboard" }, "");

  function showMessage(message, error = false) {
    if (!authMessage) return;
    authMessage.textContent = message;
    authMessage.style.color = error ? "#ff7777" : "";
  }

  const forgotForm = $("forgotForm");
  const recoveryForm = $("recoveryForm");
  let recoveryMode = location.hash.includes("type=recovery");

  function showForm(name) {
    signupForm.hidden = name !== "signup";
    loginForm.hidden = name !== "login";
    forgotForm.hidden = name !== "forgot";
    recoveryForm.hidden = name !== "recovery";
    document.querySelector(".auth-tabs").hidden = name === "forgot" || name === "recovery";
  }

  function switchTab(tab) {
    const signup = tab === "signup";
    showForm(signup ? "signup" : "login");
    $("signupTab").classList.toggle("active", signup);
    $("loginTab").classList.toggle("active", !signup);
    showMessage(signup ? "Create an account to open your learning space." : "Welcome back! Log in to continue learning.");
  }

  $("signupTab").addEventListener("click", () => switchTab("signup"));
  $("loginTab").addEventListener("click", () => switchTab("login"));

  function openLearningSpace(user, profile = {}) {
    currentUser = user;
    authScreen.hidden = true;
    appShell.hidden = false;

    const name =
      profile.full_name ||
      user.user_metadata?.full_name ||
      user.email?.split("@")[0] ||
      "Learner";

    $("profileName").textContent = name;
    const level = profile.education_level || user.user_metadata?.education_level || "";
    document.body.classList.toggle("is-principal-applicant", level === "Principal / School leader");
    $("profileAvatar").textContent = name.charAt(0).toUpperCase();
    $("profileLevel").textContent =
      profile.education_level ||
      user.user_metadata?.education_level ||
      "Your learning space";
    loadChats();
    loadPractice();
    loadRole().finally(async () => { await detectStaffRole(); await checkGate(); restoreSavedPage(); });
    loadFlags();
  }

  function showAuth() {
    appShell.hidden = true;
    authScreen.hidden = false;
  }

  // Each page change adds a history step, so the phone or browser back button returns to the previous page
  function pushPage(page) {
    currentPage = page;
    if (history.state && history.state.drawer) return history.replaceState({ page }, "");
    if (history.state && history.state.page === page) return;
    history.pushState({ page }, "");
  }

  function navigate(page) {
    pushPage(page);
    showPage(page);
  }

  function showPage(page) {
    // Admin pages open only for admin accounts
    if (/^admin-/.test(page) && !document.body.classList.contains("is-admin")) page = "dashboard";
    // Educators never open the student-only pages, even from a saved page or an old link
    if (["learning", "practice", "exams", "results"].includes(page) && document.body.classList.contains("is-educator")) page = "dashboard";
    try { localStorage.setItem("kene_last_page", page); } catch (_) {}
    document.querySelectorAll(".page").forEach(section => {
      section.classList.toggle("active-page", section.id === page);
    });

    document.querySelectorAll(".nav-link[data-page]").forEach(button => {
      button.classList.toggle("active", button.dataset.page === page);
    });

    const pageNames = {
      dashboard: "Dashboard",
      tutor: "AI Math Tutor",
      learning: "Learning Centre",
      practice: "Practice Centre",
      exams: "Exam Preparation",
      lab: "Math Laboratory",
      teacher: "Teacher Question Centre",
      settings: "Settings",
      setObjective: "Set Objective Questions",
      setTheory: "Set Theory Questions",
      formulas: "Formula Book",
      results: "My Results",
      feedback: "Support & Feedback",
      membership: "Membership",
      school: "My School",
      "admin-sec-users": "Admin · User Management",
      "admin-sec-academic": "Admin · Academic Management",
      "admin-sec-business": "Admin · Business and Content",
      "admin-sec-system": "Admin · System",
      "admin-sec-ai": "Admin · AI Management",
      "admin-home": "Admin Dashboard",
      "admin-analytics": "Analytics & Reports",
      "admin-students": "Students",
      "admin-teachers": "Teachers",
      "admin-schools": "Schools",
      "admin-curriculum": "Curriculum Management",
      "admin-questions": "Questions & Examinations",
      "admin-performance": "Student Performance",
      "admin-ai-control": "AI Control Centre",
      "admin-ai-usage": "AI Usage & Monitoring",
      "admin-subscriptions": "Subscriptions & Payments",
      "admin-content": "Website Content",
      "admin-announcements": "Announcements",
      "admin-security": "Security & Permissions",
      "admin-backups": "Database & Backups",
      "admin-health": "System Health",
      "admin-features": "Feature Controls",
      "admin-support": "Support & Feedback",
      "admin-settings": "Settings",
      about: "About KeneTech",
      "tools": "Teacher Tools",
      "tool-theory": "Manual Theory Question Creator",
      "tool-bank": "Question Bank",
      "tool-paper": "Examination Paper Builder",
      "tool-answers": "Answer Key Generator",
      "tool-marking": "Marking Scheme Generator",
      "tool-assistant": "AI Teacher Assistant",
      "tool-lesson": "Lesson Note Generator",
      "tool-curriculum": "Curriculum Centre",
      "tool-print": "Print and Export Centre",
      "tool-resources": "Resource Centre"
    };

    $("pageCrumb").textContent = pageNames[page] || "Dashboard";
    if (page === "settings") renderSettings();
    if (page === "admin-support") loadAdminFeedback();
    if (page === "admin-teachers") loadAdminApplications();
    if (page === "school") loadSchool();
    if (page === "admin-schools") loadPrincipalApps();
    if (page === "admin-security") { loadAdminTeam(); loadAdminAudit(); }
    if (page === "admin-students") loadAdminStudents("");
    if (page === "admin-schools") { loadAdminSchools(); loadPrincipalApps(); }
    if (page === "admin-performance") loadAdminPerformance();
    if (page === "admin-ai-usage") loadAdminUsage();
    if (page === "admin-backups") loadAdminCounts();
    if (page === "attendance") loadAttendance();
    if (page === "assessments") loadTestForm();
    if (page === "mytests") { loadMyTests(); loadMyAttendance(); }
    if (page === "admin-features") loadAdminFlags();
    if (page === "membership") renderMembership();
    closeMobileMenu();
  }

  document.querySelectorAll(".nav-link[data-page]").forEach(button => {
    button.addEventListener("click", () => navigate(button.dataset.page));
  });

  document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => navigate(button.dataset.go));
  });

  function closeMobileMenu(fromUser) {
    const sidebar = $("sidebar");
    const menuButton = $("menuButton");
    sidebar.classList.remove("open");
    if ($("scrim")) $("scrim").classList.remove("show");
    document.body.classList.remove("menu-open");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", "Open menu");
    if (fromUser && history.state && history.state.drawer) {
      suppressPop++;
      history.back();
    }
  }

  $("menuButton").addEventListener("click", () => {
    const sidebar = $("sidebar");
    const menuButton = $("menuButton");
    const isOpen = sidebar.classList.toggle("open");
    if ($("scrim")) $("scrim").classList.toggle("show", isOpen);
    document.body.classList.toggle("menu-open", isOpen);
    menuButton.setAttribute("aria-expanded", String(isOpen));
    menuButton.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
    if (isOpen) history.pushState({ drawer: true, page: currentPage }, "");
    else closeMobileMenu(true);
  });

  if ($("sideClose")) $("sideClose").addEventListener("click", closeMobileMenu);
  if ($("scrim")) $("scrim").addEventListener("click", closeMobileMenu);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMobileMenu(true);
  });

  $("themeToggle").addEventListener("click", () => {
    const light = document.body.dataset.theme !== "light";
    document.body.dataset.theme = light ? "light" : "dark";
    $("themeToggle").innerHTML = light
      ? ICON.moon + "<span>Dark mode</span>"
      : ICON.sun + "<span>Light mode</span>";

    $("themeToggle").setAttribute(
      "aria-label",
      light ? "Switch to dark theme" : "Switch to light theme"
    );

    localStorage.setItem("kene-theme", light ? "light" : "dark");
  });

  // Light is the default for new visitors. Anyone who chose dark keeps dark.
  if (localStorage.getItem("kene-theme") === "dark") {
    document.body.dataset.theme = "dark";
    $("themeToggle").innerHTML = ICON.sun + "<span>Light mode</span>";
  } else {
    document.body.dataset.theme = "light";
    $("themeToggle").innerHTML = ICON.moon + "<span>Dark mode</span>";
  }

  const config = window.KENE_SUPABASE_CONFIG;

  if (!window.supabase) {
    showMessage("The login library could not load. Check your internet connection and refresh the page.", true);
    return;
  }
  if (!config?.url || !config?.publishableKey) {
    showMessage("The Supabase settings are missing. Check supabase-config.js.", true);
    return;
  }

  supabaseClient = window.supabase.createClient(
    config.url,
    config.publishableKey
  );

  $("forgotLink").addEventListener("click", () => {
    showForm("forgot");
    showMessage("Enter your email and we will send you a reset link.");
  });
  $("backToLogin").addEventListener("click", () => switchTab("login"));

  forgotForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = forgotForm.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const { error } = await supabaseClient.auth.resetPasswordForEmail(
        $("forgotEmail").value.trim(), { redirectTo: location.origin }
      );
      if (error) throw error;
      showMessage("If that email has an account, a reset link is on its way. Check your inbox.");
    } catch (error) {
      showMessage(error.message || "Could not send the reset link.", true);
    } finally {
      button.disabled = false;
    }
  });

  recoveryForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const pw = $("newPassword").value;
    if (pw.length < 8) { showMessage("Your password must contain at least 8 characters.", true); return; }
    const button = recoveryForm.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const { data, error } = await supabaseClient.auth.updateUser({ password: pw });
      if (error) throw error;
      recoveryMode = false;
      history.replaceState(null, "", location.pathname);
      openLearningSpace(data.user);
    } catch (error) {
      showMessage(error.message || "Could not update your password.", true);
    } finally {
      button.disabled = false;
    }
  });

  signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = $("signupName").value.trim();
    const email = $("signupEmail").value.trim();
    const password = $("signupPassword").value;
    const confirm = $("signupConfirm").value;
    const level = $("signupLevel").value;

    if (password !== confirm) {
      showMessage("Your passwords do not match.", true);
      return;
    }

    if (password.length < 8) {
      showMessage("Your password must contain at least 8 characters.", true);
      return;
    }

    const button = signupForm.querySelector("button[type=submit]");
    button.disabled = true;
    showMessage("Creating your learning account...");

    try {
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: name,
            education_level: level,
            class_level: level
          }
        }
      });

      if (error) throw error;

      if (data.session) {
        openLearningSpace(data.user, {
          full_name: name,
          education_level: level
        });
      } else {
        showMessage(
          "Account created. Please log in to continue."
        );
        switchTab("login");
        $("loginEmail").value = email;
      }
    } catch (error) {
      showMessage(error.message || "Signup failed. Please try again.", true);
    } finally {
      button.disabled = false;
    }
  });

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const button = loginForm.querySelector("button[type=submit]");
    button.disabled = true;
    showMessage("Logging you in...");

    try {
      const { data, error } =
        await supabaseClient.auth.signInWithPassword({
          email: $("loginEmail").value.trim(),
          password: $("loginPassword").value
        });

      if (error) throw error;

      const { data: profile } = await supabaseClient
        .from("profiles")
        .select("*")
        .eq("id", data.user.id)
        .maybeSingle();

      openLearningSpace(data.user, profile || {});
    } catch (error) {
      showMessage(error.message || "Login failed.", true);
    } finally {
      button.disabled = false;
    }
  });

  $("logoutButton").addEventListener("click", async () => {
    try { localStorage.removeItem("kene_last_page"); } catch (_) {}
    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      alert(error.message);
      return;
    }

    showAuth();
    resetChat();
    tTools.hidden = true;
    tLocked.hidden = false;
    document.body.classList.remove("is-teacher");
    switchTab("login");
  });

  window.addEventListener("popstate", event => {
    if (suppressPop > 0) { suppressPop--; return; }
    if ($("sidebar").classList.contains("open")) { closeMobileMenu(); return; }
    const page = event.state && event.state.page;
    if (page) { currentPage = page; showPage(page); }
  });

  // Gemini-powered tutor. The API key remains server-side in Vercel.
  const chatForm = $("chatForm");
  const chatInput = $("chatInput");
  const chatMessages = $("chatMessages");
  let tutorMode = "Explain it to me";
  const tutorHistory = [];

  document.querySelectorAll(".mode").forEach(button => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".mode").forEach(item => { item.classList.remove("active"); item.setAttribute("aria-pressed", "false"); });
      button.classList.add("active");
      button.setAttribute("aria-pressed", "true");
      tutorMode = button.dataset.mode;
      chatInput.placeholder = tutorMode === "Give me a hint"
        ? "Ask for a hint..."
        : "Type a maths question...";
    });
  });

  function addUserMessage(text) {
    const bubble = document.createElement("div");
    bubble.className = "user-message";
    bubble.textContent = text;
    chatMessages.appendChild(bubble);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function addTutorMessage(text, isError = false) {
    const bubble = document.createElement("div");
    bubble.className = "assistant-message";

    const image = document.createElement("img");
    image.className = "message-photo";
    image.src = "/kenedome-founder.jpg";
    image.alt = "";

    const content = document.createElement("div");
    content.className = "response-content";

    const paragraphs = String(text).split(/\n{2,}/);
    paragraphs.forEach(part => {
      const paragraph = document.createElement("p");
      part.split(/\*\*(.+?)\*\*/g).forEach((chunk, i) => {
        if (i % 2) {
          const b = document.createElement("strong");
          b.textContent = chunk;
          paragraph.appendChild(b);
        } else paragraph.appendChild(document.createTextNode(chunk));
      });
      content.appendChild(paragraph);
    });

    if (isError) content.style.color = "#ff9999";

    bubble.append(image, content);
    chatMessages.appendChild(bubble);

    if (window.renderMathInElement) {
      try {
        renderMathInElement(content, {
          delimiters: [
            { left: "\\[", right: "\\]", display: true },
            { left: "$$", right: "$$", display: true },
            { left: "\\(", right: "\\)", display: false }
          ],
          throwOnError: false
        });
      } catch (_) {}
    }

    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  chatForm.addEventListener("submit", async event => {
    event.preventDefault();

    const message = chatInput.value.trim();
    if (!message) return;

    const button = chatForm.querySelector("button[type=submit]");
    const original = button.textContent;

    button.disabled = true;
    button.textContent = "…";
    addUserMessage(message);
    chatInput.value = "";

    const typing = document.createElement("div");
    typing.className = "assistant-message typing-message";
    typing.innerHTML = '<img class="message-photo" src="/kenedome-founder.jpg" alt=""><div class="typing-content"><b>Kene AI is thinking</b><span class="typing-dots"><i></i><i></i><i></i></span><small>Preparing your explanation…</small></div>';
    chatMessages.appendChild(typing);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    try {
      const { data: sessionData, error: sessionError } =
        await supabaseClient.auth.getSession();

      if (sessionError || !sessionData.session) {
        throw new Error("Please log in again to use the AI tutor.");
      }

      const profileLevel = $("profileLevel").textContent || "Learner";

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionData.session.access_token}`
        },
        body: JSON.stringify({
          message,
          level: profileLevel,
          mode: tutorMode,
          history: tutorHistory.slice(-8)
        })
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "The tutor could not answer. Please try again.");
      }

      tutorHistory.push(
        { role: "user", text: message },
        { role: "model", text: result.answer }
      );

      if (tutorHistory.length > 100) tutorHistory.splice(0, tutorHistory.length - 100);

      typing.remove();
      addTutorMessage(result.answer);
      saveChat();
    } catch (error) {
      typing.remove();
      addTutorMessage(
        error.message || "Connection problem. Please try again.",
        true
      );
    } finally {
      button.disabled = false;
      button.textContent = original;
      chatInput.focus();
    }
  });

  const savedChats = $("savedChats");
  const greetingHTML = chatMessages.innerHTML;
  let currentChatId = null;

  function resetChat() {
    currentChatId = null;
    tutorHistory.length = 0;
    chatMessages.innerHTML = greetingHTML;
  }

  async function saveChat() {
    try {
      if (!tutorHistory.length) return;
      const row = { messages: tutorHistory, updated_at: new Date().toISOString() };
      if (currentChatId) {
        await supabaseClient.from("chat_conversations").update(row).eq("id", currentChatId);
      } else {
        const title = tutorHistory[0].text.slice(0, 50);
        const { data } = await supabaseClient.from("chat_conversations").insert({ ...row, title }).select("id").single();
        if (data) currentChatId = data.id;
      }
      loadChats();
    } catch (_) {}
  }

  async function loadChats() {
    if (!supabaseClient) return;
    const { data, error } = await supabaseClient.from("chat_conversations").select("id,title").order("updated_at", { ascending: false }).limit(20);
    savedChats.textContent = "";
    if (error) { savedChats.textContent = "Saved chats are unavailable right now."; return; }
    if (!data.length) { savedChats.textContent = "No saved chats yet."; return; }
    data.forEach(chat => {
      const row = document.createElement("div");
      row.className = "saved-chat";
      const open = document.createElement("button");
      open.type = "button";
      open.textContent = chat.title || "Chat";
      open.addEventListener("click", () => openChat(chat.id));
      const del = document.createElement("button");
      del.type = "button";
      del.textContent = "✕";
      del.setAttribute("aria-label", "Delete chat");
      del.addEventListener("click", async () => {
        if (!confirm("Delete this saved chat?")) return;
        await supabaseClient.from("chat_conversations").delete().eq("id", chat.id);
        if (chat.id === currentChatId) resetChat();
        loadChats();
      });
      row.append(open, del);
      savedChats.appendChild(row);
    });
  }

  async function openChat(id) {
    const { data, error } = await supabaseClient.from("chat_conversations").select("messages").eq("id", id).single();
    if (error || !data) return;
    resetChat();
    currentChatId = id;
    chatMessages.innerHTML = "";
    data.messages.forEach(m => {
      tutorHistory.push(m);
      if (m.role === "user") addUserMessage(m.text); else addTutorMessage(m.text);
    });
    navigate("tutor");
  }

  $("newChatButton").addEventListener("click", resetChat);

  // Learning Centre: topics come from /data/curriculum files
  const classSelect = $("classSelect");
  const classStatus = $("classStatus");
  const topicList = $("topicList");
  let curriculum = {};

  // Each curriculum file loads on its own. If one file is missing, the other classes still appear.
  async function loadJson(url) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(url + " " + r.status);
      return await r.json();
    } catch (e) {
      console.error("Curriculum file not loaded:", url, e.message);
      return null;
    }
  }

  async function loadCurriculum() {
    try {
      const [draft, nerdc13, nerdcJss, nerdc46, ss1Sci, ss2Sci, ss3Sci, jss1Sub] = await Promise.all(
        ["/data/curriculum/draft-classes.json", "/data/curriculum/nerdc-primary-1-3.json", "/data/curriculum/nerdc-jss-1-3.json", "/data/curriculum/nerdc-primary-4-6.json", "/data/curriculum/ss1-science-outlines.json", "/data/curriculum/ss2-science-outlines.json", "/data/curriculum/ss3-science-outlines.json", "/data/curriculum/jss1-subject-outlines.json"].map(loadJson)
      );
      if (draft && draft.classes) {
        Object.entries(draft.classes).forEach(([cls, terms]) => {
          curriculum[cls] = { verified: false, groups: Object.entries(terms).map(([name, topics]) => ({ name, topics })) };
        });
      }
      // Classes taken from the official NERDC PDFs replace the draft outlines
      [nerdc13, nerdcJss, nerdc46].forEach(nerdc => {
        if (!nerdc || !nerdc.classes) return;
        Object.entries(nerdc.classes).forEach(([cls, data]) => {
          curriculum[cls] = {
            verified: true,
            source: nerdc.sourceTitle,
            groups: data.themes.map(t => ({ name: t.theme, topics: t.topics.map(x => x.title), objectives: t.topics.map(x => x.objectives) }))
          };
        });
      });
      // Science and other subjects: first-term or compiled outlines, shown as unverified groups
      const addOutline = (outline, cls, label) => {
        if (outline && outline.groups && curriculum[cls]) {
          outline.groups.forEach(g => curriculum[cls].groups.push({ name: g.name + " (" + label + ", not yet verified)", topics: g.topics }));
        }
      };
      addOutline(ss1Sci, "SS 1", "science");
      addOutline(ss2Sci, "SS 2", "first term");
      addOutline(ss3Sci, "SS 3", "first term");
      addOutline(jss1Sub, "JSS 1", "first term");
      classSelect.innerHTML = '<option value="">Select a class</option>' + Object.keys(curriculum).map(c => `<option>${c}</option>`).join("");
      fillPracticeClasses();
    } catch (_) {
      classSelect.innerHTML = "<option>Unavailable</option>";
      classStatus.textContent = "Topics could not be loaded. Please refresh.";
    }
  }

  function renderClass() {
    const cls = classSelect.value;
    topicList.textContent = "";
    classStatus.textContent = "";
    classStatus.className = "muted";
    const data = curriculum[cls];
    if (!data) return;
    classStatus.classList.add(data.verified ? "status-ok" : "status-draft");
    classStatus.textContent = data.verified
      ? "Topics and performance objectives from the official NERDC curriculum. Terms and weeks are not in that document."
      : "Draft outline: not yet checked against the official NERDC curriculum. Terms are suggestions.";
    visibleGroups(data).forEach(group => {
      const box = document.createElement("div");
      box.className = "topic-group";
      const title = document.createElement("h3");
      title.textContent = group.name;
      const grid = document.createElement("div");
      grid.className = "topic-grid";
      group.topics.forEach(topic => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "topic-btn";
        b.textContent = topic;
        const objectives = group.objectives ? group.objectives[group.topics.indexOf(topic)] : null;
        if (objectives && objectives.length) b.title = "Performance objectives: " + objectives.join("; ");
        b.addEventListener("click", () => {
          const mode = document.querySelector('.mode[data-mode="Teach me like a teacher"]');
          if (mode) mode.click();
          navigate("tutor");
          chatInput.value = `Teach me "${topic}" for ${cls}.`;
          chatInput.focus();
        });
        grid.appendChild(b);
      });
      box.append(title, grid);
      topicList.appendChild(box);
    });
  }

  classSelect.addEventListener("change", renderClass);
  const curriculumReady = loadCurriculum();

  // Practice Centre: AI-written questions, marked automatically, attempts saved per learner
  const pClass = $("practiceClass");
  const pTopic = $("practiceTopic");
  const pDiff = $("practiceDiff");
  const pStart = $("practiceStart");
  const quizArea = $("quizArea");
  const pHistory = $("practiceHistory");
  let quizMeta = null;

  function fillPracticeClasses() {
    pClass.innerHTML = '<option value="">Select class</option>' + Object.keys(curriculum).map(c => `<option>${c}</option>`).join("");
  }

  pClass.addEventListener("change", () => {
    const d = curriculum[pClass.value];
    pTopic.innerHTML = '<option value="">Select topic</option>' +
      (d ? visibleGroups(d).flatMap(g => g.topics).map(t => `<option>${t}</option>`).join("") : "");
  });

  function mathRender(el) {
    if (!window.renderMathInElement) return;
    try {
      renderMathInElement(el, {
        delimiters: [
          { left: "\\[", right: "\\]", display: true },
          { left: "\\(", right: "\\)", display: false }
        ],
        throwOnError: false
      });
    } catch (_) {}
  }

  function practiceCountValue() { return Math.min(50, Math.max(10, parseInt($("practiceCount").value, 10) || 10)); }

  pStart.addEventListener("click", async () => {
    if (!pClass.value || !pTopic.value) {
      quizArea.textContent = "Please choose a class and a topic.";
      return;
    }
    pStart.disabled = true;
    stopTimer();
    quizArea.textContent = "Preparing your questions…";
    try {
      const { data: sd } = await supabaseClient.auth.getSession();
      if (!sd.session) throw new Error("Please log in again.");
      const total = practiceCountValue();
      const questions = [];
      const batches = Math.ceil(total / 10);
      for (let i = 0; i < batches && questions.length < total; i++) {
        quizArea.textContent = `Preparing your questions… (batch ${i + 1} of ${batches})`;
        const want = Math.min(10, total - questions.length);
        const response = await fetch("/api/practice", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${sd.session.access_token}` },
          body: JSON.stringify({
            cls: pClass.value, topic: pTopic.value, difficulty: pDiff.value, count: want,
            avoid: questions.map(q => q.question)
          })
        });
        const result = await response.json();
        if (!response.ok) {
          if (questions.length >= 3) break;
          throw new Error(result.error || "Could not prepare questions.");
        }
        questions.push(...result.questions.slice(0, want));
      }
      if (questions.length < 3) throw new Error("Could not prepare enough questions. Please try again.");
      quizMeta = { cls: pClass.value, topic: pTopic.value, difficulty: pDiff.value };
      renderQuiz(questions.slice(0, total));
      if ($("practiceTimed").checked) startTimer(practiceCountValue() * 60);
    } catch (error) {
      quizArea.textContent = error.message || "Could not prepare questions.";
    } finally {
      pStart.disabled = false;
    }
  });

  let quizTimer = null;
  function stopTimer() { clearInterval(quizTimer); quizTimer = null; }
  function startTimer(seconds) {
    stopTimer();
    const t = document.createElement("div");
    t.className = "quiz-score";
    quizArea.prepend(t);
    let left = seconds;
    const tick = () => {
      t.textContent = `Time left: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
      if (left-- <= 0) { stopTimer(); const f = quizArea.querySelector("form"); if (f) f.requestSubmit(); }
    };
    tick();
    quizTimer = setInterval(tick, 1000);
  }

  function renderQuiz(questions) {
    quizArea.textContent = "";
    const form = document.createElement("form");
    questions.forEach((q, i) => {
      const box = document.createElement("fieldset");
      box.className = "quiz-q";
      const legend = document.createElement("legend");
      legend.textContent = `${i + 1}. ${q.question}`;
      box.appendChild(legend);
      q.options.forEach((opt, j) => {
        const label = document.createElement("label");
        label.className = "quiz-opt";
        const input = document.createElement("input");
        input.type = "radio";
        input.name = "q" + i;
        input.value = String(j);
        label.append(input, " " + opt);
        box.appendChild(label);
      });
      const fb = document.createElement("div");
      fb.className = "quiz-fb";
      box.appendChild(fb);
      form.appendChild(box);
    });
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "primary-button";
    submit.textContent = "Check my answers";
    form.appendChild(submit);
    form.addEventListener("submit", event => {
      event.preventDefault();
      markQuiz(form, questions, submit);
    });
    quizArea.appendChild(form);
    mathRender(quizArea);
  }

  function markQuiz(form, questions, submit) {
    const fbs = form.querySelectorAll(".quiz-fb");
    let score = 0;
    const wrong = [];
    const answers = [];
    questions.forEach((q, i) => {
      const picked = form.querySelector(`input[name="q${i}"]:checked`);
      const pick = picked ? Number(picked.value) : -1;
      const ok = pick === q.answer;
      if (ok) score++; else wrong.push(q);
      answers.push({ question: q.question, pick, answer: q.answer, correct: ok });
      fbs[i].className = "quiz-fb " + (ok ? "ok" : "bad");
      fbs[i].textContent = (ok ? "Correct. " : pick < 0 ? "No answer chosen. " : "Not quite. ") +
        `Answer: ${q.options[q.answer]}. ${q.explanation}`;
    });
    stopTimer();
    form.querySelectorAll("input").forEach(input => { input.disabled = true; });
    submit.remove();
    const summary = document.createElement("div");
    summary.className = "quiz-score";
    summary.textContent = `Score: ${score} / ${questions.length} (${Math.round((score / questions.length) * 100)}%)`;
    const actions = document.createElement("div");
    actions.className = "quiz-actions";
    if (wrong.length) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "primary-button";
      retry.textContent = "Retry incorrect questions";
      retry.addEventListener("click", () => renderQuiz(wrong));
      actions.appendChild(retry);
    }
    form.append(summary, actions);
    mathRender(form);
    savePractice(score, questions.length, answers);
  }

  async function savePractice(score, total, answers) {
    try {
      if (!quizMeta) return;
      await supabaseClient.from("practice_attempts").insert({
        class_level: quizMeta.cls, topic: quizMeta.topic, difficulty: quizMeta.difficulty, score, total, answers
      });
      loadPractice();
    } catch (_) {}
  }

  async function loadPractice() {
    if (!supabaseClient) return;
    const { data, error } = await supabaseClient.from("practice_attempts")
      .select("created_at,class_level,topic,difficulty,score,total,answers").order("created_at", { ascending: false }).limit(200);
    pHistory.textContent = "";
    if (error) { pHistory.textContent = "Your practice history is unavailable right now."; return; }
    if (!data.length) { pHistory.textContent = "No attempts yet. Start a practice set above."; renderDash([]); renderResults([]); return; }
    const recent = data.slice(0, 10);
    renderDash(data);
    renderResults(data);
    const sum = recent.reduce((a, r) => a + r.score, 0);
    const tot = recent.reduce((a, r) => a + r.total, 0);
    const avg = document.createElement("p");
    avg.className = "muted";
    avg.textContent = `Accuracy over your last ${recent.length} attempts: ${Math.round((sum / tot) * 100)}%`;
    pHistory.appendChild(avg);
    recent.forEach(r => {
      const row = document.createElement("div");
      row.className = "attempt-row";
      const left = document.createElement("span");
      left.textContent = `${r.topic} · ${r.class_level} · ${r.difficulty}`;
      const right = document.createElement("b");
      right.textContent = `${r.score}/${r.total}`;
      row.append(left, right);
      pHistory.appendChild(row);
    });
  }

  // Teacher Question Centre: access is enforced by Supabase (user_roles + row level security), not just by hiding buttons
  const tLocked = $("teacherLocked");
  const tTools = $("teacherTools");
  let myQuestions = [];
  const picked = new Set();

  // Teacher-only menu items, home panels and pages. Hidden by default in the HTML and shown only for confirmed teachers.
  function setTeacherOnly(show) {
    document.querySelectorAll(".teacher-nav, #teacherDash, #setObjective .teacher-page-body, #setTheory .teacher-page-body")
      .forEach(el => { el.hidden = !show; });
  }

  async function loadRole() {
    if (!supabaseClient) return;
    // Hide everything teacher-only until we know the role. The lock only shows for a confirmed non-teacher or a failed check.
    tLocked.hidden = true;
    tTools.hidden = true;
    document.body.classList.remove("is-teacher");
    document.body.classList.remove("is-admin", "is-super", "is-school", "is-principal", "school-leader", "is-educator");
    setTeacherOnly(false);
    let ok = false;
    let failed = false;
    let role = null;
    try {
      const { data, error } = await supabaseClient.from("user_roles").select("role").maybeSingle();
      if (error) failed = true;
      ok = !error && !!data;
      role = data ? data.role : null;
    } catch (_) {
      failed = true;
    }
    if (!ok) {
      $("lockReason").textContent = failed
        ? "We could not confirm your teacher access just now. Refresh the page to try again. If this keeps happening, contact an administrator."
        : "The Teacher Question Centre is only for approved teacher accounts. Your account does not currently have teacher access. If you are a teacher, ask an administrator to approve your account.";
      tLocked.hidden = false;
      loadApplicationStatus();
      return;
    }
    $("applyBox").hidden = true;
    tTools.hidden = false;
    document.body.classList.add("is-teacher");
    document.body.classList.toggle("is-admin", role === "admin" || role === "super_admin");
    document.body.classList.toggle("is-super", role === "super_admin");
    setTeacherOnly(true);
    await curriculumReady;
    const classes = Object.keys(curriculum).map(c => `<option>${c}</option>`).join("");
    $("oClass").innerHTML = '<option value="">Class</option>' + classes;
    $("thClass").innerHTML = '<option value="">Class</option>' + classes;
    $("fClass").innerHTML = '<option value="">All classes</option>' + classes;
    fillAiSelects();
    loadQuestions();
  }

  function qMsg(text, bad) {
    const m = $("qMsg");
    m.textContent = text;
    m.style.color = bad ? "#ff9999" : "";
  }

  // Subjects from NERDC's "Basic and Senior Secondary Education Curriculum Offerings" document.
  // Art and commercial subjects are left out. Topics for subjects other than Mathematics are typed by the teacher.
  const NERDC_SUBJECTS = {
    "Primary 1–3": ["English Studies", "Mathematics", "Nigerian Languages (one Nigerian language)", "Basic Science"],
    "Primary 4–6": ["English Studies", "Mathematics", "Nigerian Languages (one Nigerian language)", "Basic Science and Technology",
      "Physical & Health Education", "Basic Digital Literacy", "CRS / Islamic Studies", "Nigerian History",
      "Social and Citizenship Studies", "Pre-vocational Studies", "French (optional)", "Arabic Language (optional)"],
    "JSS 1–3": ["English Studies", "Mathematics", "Nigerian Languages (one Nigerian language)", "Intermediate Science",
      "Physical & Health Education", "Digital Technologies"]
  };

  function fillSubjects() {
    const fill = (id, withAll) => {
      const sel = $(id);
      if (!sel) return;
      sel.textContent = "";
      if (withAll) sel.appendChild(new Option("All subjects", ""));
      Object.entries(NERDC_SUBJECTS).forEach(([level, list]) => {
        const group = document.createElement("optgroup");
        group.label = level;
        list.forEach(s => group.appendChild(new Option(s, s)));
        sel.appendChild(group);
      });
      if (!withAll) sel.value = "Mathematics";
    };
    ["oSubject", "thSubject", "aiOSubject", "aiTSubject"].forEach(id => fill(id, false));
    fill("fSubject", true);
  }

  // Topic suggestions come from the verified or draft class outlines; teachers can also type their own topic
  function fillTopicList(cls) {
    const list = $("topicOptions");
    list.textContent = "";
    const d = curriculum[cls];
    if (!d) return;
    d.groups.flatMap(g => g.topics).forEach(t => list.appendChild(new Option(t, t)));
  }

  ["oClass", "thClass"].forEach(cls => $(cls).addEventListener("change", () => fillTopicList($(cls).value)));

  // p = "o" (objective, has options) or "th" (theory, no options). Both save to the same questions table.
  async function saveQuestion(p, objective) {
    const msg = $(p + "Msg");
    const show = (text, bad) => { msg.textContent = text; msg.style.color = bad ? "#ff9999" : ""; };
    const question = $(p + "Text").value.trim();
    const opts = objective ? [0, 1, 2, 3].map(i => $(p + "Opt" + i).value.trim()).filter(Boolean) : [];
    if (!$(p + "Class").value || !$(p + "Topic").value.trim() || !question) return show("Choose a class and topic, and write the question.", true);
    if (objective && opts.length < 2) return show("An objective question needs at least 2 options.", true);
    if (objective && !$(p + "Ans").value.trim()) return show("Enter the correct option, for example B.", true);
    const { error } = await supabaseClient.from("questions").insert({
      class_level: $(p + "Class").value,
      topic: $(p + "Topic").value.trim(),
      subject: $(p + "Subject").value,
      difficulty: $(p + "Diff").value,
      question,
      options: objective ? opts : null,
      answer: $(p + "Ans").value.trim() || null,
      marks: Math.max(1, parseInt($(p + "Marks").value, 10) || 1)
    });
    if (error) return show("Could not save: " + error.message, true);
    show("Question saved.");
    ["Text", "Ans"].concat(objective ? ["Opt0", "Opt1", "Opt2", "Opt3"] : []).forEach(id => { $(p + id).value = ""; });
    loadQuestions();
  }

  $("oSave").addEventListener("click", () => saveQuestion("o", true));
  $("thSave").addEventListener("click", () => saveQuestion("th", false));

  async function loadQuestions() {
    const { data, error } = await supabaseClient.from("questions").select("*").order("created_at", { ascending: false }).limit(500);
    myQuestions = error ? [] : data;
    renderQuestions();
    renderTeacherDash();
  }

  function renderTeacherDash() {
    const el = $("teacherDashStats");
    if (!el) return;
    const count = d => myQuestions.filter(q => q.difficulty === d).length;
    const classes = new Set(myQuestions.map(q => q.class_level)).size;
    const items = [["Questions saved", myQuestions.length], ["Easy", count("Easy")], ["Medium", count("Medium")], ["Hard", count("Hard")], ["Classes covered", classes]];
    el.textContent = "";
    items.forEach(([label, value]) => {
      const box = document.createElement("div");
      box.className = "stat";
      const b = document.createElement("b");
      b.textContent = value;
      const sp = document.createElement("span");
      sp.textContent = label;
      box.append(b, sp);
      el.appendChild(box);
    });
  }

  function renderQuestions() {
    const list = $("qList");
    list.textContent = "";
    const c = $("fClass").value, d = $("fDiff").value, s = $("fSearch").value.trim().toLowerCase();
    const sub = $("fSubject") ? $("fSubject").value : "";
    const rows = myQuestions.filter(q => (!c || q.class_level === c) && (!d || q.difficulty === d) &&
      (!sub || (q.subject || "Mathematics") === sub) &&
      (!s || (q.question + " " + q.topic).toLowerCase().includes(s)));
    $("qCount").textContent = `${rows.length} question${rows.length === 1 ? "" : "s"} shown`;
    rows.forEach(q => {
      const wrap = document.createElement("div");
      const row = document.createElement("div");
      row.className = "q-row";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = picked.has(q.id);
      box.setAttribute("aria-label", "Select question");
      box.addEventListener("change", () => { if (box.checked) picked.add(q.id); else picked.delete(q.id); });
      const text = document.createElement("span");
      text.textContent = `[${q.options ? "Objective" : "Theory"} · ${q.subject || "Mathematics"} · ${q.class_level} · ${q.topic} · ${q.difficulty} · ${q.marks} mark${q.marks === 1 ? "" : "s"}] ${q.question}`;
      const actions = document.createElement("div");
      actions.className = "q-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "Edit";
      const copy = document.createElement("button");
      copy.type = "button";
      copy.textContent = "Duplicate";
      const del = document.createElement("button");
      del.type = "button";
      del.textContent = "✕";
      del.setAttribute("aria-label", "Delete question");
      del.addEventListener("click", async () => {
        if (!confirm("Delete this question?")) return;
        await supabaseClient.from("questions").delete().eq("id", q.id);
        picked.delete(q.id);
        loadQuestions();
      });
      copy.addEventListener("click", () => duplicateQuestion(q));
      const editor = document.createElement("div");
      editor.className = "q-editor";
      editor.hidden = true;
      edit.addEventListener("click", () => {
        if (editor.hidden) { buildEditor(q, editor); editor.hidden = false; edit.textContent = "Close"; }
        else { editor.hidden = true; editor.textContent = ""; edit.textContent = "Edit"; }
      });
      actions.append(edit, copy, del);
      row.append(box, text, actions);
      wrap.append(row, editor);
      list.appendChild(wrap);
    });
  }

  // Copy a question exactly. The copy goes into the bank straight away, and can then be edited.
  async function duplicateQuestion(q) {
    const copy = {
      class_level: q.class_level, topic: q.topic, subject: q.subject, difficulty: q.difficulty, question: q.question,
      options: q.options, answer: q.answer, marks: q.marks, model_answer: q.model_answer,
      group_no: q.group_no, part: q.part, stem: q.stem
    };
    const { error } = await supabaseClient.from("questions").insert(copy);
    if (error) { qMsg("Could not duplicate: " + error.message, true); return; }
    qMsg("Question duplicated. Edit the copy if you want to change it.");
    loadQuestions();
  }

  // Inline editor for one saved question
  function buildEditor(q, box) {
    box.textContent = "";
    const msg = aiEl("p", "lab-out");
    const isObjective = Array.isArray(q.options);
    const field = (tag, label, value, type) => {
      const wrap = aiEl("label", "ai-field");
      wrap.appendChild(aiEl("span", "", label));
      const input = aiEl(tag);
      if (type) input.type = type;
      input.value = value ?? "";
      wrap.appendChild(input);
      return { wrap, input };
    };
    const classSel = aiEl("select");
    classSel.innerHTML = Object.keys(curriculum).map(c => `<option>${c}</option>`).join("");
    classSel.value = q.class_level;
    const topicSel = aiEl("select");
    const fillTopics = () => {
      const d = curriculum[classSel.value];
      const topics = d ? d.groups.flatMap(g => g.topics) : [];
      if (q.topic && !topics.includes(q.topic)) topics.unshift(q.topic);
      topicSel.innerHTML = topics.map(t => `<option>${t}</option>`).join("");
      topicSel.value = q.topic;
    };
    fillTopics();
    classSel.addEventListener("change", () => { q.class_level = classSel.value; fillTopics(); });
    const diffSel = aiEl("select");
    diffSel.innerHTML = ["Easy", "Medium", "Hard"].map(l => `<option>${l}</option>`).join("");
    diffSel.value = q.difficulty;
    const marks = field("input", "Marks", q.marks, "number");
    const question = field("textarea", "Question", q.question);
    const row1 = aiEl("div", "t-grid");
    row1.append(labelled("Class", classSel), labelled("Topic", topicSel), labelled("Difficulty", diffSel), marks.wrap);
    box.append(row1, question.wrap);
    let optionInputs = [], correctSel = null;
    if (isObjective) {
      const opts = aiEl("div", "t-grid");
      optionInputs = q.options.map((o, j) => { const f = field("input", "ABCD"[j], o); opts.appendChild(f.wrap); return f.input; });
      correctSel = aiEl("select");
      "ABCD".split("").forEach((L, j) => { const op = aiEl("option", "", `Correct answer: ${L}`); op.value = String(j); correctSel.appendChild(op); });
      correctSel.value = String(Math.max(0, q.options.indexOf(q.answer)));
      box.append(opts, labelled("Correct option", correctSel));
    }
    const working = field("textarea", isObjective ? "Working (optional)" : "Model answer or marking guide", isObjective ? (q.model_answer || "") : (q.model_answer ?? q.answer ?? ""));
    box.appendChild(working.wrap);
    const save = aiEl("button", "primary-button", "Save changes");
    save.type = "button";
    save.addEventListener("click", async () => {
      const text = question.input.value.trim();
      if (!text) return showEditorMsg(msg, "The question cannot be empty.");
      const payload = {
        class_level: classSel.value, topic: topicSel.value, difficulty: diffSel.value,
        marks: Math.max(1, parseInt(marks.input.value, 10) || 1), question: text
      };
      if (isObjective) {
        const opts = optionInputs.map(i => i.value.trim());
        if (opts.some(o => !o) || new Set(opts).size !== 4) return showEditorMsg(msg, "All four options must be filled in and different.");
        payload.options = opts;
        payload.answer = opts[Number(correctSel.value)];
        payload.model_answer = working.input.value.trim() || null;
      } else {
        const key = q.model_answer !== null && q.model_answer !== undefined ? "model_answer" : "answer";
        payload[key] = working.input.value.trim() || null;
      }
      const { error } = await supabaseClient.from("questions").update(payload).eq("id", q.id);
      if (error) return showEditorMsg(msg, "Could not save: " + error.message);
      qMsg("Question updated.");
      loadQuestions();
    });
    box.append(save, msg);
  }

  function labelled(text, control) {
    const wrap = aiEl("label", "ai-field");
    wrap.appendChild(aiEl("span", "", text));
    wrap.appendChild(control);
    return wrap;
  }

  function showEditorMsg(el, text) {
    el.textContent = text;
    el.style.color = "#ff9999";
  }
  ["fClass", "fDiff", "fSubject"].forEach(id => $(id).addEventListener("change", renderQuestions));
  $("fSearch").addEventListener("input", renderQuestions);

  window.addEventListener("afterprint", () => { $("printArea").hidden = true; });

  $("pBuild").addEventListener("click", () => {
    const chosen = myQuestions.filter(q => picked.has(q.id));
    if (!chosen.length) { qMsg("Tick at least one question first.", true); return; }
    const area = $("printArea");
    area.textContent = "";
    const add = (tag, text, cls, parent = area) => {
      const e = document.createElement(tag);
      e.textContent = text;
      if (cls) e.className = cls;
      parent.appendChild(e);
      return e;
    };
    const total = chosen.reduce((a, q) => a + q.marks, 0);
    paperHeader(add, total);
    chosen.forEach((q, i) => {
      const box = add("div", "", "pq");
      add("p", `${q.group_no ? q.group_no + (q.part || "") : i + 1}. ${q.question}  [${q.marks} mark${q.marks === 1 ? "" : "s"}]`, "", box);
      (q.options || []).forEach((o, j) => add("p", `${"ABCD"[j]}. ${o}`, "popt", box));
      if (!q.options) add("p", "Answer: ________________________________", "popt", box);
    });
    if ($("pAnswers").checked) {
      add("h2", "Marking scheme", "pbreak");
      chosen.forEach((q, i) => add("p", `${q.group_no ? q.group_no + (q.part || "") : i + 1}. ${q.model_answer || q.answer || "(no answer entered)"}`));
    }
    area.hidden = false;
    window.print();
  });

  document.querySelectorAll(".exam-card").forEach(card => {
    const go = () => {
      $("practiceTimed").checked = true;
      if (["WAEC", "NECO", "JAMB"].includes(card.querySelector("b").textContent) && curriculum["SS 3"]) {
        pClass.value = "SS 3";
        pClass.dispatchEvent(new Event("change"));
      }
      navigate("practice");
    };
    card.addEventListener("click", go);
    card.addEventListener("keydown", e => { if (e.key === "Enter") go(); });
  });

  // Formula Book: search and topic filter
  let activeFormulaCat = "All";
  function filterFormulas() {
    const q = ($("formulaSearch")?.value || "").trim().toLowerCase();
    let shown = 0;
    document.querySelectorAll(".formula-item").forEach(el => {
      const okCat = activeFormulaCat === "All" || el.dataset.cat === activeFormulaCat;
      const okText = !q || el.textContent.toLowerCase().includes(q);
      el.hidden = !(okCat && okText);
      if (!el.hidden) shown++;
    });
    if ($("formulaCount")) $("formulaCount").textContent = `${shown} formula${shown === 1 ? "" : "s"} shown`;
  }
  if ($("formulaSearch")) {
    $("formulaSearch").addEventListener("input", filterFormulas);
    document.querySelectorAll(".formula-chip").forEach(chip => {
      chip.addEventListener("click", () => {
        activeFormulaCat = chip.dataset.cat;
        document.querySelectorAll(".formula-chip").forEach(c => {
          c.classList.toggle("active", c === chip);
          c.setAttribute("aria-pressed", String(c === chip));
        });
        filterFormulas();
      });
    });
    filterFormulas();
  }

  // Statistics pie chart: built from each saved answer (correct, wrong, skipped)
  function pieChart(slices) {
    const total = slices.reduce((sum, s) => sum + s.value, 0);
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 200 200");
    svg.setAttribute("class", "pie");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", slices.map(s => `${s.label}: ${s.value}`).join(", "));
    let angle = -Math.PI / 2;
    slices.forEach(s => {
      if (!s.value) return;
      const frac = s.value / total;
      const path = document.createElementNS(NS, "path");
      path.setAttribute("class", "pie-slice");
      path.setAttribute("fill", s.color);
      if (frac >= 0.9999) {
        const c = document.createElementNS(NS, "circle");
        c.setAttribute("cx", "100"); c.setAttribute("cy", "100"); c.setAttribute("r", "90");
        c.setAttribute("fill", s.color); c.setAttribute("class", "pie-slice");
        svg.appendChild(c);
        return;
      }
      const end = angle + frac * 2 * Math.PI;
      const x1 = 100 + 90 * Math.cos(angle), y1 = 100 + 90 * Math.sin(angle);
      const x2 = 100 + 90 * Math.cos(end), y2 = 100 + 90 * Math.sin(end);
      const large = frac > 0.5 ? 1 : 0;
      path.setAttribute("d", `M100,100 L${x1.toFixed(2)},${y1.toFixed(2)} A90,90 0 ${large} 1 ${x2.toFixed(2)},${y2.toFixed(2)} Z`);
      svg.appendChild(path);
      angle = end;
    });
    return svg;
  }

  function answerTotals(rows) {
    let correct = 0, wrong = 0, skipped = 0;
    rows.forEach(r => {
      if (Array.isArray(r.answers) && r.answers.length) {
        r.answers.forEach(a => {
          if (a.pick < 0) skipped++;
          else if (a.correct) correct++;
          else wrong++;
        });
      } else {
        correct += r.score;
        wrong += r.total - r.score;
      }
    });
    return { correct, wrong, skipped };
  }

  function renderPie(rows) {
    const { correct, wrong, skipped } = answerTotals(rows);
    const all = correct + wrong + skipped;
    const box = document.createElement("div");
    box.className = "pie-card";
    if (!all) {
      box.innerHTML = '<p class="muted">Your results chart will appear after you answer some questions.</p>';
      return box;
    }
    const slices = [
      { label: "Correct", value: correct, color: "#3ddc97" },
      { label: "Wrong", value: wrong, color: "#ff5d5d" },
      { label: "Skipped", value: skipped, color: "#f3c86b" }
    ];
    const legend = document.createElement("ul");
    legend.className = "pie-legend";
    slices.forEach(s => {
      const li = document.createElement("li");
      const dot = document.createElement("span");
      dot.className = "pie-dot";
      dot.style.background = s.color;
      const text = document.createElement("span");
      text.textContent = `${s.label}: ${s.value} (${Math.round((s.value / all) * 100)}%)`;
      li.append(dot, text);
      legend.appendChild(li);
    });
    const wrap = document.createElement("div");
    wrap.className = "pie-wrap";
    const title = document.createElement("p");
    title.className = "pie-title";
    title.textContent = `${all} questions answered`;
    box.append(title, wrap);
    wrap.append(pieChart(slices), legend);
    return box;
  }

  // ---------- AI question generation for teachers (objective and theory) ----------
  // Questions stay in the preview until the teacher presses Save. Printing never saves anything.
  const genItems = { O: [], T: [] };
  const KIND_API = { O: "objective", T: "theory" };
  ["O", "T"].forEach(K => {
    $(`ai${K}Class`).addEventListener("change", () => fillTopicList($(`ai${K}Class`).value));
    $(`ai${K}Go`).addEventListener("click", () => generateAi(K));
    const preview = $(`ai${K}Preview`);
    preview.addEventListener("input", e => editAi(K, e.target));
    preview.addEventListener("change", e => editAi(K, e.target));
    preview.addEventListener("click", e => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const act = btn.dataset.act, i = Number(btn.dataset.i);
      const list = genItems[K];
      if (act === "save") return saveAi(K);
      if (act === "print") return printAi(K);
      if (act === "up" && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
      if (act === "down" && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
      if (act === "remove") list.splice(i, 1);
      renumber(K);
      renderAi(K);
    });
  });

  function fillAiSelects() {
    const classes = Object.keys(curriculum).map(c => `<option>${c}</option>`).join("");
    ["O", "T"].forEach(K => {
      $(`ai${K}Class`).innerHTML = '<option value="">Class</option>' + classes;
      $(`ai${K}Topic`).value = "";
    });
    $("pClass").innerHTML = '<option value="">Class</option>' + classes;
    fillSubjects();
  }

  function aiMsg(K, text, bad) {
    const m = $(`ai${K}Msg`);
    m.textContent = text;
    m.style.color = bad ? "#ff9999" : "";
  }

  function renumber(K) {
    genItems[K].forEach((it, i) => {
      it.no = i + 1;
      if (K === "T") it.parts.forEach((p, j) => { p.letter = "abc"[j]; });
    });
  }

  function marksTotal(K) {
    return genItems[K].reduce((s, it) => s + (K === "O" ? it.marks : it.parts.reduce((a, p) => a + p.marks, 0)), 0);
  }

  async function generateAi(K) {
    const cls = $(`ai${K}Class`).value, topic = $(`ai${K}Topic`).value.trim();
    if (!cls || !topic) return aiMsg(K, "Choose a class and topic first.", true);
    const total = Math.min(30, Math.max(1, parseInt($(`ai${K}Count`).value, 10) || 10));
    const go = $(`ai${K}Go`);
    go.disabled = true;
    const fresh = [];
    try {
      const { data: sd } = await supabaseClient.auth.getSession();
      if (!sd.session) throw new Error("Please log in again.");
      const batches = Math.ceil(total / 10);
      for (let b = 0; b < batches && fresh.length < total; b++) {
        aiMsg(K, `Writing questions… (batch ${b + 1} of ${batches})`);
        const want = Math.min(10, total - fresh.length);
        const avoid = K === "O"
          ? fresh.map(i => i.question)
          : fresh.flatMap(i => [i.stem, ...i.parts.map(p => p.text)]).filter(Boolean);
        const response = await fetch("/api/teacher-questions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${sd.session.access_token}` },
          body: JSON.stringify({ kind: KIND_API[K], cls, topic, subject: $(`ai${K}Subject`).value, difficulty: $(`ai${K}Diff`).value, count: want, avoid })
        });
        const result = await response.json();
        if (!response.ok) {
          if (fresh.length) break;
          throw new Error(result.error || "Could not generate questions.");
        }
        fresh.push(...result.items);
      }
      genItems[K] = fresh.slice(0, total);
      renumber(K);
      aiMsg(K, `${genItems[K].length} question${genItems[K].length === 1 ? "" : "s"} ready. Review them, then save or print.`);
      renderAi(K);
    } catch (error) {
      aiMsg(K, error.message || "Could not generate questions.", true);
    } finally {
      go.disabled = false;
    }
  }

  function aiEl(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function aiButtons(K, i) {
    const row = aiEl("div", "ai-actions");
    [["up", "Move up", i === 0], ["down", "Move down", i === genItems[K].length - 1], ["remove", "Remove", false]].forEach(([act, label, disabled]) => {
      const b = aiEl("button", "", label);
      b.type = "button";
      b.dataset.act = act;
      b.dataset.i = String(i);
      b.disabled = disabled;
      row.appendChild(b);
    });
    return row;
  }

  function aiField(tag, data, value, label, type) {
    const wrap = aiEl("label", "ai-field");
    wrap.appendChild(aiEl("span", "", label));
    const input = aiEl(tag);
    if (type) input.type = type;
    Object.entries(data).forEach(([k, v]) => { input.dataset[k] = String(v); });
    input.value = value ?? "";
    wrap.appendChild(input);
    return wrap;
  }

  function renderAi(K) {
    const box = $(`ai${K}Preview`);
    const items = genItems[K];
    box.textContent = "";
    box.hidden = items.length === 0;
    if (!items.length) return;
    const bar = aiEl("div", "ai-bar");
    bar.appendChild(aiEl("b", "", `${items.length} question${items.length === 1 ? "" : "s"} · ${marksTotal(K)} marks`));
    const save = aiEl("button", "primary-button", "Save to question bank");
    save.type = "button"; save.dataset.act = "save";
    const print = aiEl("button", "", "Print preview");
    print.type = "button"; print.dataset.act = "print";
    bar.append(save, print);
    box.appendChild(bar);
    items.forEach((it, i) => {
      const card = aiEl("div", "ai-item");
      if (K === "O") {
        card.appendChild(aiEl("h4", "", `${it.no}.`));
        card.appendChild(aiField("textarea", { i, f: "question" }, it.question, "Question"));
        const grid = aiEl("div", "t-grid");
        it.options.forEach((o, j) => grid.appendChild(aiField("input", { i, f: "opt", o: j }, o, "ABCD"[j])));
        card.appendChild(grid);
        const sel = aiEl("select"); sel.dataset.i = String(i); sel.dataset.f = "correct";
        "ABCD".split("").forEach((L, j) => { const op = aiEl("option", "", `Correct: ${L}`); op.value = String(j); if (j === it.correct) op.selected = true; sel.appendChild(op); });
        card.appendChild(sel);
        card.appendChild(aiField("textarea", { i, f: "answer" }, it.answer, "Answer and working"));
        card.appendChild(aiField("input", { i, f: "marks" }, it.marks, "Marks", "number"));
      } else {
        card.appendChild(aiEl("h4", "", `Question ${it.no}`));
        card.appendChild(aiField("textarea", { i, f: "stem" }, it.stem, "Stem (shared by all parts, may be empty)"));
        it.parts.forEach((p, j) => {
          const part = aiEl("div", "ai-part");
          part.appendChild(aiEl("b", "", `${it.no}${p.letter}`));
          part.appendChild(aiField("textarea", { i, p: j, f: "text" }, p.text, "Question"));
          part.appendChild(aiField("textarea", { i, p: j, f: "answer" }, p.answer, "Answer and working"));
          part.appendChild(aiField("input", { i, p: j, f: "marks" }, p.marks, "Marks", "number"));
          card.appendChild(part);
        });
      }
      card.appendChild(aiButtons(K, i));
      box.appendChild(card);
    });
  }

  function editAi(K, el) {
    const f = el.dataset.f;
    if (f === undefined) return;
    const it = genItems[K][Number(el.dataset.i)];
    if (!it) return;
    const p = el.dataset.p !== undefined ? it.parts[Number(el.dataset.p)] : null;
    const num = v => parseInt(v, 10) || 1;
    if (f === "opt") it.options[Number(el.dataset.o)] = el.value;
    else if (f === "correct") it.correct = Number(el.value);
    else if (p) p[f] = f === "marks" ? num(el.value) : el.value;
    else it[f] = f === "marks" ? num(el.value) : el.value;
    if (f === "marks" && K === "O") it.marks = num(el.value);
  }

  async function saveAi(K) {
    const items = genItems[K];
    if (!items.length) return;
    const cls = $(`ai${K}Class`).value, topic = $(`ai${K}Topic`).value.trim(), difficulty = $(`ai${K}Diff`).value;
    const subject = $(`ai${K}Subject`).value;
    if (!cls || !topic) return aiMsg(K, "Choose a class and topic before saving.", true);
    const incomplete = K === "O"
      ? items.some(it => !it.question.trim() || it.options.some(o => !o.trim()) || !it.answer.trim())
      : items.some(it => it.parts.some(p => !p.text.trim() || !p.answer.trim()));
    if (incomplete) return aiMsg(K, "Some questions or answers are empty. Please fill them in before saving.", true);
    const rows = [];
    items.forEach(it => {
      if (K === "O") {
        rows.push({ class_level: cls, topic, subject, difficulty, question: it.question, options: it.options,
          answer: it.options[it.correct], marks: it.marks, model_answer: it.answer, group_no: it.no, part: null, stem: null });
      } else {
        it.parts.forEach(p => rows.push({ class_level: cls, topic, subject, difficulty, question: p.text, options: null,
          answer: null, marks: p.marks, model_answer: p.answer, group_no: it.no, part: p.letter, stem: it.stem || null }));
      }
    });
    try {
      const { error } = await supabaseClient.from("questions").insert(rows);
      if (error) throw error;
      genItems[K] = [];
      renderAi(K);
      aiMsg(K, `Saved ${rows.length} question${rows.length === 1 ? "" : "s"} to the question bank.`);
      loadQuestions();
    } catch (error) {
      aiMsg(K, "Could not save: " + (error.message || error), true);
    }
  }

  // Paper heading: school, location, exam title and session, then subject, class and time (as on the school's paper)
  function paperHeader(add, totalMarks) {
    const v = id => ($(id)?.value || "").trim();
    add("h1", (v("pSchool") || "School name").toUpperCase());
    if (v("pLocation")) add("p", v("pLocation").toUpperCase(), "phead");
    const line2 = [(v("pTitle") || "Examination").toUpperCase(), v("pTerm") ? v("pTerm").toUpperCase() : "", v("pSession") ? "ACADEMIC SESSION " + v("pSession") : ""].filter(Boolean).join("   ");
    add("h2", line2);
    add("p", `SUBJECT: ${v("pSubject") || "—"}          CLASS: ${v("pClass") || "—"}          TIME: ${v("pDuration") || "—"}`, "phead");
    add("p", `Total marks: ${totalMarks}`, "phead");
    add("p", "Name: ______________________   Class: __________   Date: ______________");
    if (v("pInstr")) add("p", "Instructions: " + v("pInstr"));
  }

  // Print: questions first, then the answers on their own page(s)
  function printAi(K) {
    const items = genItems[K];
    if (!items.length) return;
    const area = $("printArea");
    area.textContent = "";
    const add = (tag, text, cls, parent = area) => {
      const e = document.createElement(tag);
      e.textContent = text;
      if (cls) e.className = cls;
      parent.appendChild(e);
      return e;
    };
    paperHeader(add, marksTotal(K));
    items.forEach(it => {
      const box = add("div", "", "pq");
      if (K === "O") {
        add("p", `${it.no}. ${it.question}  [${it.marks} mark${it.marks === 1 ? "" : "s"}]`, "", box);
        it.options.forEach((o, j) => add("p", `${"ABCD"[j]}. ${o}`, "popt", box));
      } else {
        if (it.stem) add("p", `${it.no}. ${it.stem}`, "", box);
        it.parts.forEach(p => {
          add("p", `${it.no}${p.letter}. ${p.text}  [${p.marks} mark${p.marks === 1 ? "" : "s"}]`, "", box);
          add("p", "Answer: ________________________________________", "popt", box);
        });
      }
    });
    add("h2", "Answers", "pbreak");
    items.forEach(it => {
      if (K === "O") add("p", `${it.no}. ${"ABCD"[it.correct]}. ${it.options[it.correct]}. ${it.answer}`);
      else it.parts.forEach(p => add("p", `${it.no}${p.letter}. ${p.answer}`));
    });
    area.hidden = false;
    window.print();
  }

  // My Results page: pie chart, accuracy by topic and recent attempts
  function renderResults(rows) {
    const body = $("resultsBody");
    body.textContent = "";
    if (!rows.length) {
      body.innerHTML = '<p class="muted">Complete a practice set to see your results here.</p>';
      return;
    }
    body.appendChild(renderPie(rows));

    const topics = {};
    rows.forEach(r => {
      const t = topics[r.topic] || (topics[r.topic] = { correct: 0, total: 0 });
      if (Array.isArray(r.answers) && r.answers.length) {
        r.answers.forEach(a => { if (a.pick >= 0) { t.total++; if (a.correct) t.correct++; } else t.total++; });
      } else {
        t.correct += r.score; t.total += r.total;
      }
    });
    const topicCard = document.createElement("div");
    topicCard.className = "pie-card";
    const heading = document.createElement("p");
    heading.className = "pie-title";
    heading.textContent = "Accuracy by topic";
    topicCard.appendChild(heading);
    Object.entries(topics).sort((x, y) => y[1].total - x[1].total).forEach(([topic, t]) => {
      const pct = t.total ? Math.round((t.correct / t.total) * 100) : 0;
      const row = document.createElement("div");
      row.className = "topic-bar";
      const label = document.createElement("div");
      label.className = "topic-bar-label";
      const name = document.createElement("span");
      name.textContent = topic;
      const value = document.createElement("b");
      value.textContent = `${pct}% · ${t.correct}/${t.total}`;
      label.append(name, value);
      const track = document.createElement("div");
      track.className = "topic-track";
      track.setAttribute("role", "img");
      track.setAttribute("aria-label", `${topic}: ${pct}% correct`);
      const fill = document.createElement("div");
      fill.className = "topic-fill";
      fill.style.width = pct + "%";
      fill.style.background = pct >= 70 ? "#3ddc97" : pct >= 50 ? "#f3c86b" : "#ff5d5d";
      track.appendChild(fill);
      row.append(label, track);
      topicCard.appendChild(row);
    });
    body.appendChild(topicCard);

    const recentCard = document.createElement("div");
    recentCard.className = "pie-card";
    const rh = document.createElement("p");
    rh.className = "pie-title";
    rh.textContent = "Recent attempts";
    recentCard.appendChild(rh);
    rows.slice(0, 20).forEach(r => {
      const line = document.createElement("div");
      line.className = "attempt-row";
      const left = document.createElement("span");
      left.textContent = `${r.created_at.slice(0, 10)} · ${r.topic} · ${r.class_level} · ${r.difficulty}`;
      const right = document.createElement("b");
      right.textContent = `${r.score}/${r.total} (${Math.round((r.score / r.total) * 100)}%)`;
      line.append(left, right);
      recentCard.appendChild(line);
    });
    body.appendChild(recentCard);
  }

  // Dashboard: everything below is computed from the learner's saved attempts
  function renderDash(rows) {
    const el = $("dashStats");
    el.textContent = "";
    if (!rows.length) {
      el.innerHTML = '<p class="muted">No practice yet. Complete a practice set and your real progress will appear here.</p>';
      return;
    }
    const answered = rows.reduce((a, r) => a + r.total, 0);
    const correct = rows.reduce((a, r) => a + r.score, 0);
    const days = new Set(rows.map(r => r.created_at.slice(0, 10)));
    let streak = 0;
    const day = new Date();
    if (!days.has(day.toISOString().slice(0, 10))) day.setDate(day.getDate() - 1);
    while (days.has(day.toISOString().slice(0, 10))) { streak++; day.setDate(day.getDate() - 1); }
    const xp = correct * 10 + rows.length * 5;
    const stats = [["Practice sets", rows.length], ["Questions answered", answered], ["Correct answers", correct],
      ["Average score", Math.round((correct / answered) * 100) + "%"], ["Day streak", streak], ["XP", `${xp} · Level ${Math.floor(xp / 100) + 1}`]];
    const grid = document.createElement("div");
    grid.className = "stat-grid";
    stats.forEach(([label, value]) => {
      const box = document.createElement("div");
      box.className = "stat";
      const b = document.createElement("b");
      b.textContent = value;
      const sp = document.createElement("span");
      sp.textContent = label;
      box.append(b, sp);
      grid.appendChild(box);
    });
    el.appendChild(grid);
    el.appendChild(renderPie(rows));
    const topics = {};
    rows.forEach(r => { const t = topics[r.topic] || (topics[r.topic] = { s: 0, t: 0 }); t.s += r.score; t.t += r.total; });
    const ranked = Object.entries(topics).filter(([, v]) => v.t >= 5).map(([k, v]) => [k, v.s / v.t]).sort((a, b) => b[1] - a[1]);
    const line = (label, items, emptyText) => {
      const p = document.createElement("p");
      p.className = "dash-line";
      p.textContent = label + (items.length ? items.map(([k, v]) => `${k} (${Math.round(v * 100)}%)`).join(", ") : emptyText);
      el.appendChild(p);
    };
    // A topic is "strongest" at 70% or more and "needs practice" below 70%, never both
    line("Strongest topics: ", ranked.filter(([, v]) => v >= 0.7).slice(0, 2), "No topic at 70% or more yet. Keep practising.");
    line("Needs more practice: ", ranked.filter(([, v]) => v < 0.7).slice(-2).reverse(), "Nothing below 70%. Well done!");
    const earned = [[rows.length >= 1, "First practice set"], [rows.some(r => r.score === r.total), "Perfect score"],
      [correct >= 50, "50 correct answers"], [streak >= 3, "3-day streak"], [rows.length >= 10, "10 practice sets"]].filter(x => x[0]);
    const wrap = document.createElement("div");
    earned.forEach(([, name]) => { const s = document.createElement("span"); s.className = "badge"; s.textContent = "★ " + name; wrap.appendChild(s); });
    el.appendChild(wrap);
  }

  // Settings page: display and tutor/practice preferences are saved on this device; name and password go to the account
  const PREF = { motion: "kene-motion", mode: "kene-default-mode", diff: "kene-default-diff", count: "kene-default-count" };

  function setTheme(name) {
    const light = name === "light";
    document.body.dataset.theme = light ? "light" : "dark";
    localStorage.setItem("kene-theme", light ? "light" : "dark");
    $("themeToggle").innerHTML = light ? ICON.moon + "<span>Dark mode</span>" : ICON.sun + "<span>Light mode</span>";
    renderSettings();
  }

  function setMotion(on) {
    document.body.classList.toggle("reduce-motion", on);
    localStorage.setItem(PREF.motion, on ? "1" : "0");
  }

  function applyDefaultMode() {
    const want = localStorage.getItem(PREF.mode);
    const button = want && document.querySelector(`.mode[data-mode="${want}"]`);
    if (button && !button.classList.contains("active")) button.click();
  }

  function renderSettings() {
    const light = document.body.dataset.theme === "light";
    $("segDark").classList.toggle("active", !light);
    $("segLight").classList.toggle("active", light);
    $("segDark").setAttribute("aria-pressed", String(!light));
    $("segLight").setAttribute("aria-pressed", String(light));
    $("setMotion").checked = localStorage.getItem(PREF.motion) === "1";
    const name = $("profileName").textContent || "Learner";
    $("setName").textContent = name;
    $("setAvatar").textContent = name.charAt(0).toUpperCase();
    $("setEmail").textContent = currentUser?.email || "";
    if (document.activeElement !== $("setNameInput")) $("setNameInput").value = name;
    $("setMode").value = localStorage.getItem(PREF.mode) || "Explain it to me";
    $("setDiff").value = localStorage.getItem(PREF.diff) || "Medium";
    $("setCount").value = localStorage.getItem(PREF.count) || "10";
  }

  $("segLight").addEventListener("click", () => setTheme("light"));
  $("segDark").addEventListener("click", () => setTheme("dark"));
  $("setMotion").addEventListener("change", e => setMotion(e.target.checked));
  $("setMode").addEventListener("change", e => {
    localStorage.setItem(PREF.mode, e.target.value);
    applyDefaultMode();
  });
  $("setDiff").addEventListener("change", e => {
    localStorage.setItem(PREF.diff, e.target.value);
    pDiff.value = e.target.value;
  });
  $("setCount").addEventListener("change", () => {
    const v = Math.min(50, Math.max(10, parseInt($("setCount").value, 10) || 10));
    $("setCount").value = String(v);
    localStorage.setItem(PREF.count, String(v));
    $("practiceCount").value = String(v);
  });
  $("nameForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = $("setNameInput").value.trim();
    const msg = $("nameMsg");
    if (!name) { msg.textContent = "Please enter a name."; msg.style.color = "#ff9999"; return; }
    msg.style.color = "";
    msg.textContent = "Saving…";
    try {
      const { error } = await supabaseClient.auth.updateUser({ data: { full_name: name } });
      if (error) throw error;
      $("profileName").textContent = name;
      $("profileAvatar").textContent = name.charAt(0).toUpperCase();
      msg.textContent = "Name saved.";
      renderSettings();
    } catch (error) {
      msg.textContent = error.message || "Could not save your name.";
      msg.style.color = "#ff9999";
    }
  });
  $("setReset").addEventListener("click", async () => {
    const msg = $("resetMsg");
    if (!currentUser?.email) { msg.textContent = "Log in again to reset your password."; return; }
    try {
      const { error } = await supabaseClient.auth.resetPasswordForEmail(currentUser.email, { redirectTo: location.origin });
      if (error) throw error;
      msg.style.color = "";
      msg.textContent = "A reset link has been sent to " + currentUser.email + ".";
    } catch (error) {
      msg.style.color = "#ff9999";
      msg.textContent = error.message || "Could not send the reset link.";
    }
  });
  $("setLogout").addEventListener("click", () => $("logoutButton").click());

  // Apply saved preferences on load
  if (localStorage.getItem(PREF.motion) === "1") setMotion(true);
  pDiff.value = localStorage.getItem(PREF.diff) || "Medium";
  $("practiceCount").value = localStorage.getItem(PREF.count) || "10";
  applyDefaultMode();

  // Support & Feedback: every user can send a review; admins can read them
  $("feedbackForm").addEventListener("submit", async event => {
    event.preventDefault();
    const message = $("fbMessage").value.trim();
    const msg = $("fbMsg");
    if (!message) { msg.textContent = "Please write your message first."; msg.style.color = "#ff9999"; return; }
    const name = (currentUser && currentUser.user_metadata && currentUser.user_metadata.full_name) || (currentUser && currentUser.email ? currentUser.email.split("@")[0] : "Learner");
    const role = document.body.classList.contains("is-admin") ? "admin" : document.body.classList.contains("is-teacher") ? "teacher" : "learner";
    const rating = Number($("fbRating").value) || null;
    msg.style.color = "";
    msg.textContent = "Sending…";
    try {
      const { error } = await supabaseClient.from("feedback").insert({ category: $("fbCategory").value, rating, message, display_name: name, role });
      if (error) throw error;
      $("fbMessage").value = "";
      $("fbRating").value = "";
      msg.textContent = "Thank you. Your feedback has been sent.";
    } catch (error) {
      msg.style.color = "#ff9999";
      msg.textContent = "Could not send: " + (error.message || error);
    }
  });

  async function loadAdminFeedback() {
    const box = $("adminFeedbackList");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.from("feedback")
      .select("created_at,category,rating,message,display_name,role").order("created_at", { ascending: false }).limit(100);
    box.textContent = "";
    if (error) { box.textContent = "Could not load feedback: " + error.message; return; }
    if (!data.length) { box.textContent = "No feedback yet."; return; }
    data.forEach(f => {
      const card = aiEl("div", "feedback-item");
      card.appendChild(aiEl("b", "", `${f.category} · ${f.rating ? "★".repeat(f.rating) : "no rating"}`));
      card.appendChild(aiEl("p", "", f.message));
      card.appendChild(aiEl("small", "muted", `${f.display_name || "Learner"} (${f.role || "learner"}) · ${new Date(f.created_at).toLocaleString()}`));
      box.appendChild(card);
    });
  }

  // ---------- Step 0: teacher applications ----------
  async function loadApplicationStatus() {
    const box = $("applyBox"), status = $("applyStatus"), form = $("applyForm");
    box.hidden = false;
    if (!supabaseClient) return;
    const { data, error } = await supabaseClient.from("teacher_applications").select("status,created_at").maybeSingle();
    if (error) {
      status.textContent = "We could not check your application just now. Refresh the page to try again.";
      form.hidden = true;
      return;
    }
    if (!data) {
      status.textContent = "Apply to teach on Kene Math AI. An administrator reviews every application before teacher tools open.";
      form.hidden = false;
      return;
    }
    form.hidden = true;
    status.textContent = data.status === "pending"
      ? "Thank you. Your application is waiting for approval."
      : data.status === "approved"
        ? "Your application was approved. Refresh the page to open the teacher tools."
        : "Your application was not approved. Contact the administrator for more information.";
  }

  $("applyForm").addEventListener("submit", async event => {
    event.preventDefault();
    const msg = $("applyMsg");
    msg.style.color = "";
    if (!$("apConfirm").checked) { msg.style.color = "#ff9999"; msg.textContent = "Please confirm that the information is accurate."; return; }
    const years = parseInt($("apYears").value, 10);
    if (Number.isNaN(years)) { msg.style.color = "#ff9999"; msg.textContent = "Please enter your years of teaching."; return; }
    msg.textContent = "Sending…";
    try {
      const { error } = await supabaseClient.from("teacher_applications").insert({
        full_name: $("apName").value.trim(), phone: $("apPhone").value.trim(), email: $("apEmail").value.trim(),
        school: $("apSchool").value.trim(), role_title: $("apRole").value.trim(), subjects: $("apSubjects").value.trim(),
        classes: $("apClasses").value.trim(), years_experience: years, reason: $("apReason").value.trim(),
        reference_name: $("apRefName").value.trim() || null, reference_contact: $("apRefContact").value.trim() || null
      });
      if (error) throw error;
      msg.textContent = "";
      loadApplicationStatus();
    } catch (error) {
      msg.style.color = "#ff9999";
      msg.textContent = "Could not send: " + (error.message || error);
    }
  });

  async function loadAdminApplications() {
    const box = $("adminApplications");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.from("teacher_applications")
      .select("id,full_name,phone,email,school,role_title,subjects,classes,years_experience,reason,reference_name,reference_contact,status,created_at")
      .order("created_at", { ascending: false }).limit(200);
    box.textContent = "";
    if (error) { box.textContent = "Could not load applications: " + error.message; return; }
    if (!data.length) { box.textContent = "No applications yet."; return; }
    data.forEach(app => {
      const card = aiEl("div", "feedback-item");
      card.appendChild(aiEl("b", "", `${app.full_name} · ${app.status}`));
      card.appendChild(aiEl("p", "", `${app.role_title} at ${app.school}`));
      card.appendChild(aiEl("p", "", `Subjects: ${app.subjects} · Classes: ${app.classes} · ${app.years_experience} years`));
      card.appendChild(aiEl("p", "", `Phone: ${app.phone} · Email: ${app.email}`));
      card.appendChild(aiEl("p", "", `Reason: ${app.reason}`));
      if (app.reference_name) card.appendChild(aiEl("p", "", `Reference: ${app.reference_name} · ${app.reference_contact || ""}`));
      card.appendChild(aiEl("small", "muted", `Submitted ${new Date(app.created_at).toLocaleString()}`));
      if (app.status === "pending") {
        card.appendChild(aiEl("p", "muted small", "Call the applicant on the number above and confirm their identity before approving."));
        const row = aiEl("div", "ai-actions");
        const yes = aiEl("button", "primary-button", "Approve"); yes.type = "button";
        const no = aiEl("button", "", "Reject"); no.type = "button";
        yes.addEventListener("click", () => decideApplication(app.id, "approve_teacher"));
        no.addEventListener("click", () => decideApplication(app.id, "reject_teacher"));
        row.append(yes, no);
        card.appendChild(row);
      }
      box.appendChild(card);
    });
  }

  async function decideApplication(id, fn) {
    const { error } = await supabaseClient.rpc(fn, { p_application: id });
    if (error) { alert("Could not update: " + error.message); return; }
    loadAdminApplications();
  }

  // ---------- Step 1: feature switches and membership ----------
  const MEMBER_RANKS = {
    student: [
      ["K.Scholar", "500", "Starter AI allowance and basic practice."],
      ["K.Achiever", "1,000", "Higher AI allowance, more practice and extended history."],
      ["K.Excellence", "1,500", "Advanced practice, mastery tracking and exam preparation."],
      ["K.Elite", "2,000", "Higher AI allowance, challenging questions and analytics."],
      ["K.Sovereign", "2,500", "Highest student AI allowance and advanced insights."]
    ],
    teacher: [
      ["Teacher K.Elite", "1,000", "AI question generation, answer keys and printable materials."],
      ["Teacher K.Sovereign", "2,000", "Higher AI allowance, larger batches and advanced assessments."]
    ]
  };
  let flagState = {};

  async function loadFlags() {
    if (!supabaseClient) return;
    const { data, error } = await supabaseClient.from("feature_flags").select("key,label,enabled");
    flagState = {};
    if (!error && data) data.forEach(f => { flagState[f.key] = f; });
    document.body.classList.toggle("membership-live", !!(flagState.membership_live && flagState.membership_live.enabled));
    refreshTheme();
    loadNotifications();
    renderMembership();
  }

  function membershipOn() {
    return !!(flagState.membership_live && flagState.membership_live.enabled);
  }

  function renderMembership() {
    const banner = $("membershipBanner");
    if (!banner) return;
    banner.textContent = membershipOn()
      ? "Membership is open, but payments are not connected yet. Paid ranks activate once payments are set up."
      : "Membership is coming soon. Payments open on April 1.";
    [["memberStudent", MEMBER_RANKS.student], ["memberTeacher", MEMBER_RANKS.teacher]].forEach(([id, list]) => {
      const box = $(id);
      box.textContent = "";
      list.forEach(([name, price, desc]) => {
        const card = aiEl("div", "member-card");
        card.appendChild(aiEl("h3", "", name));
        card.appendChild(aiEl("b", "", `₦${price} / month`));
        card.appendChild(aiEl("p", "muted small", desc));
        const btn = aiEl("button", "primary-button", "Coming soon");
        btn.type = "button";
        btn.disabled = true;
        card.appendChild(btn);
        box.appendChild(card);
      });
    });
  }

  async function loadAdminFlags() {
    const box = $("adminFlags");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.from("feature_flags").select("key,label,enabled").order("key");
    box.textContent = "";
    if (error) { box.textContent = "Could not load features: " + error.message; return; }
    data.forEach(f => {
      const row = aiEl("div", "setting-row");
      const text = aiEl("div", "setting-text");
      text.appendChild(aiEl("strong", "", f.label));
      text.appendChild(aiEl("small", "muted", f.enabled ? "On" : "Off"));
      const sw = aiEl("input", "switch");
      sw.type = "checkbox";
      sw.checked = f.enabled;
      sw.setAttribute("aria-label", f.label);
      sw.addEventListener("change", async () => {
        const { error: err } = await supabaseClient.rpc("set_feature_flag", { p_key: f.key, p_enabled: sw.checked });
        if (err) { alert("Could not change: " + err.message); sw.checked = !sw.checked; return; }
        loadAdminFlags();
        loadFlags();
      });
      row.append(text, sw);
      box.appendChild(row);
    });
  }

  // ---------- Steps 2 and 3: principal, school, teachers, departments, growth, admins ----------
  const ROLE_LABELS = { principal: "Principal", vice_principal: "Vice principal", head_of_department: "Head of department", teacher: "Teacher" };
  function roleLabel(role) { return ROLE_LABELS[role] || role; }
  function canAppointVP() { return document.body.classList.contains("is-principal"); }

  // Tabs each role sees. The database rules decide what data each one can load.
  const TAB_SETS = {
    principal: ["overview", "teachers", "departments", "growth", "reports", "codes", "subscription"],
    vice_principal: ["overview", "teachers", "departments", "growth", "reports", "codes", "subscription"],
    head_of_department: ["overview", "department", "growth", "reports"],
    teacher: ["overview"]
  };
  const schoolState = { role: null };

  function showSchoolTab(name) {
    document.querySelectorAll(".stab").forEach(panel => { panel.hidden = panel.id !== "stab-" + name; });
    if (name === "teachers") loadSchoolMembers();
    if (name === "department") loadDeptMembers();
    if (name === "departments") loadDepartments();
    if (name === "growth") (schoolState.role === "head_of_department" ? loadDeptGrowth() : loadGrowth());
    if (name === "codes") loadCodes();
    if (name === "reports") loadReports();
  }
  document.querySelectorAll("[data-stab]").forEach(btn => btn.addEventListener("click", () => showSchoolTab(btn.dataset.stab)));

  async function loadSchool() {
    if (!supabaseClient) return;
    const hint = $("schoolHint");
    hint.textContent = "";
    const uid = await myId();
    const { data: mem, error: memErr } = await supabaseClient.from("school_members").select("school_id,role,status").eq("user_id", uid).maybeSingle();
    if (memErr) { hint.textContent = "We could not load your school details: " + memErr.message; return; }

    if (mem && mem.status === "approved") {
      $("schoolGate").hidden = true;
      $("schoolDash").hidden = false;
      const { data: sch } = await supabaseClient.from("schools").select("name,location").eq("id", mem.school_id).maybeSingle();
      $("schoolTitle").textContent = sch ? sch.name : "My School";
      $("schoolRole").textContent = "Your role: " + roleLabel(mem.role);
      if (sch) { $("schoolEditName").value = sch.name; $("schoolEditLocation").value = sch.location || ""; }
      $("schoolProfileBox").hidden = !(mem.role === "principal" || mem.role === "vice_principal");
      const isPrincipal = mem.role === "principal";
      document.body.classList.add("is-school");
      document.body.classList.toggle("school-leader", isPrincipal || mem.role === "vice_principal");
      document.body.classList.toggle("is-principal", isPrincipal);
      const isLeader = isPrincipal || mem.role === "vice_principal";
      schoolState.role = mem.role;
      document.body.classList.toggle("is-leader", isLeader);
      document.querySelectorAll(".principal-only").forEach(el => { el.hidden = !isLeader; });
      const tabs = TAB_SETS[mem.role] || ["overview"];
      document.querySelectorAll("[data-stab]").forEach(btn => { btn.hidden = !tabs.includes(btn.dataset.stab); });
      showSchoolTab(pendingSchoolTab || "overview");
      pendingSchoolTab = null;
      if (isLeader) {
        loadSchoolMembers();
      } else if (mem.role === "head_of_department") {
        loadDeptMembers();
      } else {
        $("overviewBody").textContent = "You are an approved teacher at this school.";
      }
      return;
    }

    document.body.classList.remove("is-school", "is-principal", "school-leader");
    $("schoolDash").hidden = true;
    $("schoolGate").hidden = false;

    const { data: app } = await supabaseClient.from("school_applications").select("status").maybeSingle();
    const { data: role } = await supabaseClient.from("user_roles").select("role").maybeSingle();
    const isTeacher = !!(role && role.role === "teacher");
    $("pForm").hidden = !!app || !!mem || !document.body.classList.contains("is-principal-applicant");
    $("pStatus").textContent = app
      ? (app.status === "pending" ? "Your principal application is waiting for approval." : app.status === "approved" ? "Approved. Refresh the page to open your school dashboard." : "Your application was not approved. Contact the administrator.")
      : "";
    $("joinForm").hidden = !isTeacher || !!mem;
    $("joinStatus").textContent = mem && mem.status === "pending"
      ? "Your request to join the school is waiting for the principal's approval."
      : (!isTeacher && !mem ? "Joining a school is for approved teachers. Apply to teach first on the Teacher page." : "");
  }

  $("pForm").addEventListener("submit", async event => {
    event.preventDefault();
    const msg = $("pMsg");
    msg.style.color = "";
    if (!$("pConfirm").checked) { msg.style.color = "#ff9999"; msg.textContent = "Please confirm that the information is accurate."; return; }
    const years = parseInt($("pYears").value, 10);
    if (Number.isNaN(years)) { msg.style.color = "#ff9999"; msg.textContent = "Please enter your years of experience."; return; }
    msg.textContent = "Sending…";
    try {
      const { error } = await supabaseClient.from("school_applications").insert({
        full_name: $("pName").value.trim(), phone: $("pPhone").value.trim(), email: $("pEmail").value.trim(),
        school_name: $("prSchool").value.trim(), school_location: $("prLocation").value.trim(),
        years_experience: years, reason: $("pReason").value.trim()
      });
      if (error) throw error;
      msg.textContent = "";
      loadSchool();
    } catch (error) {
      msg.style.color = "#ff9999";
      msg.textContent = "Could not send: " + (error.message || error);
    }
  });

  $("joinForm").addEventListener("submit", async event => {
    event.preventDefault();
    const msg = $("joinMsg");
    const code = $("joinCode").value.trim();
    msg.style.color = "";
    if (!code) { msg.style.color = "#ff9999"; msg.textContent = "Enter the joining code."; return; }
    msg.textContent = "Checking…";
    const { data, error } = await supabaseClient.rpc("join_school", { p_code: code });
    if (error) { msg.style.color = "#ff9999"; msg.textContent = error.message; return; }
    msg.textContent = "Request sent to " + data + ". The principal will approve you.";
    loadSchool();
  });

  async function loadDepartmentOptions() {
    const { data } = await supabaseClient.from("school_departments").select("id,name").order("name");
    return data || [];
  }

  async function loadSchoolMembers() {
    const box = $("schoolMembers");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("school_members_list");
    box.textContent = "";
    if (error) { box.textContent = "Could not load teachers: " + error.message; return; }
    const pending = data.filter(m => m.status === "pending").length;
    const approved = data.filter(m => m.status === "approved" && m.role !== "principal").length;
    $("overviewBody").textContent = `Teachers and leaders approved: ${approved}. Waiting for approval: ${pending}.`;
    if (!data.length) { box.textContent = "No teachers have requested to join yet."; return; }
    const departments = await loadDepartmentOptions();
    const isPrincipal = canAppointVP();
    data.forEach(m => {
      const card = aiEl("div", "feedback-item");
      card.appendChild(aiEl("b", "", `${m.full_name} · ${roleLabel(m.role)} · ${m.status}`));
      card.appendChild(aiEl("small", "muted", m.department_name ? `Department: ${m.department_name}` : "No department yet"));
      const locked = m.role === "principal" || m.status === "rejected" || (m.role === "vice_principal" && !isPrincipal);
      if (!locked && (m.status === "pending" || m.status === "approved")) {
        const roleSel = aiEl("select");
        roleSel.setAttribute("aria-label", "Role");
        const options = [["teacher", "Teacher"], ["head_of_department", "Head of department"]];
        if (isPrincipal) options.push(["vice_principal", "Vice principal"]);
        options.forEach(([v, t]) => roleSel.appendChild(new Option(t, v)));
        roleSel.value = options.some(([v]) => v === m.role) ? m.role : "teacher";
        const deptSel = aiEl("select");
        deptSel.setAttribute("aria-label", "Department");
        deptSel.appendChild(new Option("No department", ""));
        departments.forEach(d => deptSel.appendChild(new Option(d.name, d.id)));
        deptSel.value = m.department_id || "";
        const row = aiEl("div", "ai-actions");
        const save = aiEl("button", "primary-button", m.status === "pending" ? "Approve" : "Save");
        save.type = "button";
        save.addEventListener("click", async () => {
          const { error: err } = await supabaseClient.rpc("set_member_role", { p_member: m.id, p_role: roleSel.value, p_department: deptSel.value || null });
          if (err) { alert(err.message); return; }
          loadSchoolMembers();
        });
        row.append(roleSel, deptSel, save);
        if (m.status === "pending") {
          const no = aiEl("button", "", "Reject");
          no.type = "button";
          no.addEventListener("click", async () => {
            const { error: err } = await supabaseClient.rpc("reject_school_member", { p_member: m.id });
            if (err) { alert(err.message); return; }
            loadSchoolMembers();
          });
          row.appendChild(no);
        }
        card.appendChild(row);
      }
      if (m.status === "approved" && m.role !== "principal" && (m.role !== "vice_principal" || isPrincipal)) {
        const dismiss = aiEl("button", "", "Dismiss from school");
        dismiss.type = "button";
        dismiss.addEventListener("click", async () => {
          if (!confirm(`Dismiss ${m.full_name} from the school? They keep their teacher access.`)) return;
          const { error: err } = await supabaseClient.rpc("dismiss_school_member", { p_member: m.id });
          if (err) { alert(err.message); return; }
          loadSchoolMembers();
        });
        const drow = aiEl("div", "ai-actions");
        drow.appendChild(dismiss);
        card.appendChild(drow);
      }
      box.appendChild(card);
    });
  }

  async function loadDeptMembers() {
    const box = $("deptMembers");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("dept_members_list");
    box.textContent = "";
    if (error) { box.textContent = "Could not load your department: " + error.message; return; }
    $("overviewBody").textContent = `Teachers in your department: ${data.length}.`;
    if (!data.length) { box.textContent = "No teachers in your department yet. The principal or VP assigns teachers to departments."; return; }
    data.forEach(m => {
      const card = aiEl("div", "feedback-item");
      card.appendChild(aiEl("b", "", `${m.full_name} · ${roleLabel(m.role)}`));
      box.appendChild(card);
    });
  }

  async function loadDeptGrowth() {
    const box = $("growthBody");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("dept_growth");
    box.textContent = "";
    if (error) { box.textContent = "Could not load growth: " + error.message; return; }
    if (!data.length) { box.textContent = "No questions written in your department in the last six months."; return; }
    const card = aiEl("div", "feedback-item");
    card.appendChild(aiEl("b", "", `Your department · ${data[0].teachers} teacher${data[0].teachers === 1 ? "" : "s"}`));
    card.appendChild(aiEl("p", "muted small", data.filter(r => r.month).map(r => `${r.month}: ${r.questions} question${r.questions === 1 ? "" : "s"}`).join(" · ") || "No questions written in the last six months."));
    box.appendChild(card);
  }

  async function loadDepartments() {
    const list = $("deptList");
    list.textContent = "Loading…";
    const deps = await loadDepartmentOptions();
    list.textContent = "";
    if (!deps.length) { list.textContent = "No departments yet. Add one above."; return; }
    deps.forEach(d => list.appendChild(aiEl("p", "muted", d.name)));
  }

  $("addDept").addEventListener("click", async () => {
    const name = $("deptName").value.trim();
    const msg = $("deptMsg");
    msg.style.color = "";
    if (name.length < 2) { msg.style.color = "#ff9999"; msg.textContent = "Enter a department name."; return; }
    const { error } = await supabaseClient.rpc("create_department", { p_name: name });
    if (error) { msg.style.color = "#ff9999"; msg.textContent = error.message; return; }
    $("deptName").value = "";
    msg.textContent = "Department added.";
    loadDepartments();
    loadSchoolMembers();
  });

  async function loadGrowth() {
    const box = $("growthBody");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("school_growth");
    box.textContent = "";
    if (error) { box.textContent = "Could not load growth: " + error.message; return; }
    if (!data.length) { box.textContent = "No teachers with activity yet."; return; }
    const byDept = {};
    data.forEach(r => {
      const d = byDept[r.department] || (byDept[r.department] = { teachers: r.teachers, months: {} });
      d.teachers = Math.max(d.teachers, r.teachers);
      if (r.month) d.months[r.month] = r.questions;
    });
    Object.entries(byDept).forEach(([name, info]) => {
      const card = aiEl("div", "feedback-item");
      card.appendChild(aiEl("b", "", `${name} · ${info.teachers} teacher${info.teachers === 1 ? "" : "s"}`));
      const months = Object.keys(info.months).sort();
      card.appendChild(aiEl("p", "muted small", months.length
        ? months.map(mo => `${mo}: ${info.months[mo]} question${info.months[mo] === 1 ? "" : "s"}`).join(" · ")
        : "No questions written in the last six months."));
      box.appendChild(card);
    });
  }

  $("createCode").addEventListener("click", async () => {
    const days = parseInt($("codeDays").value, 10);
    const msg = $("codeMsg");
    msg.style.color = "";
    const { data, error } = await supabaseClient.rpc("create_school_code", { p_days: days });
    if (error) { msg.style.color = "#ff9999"; msg.textContent = error.message; return; }
    $("codeShown").textContent = "Joining code: " + data;
    msg.textContent = "Share this code with teachers. It is shown only once, so write it down now.";
    loadCodes();
  });

  async function loadCodes() {
    const box = $("codeList");
    const { data, error } = await supabaseClient.rpc("school_codes_list");
    box.textContent = "";
    if (error) { box.textContent = "Could not load codes: " + error.message; return; }
    if (!data.length) { box.textContent = "No codes yet."; return; }
    data.forEach(c => {
      const active = !c.revoked_at && new Date(c.expires_at) > new Date();
      const row = aiEl("div", "setting-row");
      const text = aiEl("div", "setting-text");
      text.appendChild(aiEl("strong", "", active ? "Active" : "Inactive"));
      text.appendChild(aiEl("small", "muted", `Expires ${new Date(c.expires_at).toLocaleDateString()} · used ${c.uses} time${c.uses === 1 ? "" : "s"}`));
      row.appendChild(text);
      if (active) {
        const btn = aiEl("button", "", "Revoke");
        btn.type = "button";
        btn.addEventListener("click", async () => {
          const { error: err } = await supabaseClient.rpc("revoke_school_code", { p_code: c.id });
          if (err) { alert(err.message); return; }
          loadCodes();
        });
        row.appendChild(btn);
      }
      box.appendChild(row);
    });
  }

  async function loadPrincipalApps() {
    const box = $("principalApps");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.from("school_applications")
      .select("id,full_name,phone,email,school_name,school_location,years_experience,reason,status,created_at")
      .order("created_at", { ascending: false }).limit(200);
    box.textContent = "";
    if (error) { box.textContent = "Could not load applications: " + error.message; return; }
    if (!data.length) { box.textContent = "No principal applications yet."; return; }
    const isSuper = document.body.classList.contains("is-super");
    data.forEach(app => {
      const card = aiEl("div", "feedback-item");
      card.appendChild(aiEl("b", "", `${app.full_name} · ${app.status}`));
      card.appendChild(aiEl("p", "", `${app.school_name}, ${app.school_location}`));
      card.appendChild(aiEl("p", "", `Phone: ${app.phone} · Email: ${app.email} · ${app.years_experience} years`));
      card.appendChild(aiEl("p", "", `Reason: ${app.reason}`));
      card.appendChild(aiEl("small", "muted", `Submitted ${new Date(app.created_at).toLocaleString()}`));
      if (app.status === "pending" && isSuper) {
        card.appendChild(aiEl("p", "muted small", "Call the applicant on the number above before approving."));
        const row = aiEl("div", "ai-actions");
        const yes = aiEl("button", "primary-button", "Approve"); yes.type = "button";
        const no = aiEl("button", "", "Reject"); no.type = "button";
        yes.addEventListener("click", async () => {
          const { error: err } = await supabaseClient.rpc("approve_principal", { p_application: app.id });
          if (err) { alert(err.message); return; }
          loadPrincipalApps();
        });
        no.addEventListener("click", async () => {
          const { error: err } = await supabaseClient.rpc("reject_principal", { p_application: app.id });
          if (err) { alert(err.message); return; }
          loadPrincipalApps();
        });
        row.append(yes, no);
        card.appendChild(row);
      }
      box.appendChild(card);
    });
  }

  async function loadAdminTeam() {
    const box = $("adminTeam");
    const form = $("adminTeamForm");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("admin_list");
    box.textContent = "";
    if (error) {
      form.hidden = true;
      box.textContent = "Only the Super Admin can manage admins.";
      return;
    }
    form.hidden = false;
    if (!data.length) { box.textContent = "No admins yet."; return; }
    data.forEach(a => {
      const row = aiEl("div", "setting-row");
      const text = aiEl("div", "setting-text");
      text.appendChild(aiEl("strong", "", a.email));
      text.appendChild(aiEl("small", "muted", a.role === "super_admin" ? "Super Admin" : "Admin"));
      row.appendChild(text);
      if (a.role === "admin") {
        const btn = aiEl("button", "", "Remove admin");
        btn.type = "button";
        btn.addEventListener("click", async () => {
          const { error: err } = await supabaseClient.rpc("set_admin", { p_email: a.email, p_grant: false });
          if (err) { alert(err.message); return; }
          loadAdminTeam();
        });
        row.appendChild(btn);
      }
      box.appendChild(row);
    });
  }

  $("grantAdmin").addEventListener("click", async () => {
    const email = $("adminEmail").value.trim();
    const msg = $("adminTeamMsg");
    msg.style.color = "";
    if (!email) { msg.style.color = "#ff9999"; msg.textContent = "Enter an email address."; return; }
    const { error } = await supabaseClient.rpc("set_admin", { p_email: email, p_grant: true });
    if (error) { msg.style.color = "#ff9999"; msg.textContent = error.message; return; }
    $("adminEmail").value = "";
    msg.textContent = "Admin added.";
    loadAdminTeam();
  });

  // ---------- Rank colours: one theme applied across the site ----------
  const THEME_PALETTES = {
    free: { name: "K.Free", primary: "#64748B", accent: "#CBD5E1" },
    scholar: { name: "K.Scholar", primary: "#087F5B", accent: "#6EE7B7" },
    achiever: { name: "K.Achiever", primary: "#1D4ED8", accent: "#93C5FD" },
    excellence: { name: "K.Excellence", primary: "#BE185D", accent: "#F9A8D4" },
    elite: { name: "K.Elite", primary: "#A66B08", accent: "#FCD34D" },
    sovereign: { name: "K.Sovereign", primary: "#6D28D9", accent: "#C4B5FD" },
    teacher_elite: { name: "Teacher K.Elite", primary: "#0F766E", accent: "#5EEAD4" },
    teacher_sovereign: { name: "Teacher K.Sovereign", primary: "#B91C1C", accent: "#FCA5A5" }
  };
  const PREVIEW_KEY = "kene_admin_preview";

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(",");
  }

  function shadeHex(hex, factor) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.round(((n >> 16) & 255) * factor), g = Math.round(((n >> 8) & 255) * factor), b = Math.round((n & 255) * factor);
    return "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("");
  }

  function applyTheme(key) {
    // Set on the body, so the rank colour wins over the body's own light-theme defaults
    const style = document.body.style;
    const t = key && THEME_PALETTES[key];
    if (!t) {
      ["--cyan", "--cyan-rgb", "--theme-primary"].forEach(prop => style.removeProperty(prop));
      return;
    }
    const light = document.body.dataset.theme === "light";
    // On light backgrounds the rank colour is darkened so text and buttons stay readable
    const text = light ? shadeHex(t.primary, 0.82) : t.accent;
    const button = shadeHex(t.primary, 0.9);
    style.setProperty("--cyan", text);
    style.setProperty("--cyan-rgb", hexToRgb(text));
    style.setProperty("--theme-primary", button);
  }

  // Principals and VPs: K.Elite. Admins: default cyan (or their preview). Everyone else: K.Scholar until
  // memberships go live, then their rank (paid ranks connect when payments are set up).
  function themeKeyFor() {
    const b = document.body.classList;
    if (b.contains("is-admin")) {
      const preview = localStorage.getItem(PREVIEW_KEY);
      return preview && THEME_PALETTES[preview] ? preview : null;
    }
    if (b.contains("is-principal") || b.contains("is-vp")) return "elite";
    if (!membershipOn()) return "scholar";
    return "free";
  }

  function refreshTheme() {
    applyTheme(themeKeyFor());
    const card = $("adminPreviewCard");
    if (card) card.hidden = !document.body.classList.contains("is-admin");
  }

  async function detectStaffRole() {
    if (!supabaseClient) return;
    const uid = await myId();
    const { data } = await supabaseClient.from("school_members").select("role,status").eq("user_id", uid).maybeSingle();
    const approved = !!(data && data.status === "approved");
    document.body.classList.toggle("is-school", approved);
    document.body.classList.toggle("is-principal", approved && data.role === "principal");
    document.body.classList.toggle("is-vp", approved && data.role === "vice_principal");
    // Educators (teachers, HODs, VPs, principals) do not see Learning, Practice, Exams or Leaderboard
    document.body.classList.toggle("is-educator", approved || document.body.classList.contains("is-teacher"));
    let schoolName = "";
    if (approved) {
      const { data: sch } = await supabaseClient.from("schools").select("name").maybeSingle();
      schoolName = sch ? sch.name : "";
    }
    renderRoleHome(approved ? data.role : null, schoolName);
    refreshTheme();
  }

  // Dashboard panel for each school role, with shortcuts into My School
  let pendingSchoolTab = null;
  const ROLE_HOME = {
    principal: { title: "Principal dashboard", tabs: [["teachers", "Teachers"], ["departments", "Departments"], ["growth", "Growth"], ["codes", "Joining codes"]] },
    vice_principal: { title: "Vice principal dashboard", tabs: [["teachers", "Teachers"], ["departments", "Departments"], ["growth", "Growth"], ["codes", "Joining codes"]] },
    head_of_department: { title: "Head of department dashboard", tabs: [["department", "My department"], ["growth", "Growth"]] },
    teacher: { title: "Teacher at your school", tabs: [] }
  };
  function renderRoleHome(role, schoolName) {
    const box = $("roleHome");
    box.textContent = "";
    if (!role || !ROLE_HOME[role]) { box.hidden = true; return; }
    box.hidden = false;
    const info = ROLE_HOME[role];
    box.appendChild(aiEl("h3", "", info.title));
    box.appendChild(aiEl("p", "muted", schoolName ? `Your school: ${schoolName}` : "Your school"));
    const row = aiEl("div", "school-tabs");
    const open = aiEl("button", "primary-button", "Open My School");
    open.type = "button";
    open.addEventListener("click", () => { pendingSchoolTab = null; navigate("school"); });
    row.appendChild(open);
    info.tabs.forEach(([tab, label]) => {
      const btn = aiEl("button", "admin-chip", label);
      btn.type = "button";
      btn.addEventListener("click", () => { pendingSchoolTab = tab; navigate("school"); });
      row.appendChild(btn);
    });
    box.appendChild(row);
  }

  const previewSelect = $("previewSelect");
  if (previewSelect) {
    Object.entries(THEME_PALETTES).forEach(([key, t]) => previewSelect.appendChild(new Option(t.name, key)));
    const saved = localStorage.getItem(PREVIEW_KEY);
    if (saved && THEME_PALETTES[saved]) previewSelect.value = saved;
  }
  $("previewApply").addEventListener("click", async () => {
    const key = $("previewSelect").value;
    const msg = $("previewMsg");
    if (key) localStorage.setItem(PREVIEW_KEY, key); else localStorage.removeItem(PREVIEW_KEY);
    refreshTheme();
    const { error } = await supabaseClient.rpc("log_theme_preview", { p_theme: key || "default" });
    msg.style.color = error ? "#ff9999" : "";
    msg.textContent = error
      ? "Preview is on for this device, but it could not be logged: " + error.message
      : (key ? "Preview on. Only you see it." : "Back to the default Kene theme.");
  });
  $("previewReset").addEventListener("click", () => {
    localStorage.removeItem(PREVIEW_KEY);
    $("previewSelect").value = "";
    refreshTheme();
    $("previewMsg").textContent = "Back to the default Kene theme.";
  });

  // Reload returns to the same page the user was on
  function restoreSavedPage() {
    let saved = null;
    try { saved = localStorage.getItem("kene_last_page"); } catch (_) {}
    if (!saved || saved === "dashboard") return;
    const section = document.getElementById(saved);
    if (!section || !section.classList.contains("page")) return;
    currentPage = saved;
    history.replaceState({ page: saved }, "");
    showPage(saved);
  }

  // Show / hide buttons on every password field
  document.querySelectorAll('input[type="password"]').forEach(input => {
    const wrap = document.createElement("span");
    wrap.className = "pw-wrap";
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
    const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a20 20 0 0 1 5.06-5.94M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 7 11 7a20 20 0 0 1-3.17 4.19M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pw-toggle";
    btn.innerHTML = EYE;
    btn.setAttribute("aria-label", "Show password");
    btn.setAttribute("aria-pressed", "false");
    btn.title = "Show password";
    btn.addEventListener("click", () => {
      const showing = input.type === "password";
      input.type = showing ? "text" : "password";
      btn.innerHTML = showing ? EYE_OFF : EYE;
      btn.setAttribute("aria-label", showing ? "Hide password" : "Show password");
      btn.title = showing ? "Hide password" : "Show password";
      btn.setAttribute("aria-pressed", String(showing));
    });
    wrap.appendChild(btn);
  });

  // ---------- Phase 1: class attendance, tests, results ----------
  async function myId() {
    if (currentUser && currentUser.id) return currentUser.id;
    const { data } = await supabaseClient.auth.getSession();
    return data.session ? data.session.user.id : null;
  }
  function localDateTime(date) {
    const z = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return z.toISOString().slice(0, 16);
  }
  function showMsg(el, text, bad) {
    el.style.color = bad ? "#ff9999" : "";
    el.textContent = text;
  }

  // ---------- Pie charts for results, with an explanation ----------
  function pieChart(parts, title, explanation) {
    const wrap = aiEl("div", "pie-wrap");
    wrap.appendChild(aiEl("h4", "", title));
    const total = parts.reduce((sum, p) => sum + p.value, 0);
    if (!total) { wrap.appendChild(aiEl("p", "muted", "Nothing to show yet.")); return wrap; }
    const NS = "http://www.w3.org/2000/svg";
    const cx = 90, cy = 90, r = 80;
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 180 180");
    svg.setAttribute("class", "pie-svg");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", title);
    let angle = -Math.PI / 2;
    parts.filter(p => p.value > 0).forEach(p => {
      const frac = p.value / total;
      if (frac >= 0.9999) {
        const circle = document.createElementNS(NS, "circle");
        circle.setAttribute("cx", cx); circle.setAttribute("cy", cy); circle.setAttribute("r", r);
        circle.setAttribute("fill", p.color);
        svg.appendChild(circle);
        return;
      }
      const next = angle + frac * 2 * Math.PI;
      const x1 = cx + r * Math.cos(angle), y1 = cy + r * Math.sin(angle);
      const x2 = cx + r * Math.cos(next), y2 = cy + r * Math.sin(next);
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", `M${cx},${cy} L${x1},${y1} A${r},${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${x2},${y2} Z`);
      path.setAttribute("fill", p.color);
      svg.appendChild(path);
      angle = next;
    });
    wrap.appendChild(svg);
    const legend = aiEl("div", "pie-legend");
    parts.forEach(p => {
      const row = aiEl("div", "pie-row");
      const swatch = aiEl("span", "pie-swatch");
      swatch.style.background = p.color;
      row.append(swatch, aiEl("span", "", `${p.label}: ${p.value} (${Math.round(100 * p.value / total)}%)`));
      legend.appendChild(row);
    });
    wrap.appendChild(legend);
    wrap.appendChild(aiEl("p", "pie-explain", explanation));
    return wrap;
  }

  // Attendance (teachers)
  async function loadAttendance() {
    $("regClass").innerHTML = '<option value="">Class</option>' + Object.keys(curriculum).map(c => `<option>${c}</option>`).join("");
    loadRegisters();
  }

  $("regForm").addEventListener("submit", async event => {
    event.preventDefault();
    const msg = $("regMsg");
    const cls = $("regClass").value, subject = $("regSubject").value.trim();
    if (!cls || subject.length < 2) { showMsg(msg, "Choose a class and enter the subject.", true); return; }
    const { data, error } = await supabaseClient.rpc("create_register", { p_class: cls, p_subject: subject });
    if (error) { showMsg(msg, error.message, true); return; }
    showMsg(msg, "Register created. Students join with this code: " + data + " (it is shown only once, so write it down).");
    $("regSubject").value = "";
    loadRegisters();
  });

  async function loadRegisters() {
    const box = $("regList");
    const { data, error } = await supabaseClient.rpc("my_registers");
    box.textContent = "";
    if (error) { box.textContent = "Could not load registers: " + error.message; return; }
    if (!data.length) { box.textContent = "No registers yet."; return; }
    data.forEach(r => {
      const card = aiEl("div", "feedback-item");
      card.appendChild(aiEl("b", "", `${r.class_level} · ${r.subject}`));
      card.appendChild(aiEl("small", "muted", `${r.members} student${r.members === 1 ? "" : "s"}`));
      const btn = aiEl("button", "primary-button", "Mark attendance");
      btn.type = "button";
      btn.addEventListener("click", () => openRegister(r));
      card.appendChild(btn);
      box.appendChild(card);
    });
  }

  let openRegisterId = null;
  async function openRegister(r) {
    openRegisterId = r.id;
    $("regTitle").textContent = `${r.class_level} · ${r.subject}`;
    $("markDate").value = localDateTime(new Date()).slice(0, 10);
    $("regDetail").hidden = false;
    $("summaryBox").textContent = "";
    loadRoster();
  }

  async function loadRoster() {
    const box = $("roster");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("register_roster", { p_register: openRegisterId });
    box.textContent = "";
    if (error) { box.textContent = error.message; return; }
    if (!data.length) { box.textContent = "No students have joined this class yet."; return; }
    data.forEach(s => {
      const row = aiEl("label", "setting-row");
      const box2 = aiEl("input");
      box2.type = "checkbox";
      box2.checked = true;
      box2.dataset.student = s.student_id;
      row.append(box2, aiEl("span", "", s.full_name));
      box.appendChild(row);
    });
  }

  $("saveAttendance").addEventListener("click", async () => {
    const present = [...document.querySelectorAll("#roster input[type=checkbox]:checked")].map(cb => cb.dataset.student);
    const { error } = await supabaseClient.rpc("set_attendance", { p_register: openRegisterId, p_date: $("markDate").value, p_present: present });
    if (error) { showMsg($("markMsg"), error.message, true); return; }
    showMsg($("markMsg"), "Attendance saved for " + $("markDate").value + ".");
  });

  $("showSummary").addEventListener("click", async () => {
    const box = $("summaryBox");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("attendance_summary", { p_register: openRegisterId });
    box.textContent = "";
    if (error) { box.textContent = error.message; return; }
    if (!data.length) { box.textContent = "No lessons recorded yet."; return; }
    data.forEach(s => box.appendChild(aiEl("p", "", `${s.full_name}: ${s.present} of ${s.lessons} lessons (${s.percent}%)`)));
  });

  // Tests and results (teachers)
  async function loadTestForm() {
    const now = new Date();
    if (!$("testOpens").value) $("testOpens").value = localDateTime(now);
    if (!$("testCloses").value) $("testCloses").value = localDateTime(new Date(now.getTime() + 3 * 86400000));
    const { data } = await supabaseClient.rpc("my_registers");
    const sel = $("testRegister");
    sel.textContent = "";
    (data || []).forEach(r => sel.appendChild(new Option(`${r.class_level} · ${r.subject}`, r.id)));
    loadTests();
  }

  $("testForm").addEventListener("submit", async event => {
    event.preventDefault();
    const msg = $("testMsg");
    const minutes = parseInt($("testMinutes").value, 10);
    if (!$("testRegister").value) { showMsg(msg, "Create an attendance register first.", true); return; }
    const { error } = await supabaseClient.rpc("create_assessment", {
      p_register: $("testRegister").value, p_title: $("testTitle").value.trim(), p_subject: $("testSubject").value.trim(),
      p_instructions: $("testInstructions").value.trim(), p_minutes: minutes,
      p_opens: new Date($("testOpens").value).toISOString(), p_closes: new Date($("testCloses").value).toISOString()
    });
    if (error) { showMsg(msg, error.message, true); return; }
    showMsg(msg, "Test created as a draft. Choose its questions, then publish it.");
    loadTests();
  });

  async function loadTests() {
    const box = $("testList");
    const { data, error } = await supabaseClient.rpc("my_assessments");
    box.textContent = "";
    if (error) { box.textContent = "Could not load tests: " + error.message; return; }
    if (!data.length) { box.textContent = "No tests yet."; return; }
    data.forEach(t => {
      const card = aiEl("div", "feedback-item");
      card.appendChild(aiEl("b", "", `${t.title} · ${t.status}`));
      card.appendChild(aiEl("small", "muted", `${t.questions} question${t.questions === 1 ? "" : "s"} · ${t.time_limit_minutes} min · closes ${new Date(t.closes_at).toLocaleString()} · ${t.attempts} submitted`));
      const btn = aiEl("button", "primary-button", t.status === "draft" ? "Questions and publish" : "Results");
      btn.type = "button";
      btn.addEventListener("click", () => openTest(t));
      card.appendChild(btn);
      box.appendChild(card);
    });
  }

  let openTestId = null;
  let openTestRow = null;
  async function openTest(t) {
    openTestId = t.id;
    openTestRow = t;
    $("aiTestBox").hidden = t.status !== "draft";
    $("testDetail").hidden = false;
    $("testDetailTitle").textContent = `${t.title} · ${t.status}`;
    $("resultsBox").textContent = "";
    showMsg($("testQMsg"), "");
    const isDraft = t.status === "draft";
    $("saveQuestions").hidden = !isDraft;
    $("publishTest").hidden = !isDraft;
    $("qPicker").hidden = !isDraft;
    if (isDraft) {
      await loadPicker();
    } else {
      loadResults();
    }
  }

  async function loadPicker() {
    const box = $("qPicker");
    box.textContent = "Loading your questions…";
    const id = await myId();
    const { data, error } = await supabaseClient.from("questions")
      .select("id,question,topic,options").eq("owner_id", id).not("options", "is", null)
      .order("created_at", { ascending: false }).limit(300);
    box.textContent = "";
    if (error) { box.textContent = "Could not load questions: " + error.message; return; }
    if (!data.length) { box.textContent = "You have no multiple-choice questions yet. Create them on the Set Objective page first."; return; }
    data.forEach(q => {
      const row = aiEl("label", "setting-row");
      const cb = aiEl("input");
      cb.type = "checkbox";
      cb.dataset.q = q.id;
      row.append(cb, aiEl("span", "", `${q.topic}: ${q.question}`));
      box.appendChild(row);
    });
  }

  $("saveQuestions").addEventListener("click", async () => {
    const ids = [...document.querySelectorAll("#qPicker input[type=checkbox]:checked")].map(cb => cb.dataset.q);
    const { data, error } = await supabaseClient.rpc("set_assessment_questions", { p_assessment: openTestId, p_questions: ids });
    if (error) { showMsg($("testQMsg"), error.message, true); return; }
    showMsg($("testQMsg"), `Saved ${data} question${data === 1 ? "" : "s"}. A test needs at least 20 to publish.`);
  });

  $("publishTest").addEventListener("click", async () => {
    const { error } = await supabaseClient.rpc("publish_assessment", { p_assessment: openTestId });
    if (error) { showMsg($("testQMsg"), error.message, true); return; }
    showMsg($("testQMsg"), "Test published. Students in the class can now see it when it opens.");
    loadTests();
  });

  async function loadResults() {
    const box = $("resultsBox");
    box.textContent = "Loading results…";
    const [{ data: rows, error }, { data: topics }] = await Promise.all([
      supabaseClient.rpc("teacher_results", { p_assessment: openTestId }),
      supabaseClient.rpc("topic_summary", { p_assessment: openTestId })
    ]);
    box.textContent = "";
    if (error) { box.textContent = "Could not load results: " + error.message; return; }
    const taken = rows.filter(r => r.score !== null && r.total);
    let excellent = 0, pass = 0, support = 0;
    taken.forEach(r => {
      const pct = 100 * r.score / r.total;
      if (pct >= 70) excellent++; else if (pct >= 50) pass++; else support++;
    });
    box.appendChild(pieChart([
      { label: "Excellent (70% and above)", value: excellent, color: "#3ddc97" },
      { label: "Pass (50% to 69%)", value: pass, color: "#f3c86b" },
      { label: "Needs support (below 50%)", value: support, color: "#ff5d5d" },
      { label: "Not taken yet", value: rows.length - taken.length, color: "#64748b" }
    ], "How the class did", `Each slice is a group of students. A bigger slice means more students in that group. ${taken.length} of ${rows.length} students have a result so far.`));
    (topics || []).forEach(t => box.appendChild(aiEl("p", "muted small", `${t.topic}: ${t.percent}% correct (${t.correct} of ${t.total})`)));
    rows.forEach(r => {
      const card = aiEl("div", "feedback-item");
      const status = r.score === null ? "not taken yet" : `${r.score} / ${r.total}${r.manual ? " (paper)" : ""}`;
      card.appendChild(aiEl("b", "", `${r.full_name}: ${status}`));
      const row = aiEl("div", "ai-actions");
      const score = aiEl("input"); score.type = "number"; score.min = "0"; score.placeholder = "Score"; score.style.maxWidth = "90px";
      const total = aiEl("input"); total.type = "number"; total.min = "1"; total.placeholder = "Total"; total.style.maxWidth = "90px";
      const save = aiEl("button", "", "Save paper score"); save.type = "button";
      save.addEventListener("click", async () => {
        const { error: err } = await supabaseClient.rpc("record_manual_score", { p_assessment: openTestId, p_student: r.student_id, p_score: parseInt(score.value, 10), p_total: parseInt(total.value, 10) });
        if (err) { alert(err.message); return; }
        loadResults();
      });
      row.append(score, total, save);
      card.appendChild(row);
      box.appendChild(card);
    });
  }

  // Attendance and tests (students)
  $("joinRegForm").addEventListener("submit", async event => {
    event.preventDefault();
    const msg = $("joinRegMsg");
    const code = $("joinRegCode").value.trim();
    if (!code) { showMsg(msg, "Enter the class code from your teacher.", true); return; }
    const { data, error } = await supabaseClient.rpc("join_register", { p_code: code });
    if (error) { showMsg(msg, error.message, true); return; }
    showMsg(msg, "You have joined " + data + ".");
    $("joinRegCode").value = "";
    loadMyTests();
    loadMyAttendance();
  });

  async function loadMyAttendance() {
    const box = $("myAttendance");
    const { data, error } = await supabaseClient.rpc("my_attendance");
    box.textContent = "";
    if (error) { box.textContent = "Could not load attendance: " + error.message; return; }
    if (!data.length) { box.textContent = "You have not joined a class yet."; return; }
    data.forEach(r => box.appendChild(aiEl("p", "", `${r.class_level} · ${r.subject}: present ${r.present} of ${r.lessons} lessons (${r.percent}%)`)));
  }

  async function loadMyTests() {
    const box = $("myTests");
    const { data, error } = await supabaseClient.rpc("my_tests");
    box.textContent = "";
    if (error) { box.textContent = "Could not load tests: " + error.message; return; }
    if (!data.length) { box.textContent = "No tests yet."; return; }
    data.forEach(t => {
      const card = aiEl("div", "feedback-item");
      card.appendChild(aiEl("b", "", `${t.title} · ${t.subject}`));
      card.appendChild(aiEl("small", "muted", `${t.time_limit_minutes} min · closes ${new Date(t.closes_at).toLocaleString()}`));
      if (t.submitted) {
        card.appendChild(aiEl("p", "", `Your score: ${t.score} / ${t.total}`));
        card.appendChild(pieChart([
          { label: "Marks you got", value: t.score || 0, color: "#3ddc97" },
          { label: "Marks you missed", value: (t.total || 0) - (t.score || 0), color: "#ff5d5d" }
        ], "Your result", "Green is the marks you got. Red is the marks you missed."));
      } else if (t.window_state === "open") {
        const btn = aiEl("button", "primary-button", "Start test"); btn.type = "button";
        btn.addEventListener("click", () => startTest(t));
        card.appendChild(btn);
      } else {
        card.appendChild(aiEl("p", "muted small", t.window_state === "upcoming" ? `Opens ${new Date(t.opens_at).toLocaleString()}` : "This test is closed."));
      }
      box.appendChild(card);
    });
  }

  let testTimer = null;
  async function startTest(t) {
    const { data, error } = await supabaseClient.rpc("start_attempt", { p_assessment: t.id });
    if (error) { alert(error.message); return; }
    const attempt = data[0] || data;
    const { data: qs, error: qErr } = await supabaseClient.rpc("get_test_questions", { p_attempt: attempt.attempt_id });
    if (qErr) { alert(qErr.message); return; }
    const player = $("testPlayer");
    player.hidden = false;
    player.textContent = "";
    player.appendChild(aiEl("h3", "", t.title));
    const clock = aiEl("p", "soon-badge", "");
    player.appendChild(clock);
    const form = document.createElement("form");
    form.id = "testAnswers";
    qs.forEach((q, i) => {
      const card = aiEl("div", "feedback-item");
      card.appendChild(aiEl("b", "", `${i + 1}. ${q.question}`));
      (q.options || []).forEach((opt, j) => {
        const label = aiEl("label", "setting-row");
        const radio = aiEl("input");
        radio.type = "radio";
        radio.name = "q_" + q.question_id;
        radio.value = String(j);
        label.append(radio, aiEl("span", "", `${"ABCD"[j]}. ${opt}`));
        card.appendChild(label);
      });
      form.appendChild(card);
    });
    const submit = aiEl("button", "primary-button", "Submit test"); submit.type = "submit";
    form.appendChild(submit);
    player.appendChild(form);

    const endAt = Math.min(new Date(attempt.started_at).getTime() + attempt.time_limit_minutes * 60000, new Date(attempt.closes_at).getTime());
    const finish = async () => {
      clearInterval(testTimer);
      const answers = {};
      qs.forEach(q => {
        const chosen = form.querySelector(`input[name="q_${q.question_id}"]:checked`);
        if (chosen) answers[q.question_id] = parseInt(chosen.value, 10);
      });
      const { data: res, error: sErr } = await supabaseClient.rpc("submit_attempt", { p_attempt: attempt.attempt_id, p_answers: answers });
      player.textContent = "";
      if (sErr) { player.appendChild(aiEl("p", "lab-out", sErr.message)); return; }
      const r = res[0] || res;
      player.appendChild(aiEl("h3", "", `Your score: ${r.score} / ${r.total}`));
      player.appendChild(pieChart([
        { label: "Marks you got", value: r.score, color: "#3ddc97" },
        { label: "Marks you missed", value: r.total - r.score, color: "#ff5d5d" }
      ], "Your result", "The green part is the marks you got. The red part is the marks you missed. The whole circle is the full test."));
      player.appendChild(aiEl("p", "muted", "Your teacher can see your result on the Tests & Results page."));
      loadMyTests();
    };
    const tick = () => {
      const left = Math.max(0, endAt - Date.now());
      const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
      clock.textContent = `Time left: ${m}:${String(s).padStart(2, "0")}`;
      if (left <= 0) finish();
    };
    tick();
    testTimer = setInterval(tick, 1000);
    form.addEventListener("submit", event => { event.preventDefault(); finish(); });
  }

  // AI questions for a test: generated, saved to your question bank, and added to the test
  $("aiTestGo").addEventListener("click", async () => {
    const msg = $("aiTestMsg");
    const topic = $("aiTestTopic").value.trim();
    const count = Math.min(40, Math.max(20, parseInt($("aiTestCount").value, 10) || 20));
    if (!openTestId || !openTestRow) return;
    if (topic.length < 2) { showMsg(msg, "Enter the topic for the AI questions.", true); return; }
    const btn = $("aiTestGo");
    btn.disabled = true;
    try {
      const { data: sd } = await supabaseClient.auth.getSession();
      const token = sd.session.access_token;
      const made = [];
      for (let b = 0; made.length < count && b < 4; b++) {
        showMsg(msg, `Writing questions… (batch ${b + 1})`);
        const res = await fetch("/api/teacher-questions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ kind: "objective", cls: openTestRow.class_level, subject: openTestRow.subject, topic,
            difficulty: $("aiTestDiff").value, count: Math.min(10, count - made.length), avoid: made.map(q => q.question) })
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Could not generate questions.");
        made.push(...json.items);
      }
      if (made.length < 20) throw new Error(`Only ${made.length} questions were written. Please try again.`);
      const owner = await myId();
      const rows = made.slice(0, count).map(q => ({
        owner_id: owner, class_level: openTestRow.class_level, subject: openTestRow.subject, topic,
        difficulty: $("aiTestDiff").value, question: q.question, options: q.options,
        answer: q.options[q.correct], marks: q.marks || 1, model_answer: q.answer || null
      }));
      const { data: saved, error: insErr } = await supabaseClient.from("questions").insert(rows).select("id");
      if (insErr) throw insErr;
      const manual = [...document.querySelectorAll("#qPicker input[type=checkbox]:checked")].map(cb => cb.dataset.q);
      const { data: total, error: setErr } = await supabaseClient.rpc("set_assessment_questions", {
        p_assessment: openTestId, p_questions: [...manual, ...saved.map(r => r.id)]
      });
      if (setErr) throw setErr;
      showMsg($("testQMsg"), `${saved.length} AI questions added. The test now has ${total} question${total === 1 ? "" : "s"}.`);
      $("aiTestTopic").value = "";
      loadPicker();
    } catch (err) {
      showMsg(msg, err.message || String(err), true);
    } finally {
      btn.disabled = false;
    }
  });

  // Leader reports: attendance and tests by class, and each student
  async function loadReports() {
    const box = $("reportsBox");
    box.textContent = "Loading…";
    const [{ data: att, error: e1 }, { data: tests, error: e2 }] = await Promise.all([
      supabaseClient.rpc("school_attendance_summary"), supabaseClient.rpc("school_test_summary")
    ]);
    box.textContent = "";
    if (e1 || e2) { box.textContent = "Could not load reports: " + (e1 || e2).message; }
    else {
      box.appendChild(aiEl("h3", "", "Attendance by class"));
      if (!att.length) box.appendChild(aiEl("p", "muted", "No attendance registers yet."));
      att.forEach(r => box.appendChild(aiEl("p", "", `${r.class_level} · ${r.subject} (${r.teacher_name}): ${r.average_percent}% average over ${r.lessons} lessons`)));
      box.appendChild(aiEl("h3", "", "Tests by class"));
      if (!tests.length) box.appendChild(aiEl("p", "muted", "No test results yet."));
      tests.forEach(r => box.appendChild(aiEl("p", "", `${r.class_level} · ${r.subject}: ${r.tests} test${r.tests === 1 ? "" : "s"}, average ${r.average_percent}%`)));
    }
    const isHod = schoolState.role === "head_of_department";
    $("recForm").hidden = !isHod;
    $("recBox").hidden = isHod;
    if (!isHod) loadRecs();
    const sBox = $("studentsBox");
    sBox.textContent = "Loading…";
    const { data: students, error: e3 } = await supabaseClient.rpc("school_students");
    sBox.textContent = "";
    if (e3) { sBox.textContent = e3.message; return; }
    if (!students.length) { sBox.textContent = "No students have joined a class at this school yet."; return; }
    students.forEach(s => {
      const btn = aiEl("button", "admin-chip", s.full_name);
      btn.type = "button";
      btn.addEventListener("click", () => openStudent(s));
      sBox.appendChild(btn);
    });
  }

  async function openStudent(s) {
    const box = $("studentDetail");
    box.hidden = false;
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("student_overview", { p_student: s.student_id });
    box.textContent = "";
    if (error) { box.textContent = error.message; return; }
    box.appendChild(aiEl("h3", "", s.full_name));
    data.forEach(r => box.appendChild(aiEl("p", "", `${r.kind === "test" ? "Test" : "Attendance"} · ${r.label}: ${r.value_text} (${r.percent}%)`)));
    if (!data.length) box.appendChild(aiEl("p", "muted", "No attendance or test results yet."));
  }

  // ---------- Notifications, school profile, recommendations, PDF report ----------
  async function loadNotifications() {
    const card = $("notifyCard");
    if (!card || !supabaseClient) return;
    const { data, error } = await supabaseClient.rpc("my_notifications");
    card.textContent = "";
    if (error || !data || !data.length) { card.hidden = true; return; }
    card.hidden = false;
    card.appendChild(aiEl("h3", "", "Notifications"));
    if (data.some(n => !n.is_read)) {
      const mark = aiEl("button", "", "Mark all as read");
      mark.type = "button";
      mark.addEventListener("click", async () => {
        await supabaseClient.rpc("mark_notifications_read");
        loadNotifications();
      });
      card.appendChild(mark);
    }
    data.slice(0, 8).forEach(n => {
      const row = aiEl("div", "feedback-item");
      row.appendChild(aiEl("b", "", (n.is_read ? "" : "● ") + n.title));
      if (n.body) row.appendChild(aiEl("p", "muted small", n.body));
      row.appendChild(aiEl("small", "muted", new Date(n.created_at).toLocaleString()));
      card.appendChild(row);
    });
  }

  $("saveSchoolProfile").addEventListener("click", async () => {
    const { error } = await supabaseClient.rpc("update_school_profile", {
      p_name: $("schoolEditName").value, p_location: $("schoolEditLocation").value
    });
    if (error) { showMsg($("schoolEditMsg"), error.message, true); return; }
    showMsg($("schoolEditMsg"), "School profile saved.");
    loadSchool();
  });

  $("recForm").addEventListener("submit", async event => {
    event.preventDefault();
    const { error } = await supabaseClient.rpc("submit_recommendation", { p_body: $("recBody").value.trim() });
    if (error) { showMsg($("recMsg"), error.message, true); return; }
    $("recBody").value = "";
    showMsg($("recMsg"), "Recommendation sent to the principal and VP.");
  });

  async function loadRecs() {
    const box = $("recBox");
    box.textContent = "";
    const { data, error } = await supabaseClient.rpc("school_recommendations_list");
    if (error) { box.textContent = error.message; return; }
    if (!data.length) { box.textContent = "No recommendations from heads of department yet."; return; }
    data.forEach(r => {
      const card = aiEl("div", "feedback-item");
      card.appendChild(aiEl("b", "", r.author_name));
      card.appendChild(aiEl("p", "", r.body));
      card.appendChild(aiEl("small", "muted", new Date(r.created_at).toLocaleString()));
      box.appendChild(card);
    });
  }

  $("exportReport").addEventListener("click", async () => {
    const isHod = schoolState.role === "head_of_department";
    const [att, tests, growth] = await Promise.all([
      supabaseClient.rpc("school_attendance_summary"),
      supabaseClient.rpc("school_test_summary"),
      supabaseClient.rpc(isHod ? "dept_growth" : "school_growth")
    ]);
    const area = $("printArea");
    area.textContent = "";
    const add = (tag, text) => { const e = document.createElement(tag); e.textContent = text; area.appendChild(e); };
    add("h1", $("schoolTitle").textContent);
    add("p", `${isHod ? "Department" : "School"} report · ${new Date().toLocaleDateString()}`);
    add("h2", "Attendance by class");
    (att.data || []).forEach(r => add("p", `${r.class_level} · ${r.subject} (${r.teacher_name}): ${r.average_percent}% average over ${r.lessons} lessons`));
    add("h2", "Tests by class");
    (tests.data || []).forEach(r => add("p", `${r.class_level} · ${r.subject}: ${r.tests} test(s), average ${r.average_percent}%`));
    add("h2", "Teacher growth (questions written per month)");
    (growth.data || []).forEach(r => add("p", `${isHod ? "" : (r.department + " · ")}${r.month || "No activity"}: ${r.questions} questions (${r.teachers} teachers)`));
    add("p", "Prepared by Kene Math AI from the data saved so far.");
    area.hidden = false;
    window.print();
  });

  // ---------- Registration gate: teachers and principals complete a form, then wait for approval ----------
  const GATE_TEACHER = "Teacher";
  const GATE_PRINCIPAL = "Principal / School leader";

  function showGate(which) {
    $("gateOverlay").hidden = !which;
    $("gateTeacher").hidden = which !== "teacher";
    $("gatePrincipal").hidden = which !== "principal";
    $("gateWaiting").hidden = which !== "waiting";
  }

  async function checkGate() {
    if (!supabaseClient || !currentUser) return;
    const body = document.body.classList;
    if (body.contains("is-admin") || body.contains("is-teacher") || body.contains("is-school")) {
      const approvedPrincipal = body.contains("is-principal") || body.contains("is-vp") || body.contains("is-school");
      if (body.contains("is-teacher") || approvedPrincipal) { showGate(null); return; }
    }
    const { data: prof } = await supabaseClient.from("profiles").select("education_level").maybeSingle();
    const level = (prof && prof.education_level) || currentUser.user_metadata?.education_level || "";
    if (body.contains("is-admin")) { showGate(null); return; }

    if (level === GATE_TEACHER) {
      const { data: app } = await supabaseClient.from("teacher_applications").select("status").maybeSingle();
      if (!app) { showGate("teacher"); return; }
      if (app.status === "pending") {
        $("gwTitle").textContent = "Waiting for approval";
        $("gwText").textContent = "Thank you. An administrator is reviewing your teacher application. This page opens your teacher tools automatically once you are approved.";
      } else {
        $("gwTitle").textContent = "Application not approved";
        $("gwText").textContent = "Your teacher application was not approved. Contact the administrator for the next steps.";
      }
      $("gpEditBox").hidden = true;
      showGate("waiting");
      return;
    }

    if (level === GATE_PRINCIPAL) {
      const { data: sapp } = await supabaseClient.from("school_applications").select("status,school_name,school_location").maybeSingle();
      if (!sapp) { showGate("principal"); return; }
      if (sapp.status === "approved") { showGate(null); return; }
      $("gwTitle").textContent = sapp.status === "pending" ? "Waiting for approval" : "Application not approved";
      $("gwText").textContent = sapp.status === "pending"
        ? "Thank you. Teacher settings and school management stay locked until the Super Admin approves your school."
        : "Your school application was not approved. Contact the administrator for the next steps.";
      $("gpEditBox").hidden = sapp.status !== "pending";
      $("gpEditName").value = sapp.school_name || "";
      $("gpEditLocation").value = sapp.school_location || "";
      showGate("waiting");
      return;
    }
    showGate(null);
  }

  $("gtForm").addEventListener("submit", async event => {
    event.preventDefault();
    const msg = $("gtMsg");
    if (!$("gtConfirm").checked) { showMsg(msg, "Please confirm that the information is accurate.", true); return; }
    const years = parseInt($("gtYears").value, 10);
    if (Number.isNaN(years)) { showMsg(msg, "Please enter your years of teaching.", true); return; }
    showMsg(msg, "Sending…");
    const { error } = await supabaseClient.from("teacher_applications").insert({
      full_name: $("gtName").value.trim(), phone: $("gtPhone").value.trim(), email: $("gtEmail").value.trim(),
      school: $("gtSchool").value.trim(), role_title: $("gtRole").value.trim(), subjects: $("gtSubjects").value.trim(),
      classes: $("gtClasses").value.trim(), years_experience: years, reason: $("gtReason").value.trim(),
      reference_name: $("gtRefName").value.trim() || null, reference_contact: $("gtRefContact").value.trim() || null
    });
    if (error) { showMsg(msg, "Could not send: " + error.message, true); return; }
    checkGate();
  });

  $("gpForm").addEventListener("submit", async event => {
    event.preventDefault();
    const msg = $("gpMsg");
    if (!$("gpConfirm").checked) { showMsg(msg, "Please confirm that the information is accurate.", true); return; }
    const years = parseInt($("gpYears").value, 10);
    if (Number.isNaN(years)) { showMsg(msg, "Please enter your years of experience.", true); return; }
    showMsg(msg, "Sending…");
    const { error } = await supabaseClient.from("school_applications").insert({
      full_name: $("gpName").value.trim(), phone: $("gpPhone").value.trim(), email: $("gpEmail").value.trim(),
      school_name: $("gpSchool").value.trim(), school_location: $("gpLocation").value.trim(),
      years_experience: years, reason: $("gpReason").value.trim()
    });
    if (error) { showMsg(msg, "Could not send: " + error.message, true); return; }
    checkGate();
  });

  $("gpEditSave").addEventListener("click", async () => {
    const { error } = await supabaseClient.rpc("update_pending_school_application", {
      p_name: $("gpEditName").value, p_location: $("gpEditLocation").value
    });
    if (error) { showMsg($("gpEditMsg"), error.message, true); return; }
    showMsg($("gpEditMsg"), "School details saved.");
  });

  $("gateLogout").addEventListener("click", async () => {
    try { localStorage.removeItem("kene_last_page"); } catch (_) {}
    await supabaseClient.auth.signOut();
    location.reload();
  });

  // Approval opens the dashboard by itself: check the account every 20 seconds
  setInterval(() => {
    if (!currentUser || !supabaseClient) return;
    loadRole().then(() => detectStaffRole()).then(() => checkGate());
  }, 20000);

  // ---------- Snap to PDF (teachers): photos, arrange, crop, compress, save ----------
  const snapState = { pages: [], current: -1 };
  const JSPDF_URL = "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js";

  function snapMsg(text, bad) { showMsg($("snapMsg"), text, bad); }

  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file is not a picture.")); };
      img.src = url;
    });
  }

  async function addSnapFiles(files) {
    let added = 0;
    for (const file of files) {
      if (!file.type.startsWith("image/")) continue;
      try {
        const { img } = await loadImageFile(file);
        snapState.pages.push({ img, rotation: 0, crop: { top: 0, bottom: 0, left: 0, right: 0 } });
        added++;
      } catch (err) { snapMsg(err.message, true); }
    }
    if (added) {
      snapMsg(`${added} page${added === 1 ? "" : "s"} added. Total: ${snapState.pages.length}.`);
      snapState.current = snapState.pages.length - 1;
      renderSnap();
    }
  }
  // Copy the chosen files first, then clear the picker, so every photo is read
  $("snapCamera").addEventListener("change", e => { const files = Array.from(e.target.files || []); e.target.value = ""; addSnapFiles(files); });
  $("snapGallery").addEventListener("change", e => { const files = Array.from(e.target.files || []); e.target.value = ""; addSnapFiles(files); });

  // Draw a page with its crop and rotation applied, scaled to at most maxSide pixels
  function drawSnapPage(page, maxSide) {
    const { img, rotation, crop } = page;
    const sx = Math.round(img.naturalWidth * crop.left / 100), sy = Math.round(img.naturalHeight * crop.top / 100);
    const sw = Math.max(1, img.naturalWidth - sx - Math.round(img.naturalWidth * crop.right / 100));
    const sh = Math.max(1, img.naturalHeight - sy - Math.round(img.naturalHeight * crop.bottom / 100));
    const quarter = rotation % 180 !== 0;
    let scale = Math.min(1, maxSide / Math.max(sw, sh));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round((quarter ? sh : sw) * scale);
    canvas.height = Math.round((quarter ? sw : sh) * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rotation * Math.PI / 180);
    const dw = quarter ? canvas.height : canvas.width, dh = quarter ? canvas.width : canvas.height;
    ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
    return canvas;
  }

  function renderSnap() {
    const list = $("snapPages");
    list.textContent = "";
    snapState.pages.forEach((p, i) => {
      const thumb = aiEl("button", "snap-thumb" + (i === snapState.current ? " active" : ""));
      thumb.type = "button";
      thumb.setAttribute("aria-label", `Page ${i + 1}`);
      const c = drawSnapPage(p, 180);
      c.className = "snap-thumb-img";
      thumb.appendChild(c);
      thumb.appendChild(aiEl("span", "", `Page ${i + 1}`));
      thumb.addEventListener("click", () => { snapState.current = i; renderSnap(); });
      list.appendChild(thumb);
    });
    const hasPages = snapState.pages.length > 0;
    $("snapEditor").hidden = !hasPages;
    $("snapExport").hidden = !hasPages;
    if (hasPages) {
      const p = snapState.pages[snapState.current];
      $("snapPageNo").textContent = snapState.current + 1;
      ["top", "bottom", "left", "right"].forEach(side => {
        $("snap" + side[0].toUpperCase() + side.slice(1)).value = p.crop[side];
        $("snap" + side[0].toUpperCase() + side.slice(1) + "V").textContent = p.crop[side];
      });
      const preview = $("snapPreviewCanvas");
      const drawn = drawSnapPage(p, 600);
      preview.width = drawn.width; preview.height = drawn.height;
      preview.getContext("2d").drawImage(drawn, 0, 0);
    }
  }

  ["top", "bottom", "left", "right"].forEach(side => {
    const input = $("snap" + side[0].toUpperCase() + side.slice(1));
    input.addEventListener("input", () => {
      const p = snapState.pages[snapState.current];
      if (!p) return;
      p.crop[side] = parseInt(input.value, 10);
      renderSnap();
    });
  });
  $("snapRotate").addEventListener("click", () => {
    const p = snapState.pages[snapState.current];
    if (p) { p.rotation = (p.rotation + 90) % 360; renderSnap(); }
  });
  $("snapDelete").addEventListener("click", () => {
    if (snapState.current < 0) return;
    snapState.pages.splice(snapState.current, 1);
    snapState.current = Math.min(snapState.current, snapState.pages.length - 1);
    renderSnap();
  });
  function moveSnapPage(step) {
    const i = snapState.current, j = i + step;
    if (i < 0 || j < 0 || j >= snapState.pages.length) return;
    [snapState.pages[i], snapState.pages[j]] = [snapState.pages[j], snapState.pages[i]];
    snapState.current = j;
    renderSnap();
  }
  $("snapUp").addEventListener("click", () => moveSnapPage(-1));
  $("snapDown").addEventListener("click", () => moveSnapPage(1));

  function loadJsPdf() {
    return new Promise((resolve, reject) => {
      if (window.jspdf && window.jspdf.jsPDF) { resolve(window.jspdf.jsPDF); return; }
      const script = document.createElement("script");
      script.src = JSPDF_URL;
      script.onload = () => (window.jspdf && window.jspdf.jsPDF ? resolve(window.jspdf.jsPDF) : reject(new Error("The PDF tool did not load.")));
      script.onerror = () => reject(new Error("Could not load the PDF tool. Check your internet connection."));
      document.head.appendChild(script);
    });
  }

  // Build the PDF: each page is compressed JPEG, sized to the picture
  async function buildSnapPdf() {
    const JsPDF = await loadJsPdf();
    let doc = null;
    for (const p of snapState.pages) {
      const canvas = drawSnapPage(p, 1600);
      const data = canvas.toDataURL("image/jpeg", 0.8);
      const w = canvas.width, h = canvas.height;
      const orientation = w > h ? "landscape" : "portrait";
      if (!doc) doc = new JsPDF({ unit: "px", format: [w, h], orientation });
      else doc.addPage([w, h], orientation);
      doc.addImage(data, "JPEG", 0, 0, w, h);
    }
    return doc.output("blob");
  }

  let snapBlob = null;
  function snapFileName() {
    const name = ($("snapName").value || "scanned-document").replace(/[^a-z0-9\- _]/gi, "").trim() || "scanned-document";
    return name.toLowerCase().endsWith(".pdf") ? name : name + ".pdf";
  }
  async function makeSnapBlob() {
    if (!snapState.pages.length) { showMsg($("snapExportMsg"), "Add at least one page first.", true); return null; }
    showMsg($("snapExportMsg"), "Building your PDF…");
    try {
      snapBlob = await buildSnapPdf();
      showMsg($("snapExportMsg"), `PDF ready: ${snapState.pages.length} page${snapState.pages.length === 1 ? "" : "s"}, ${(snapBlob.size / 1024).toFixed(0)} KB.`);
      return snapBlob;
    } catch (err) {
      showMsg($("snapExportMsg"), err.message || "Could not build the PDF.", true);
      return null;
    }
  }

  $("snapSave").addEventListener("click", async () => {
    const blob = await makeSnapBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = snapFileName();
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });

  $("snapShare").addEventListener("click", async () => {
    const blob = await makeSnapBlob();
    if (!blob) return;
    const file = new File([blob], snapFileName(), { type: "application/pdf" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: snapFileName() }); }
      catch (err) { if (err.name !== "AbortError") showMsg($("snapExportMsg"), "Sharing did not work. Use Save PDF instead.", true); }
    } else {
      showMsg($("snapExportMsg"), "Sharing is not available on this browser. Use Save PDF instead.", true);
    }
  });

  $("snapPrint").addEventListener("click", async () => {
    const blob = await makeSnapBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const win = window.open(url, "_blank");
    if (!win) showMsg($("snapExportMsg"), "Allow pop-ups to print, or use Save PDF and print the file.", true);
  });

  // ---------- Admin board: students, schools, performance, AI usage, counts, audit ----------
  function adminRows(box, rows, render) {
    box.textContent = "";
    if (!rows.length) { box.textContent = "Nothing to show yet."; return; }
    rows.forEach(r => box.appendChild(render(r)));
  }

  async function loadAdminStudents(search) {
    const box = $("studentList");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("admin_students_list", { p_search: search });
    if (error) { box.textContent = error.message; return; }
    adminRows(box, data, s => {
      const row = aiEl("div", "feedback-item");
      row.appendChild(aiEl("b", "", s.full_name));
      row.appendChild(aiEl("small", "muted", `${s.practice_sets} practice set${s.practice_sets === 1 ? "" : "s"}`));
      return row;
    });
  }
  $("studentSearchGo").addEventListener("click", () => loadAdminStudents($("studentSearch").value.trim()));

  async function loadAdminSchools() {
    const box = $("schoolsList");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("admin_schools_list");
    if (error) { box.textContent = error.message; return; }
    adminRows(box, data, s => {
      const row = aiEl("div", "feedback-item");
      row.appendChild(aiEl("b", "", s.school_name));
      row.appendChild(aiEl("p", "", `${s.location || "No location"} · Principal: ${s.principal_name}`));
      row.appendChild(aiEl("small", "muted", `${s.teachers} approved teacher${s.teachers === 1 ? "" : "s"}`));
      return row;
    });
  }

  async function loadAdminPerformance() {
    const box = $("performanceBox");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("admin_performance");
    if (error) { box.textContent = error.message; return; }
    adminRows(box, data, p => aiEl("p", "", `${p.class_level}: average ${p.average_percent}% over ${p.practice_sets} practice set${p.practice_sets === 1 ? "" : "s"}`));
  }

  async function loadAdminUsage() {
    const box = $("usageBox");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("admin_ai_usage");
    if (error) { box.textContent = error.message; return; }
    const totals = {};
    data.forEach(r => { totals[r.feature] = (totals[r.feature] || 0) + r.requests; });
    box.textContent = "";
    if (!data.length) { box.textContent = "No AI requests in the last seven days."; return; }
    Object.entries(totals).forEach(([feature, n]) => box.appendChild(aiEl("p", "", `${feature}: ${n} request${n === 1 ? "" : "s"} in the last seven days`)));
  }

  async function loadAdminCounts() {
    const box = $("countsBox");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("admin_counts");
    if (error) { box.textContent = error.message; return; }
    adminRows(box, data, c => aiEl("p", "", `${c.item}: ${c.total}`));
  }

  async function loadAdminAudit() {
    const box = $("auditList");
    box.textContent = "Loading…";
    const { data, error } = await supabaseClient.rpc("admin_audit_list");
    if (error) { box.textContent = error.message; return; }
    adminRows(box, data, l => {
      const row = aiEl("div", "feedback-item");
      row.appendChild(aiEl("b", "", l.action.replace(/_/g, " ")));
      row.appendChild(aiEl("small", "muted", `${new Date(l.created_at).toLocaleString()}${l.target ? " · " + l.target.slice(0, 8) : ""}`));
      return row;
    });
  }

  // ---------- Math Laboratory: graph plotter and geometry tools ----------
  // A small, safe formula reader: it only understands numbers, x, pi, e, + - * / ^, brackets and common functions.
  function parseFormula(text) {
    const src = text.replace(/\s+/g, "").toLowerCase();
    if (!src) throw new Error("Type a formula first.");
    const tokens = [];
    const re = /(\d+\.?\d*|\.\d+)|(sin|cos|tan|asin|acos|atan|sqrt|abs|log|ln|pi|e|x)|([+\-*/^(),])/y;
    let pos = 0;
    while (pos < src.length) {
      re.lastIndex = pos;
      const m = re.exec(src);
      if (!m) throw new Error(`I do not understand "${src.slice(pos, pos + 6)}" in your formula.`);
      tokens.push(m[0]);
      pos = re.lastIndex;
    }
    let i = 0;
    const peek = () => tokens[i];
    const take = t => { if (tokens[i] !== t) throw new Error(`Expected "${t}" in your formula.`); i++; };
    const FUNCS = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
      sqrt: Math.sqrt, abs: Math.abs, log: Math.log10, ln: Math.log };
    const CONST = { pi: Math.PI, e: Math.E };
    function primary() {
      const t = peek();
      if (t === undefined) throw new Error("The formula ends too early.");
      if (/^(\d|\.)/.test(t)) { i++; return () => parseFloat(t); }
      if (t === "x") { i++; return x => x; }
      if (t in CONST) { i++; const v = CONST[t]; return () => v; }
      if (t in FUNCS) {
        i++; take("(");
        const inner = expr(); take(")");
        const f = FUNCS[t];
        return x => f(inner(x));
      }
      if (t === "(") { i++; const inner = expr(); take(")"); return inner; }
      throw new Error(`Unexpected "${t}" in your formula.`);
    }
    function unary() {
      if (peek() === "-") { i++; const inner = unary(); return x => -inner(x); }
      return primary();
    }
    function power() {
      let left = unary();
      if (peek() === "^") { i++; const right = power(); const l = left; left = x => Math.pow(l(x), right(x)); }
      return left;
    }
    function term() {
      let left = power();
      while (peek() === "*" || peek() === "/") {
        const op = tokens[i++]; const right = power(); const l = left;
        left = op === "*" ? (x => l(x) * right(x)) : (x => l(x) / right(x));
      }
      return left;
    }
    function expr() {
      let left = term();
      while (peek() === "+" || peek() === "-") {
        const op = tokens[i++]; const right = term(); const l = left;
        left = op === "+" ? (x => l(x) + right(x)) : (x => l(x) - right(x));
      }
      return left;
    }
    const f = expr();
    if (i !== tokens.length) throw new Error(`I could not read all of your formula near "${tokens[i]}".`);
    return f;
  }

  $("plotGo").addEventListener("click", () => {
    const msg = $("plotMsg");
    const canvas = $("plotCanvas");
    const ctx = canvas.getContext("2d");
    try {
      const f = parseFormula($("plotExpr").value);
      const xmin = parseFloat($("plotXmin").value), xmax = parseFloat($("plotXmax").value);
      if (!(xmax > xmin)) throw new Error("The 'x to' value must be bigger than 'x from'.");
      let ymin = Infinity, ymax = -Infinity;
      const N = 400, pts = [];
      for (let k = 0; k <= N; k++) {
        const x = xmin + (xmax - xmin) * k / N;
        const y = f(x);
        pts.push([x, Number.isFinite(y) ? y : null]);
        if (Number.isFinite(y)) { ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
      }
      if (!Number.isFinite(ymin)) throw new Error("No values can be drawn for this formula in that range.");
      if (ymin === ymax) { ymin -= 1; ymax += 1; }
      const pad = (ymax - ymin) * 0.08; ymin -= pad; ymax += pad;
      const W = canvas.width, H = canvas.height;
      const X = x => (x - xmin) / (xmax - xmin) * W;
      const Y = y => H - (y - ymin) / (ymax - ymin) * H;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "#e3edf4"; ctx.lineWidth = 1;
      for (let g = 0; g <= 10; g++) {
        const gx = g / 10 * W, gy = g / 10 * H;
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
      }
      ctx.strokeStyle = "#4a6274"; ctx.lineWidth = 2;
      if (xmin <= 0 && xmax >= 0) { ctx.beginPath(); ctx.moveTo(X(0), 0); ctx.lineTo(X(0), H); ctx.stroke(); }
      if (ymin <= 0 && ymax >= 0) { ctx.beginPath(); ctx.moveTo(0, Y(0)); ctx.lineTo(W, Y(0)); ctx.stroke(); }
      ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue("--cyan").trim() || "#0a8fa0";
      ctx.lineWidth = 3;
      ctx.beginPath();
      let drawing = false;
      pts.forEach(([x, y]) => {
        if (y === null || y < ymin - (ymax - ymin) || y > ymax + (ymax - ymin)) { drawing = false; return; }
        if (!drawing) { ctx.moveTo(X(x), Y(y)); drawing = true; } else ctx.lineTo(X(x), Y(y));
      });
      ctx.stroke();
      showMsg(msg, `Drawn from x = ${xmin} to x = ${xmax}. Vertical scale from ${ymin.toFixed(2)} to ${ymax.toFixed(2)}.`);
    } catch (err) {
      showMsg(msg, err.message || "That formula could not be drawn.", true);
    }
  });

  $("triGo").addEventListener("click", () => {
    const a = parseFloat($("triA").value), b = parseFloat($("triB").value), c = parseFloat($("triC").value);
    const out = $("triOut");
    if (![a, b, c].every(v => v > 0)) { showMsg(out, "Enter three side lengths bigger than zero.", true); return; }
    if (a + b <= c || a + c <= b || b + c <= a) { showMsg(out, "These sides cannot make a triangle. The two shorter sides must add up to more than the longest side.", true); return; }
    const deg = r => r * 180 / Math.PI;
    const A = deg(Math.acos((b * b + c * c - a * a) / (2 * b * c)));
    const B = deg(Math.acos((a * a + c * c - b * b) / (2 * a * c)));
    const C = 180 - A - B;
    const s = (a + b + c) / 2;
    const area = Math.sqrt(s * (s - a) * (s - b) * (s - c));
    const kind = Math.abs(C - 90) < 0.01 ? "right-angled" : C > 90 ? "obtuse" : "acute-angled";
    showMsg(out, `Angles: A = ${A.toFixed(1)}°, B = ${B.toFixed(1)}°, C = ${C.toFixed(1)}°. Perimeter = ${(a + b + c).toFixed(2)}. Area = ${area.toFixed(2)} square units. This is a ${kind} triangle.`);
  });

  $("circGo").addEventListener("click", () => {
    const r = parseFloat($("circR").value);
    const out = $("circOut");
    if (!(r > 0)) { showMsg(out, "Enter a radius bigger than zero.", true); return; }
    showMsg(out, `Diameter = ${(2 * r).toFixed(2)}. Circumference = ${(2 * Math.PI * r).toFixed(2)}. Area = ${(Math.PI * r * r).toFixed(2)} square units.`);
  });

  $("pyGo").addEventListener("click", () => {
    const a = parseFloat($("pyA").value), b = parseFloat($("pyB").value);
    const out = $("pyOut");
    if (!(a > 0 && b > 0)) { showMsg(out, "Enter both legs, bigger than zero.", true); return; }
    showMsg(out, `Hypotenuse = √(${a}² + ${b}²) = ${Math.sqrt(a * a + b * b).toFixed(2)}.`);
  });

  async function restoreSession() {
    if (recoveryMode) { showForm("recovery"); showMessage("Choose a new password."); return; }
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
      showMessage(error.message, true);
      return;
    }

    if (data.session) {
      const user = data.session.user;

      const { data: profile } = await supabaseClient
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      openLearningSpace(user, profile || {});
    }
  }

  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      recoveryMode = true;
      showAuth();
      showForm("recovery");
      showMessage("Choose a new password.");
      return;
    }
    if (event === "SIGNED_OUT" || !session) {
      showAuth();
    }
  });

  restoreSession();
})();
