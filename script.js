
"use strict";

// ========================================
// ORION AI — CORE ENGINE
// ========================================

const $ = id => document.getElementById(id);

const STORAGE = {
  chats: "orion_chats_v1",
  current: "orion_current_v1",
  endpoint: "orion_endpoint_v1",
  model: "orion_model_v1",
  profile: "orion_profile_v1"
};

const read = (key, fallback) => {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
};

let chats = read(STORAGE.chats, []);
let currentId = read(STORAGE.current, null);
let currentTool = null;
let busy = false;

let endpoint = localStorage.getItem(STORAGE.endpoint) || "";
let model = localStorage.getItem(STORAGE.model) || "";
let profile = localStorage.getItem(STORAGE.profile) || "ORION USER";

function makeId() {
  return Date.now().toString(36) +
    Math.random().toString(36).slice(2, 8);
}

function persist() {
  localStorage.setItem(STORAGE.chats, JSON.stringify(chats));
  localStorage.setItem(STORAGE.current, JSON.stringify(currentId));
}

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

// ========================================
// CONVERSATIONS
// ========================================

function createChat() {
  const chat = {
    id: makeId(),
    title: "New conversation",
    messages: [],
    created: Date.now()
  };

  chats.unshift(chat);
  currentId = chat.id;

  persist();
  renderChats();
  renderMessages();
  showPage("chat");
}

function getCurrentChat() {
  return chats.find(chat => chat.id === currentId);
}

function openChat(id) {
  if (!chats.some(chat => chat.id === id)) return;

  currentId = id;
  persist();
  renderChats();
  renderMessages();
  showPage("chat");
}

function deleteChat(id) {
  if (!confirm("Supprimer cette conversation ?")) return;

  chats = chats.filter(chat => chat.id !== id);

  if (currentId === id) {
    currentId = chats[0]?.id || null;
  }

  persist();

  if (!currentId) {
    createChat();
  } else {
    renderChats();
    renderMessages();
  }

  renderHistory();
}

function renderChats() {
  const container = $("recentChats");
  container.innerHTML = "";

  chats.slice(0, 8).forEach(chat => {
    const item = document.createElement("div");
    item.className = "recent-item";

    const title = document.createElement("span");
    title.textContent = "◈ " + chat.title;

    item.appendChild(title);
    item.addEventListener("click", () => openChat(chat.id));

    container.appendChild(item);
  });
}

function renderMessages() {
  const chat = getCurrentChat();

  $("messages").innerHTML = "";
  $("welcome").style.display =
    chat && chat.messages.length ? "none" : "block";

  if (!chat) return;

  chat.messages.forEach(message => {
    addMessageToDOM(message.role, message.content);
  });

  scrollBottom();
}

function addMessageToDOM(role, content) {
  const container = document.createElement("div");
  container.className = "message " +
    (role === "assistant" ? "ai" : "user");

  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = role === "assistant" ? "✧" : "U";

  const body = document.createElement("div");
  body.className = "message-content";

  const name = document.createElement("div");
  name.className = "message-name";
  name.textContent =
    role === "assistant" ? "ORION AI" : profile;

  const text = document.createElement("div");
  text.className = "message-text";
  text.textContent = content;

  body.append(name, text);

  if (role === "assistant") {
    const actions = document.createElement("div");
    actions.className = "message-actions";

    const copy = document.createElement("button");
    copy.textContent = "COPY";

    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(content);
        copy.textContent = "COPIED ✓";
      } catch {
        copy.textContent = "COPY UNAVAILABLE";
      }
    });

    actions.appendChild(copy);
    body.appendChild(actions);
  }

  container.append(avatar, body);
  $("messages").appendChild(container);
}

function scrollBottom() {
  $("chatScroll").scrollTop = $("chatScroll").scrollHeight;
}

function addMessage(role, content) {
  const chat = getCurrentChat();
  if (!chat) return;

  chat.messages.push({
    role,
    content,
    time: Date.now()
  });

  if (role === "user" && chat.messages.length === 1) {
    chat.title = content.slice(0, 35) +
      (content.length > 35 ? "..." : "");
  }

  persist();

  $("welcome").style.display = "none";
  addMessageToDOM(role, content);
  renderChats();
  renderHistory();
  scrollBottom();
}

// ========================================
// NAVIGATION
// ========================================

function showPage(name) {
  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  const target = $(name + "Page");
  if (target) target.classList.add("active");

  document.querySelectorAll("[data-page]").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === name
    );
  });

  $("sidebar").classList.remove("open");
}

document.querySelectorAll("[data-page]").forEach(button => {
  button.addEventListener("click", () => {
    showPage(button.dataset.page);
  });
});

$("newChat").addEventListener("click", createChat);

$("menuBtn").addEventListener("click", () => {
  $("sidebar").classList.toggle("open");
});

$("closeSidebar").addEventListener("click", () => {
  $("sidebar").classList.remove("open");
});

$("settingsBtn").addEventListener("click", () => {
  openSettings();
});

$("topSettings").addEventListener("click", openSettings);

function openSettings() {
  showPage("settings");
}

// ========================================
// API CONNECTION
// ========================================

function updateConnectionStatus() {
  const connected = Boolean(endpoint.trim());

  $("connectionStatus").textContent =
    connected ? "API CONFIGURED" : "LOCAL MODE";

  $("connectionStatus").style.color =
    connected ? "#39d6a0" : "#f1bb69";

  $("modelLabel").textContent =
    connected ? (model || "API") : "LOCAL";
}

async function requestAI(messages) {
  if (!endpoint.trim()) {
    throw new Error(
      "Aucun serveur IA configuré. Active le mode démonstration ou configure ton API dans les paramètres."
    );
  }

  let url;

  try {
    url = new URL(endpoint);
  } catch {
    throw new Error("Adresse API invalide.");
  }

  if (url.protocol !== "https:" &&
      url.hostname !== "localhost") {
    throw new Error("Utilise une connexion HTTPS sécurisée.");
  }

  const response = await fetch(url.href, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      messages,
      conversation_id: currentId
    })
  });

  if (!response.ok) {
    throw new Error("Erreur serveur : HTTP " + response.status);
  }

  const data = await response.json();

  const reply =
    data.reply ||
    data.message ||
    data.choices?.[0]?.message?.content;

  if (typeof reply !== "string" || !reply.trim()) {
    throw new Error("Le serveur n'a pas renvoyé de réponse valide.");
  }

  return reply;
}

// ========================================
// LOCAL DEMONSTRATION MODE
// ========================================

function localResponse(prompt) {
  const text = prompt.toLowerCase();

  if (text.includes("bonjour") ||
      text.includes("salut") ||
      text.includes("hello")) {
    return "Bonjour ! Je suis ORION AI.\n\nJe fonctionne actuellement en mode démonstration local. Tu peux explorer mes outils, écrire du code et tester mon interface.";
  }

  if (text.includes("html")) {
    return `Voici une base HTML :

<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>Mon site</title>
</head>
<body>
  <h1>Bonjour le monde !</h1>
  <p>Mon premier site web.</p>
</body>
</html>

Enregistre ce code dans index.html.`;
  }

  if (text.includes("python")) {
    return `Exemple Python :

nom = "Developer"
niveau = 1

print("Hello", nom)
print("Niveau :", niveau)

Python permet de créer des scripts, des applications et des outils.`;
  }

  if (text.includes("javascript") ||
      text.includes("js")) {
    return `Exemple JavaScript :

const pseudo = "Developer";

function saluer(nom) {
  return "Bonjour " + nom;
}

console.log(saluer(pseudo));

JavaScript permet de rendre les pages web interactives.`;
  }

  if (text.includes("css")) {
    return `Exemple CSS :

body {
  background: #080f1c;
  color: white;
  font-family: Arial;
}

h1 {
  color: #54d4ff;
}

CSS contrôle l'apparence de tes pages web.`;
  }

  if (text.includes("idee") ||
      text.includes("idée") ||
      text.includes("projet")) {
    return `Voici quelques idées de projets :

1. Un gestionnaire de fichiers.
2. Un éditeur de code web.
3. Un tableau de bord personnel.
4. Un mini-jeu de stratégie.
5. Une encyclopédie interactive.
6. Un assistant de programmation.

Tu peux choisir un projet et le développer étape par étape.`;
  }

  if (text.includes("qui es-tu") ||
      text.includes("qui es tu")) {
    return "Je suis ORION AI, une interface d'assistant conçue pour la programmation, l'apprentissage, les idées et la productivité.\n\nMode actuel : démonstration locale.";
  }

  return `Message reçu :

"${prompt}"

ORION fonctionne actuellement en mode démonstration.

Pour obtenir de véritables réponses générées par une intelligence artificielle, configure un serveur API dans les paramètres.

Tu peux déjà utiliser les outils intégrés de la plateforme.`;
}

// ========================================
// SEND MESSAGE
// ========================================

async function sendMessage(text) {
  text = text.trim();

  if (!text || busy) return;

  if (!currentId || !getCurrentChat()) {
    createChat();
  }

  addMessage("user", text);
  $("messageInput").value = "";
  $("messageInput").style.height = "auto";

  busy = true;
  $("sendBtn").disabled = true;
  $("typing").classList.add("show");
  scrollBottom();

  try {
    let reply;

    if (endpoint.trim()) {
      const chat = getCurrentChat();

      const messages = chat.messages.map(message => ({
        role: message.role,
        content: message.content
      }));

      reply = await requestAI(messages);
    } else {
      await new Promise(resolve => setTimeout(resolve, 600));
      reply = localResponse(text);
    }

    addMessage("assistant", reply);

  } catch (error) {
    addMessage(
      "assistant",
      "Une erreur est survenue : " + error.message +
      "\n\nVérifie les paramètres de ton serveur API."
    );
  } finally {
    busy = false;
    $("sendBtn").disabled = false;
    $("typing").classList.remove("show");
  }
}

$("sendBtn").addEventListener("click", () => {
  sendMessage($("messageInput").value);
});

$("messageInput").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendMessage($("messageInput").value);
  }
});

$("messageInput").addEventListener("input", () => {
  const input = $("messageInput");
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 130) + "px";
});

$("clearInput").addEventListener("click", () => {
  $("messageInput").value = "";
  $("messageInput").focus();
});

document.querySelectorAll(".suggestion").forEach(button => {
  button.addEventListener("click", () => {
    sendMessage(button.dataset.prompt);
  });
});

// ========================================
// AI TOOLS
// ========================================

const toolDefinitions = {
  code: {
    title: "Code Generator",
    label: "Describe the program you want to create",
    placeholder: "Create a responsive navigation bar...",
    needsOption: true,
    prompt: "Génère un exemple de code "
  },

  review: {
    title: "Code Review",
    label: "Paste your code",
    placeholder: "Paste your code here...",
    needsOption: false
  },

  summary: {
    title: "Text Summarizer",
    label: "Text to summarize",
    placeholder: "Paste your text here...",
    needsOption: false
  },

  ideas: {
    title: "Idea Generator",
    label: "Describe your interests",
    placeholder: "I like programming and games...",
    needsOption: false
  },

  translate: {
    title: "Translator",
    label: "Text to translate",
    placeholder: "Enter your text...",
    needsOption: true
  },

  explain: {
    title: "Explain Anything",
    label: "What do you want to understand?",
    placeholder: "Explain how APIs work...",
    needsOption: false
  }
};

document.querySelectorAll("[data-tool]").forEach(button => {
  button.addEventListener("click", () => {
    openTool(button.dataset.tool);
  });
});

function openTool(name) {
  const definition = toolDefinitions[name];
  if (!definition) return;

  currentTool = name;

  $("toolWorkspace").classList.add("open");
  $("toolTitle").textContent = definition.title;
  $("toolLabel").textContent = definition.label;
  $("toolInput").placeholder = definition.placeholder;
  $("toolInput").value = "";

  $("toolControls").style.display =
    definition.needsOption ? "block" : "none";

  $("toolResult").style.display = "block";
  $("toolOutput").textContent = "Your result will appear here.";

  $("toolWorkspace").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

$("closeTool").addEventListener("click", () => {
  $("toolWorkspace").classList.remove("open");
});

function localTool(name, input, option) {
  switch (name) {

    case "code":
      return localCode(input, option);

    case "review":
      return localReview(input);

    case "summary":
      return localSummary(input);

    case "ideas":
      return localIdeas(input);

    case "translate":
      return "Le traducteur local nécessite une API de traduction pour effectuer une traduction fiable.\n\nConfigure ton serveur IA pour utiliser cet outil.";

    case "explain":
      return "Mode démonstration :\n\n" +
        input +
        "\n\nConfigure une API IA pour obtenir une explication détaillée et adaptée à ta demande.";

    default:
      return "Outil inconnu.";
  }
}

function localCode(description, language) {
  const examples = {
    javascript: `// JavaScript
function main() {
  console.log("Hello World");
}

main();`,

    python: `# Python
def main():
    print("Hello World")

main()`,

    html: `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <title>Mon projet</title>
</head>
<body>
  <h1>Hello World</h1>
</body>
</html>`,

    css: `body {
  background: #080f1c;
  color: white;
  font-family: Arial;
}`,

    cpp: `#include <iostream>
using namespace std;

int main() {
    cout << "Hello World" << endl;
    return 0;
}`
  };

  return "Objectif : " + description +
    "\nLangage : " + language +
    "\n\nExemple de départ :\n\n" + examples[language];
}

function localReview(code) {
  if (!code.trim()) return "Aucun code fourni.";

  const checks = [];

  checks.push("Longueur : " + code.length + " caractères.");

  if (code.includes("eval(")) {
    checks.push("Attention : eval() peut présenter des risques.");
  }

  if (code.includes("TODO")) {
    checks.push("Des éléments TODO restent à compléter.");
  }

  if (!code.includes("\n")) {
    checks.push("Le code tient sur une seule ligne.");
  }

  if (code.includes("console.log")) {
    checks.push("Des instructions console.log sont présentes.");
  }

  checks.push(
    "Analyse locale limitée : cette vérification ne remplace pas un audit complet."
  );

  return checks.join("\n\n");
}

function localSummary(text) {
  if (!text.trim()) return "Ajoute un texte à résumer.";

  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];

  return sentences.slice(0, 3).join(" ").trim() +
    "\n\nRésumé local simplifié. Une API IA peut produire une synthèse plus précise.";
}

function localIdeas(topic) {
  const subject = topic.trim() || "programmation";

  return `Idées de projets autour de ${subject} :

1. Un tableau de bord interactif.
2. Une bibliothèque de ressources.
3. Un gestionnaire de projets.
4. Une application de notes.
5. Un outil de visualisation.
6. Un jeu éducatif.
7. Un générateur de contenu.
8. Une plateforme communautaire.

Ces propositions sont des suggestions de départ.`;
}

// ========================================
// TOOL EXECUTION
// ========================================

$("executeTool").addEventListener("click", async () => {
  if (!currentTool) return;

  const input = $("toolInput").value.trim();

  if (!input) {
    $("toolOutput").textContent = "Please enter some content.";
    return;
  }

  const option = $("toolOption").value;
  const button = $("executeTool");

  button.disabled = true;
  button.textContent = "PROCESSING...";

  try {
    let result;

    if (endpoint.trim()) {
      const toolPrompt = toolPromptFor(currentTool, input, option);

      result = await requestAI([
        {
          role: "user",
          content: toolPrompt
        }
      ]);
    } else {
      await new Promise(resolve => setTimeout(resolve, 400));
      result = localTool(currentTool, input, option);
    }

    $("toolOutput").textContent = result;

  } catch (error) {
    $("toolOutput").textContent =
      "Error: " + error.message;

  } finally {
    button.disabled = false;
    button.textContent = "GENERATE →";
  }
});

function toolPromptFor(name, input, option) {
  const instructions = {
    code: "Generate clear, commented " + option +
      " code for this request: " + input,

    review: "Review this code for bugs, readability and security issues. Explain limitations. Code:\n" + input,

    summary: "Summarize this text accurately, preserving its main points:\n" + input,

    ideas: "Generate 10 original project ideas based on: " + input,

    translate: "Translate this text into " + option +
      " if option is a language, or ask for the target language if unclear. Text:\n" + input,

    explain: "Explain this topic clearly with examples: " + input
  };

  if (name === "translate") {
    return "Translate this text into French. Preserve its meaning:\n" + input;
  }

  return instructions[name];
}

$("copyToolResult").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(
      $("toolOutput").textContent
    );

    $("copyToolResult").textContent = "COPIED ✓";
  } catch {
    $("copyToolResult").textContent = "COPY FAILED";
  }
});

// ========================================
// PROMPT LIBRARY
// ========================================

const prompts = [
  {
    title: "Web Developer",
    description: "Create modern websites with HTML, CSS and JavaScript.",
    content: "Agis comme un professeur développeur web. Explique les étapes et crée un site responsive avec HTML CSS et JavaScript."
  },
  {
    title: "Python Teacher",
    description: "Learn Python with examples and exercises.",
    content: "Agis comme un professeur Python. Apprends-moi progressivement avec des exemples, des exercices et leurs corrections."
  },
  {
    title: "Debug Assistant",
    description: "Find and explain programming errors.",
    content: "Analyse ce code, identifie les erreurs possibles, explique-les et propose une version corrigée."
  },
  {
    title: "Project Architect",
    description: "Plan an application from scratch.",
    content: "Aide-moi à concevoir un projet logiciel. Définis son architecture, ses fichiers, ses fonctionnalités et les étapes de développement."
  },
  {
    title: "Study Assistant",
    description: "Understand difficult subjects.",
    content: "Explique-moi ce sujet progressivement avec des exemples simples et un petit exercice final."
  },
  {
    title: "Creative Thinker",
    description: "Discover new website and app ideas.",
    content: "Propose 15 idées originales de sites web ou d'applications, avec leurs fonctionnalités et leurs possibilités techniques."
  }
];

function renderPrompts() {
  const container = $("promptList");
  container.innerHTML = "";

  prompts.forEach(prompt => {
    const card = document.createElement("article");
    card.className = "prompt-card";

    const title = document.createElement("h3");
    title.textContent = prompt.title;

    const description = document.createElement("p");
    description.textContent = prompt.description;

    const button = document.createElement("button");
    button.textContent = "USE PROMPT →";

    button.addEventListener("click", () => {
      showPage("chat");
      $("messageInput").value = prompt.content;
      $("messageInput").focus();
    });

    card.append(title, description, button);
    container.appendChild(card);
  });
}

// ========================================
// HISTORY
// ========================================

function renderHistory(filter = "") {
  const container = $("historyList");
  container.innerHTML = "";

  const filtered = chats.filter(chat =>
    chat.title.toLowerCase().includes(filter.toLowerCase())
  );

  if (!filtered.length) {
    container.textContent = "No conversations found.";
    return;
  }

  filtered.forEach(chat => {
    const card = document.createElement("article");
    card.className = "history-card";

    const title = document.createElement("h3");
    title.textContent = chat.title;

    const date = document.createElement("p");
    date.textContent =
      new Date(chat.created).toLocaleString();

    const open = document.createElement("button");
    open.textContent = "OPEN";

    open.addEventListener("click", () => openChat(chat.id));

    const remove = document.createElement("button");
    remove.textContent = "DELETE";
    remove.style.marginLeft = "8px";
    remove.style.background = "#542638";

    remove.addEventListener("click", () => {
      deleteChat(chat.id);
    });

    card.append(title, date, open, remove);
    container.appendChild(card);
  });
}

$("historySearch").addEventListener("input", event => {
  renderHistory(event.target.value);
});

// ========================================
// SETTINGS
// ========================================

function loadSettings() {
  $("apiEndpoint").value = endpoint;
  $("apiModel").value = model;
  $("userName").value = profile;
  updateConnectionStatus();
}

$("saveSettings").addEventListener("click", () => {
  endpoint = $("apiEndpoint").value.trim();
  model = $("apiModel").value.trim();

  if (endpoint) {
    try {
      const url = new URL(endpoint);

      if (url.protocol !== "https:" &&
          url.hostname !== "localhost") {
        alert("Utilise une URL HTTPS.");
        return;
      }
    } catch {
      alert("Adresse API invalide.");
      return;
    }
  }

  localStorage.setItem(STORAGE.endpoint, endpoint);
  localStorage.setItem(STORAGE.model, model);

  updateConnectionStatus();
  alert("Configuration enregistrée.");
});

$("saveProfile").addEventListener("click", () => {
  profile = $("userName").value.trim() || "ORION USER";

  localStorage.setItem(STORAGE.profile, profile);
  alert("Profil enregistré.");
});

$("deleteAll").addEventListener("click", () => {
  if (!confirm("Supprimer toutes les conversations ?")) return;

  chats = [];
  currentId = null;

  persist();
  createChat();
  renderHistory();
});

// ========================================
// INITIALIZATION
// ========================================

function init() {
  renderPrompts();
  renderChats();
  renderHistory();
  loadSettings();

  if (!currentId || !getCurrentChat()) {
    createChat();
  } else {
    renderMessages();
  }
}

init();
