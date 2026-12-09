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
    loadRole();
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
    const { error } = await supabaseClient.auth.signOut();

    if (error) {
      alert(error.message);
      return;
    }

    showAuth();
    resetChat();
    tTools.hidden = true;
    tLocked.hidden = false;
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

  pStart.ai-powered tutor. The API key remains server-side in Vercel.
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
      del.addEventListener("click", async () => {ssages.scrollHeight;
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
    pStart.disabled = true;
    stopTimer();
    quizArea.textContent = "Preparing your questions…";
    try {
      const { data: sd } = await supabaseClient.auth.getSession();
      if (!sd.session) throw new Error("Please log in again.");
      const response = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sd.session.access_token}` },
        body: JSON.stringify({ cls: pClass.value, topic: pTopic.value, difficulty: pDiff.value, count: $("practiceTimed").checked ? 10 : 5 })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not prepare questions.");
      quizMeta = { cls: pClass.value, topic: pTopic.value, difficulty: pDiff.value };
      renderQuiz(result.questions);
      if ($("practiceTimed").checked) startTimer(600);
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
      .select("created_at,class_level,topic,difficulty,score,total").order("created_at", { ascending: false }).limit(200);
    pHistory.textContent = "";
    if (error) { pHistory.textContent = "Your practice history is unavailable right now."; return; }
    if (!data.length) { pHistory.textContent = "No attempts yet. Start a practice set above."; renderDash([]); return; }
    const recent = data.slice(0, 10);
    renderDash(data);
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

  async function loadRole() {
    if (!supabaseClient) return;
    await curriculumReady;
    const { data } = await supabaseClient.from("user_roles").select("role").maybeSingle();
    const ok = !!data;
    tLocked.hidden = ok;
    tTools.hidden = !ok;
    if (!ok) return;
    const classes = Object.keys(curriculum).map(c => `<option>${c}</option>`).join("");
    $("qClass").innerHTML = '<option value="">Class</option>' + classes;
    $("fClass").innerHTML = '<option value="">All classes</option>' + classes;
    loadQuestions();
  }

  $("qClass").addEventListener("change", () => {
    const d = curriculum[$("qClass").value];
    $("qTopic").innerHTML = '<option value="">Topic</option>' +
      (d ? d.groups.flatMap(g => g.topics).map(t => `<option>${t}</option>`).join("") : "");
  });

  function qMsg(text, bad) {
    const m = $("qMsg");
    m.textContent = text;
    m.style.color = bad ? "#ff9999" : "";
  }

  $("qSave").addEventListener("click", async () => {
    const question = $("qText").value.trim();
    const opts = [0, 1, 2, 3].map(i => $("qOpt" + i).value.trim()).filter(Boolean);
    if (!$("qClass").value || !$("qTopic").value || !question) { qMsg("Choose a class and topic, and write the question.", true); return; }
    if (opts.length === 1) { qMsg("Add at least 2 options, or leave them all blank for a written question.", true); return; }
    const { error } = await supabaseClient.from("questions").insert({
      class_level: $("qClass").value, topic: $("qTopic").value, difficulty: $("qDiff").value, question,
      options: opts.length ? opts : null, answer: $("qAns").value.trim() || null,
      marks: Math.max(1, parseInt($("qMarks").value, 10) || 1)
    });
    if (error) { qMsg("Could not save: " + error.message, true); return; }
    qMsg("Question saved.");
    ["qText", "qAns", "qOpt0", "qOpt1", "qOpt2", "qOpt3"].forEach(id => { $(id).value = ""; });
    loadQuestions();
  });

  async function loadQuestions() {
    const { data, error } = await supabaseClient.from("questions").select("*").order("created_at", { ascending: false }).limit(500);
    myQuestions = error ? [] : data;
    renderQuestions();
  }

  function renderQuestions() {
    const list = $("qList");
    list.textContent = "";
    const c = $("fClass").value, d = $("fDiff").value, s = $("fSearch").value.trim().toLowerCase();
    const rows = myQuestions.filter(q => (!c || q.class_level === c) && (!d || q.difficulty === d) &&
      (!s || (q.question + " " + q.topic).toLowerCase().includes(s)));
    $("qCount").textContent = `${rows.length} question${rows.length === 1 ? "" : "s"} shown`;
    rows.forEach(q => {
      const row = document.createElement("div");
      row.className = "q-row";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = picked.has(q.id);
      box.setAttribute("aria-label", "Select question");
      box.addEventListener("change", () => { if (box.checked) picked.add(q.id); else picked.delete(q.id); });
      const text = document.createElement("span");
      text.textContent = `[${q.class_level} · ${q.topic} · ${q.difficulty} · ${q.marks} mark${q.marks === 1 ? "" : "s"}] ${q.question}`;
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
      row.append(box, text, del);
      list.appendChild(row);
    });
  }
  ["fClass", "fDiff"].forEach(id => $(id).addEventListener("change", renderQuestions));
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
    add("h1", $("pSchool").value.trim() || "School name");
    add("h2", $("pTitle").value.trim() || "Mathematics");
    add("p", "Name: ______________________   Class: __________   Date: ______________");
    add("p", `Time allowed: ${$("pDuration").value.trim() || "—"}   Total marks: ${total}`);
    if ($("pInstr").value.trim()) add("p", "Instructions: " + $("pInstr").value.trim());
    chosen.forEach((q, i) => {
      const box = add("div", "", "pq");
      add("p", `${i + 1}. ${q.question}  [${q.marks} mark${q.marks === 1 ? "" : "s"}]`, "", box);
      (q.options || []).forEach((o, j) => add("p", `${"ABCD"[j]}. ${o}`, "popt", box));
      if (!q.options) add("p", "Answer: ________________________________", "popt", box);
    });
    if ($("pAnswers").checked) {
      add("h2", "Marking scheme", "pbreak");
      chosen.forEach((q, i) => add("p", `${i + 1}. ${q.answer || "(no answer entered)"}`));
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
    const topics = {};
    rows.forEach(r => { const t = topics[r.topic] || (topics[r.topic] = { s: 0, t: 0 }); t.s += r.score; t.t += r.total; });
    const ranked = Object.entries(topics).filter(([, v]) => v.t >= 5).map(([k, v]) => [k, v.s / v.t]).sort((a, b) => b[1] - a[1]);
    const line = (label, items) => {
      const p = document.createElement("p");
      p.className = "dash-line";
      p.textContent = label + (items.length ? items.map(([k, v]) => `${k} (${Math.round(v * 100)}%)`).join(", ") : "Not enough practice yet (needs 5 or more questions on a topic).");
      el.appendChild(p);
    };
    line("Strongest topics: ", ranked.slice(0, 2));
    line("Needs more practice: ", ranked.slice(-2).filter(([, v]) => v < 0.7).reverse());
    const earned = [[rows.length >= 1, "First practice set"], [rows.some(r => r.score === r.total), "Perfect score"],
      [correct >= 50, "50 correct answers"], [streak >= 3, "3-day streak"], [rows.length >= 10, "10 practice sets"]].filter(x => x[0]);
    const wrap = document.createElement("div");
    earned.forEach(([, name]) => { const s = document.createElement("span"); s.className = "badge"; s.textContent = "★ " + name; wrap.appendChild(s); });
    el.appendChild(wrap);
  }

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
    pStart.disabled = true;
    stopTimer();
    quizArea.textContent = "Preparing your questions…";
    try {
      const { data: sd } = await supabaseClient.auth.getSession();
      if (!sd.session) throw new Error("Please log in again.");
      const response = await fetch("/api/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sd.session.access_token}` },
        body: JSON.stringify({ cls: pClass.value, topic: pTopic.value, difficulty: pDiff.value, count: $("practiceTimed").checked ? 10 : 5 })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not prepare questions.");
      quizMeta = { cls: pClass.value, topic: pTopic.value, difficulty: pDiff.value };
      renderQuiz(result.questions);
      if ($("practiceTimed").checked) startTimer(600);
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
      .select("created_at,class_level,topic,difficulty,score,total").order("created_at", { ascending: false }).limit(200);
    pHistory.textContent = "";
    if (error) { pHistory.textContent = "Your practice history is unavailable right now."; return; }
    if (!data.length) { pHistory.textContent = "No attempts yet. Start a practice set above."; renderDash([]); return; }
    const recent = data.slice(0, 10);
    renderDash(data);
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

  async function loadRole() {
    if (!supabaseClient) return;
    await curriculumReady;
    const { data } = await supabaseClient.from("user_roles").select("role").maybeSingle();
    const ok = !!data;
    tLocked.hidden = ok;
    tTools.hidden = !ok;
    if (!ok) return;
    const classes = Object.keys(curriculum).map(c => `<option>${c}</option>`).join("");
    $("qClass").innerHTML = '<option value="">Class</option>' + classes;
    $("fClass").innerHTML = '<option value="">All classes</option>' + classes;
    loadQuestions();
  }

  $("qClass").addEventListener("change", () => {
    const d = curriculum[$("qClass").value];
    $("qTopic").innerHTML = '<option value="">Topic</option>' +
      (d ? d.groups.flatMap(g => g.topics).map(t => `<option>${t}</option>`).join("") : "");
  });

  function qMsg(text, bad) {
    const m = $("qMsg");
    m.textContent = text;
    m.style.color = bad ? "#ff9999" : "";
  }

  $("qSave").addEventListener("click", async () => {
    const question = $("qText").value.trim();
    const opts = [0, 1, 2, 3].map(i => $("qOpt" + i).value.trim()).filter(Boolean);
    if (!$("qClass").value || !$("qTopic").value || !question) { qMsg("Choose a class and topic, and write the question.", true); return; }
    if (opts.length === 1) { qMsg("Add at least 2 options, or leave them all blank for a written question.", true); return; }
    const { error } = await supabaseClient.from("questions").insert({
      class_level: $("qClass").value, topic: $("qTopic").value, difficulty: $("qDiff").value, question,
      options: opts.length ? opts : null, answer: $("qAns").value.trim() || null,
      marks: Math.max(1, parseInt($("qMarks").value, 10) || 1)
    });
    if (error) { qMsg("Could not save: " + error.message, true); return; }
    qMsg("Question saved.");
    ["qText", "qAns", "qOpt0", "qOpt1", "qOpt2", "qOpt3"].forEach(id => { $(id).value = ""; });
    loadQuestions();
  });

  async function loadQuestions() {
    const { data, error } = await supabaseClient.from("questions").select("*").order("created_at", { ascending: false }).limit(500);
    myQuestions = error ? [] : data;
    renderQuestions();
  }

  function renderQuestions() {
    const list = $("qList");
    list.textContent = "";
    const c = $("fClass").value, d = $("fDiff").value, s = $("fSearch").value.trim().toLowerCase();
    const rows = myQuestions.filter(q => (!c || q.class_level === c) && (!d || q.difficulty === d) &&
      (!s || (q.question + " " + q.topic).toLowerCase().includes(s)));
    $("qCount").textContent = `${rows.length} question${rows.length === 1 ? "" : "s"} shown`;
    rows.forEach(q => {
      const row = document.createElement("div");
      row.className = "q-row";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = picked.has(q.id);
      box.setAttribute("aria-label", "Select question");
      box.addEventListener("change", () => { if (box.checked) picked.add(q.id); else picked.delete(q.id); });
      const text = document.createElement("span");
      text.textContent = `[${q.class_level} · ${q.topic} · ${q.difficulty} · ${q.marks} mark${q.marks === 1 ? "" : "s"}] ${q.question}`;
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
      row.append(box, text, del);
      list.appendChild(row);
    });
  }
  ["fClass", "fDiff"].forEach(id => $(id).addEventListener("change", renderQuestions));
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
    add("h1", $("pSchool").value.trim() || "School name");
    add("h2", $("pTitle").value.trim() || "Mathematics");
    add("p", "Name: ______________________   Class: __________   Date: ______________");
    add("p", `Time allowed: ${$("pDuration").value.trim() || "—"}   Total marks: ${total}`);
    if ($("pInstr").value.trim()) add("p", "Instructions: " + $("pInstr").value.trim());
    chosen.forEach((q, i) => {
      const box = add("div", "", "pq");
      add("p", `${i + 1}. ${q.question}  [${q.marks} mark${q.marks === 1 ? "" : "s"}]`, "", box);
      (q.options || []).forEach((o, j) => add("p", `${"ABCD"[j]}. ${o}`, "popt", box));
      if (!q.options) add("p", "Answer: ________________________________", "popt", box);
    });
    if ($("pAnswers").checked) {
      add("h2", "Marking scheme", "pbreak");
      chosen.forEach((q, i) => add("p", `${i + 1}. ${q.answer || "(no answer entered)"}`));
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
    const topics = {};
    rows.forEach(r => { const t = topics[r.topic] || (topics[r.topic] = { s: 0, t: 0 }); t.s += r.score; t.t += r.total; });
    const ranked = Object.entries(topics).filter(([, v]) => v.t >= 5).map(([k, v]) => [k, v.s / v.t]).sort((a, b) => b[1] - a[1]);
    const line = (label, items) => {
      const p = document.createElement("p");
      p.className = "dash-line";
      p.textContent = label + (items.length ? items.map(([k, v]) => `${k} (${Math.round(v * 100)}%)`).join(", ") : "Not enough practice yet (needs 5 or more questions on a topic).");
      el.appendChild(p);
    };
    line("Strongest topics: ", ranked.slice(0, 2));
    line("Needs more practice: ", ranked.slice(-2).filter(([, v]) => v < 0.7).reverse());
    const earned = [[rows.length >= 1, "First practice set"], [rows.some(r => r.score === r.total), "Perfect score"],
      [correct >= 50, "50 correct answers"], [streak >= 3, "3-day streak"], [rows.length >= 10, "10 practice sets"]].filter(x => x[0]);
    const wrap = document.createElement("div");
    earned.forEach(([, name]) => { const s = document.createElement("span"); s.className = "badge"; s.textContent = "★ " + name; wrap.appendChild(s); });
    el.appendChild(wrap);
  }

  async function restoreSession() {
    if (recoveryMode) { showForm("recovery"); showMessage("Choose a new password."); return; }
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
      showMessage(error.message, true);
      return;
    }

    if (data.session) {
      const user = data.session.user
