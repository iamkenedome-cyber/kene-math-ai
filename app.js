(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const authScreen = $("authScreen");
  const appShell = $("appShell");
  const signupForm = $("signupForm");
  const loginForm = $("loginForm");
  const authMessage = $("authMessage");

  let supabaseClient = null;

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
    authScreen.hidden = true;
    appShell.hidden = false;

    const name =
      profile.full_name ||
      user.user_metadata?.full_name ||
      user.email?.split("@")[0] ||
      "Learner";

    $("profileName").textContent = name;
    $("profileAvatar").textContent = name.charAt(0).toUpperCase();
    $("profileLevel").textContent =
      profile.education_level ||
      user.user_metadata?.education_level ||
      "Your learning space";
    loadChats();
    loadPractice();
  }

  function showAuth() {
    appShell.hidden = true;
    authScreen.hidden = false;
  }

  function navigate(page) {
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
      teacher: "Teacher Question Centre"
    };

    $("pageCrumb").textContent = pageNames[page] || "Dashboard";
    closeMobileMenu();
  }

  document.querySelectorAll(".nav-link[data-page]").forEach(button => {
    button.addEventListener("click", () => navigate(button.dataset.page));
  });

  document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => navigate(button.dataset.go));
  });

  function closeMobileMenu() {
    const sidebar = $("sidebar");
    const menuButton = $("menuButton");
    sidebar.classList.remove("open");
    menuButton.setAttribute("aria-expanded", "false");
    menuButton.setAttribute("aria-label", "Open menu");
  }

  $("menuButton").addEventListener("click", () => {
    const sidebar = $("sidebar");
    const menuButton = $("menuButton");
    const isOpen = sidebar.classList.toggle("open");
    menuButton.setAttribute("aria-expanded", String(isOpen));
    menuButton.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMobileMenu();
  });

  $("themeToggle").addEventListener("click", () => {
    const light = document.body.dataset.theme !== "light";
    document.body.dataset.theme = light ? "light" : "dark";
    $("themeToggle").innerHTML = light
      ? "🌙 <span>Dark mode</span>"
      : "☀️ <span>Light mode</span>";

    $("themeToggle").setAttribute(
      "aria-label",
      light ? "Switch to dark theme" : "Switch to light theme"
    );

    localStorage.setItem("kene-theme", light ? "light" : "dark");
  });

  if (localStorage.getItem("kene-theme") === "light") {
    document.body.dataset.theme = "light";
    $("themeToggle").innerHTML = "🌙 <span>Dark mode</span>";
  }

  const config = window.KENE_SUPABASE_CONFIG;

  if (!window.supabase || !config?.url || !config?.publishableKey) {
    showMessage(
      "The login service configuration is missing. Please check the Supabase files.",
      true
    );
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
    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      alert(error.message);
      return;
    }

    showAuth();
    resetChat();
    switchTab("login");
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

  async function loadCurriculum() {
    try {
      const [p1, draft] = await Promise.all(
        ["/data/curriculum/primary-1.json", "/data/curriculum/draft-classes.json"].map(u => fetch(u).then(r => r.json()))
      );
      curriculum["Primary 1"] = { verified: true, groups: p1.themes.map(t => ({ name: t.theme, topics: t.topics.map(x => x.title) })) };
      Object.entries(draft.classes).forEach(([cls, terms]) => {
        curriculum[cls] = { verified: false, groups: Object.entries(terms).map(([name, topics]) => ({ name, topics })) };
      });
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
      ? "Topic titles listed on the official NERDC portal. Terms and weeks are not yet confirmed."
      : "Draft outline: not yet checked against the official NERDC curriculum. Terms are suggestions.";
    data.groups.forEach(group => {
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
  loadCurriculum();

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
      (d ? d.groups.flatMap(g => g.topics).map(t => `<option>${t}</option>`).join("") : "");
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

  pStart.addEventListener("click", async () => {
    if (!pClass.value || !pTopic.value) {
      quizArea.textContent = "Please choose a class and a topic.";
      return;
    }
    pStart.disabled = true;onData.session) {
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
          history: tutorHistory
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

      if (tutorHistory.length > 12) {
        tutorHistory.splice(0, tutorHistory.length - 12);
      }

      typing.remove();
      addTutorMessage(result.answer);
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

  async function restoreSession() {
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
    if (event === "SIGNED_OUT" || !session) {
      showAuth();
    }
  });

  restoreSession();
})();
