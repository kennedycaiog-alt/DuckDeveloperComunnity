const CATEGORY_NAMES = {
  games: "Games & Retrô",
  flash: "Jogos em Flash",
  vhs: "TV & VHS",
  animes: "Animes",
  barbie: "Barbie & Coleções"
};

let currentUser = null;
let currentFilter = "all";
let posts = [];
let activeSwfUrl = null;
let apiConnected = false;

// Fallback do ícone
function wireIconFallback(imgId, fallbackId) {
  const img = document.getElementById(imgId);
  const fb = document.getElementById(fallbackId);
  if (!img || !fb) return;

  img.addEventListener("error", () => {
    img.style.display = "none";
    fb.style.display = "flex";
  });
  img.addEventListener("load", () => {
    img.style.display = "block";
    fb.style.display = "none";
  });
}

wireIconFallback("welcomeIconImg", "welcomeIconFallback");
wireIconFallback("brandIconImg", "brandIconFallback");

function escapeHTML(str = "") {
  const div = document.createElement("div");
  div.textContent = String(str);
  return div.innerHTML;
}

// Contador 2030
function update2030Countdown() {
  const target = new Date("2030-01-01T00:00:00");
  const diffMs = target - new Date();

  const yearsEl = document.getElementById("cd-years");
  const daysEl = document.getElementById("cd-days");
  const hoursEl = document.getElementById("cd-hours");
  const noteEl = document.getElementById("cd-note");

  if (diffMs <= 0) {
    yearsEl.textContent = "0";
    daysEl.textContent = "0";
    hoursEl.textContent = "0";
    noteEl.textContent = "2030 chegou!";
    return;
  }

  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const totalDays = Math.floor(totalHours / 24);
  yearsEl.textContent = Math.floor(totalDays / 365);
  daysEl.textContent = totalDays % 365;
  hoursEl.textContent = totalHours % 24;
  noteEl.textContent = `Faltam ${totalDays.toLocaleString("pt-BR")} dias para 2030!`;
}

// Controle da tela inicial de boas-vindas / login / cadastro
const welcomeGate = document.getElementById("welcomeGate");
const tabLogin = document.getElementById("tabLogin");
const tabRegister = document.getElementById("tabRegister");
const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const loginFeedback = document.getElementById("loginFeedback");
const registerFeedback = document.getElementById("registerFeedback");
const apiStatusBanner = document.getElementById("apiStatusBanner");

function setAuthMode(mode) {
  const isLogin = mode === "login";
  tabLogin.classList.toggle("active", isLogin);
  tabRegister.classList.toggle("active", !isLogin);
  loginForm.style.display = isLogin ? "block" : "none";
  registerForm.style.display = isLogin ? "none" : "block";
  loginFeedback.className = "auth-feedback";
  loginFeedback.textContent = "";
  registerFeedback.className = "auth-feedback";
  registerFeedback.textContent = "";
}

function openWelcomeGate(mode = "login") {
  setAuthMode(mode);
  welcomeGate.classList.add("open");
}

function closeWelcomeGate() {
  welcomeGate.classList.remove("open");
}

tabLogin.addEventListener("click", () => setAuthMode("login"));
tabRegister.addEventListener("click", () => setAuthMode("register"));
document.getElementById("backToLoginBtn").addEventListener("click", () => setAuthMode("login"));
document.getElementById("reopenGateBtn").addEventListener("click", () => openWelcomeGate("login"));
document.getElementById("sideAuthLink").addEventListener("click", e => {
  e.preventDefault();
  openWelcomeGate("login");
});

document.getElementById("quickDemoBtn").addEventListener("click", () => {
  document.getElementById("loginEmail").value = "demo@duck.local";
  document.getElementById("loginPassword").value = "demo123";
});

// Chamadas diretas à API (sem localStorage)
async function checkApiHealth() {
  try {
    const res = await fetch("/api/posts");
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    apiConnected = true;
    posts = Array.isArray(data.posts) ? data.posts : [];
    apiStatusBanner.className = "auth-status-banner online";
    apiStatusBanner.textContent = "API conectada! Os dados vêm direto do servidor/banco.";
    document.getElementById("backendStatusText").textContent = "API: conectada";
    document.getElementById("topApiPill").textContent = "API OK";
  } catch (_) {
    apiConnected = false;
    posts = [];
    apiStatusBanner.className = "auth-status-banner offline";
    apiStatusBanner.textContent = "API indisponível no momento. Suba o servidor / Docker / Cloudflare Tunnel para ler e gravar dados.";
    document.getElementById("backendStatusText").textContent = "API: offline";
    document.getElementById("topApiPill").textContent = "OFFLINE";
  }
  renderProfile();
  renderPosts();
}

async function fetchPostsFromApi() {
  const query = document.getElementById("searchInput").value.trim();
  const params = new URLSearchParams({ category: currentFilter, q: query });
  const res = await fetch(`/api/posts?${params.toString()}`);
  if (!res.ok) throw new Error("Falha ao buscar posts");
  const data = await res.json();
  apiConnected = true;
  posts = Array.isArray(data.posts) ? data.posts : [];
  renderPosts();
}

loginForm.addEventListener("submit", async e => {
  e.preventDefault();
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;

  loginFeedback.className = "auth-feedback";
  loginFeedback.textContent = "";

  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();

    if (!res.ok) {
      loginFeedback.className = "auth-feedback error";
      loginFeedback.textContent = data.error || "Não foi possível entrar.";
      return;
    }

    currentUser = data.user;
    apiConnected = true;
    renderProfile();
    await fetchPostsFromApi();
    closeWelcomeGate();
  } catch (_) {
    loginFeedback.className = "auth-feedback error";
    loginFeedback.textContent = "Erro ao conectar na API. Confira se o Docker / servidor / túnel está ativo.";
  }
});

registerForm.addEventListener("submit", async e => {
  e.preventDefault();
  const displayName = document.getElementById("regDisplayName").value.trim();
  const username = document.getElementById("regUsername").value.trim().replace(/^@+/, "");
  const email = document.getElementById("regEmail").value.trim();
  const password = document.getElementById("regPassword").value;

  registerFeedback.className = "auth-feedback";
  registerFeedback.textContent = "";

  try {
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        display_name: displayName,
        username,
        email,
        password
      })
    });
    const data = await res.json();

    if (!res.ok) {
      registerFeedback.className = "auth-feedback error";
      registerFeedback.textContent = data.error || "Não foi possível criar a conta.";
      return;
    }

    currentUser = data.user;
    apiConnected = true;
    renderProfile();
    await fetchPostsFromApi();
    closeWelcomeGate();
  } catch (_) {
    registerFeedback.className = "auth-feedback error";
    registerFeedback.textContent = "Erro ao enviar cadastro para a API.";
  }
});

function renderProfile() {
  if (!currentUser) {
    document.getElementById("profileAvatar").textContent = "🦆";
    document.getElementById("profileName").textContent = "Visitante";
    document.getElementById("profileHandle").textContent = "@visitante";
    document.getElementById("profileEmail").textContent = "entre pela tela inicial";
    document.getElementById("profileRole").textContent = apiConnected ? "Pronto p/ Login" : "Aguardando API";
    document.getElementById("profileBio").textContent = '"Use e-mail e senha ou crie uma conta para interagir com o banco."';
    document.getElementById("profileMemories").textContent = posts.length;
    document.getElementById("composerAuthorLabel").textContent = "Visitante";
    return;
  }

  document.getElementById("profileAvatar").textContent = currentUser.avatar || "🕹️";
  document.getElementById("profileName").textContent = currentUser.display_name || currentUser.username;
  document.getElementById("profileHandle").textContent = `@${currentUser.username}`;
  document.getElementById("profileEmail").textContent = currentUser.email || "";
  document.getElementById("profileRole").textContent = currentUser.role || "Membro";
  document.getElementById("profileBio").textContent = `"${currentUser.bio || "Membro da comunidade Duck."}"`;
  document.getElementById("profileMemories").textContent = posts.filter(p => p.username === currentUser.username).length;
  document.getElementById("composerAuthorLabel").textContent = currentUser.display_name || currentUser.username;
}

function updateCounts() {
  const counts = { all: posts.length, games: 0, flash: 0, vhs: 0, animes: 0, barbie: 0 };
  posts.forEach(p => {
    if (counts[p.category] !== undefined) counts[p.category]++;
  });
    Object.keys(counts).forEach(key => {
      const el = document.getElementById(`count-${key}`);
      if (el) el.textContent = counts[key];
    });
}

function renderPosts() {
  const feedContainer = document.getElementById("feedContainer");
  feedContainer.innerHTML = "";

  const query = document.getElementById("searchInput").value.trim().toLowerCase();
  const filtered = posts.filter(post => {
    const catMatch = currentFilter === "all" || post.category === currentFilter;
    const textBlob = `${post.display_name || ""} ${post.username || ""} ${post.content || ""} ${post.era || ""}`.toLowerCase();
    const qMatch = query === "" || textBlob.includes(query);
    return catMatch && qMatch;
  });

  filtered.forEach(post => {
    const is2030 = (post.era || "").includes("2030") ? "era-2030" : "";
    const likedClass = post.liked ? "liked" : "";
    const article = document.createElement("article");
    article.className = "box post-card";
    article.dataset.id = String(post.id);

    article.innerHTML = `
    <div class="box-body">
    <div class="post-header">
    <div class="post-author">
    <div class="post-mini-avatar">${escapeHTML(post.avatar || "🕹️")}</div>
    <div>
    <a href="#" class="post-author-name">${escapeHTML(post.display_name || post.username || "Membro")}</a>
    <div class="post-meta">@${escapeHTML(post.username || "membro")} • ${escapeHTML(post.created_at || "API")} • <strong>${CATEGORY_NAMES[post.category] || post.category}</strong></div>
    </div>
    </div>
    <span class="era-badge ${is2030}">${escapeHTML(post.era || "Retro")}</span>
    </div>
    <p class="post-text">${escapeHTML(post.content || "")}</p>
    <div class="post-actions">
    <a href="#" class="like-btn ${likedClass}" data-id="${escapeHTML(post.id)}">👍 Curtir (${Number(post.likes) || 0})</a>
    </div>
    </div>
    `;

    feedContainer.appendChild(article);
  });

  updateCounts();
  document.getElementById("emptyFeedMsg").style.display = filtered.length === 0 ? "block" : "none";
}

function setFilter(category) {
  currentFilter = category;
  document.querySelectorAll("#topTabs button").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.filter === category);
  });
  document.querySelectorAll("#sideMenu a").forEach(link => {
    link.classList.toggle("active-tab", link.dataset.filter === category);
  });
  if (category !== "all") {
    document.getElementById("categorySelect").value = category;
  }
  document.getElementById("flashArcadeBox").style.display =
  (category === "all" || category === "flash") ? "block" : "none";
  renderPosts();
}

document.querySelectorAll("#topTabs button").forEach(btn => {
  btn.addEventListener("click", () => setFilter(btn.dataset.filter));
});
document.querySelectorAll("#sideMenu a").forEach(link => {
  link.addEventListener("click", e => {
    e.preventDefault();
    setFilter(link.dataset.filter);
  });
});
document.querySelectorAll(".comm-item").forEach(item => {
  item.addEventListener("click", e => {
    e.preventDefault();
    setFilter(item.dataset.jump);
  });
});
document.getElementById("searchInput").addEventListener("input", () => renderPosts());
document.getElementById("refreshFeedBtn").addEventListener("click", () => checkApiHealth());

// Publicar via API
document.getElementById("publishBtn").addEventListener("click", async () => {
  const textarea = document.getElementById("postContent");
  const content = textarea.value.trim();
  if (!content) {
    textarea.focus();
    return;
  }

  if (!currentUser) {
    openWelcomeGate("login");
    loginFeedback.className = "auth-feedback error";
    loginFeedback.textContent = "Entre com e-mail e senha (ou crie uma conta) antes de publicar.";
    return;
  }

  try {
    const res = await fetch("/api/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: currentUser.username,
        category: document.getElementById("categorySelect").value,
                           era: document.getElementById("eraSelect").value,
                           content
      })
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Falha ao publicar na API.");
      return;
    }
    textarea.value = "";
    await fetchPostsFromApi();
    renderProfile();
  } catch (_) {
    alert("Não foi possível enviar o post para a API.");
  }
});

// Curtir via API
document.getElementById("feedContainer").addEventListener("click", async e => {
  const likeBtn = e.target.closest(".like-btn");
  if (!likeBtn) return;
  e.preventDefault();

  const postId = likeBtn.dataset.id;
  try {
    const res = await fetch(`/api/posts/${encodeURIComponent(postId)}/like`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: currentUser ? currentUser.username : "demo_user" })
    });
    if (res.ok) {
      await fetchPostsFromApi();
    }
  } catch (_) {}
});

// Palco local de .swf (apenas em memória durante a sessão da aba)
const swfFileInput = document.getElementById("swfFileInput");
const swfStatusText = document.getElementById("swfStatusText");
const flashPlaceholder = document.getElementById("flashPlaceholder");
const flashPlayerSlot = document.getElementById("flashPlayerSlot");

function clearSwf() {
  if (activeSwfUrl) {
    URL.revokeObjectURL(activeSwfUrl);
    activeSwfUrl = null;
  }
  swfFileInput.value = "";
  flashPlayerSlot.innerHTML = "";
  flashPlayerSlot.style.display = "none";
  flashPlaceholder.style.display = "block";
  swfStatusText.textContent = "Nenhum arquivo .swf carregado";
}

document.getElementById("loadSwfBtn").addEventListener("click", () => swfFileInput.click());
document.getElementById("unloadSwfBtn").addEventListener("click", clearSwf);

swfFileInput.addEventListener("change", () => {
  const file = swfFileInput.files[0];
  if (!file) return;
  if (activeSwfUrl) URL.revokeObjectURL(activeSwfUrl);

  activeSwfUrl = URL.createObjectURL(file);
  const kb = Math.max(1, Math.round(file.size / 1024));
  swfStatusText.textContent = `${file.name} (${kb} KB)`;
  flashPlaceholder.style.display = "none";
  flashPlayerSlot.style.display = "flex";
  flashPlayerSlot.innerHTML = `
  <embed src="${escapeHTML(activeSwfUrl)}" type="application/x-shockwave-flash" width="520" height="220" style="max-width:100%; background:#000;">
  `;
});

// Inicialização
update2030Countdown();
setInterval(update2030Countdown, 60000);
openWelcomeGate("login");
checkApiHealth();
