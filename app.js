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

  function switchTab(tab) {
    const signup = tab === "signup";

    signupForm.hidden = !signup;
    loginForm.hidden = signup;

    $("signupTab").classList.toggle("active", signup);
    $("loginTab").classList.toggle("active", !signup);

    showMessage(
      signup
        ? "Create an account to open your learning space."
        : "Welcome back! Log in to continue learning."
    );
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
          "Account created. Please log in to continue. Check that email confirmation is disabled in Supabase."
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
    switchTab("login");
  });

  // Gemini-powered tutor. The API key remains server-side in Vercel.
  const chatForm = $("chatForm");
  const chatInput = $("chatInput");
  const chatMessages = $("chatMessages");
  let tutorMode = "Explain it simply";
  const tutorHistory = [];

  document.querySelectorAll(".mode").forEach(button => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".mode").forEach(item => item.classList.remove("active"));
      button.classList.add("active");
      tutorMode = button.textContent.replace(/^[^A-Za-z]+/, "").trim();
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
      paragraph.textContent = part;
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
            { left: "\\(", right: "\\)", display: false },
            { left: "$", right: "$", display: false }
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
