const state = {
  sessionId: null,
  model: "gemini-3.6-flash",
  pendingFiles: [],
  sending: false,
  sessionsCache: [],
  searchQuery: "",
  notesCache: [],
  activeNoteId: null,
  noteSaveTimer: null,
  todosCache: [],
};

const TEMPLATE_SUGGESTIONS = {
  news: {
    title: "Live AI News — Suggestions",
    items: [
      "Search recent AI news and summarize the top 3 headlines.",
      "What are the biggest tech & startup updates this week?",
      "Find recent news about Google Gemini and AI agents.",
    ],
  },
  notes: {
    title: "Create Local Note — Suggestions",
    items: [
      "Save a note titled 'My Ideas' with these points: ",
      "List all my saved notes.",
      "Read my note titled ",
    ],
  },
  todos: {
    title: "Manage To-Dos — Suggestions",
    items: [
      "Add a task to my to-do list: ",
      "Show my current to-do list.",
      "Mark task #1 as completed.",
    ],
  },
  coding: {
    title: "Code & Learn — Suggestions",
    items: [
      "Explain how Python async/await works with a simple example.",
      "Help me debug or review this code: ",
      "How do AI agents decide which tool to call?",
    ],
  },
  wiki: {
    title: "Wikipedia Deep Dive — Suggestions",
    items: [
      "Look up Wikipedia for Retrieval-Augmented Generation and summarize it.",
      "Search Wikipedia for ",
      "Explain the history of neural networks in simple terms.",
    ],
  },
  writing: {
    title: "Draft & Write — Suggestions",
    items: [
      "Write a clean email about ",
      "Summarize these bullet points into a short paragraph: ",
      "Proofread and polish this text: ",
    ],
  },
};

const els = {
  sidebar: document.getElementById("sidebar"),
  sidebarBackdrop: document.getElementById("sidebarBackdrop"),
  mobileMenuBtn: document.getElementById("mobileMenuBtn"),
  sessionList: document.getElementById("sessionList"),
  newChatBtn: document.getElementById("newChatBtn"),
  lightThemeBtn: document.getElementById("lightThemeBtn"),
  darkThemeBtn: document.getElementById("darkThemeBtn"),
  modelSelect: document.getElementById("modelSelect"),
  chatView: document.getElementById("chatView"),
  messagesContainer: document.getElementById("messagesContainer"),
  welcomeView: document.getElementById("welcomeView"),
  chatForm: document.getElementById("chatForm"),
  messageInput: document.getElementById("messageInput"),
  fileInput: document.getElementById("fileInput"),
  attachBtn: document.getElementById("attachBtn"),
  attachmentChips: document.getElementById("attachmentChips"),
  sendBtn: document.getElementById("sendBtn"),
  chatSearchInput: document.getElementById("chatSearchInput"),
  workspacePills: document.getElementById("workspacePills"),
  templateGrid: document.getElementById("templateGrid"),
  focusComposerBtn: document.getElementById("focusComposerBtn"),
  templateSuggestionsBox: document.getElementById("templateSuggestionsBox"),
  suggestionsTitle: document.getElementById("suggestionsTitle"),
  suggestionsList: document.getElementById("suggestionsList"),
  closeSuggestionsBtn: document.getElementById("closeSuggestionsBtn"),
  // Notes
  openNotesBtn: document.getElementById("openNotesBtn"),
  newNoteBtn: document.getElementById("newNoteBtn"),
  notesList: document.getElementById("notesList"),
  notepadView: document.getElementById("notepadView"),
  backToChatFromNotesBtn: document.getElementById("backToChatFromNotesBtn"),
  newNoteToolbarBtn: document.getElementById("newNoteToolbarBtn"),
  noteSaveStatus: document.getElementById("noteSaveStatus"),
  copyNoteBtn: document.getElementById("copyNoteBtn"),
  deleteNoteBtn: document.getElementById("deleteNoteBtn"),
  noteTitleInput: document.getElementById("noteTitleInput"),
  noteContentInput: document.getElementById("noteContentInput"),
  // To-Dos
  openTodosBtn: document.getElementById("openTodosBtn"),
  addTodoShortcutBtn: document.getElementById("addTodoShortcutBtn"),
  todoCountBadge: document.getElementById("todoCountBadge"),
  sidebarTodoPreview: document.getElementById("sidebarTodoPreview"),
  todosView: document.getElementById("todosView"),
  backToChatFromTodosBtn: document.getElementById("backToChatFromTodosBtn"),
  todosSummaryText: document.getElementById("todosSummaryText"),
  todoAddForm: document.getElementById("todoAddForm"),
  todoTaskInput: document.getElementById("todoTaskInput"),
  todoReminderInput: document.getElementById("todoReminderInput"),
  todoListContainer: document.getElementById("todoListContainer"),
};

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderMarkdownSafe(rawText) {
  const codeBlocks = [];
  let text = rawText.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push({ lang: lang || "text", code });
    return `\u0000CODEBLOCK_${idx}\u0000`;
  });

  text = escapeHtml(text);
  text = text.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  text = text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  );

  const lines = text.split("\n");
  const out = [];
  let inList = false;

  for (const line of lines) {
    if (line.startsWith("### ")) {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<h3>${line.slice(4)}</h3>`);
    } else if (line.startsWith("## ")) {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<h2>${line.slice(3)}</h2>`);
    } else if (line.startsWith("# ")) {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<h1>${line.slice(2)}</h1>`);
    } else if (/^[-*] /.test(line)) {
      if (!inList) { out.push("<ul>"); inList = true; }
      out.push(`<li>${line.slice(2)}</li>`);
    } else if (line.trim() === "") {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push("<br>");
    } else {
      if (inList) { out.push("</ul>"); inList = false; }
      out.push(`<p>${line}</p>`);
    }
  }
  if (inList) out.push("</ul>");

  let html = out.join("\n");
  html = html.replace(/\u0000CODEBLOCK_(\d+)\u0000/g, (_, idxStr) => {
    const block = codeBlocks[Number(idxStr)];
    const safeLang = escapeHtml(block.lang);
    const safeCode = escapeHtml(block.code);
    return (
      `<div class="code-block-wrap">` +
      `<div class="code-block-head"><span>${safeLang}</span>` +
      `<button type="button" class="copy-code-btn">Copy</button></div>` +
      `<pre><code>${safeCode}</code></pre></div>`
    );
  });
  return html;
}

async function api(url, options = {}) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `Request failed (${res.status})`);
  }
  return data;
}

function closeMobileSidebar() {
  els.sidebar.classList.remove("open");
  els.sidebarBackdrop.classList.add("hidden");
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.body.classList.toggle("dark-theme", isDark);
  els.lightThemeBtn.classList.toggle("active", !isDark);
  els.darkThemeBtn.classList.toggle("active", isDark);
  localStorage.setItem("naveee_theme", isDark ? "dark" : "light");
}

function showChatView() {
  els.notepadView.classList.add("hidden");
  els.todosView.classList.add("hidden");
  els.chatView.classList.remove("hidden");
  state.activeNoteId = null;
  renderNotesList();
}

function showNotepadView() {
  els.chatView.classList.add("hidden");
  els.todosView.classList.add("hidden");
  els.notepadView.classList.remove("hidden");
}

function showTodosView() {
  els.chatView.classList.add("hidden");
  els.notepadView.classList.add("hidden");
  els.todosView.classList.remove("hidden");
  state.activeNoteId = null;
  renderNotesList();
}

async function loadConfig() {
  const cfg = await api("/api/config");
  state.model = cfg.default_model;
  els.modelSelect.innerHTML = "";
  for (const modelName of cfg.available_models) {
    const opt = document.createElement("option");
    opt.value = modelName;
    opt.textContent = modelName;
    if (modelName === cfg.default_model) opt.selected = true;
    els.modelSelect.appendChild(opt);
  }
}

/* ---------- Chat Sessions ---------- */
function renderSessionList() {
  const query = state.searchQuery.trim().toLowerCase();
  const filtered = state.sessionsCache.filter((s) =>
    !query || (s.title || "New Chat").toLowerCase().includes(query)
  );

  els.sessionList.innerHTML = "";
  if (!filtered.length) {
    els.sessionList.innerHTML = `<div class="empty-hint">No matching chats</div>`;
    return;
  }

  for (const s of filtered) {
    const row = document.createElement("div");
    row.className = "session-item" + (s.id === state.sessionId ? " active" : "");

    const title = document.createElement("span");
    title.className = "session-title";
    title.textContent = s.title || "New Chat";
    row.appendChild(title);

    const del = document.createElement("button");
    del.type = "button";
    del.className = "delete-item-btn";
    del.title = "Delete chat";
    del.textContent = "x";
    del.addEventListener("click", async (e) => {
      e.stopPropagation();
      await api(`/api/sessions/${s.id}`, { method: "DELETE" });
      if (state.sessionId === s.id) {
        state.sessionId = null;
      }
      await initOrSelectSession();
    });
    row.appendChild(del);

    row.addEventListener("click", async () => {
      await flushPendingNoteSave();
      showChatView();
      await selectSession(s.id);
      closeMobileSidebar();
    });
    els.sessionList.appendChild(row);
  }
}

async function refreshSessions() {
  const data = await api("/api/sessions");
  state.sessionsCache = data.sessions || [];
  renderSessionList();
  return state.sessionsCache;
}

async function initOrSelectSession() {
  const sessions = await refreshSessions();
  if (state.sessionId && sessions.some((s) => s.id === state.sessionId)) {
    await selectSession(state.sessionId);
  } else if (sessions.length > 0) {
    await selectSession(sessions[0].id);
  } else {
    await createNewChat();
  }
}

async function createNewChat() {
  await flushPendingNoteSave();
  showChatView();
  const data = await api("/api/sessions", { method: "POST" });
  state.sessionId = data.session.id;
  await refreshSessions();
  renderMessages([]);
}

async function selectSession(sessionId) {
  state.sessionId = sessionId;
  const data = await api(`/api/sessions/${sessionId}`);
  renderSessionList();
  renderMessages(data.session.messages || []);
}

function renderMessages(messages) {
  els.messagesContainer.innerHTML = "";
  if (!messages.length) {
    els.messagesContainer.appendChild(els.welcomeView);
    els.welcomeView.style.display = "flex";
    return;
  }
  for (const msg of messages) {
    appendMessageBubble(msg);
  }
  els.messagesContainer.scrollTop = els.messagesContainer.scrollHeight;
}

function appendMessageBubble(msg, isError = false) {
  if (els.welcomeView.parentNode === els.messagesContainer) {
    els.messagesContainer.removeChild(els.welcomeView);
  }

  const row = document.createElement("div");
  row.className = `msg-row ${msg.role}`;

  const bubble = document.createElement("div");
  bubble.className = "msg-bubble" + (isError ? " error-bubble" : "");

  if (msg.role === "user") {
    bubble.textContent = msg.text || "";
    if (msg.attachments && msg.attachments.length) {
      const meta = document.createElement("div");
      meta.className = "msg-meta";
      for (const name of msg.attachments) {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = `Attached: ${name}`;
        meta.appendChild(chip);
      }
      bubble.appendChild(meta);
    }
  } else {
    bubble.innerHTML = renderMarkdownSafe(msg.text || "");
    bubble.querySelectorAll(".copy-code-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.closest(".code-block-wrap").querySelector("code").textContent;
        navigator.clipboard.writeText(code);
        btn.textContent = "Copied!";
        setTimeout(() => { btn.textContent = "Copy"; }, 1200);
      });
    });

    const hasTools = msg.tools_used && msg.tools_used.length > 0;
    const hasSources = msg.sources && msg.sources.length > 0;
    if (hasTools || hasSources) {
      const meta = document.createElement("div");
      meta.className = "msg-meta";
      if (hasTools) {
        for (const toolName of msg.tools_used) {
          const chip = document.createElement("span");
          chip.className = "chip tool-chip";
          chip.textContent = `Tool: ${toolName}`;
          meta.appendChild(chip);
        }
      }
      if (hasSources) {
        for (const src of msg.sources.slice(0, 6)) {
          const link = document.createElement("a");
          link.className = "chip";
          link.href = src.url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = src.title;
          meta.appendChild(link);
        }
      }
      bubble.appendChild(meta);
    }
  }

  row.appendChild(bubble);
  els.messagesContainer.appendChild(row);
  els.messagesContainer.scrollTop = els.messagesContainer.scrollHeight;
  return row;
}

function appendThinkingBubble() {
  if (els.welcomeView.parentNode === els.messagesContainer) {
    els.messagesContainer.removeChild(els.welcomeView);
  }
  const row = document.createElement("div");
  row.className = "msg-row assistant";
  const bubble = document.createElement("div");
  bubble.className = "msg-bubble thinking-bubble";
  bubble.innerHTML = `<span class="thinking-dot" aria-hidden="true"></span><span>Thinking...</span>`;
  row.appendChild(bubble);
  els.messagesContainer.appendChild(row);
  els.messagesContainer.scrollTop = els.messagesContainer.scrollHeight;
  return row;
}

/* ---------- Notes (Notepad) ---------- */
function renderNotesList() {
  els.notesList.innerHTML = "";
  if (!state.notesCache.length) {
    els.notesList.innerHTML = `<div class="empty-hint">No notes yet</div>`;
    return;
  }

  for (const note of state.notesCache) {
    const row = document.createElement("div");
    row.className = "note-item" + (note.id === state.activeNoteId ? " active" : "");

    const title = document.createElement("span");
    title.className = "note-item-title";
    title.textContent = note.title || "Untitled Note";
    row.appendChild(title);

    const del = document.createElement("button");
    del.type = "button";
    del.className = "delete-item-btn";
    del.title = "Delete note";
    del.textContent = "x";
    del.addEventListener("click", async (e) => {
      e.stopPropagation();
      await deleteNoteById(note.id);
    });
    row.appendChild(del);

    row.addEventListener("click", async () => {
      await openNoteInEditor(note.id);
      closeMobileSidebar();
    });
    els.notesList.appendChild(row);
  }
}

async function refreshNotes() {
  const data = await api("/api/notes");
  state.notesCache = data.notes || [];
  renderNotesList();
}

async function createNewNote() {
  await flushPendingNoteSave();
  const data = await api("/api/notes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Untitled Note", content: "" }),
  });
  await refreshNotes();
  await openNoteInEditor(data.note.id);
  els.noteTitleInput.select();
  closeMobileSidebar();
}

async function openNotesWorkspace() {
  if (state.notesCache.length) {
    await openNoteInEditor(state.notesCache[0].id);
  } else {
    await createNewNote();
  }
  closeMobileSidebar();
}

async function openNoteInEditor(noteId) {
  await flushPendingNoteSave();
  const note = state.notesCache.find((n) => n.id === noteId);
  if (!note) return;
  state.activeNoteId = note.id;
  els.noteTitleInput.value = note.title || "";
  els.noteContentInput.value = note.content || "";
  els.noteSaveStatus.textContent = "Saved";
  showNotepadView();
  renderNotesList();
  els.noteContentInput.focus();
}

async function saveActiveNoteNow() {
  if (!state.activeNoteId) return;
  const noteId = state.activeNoteId;
  const title = els.noteTitleInput.value.trim() || "Untitled Note";
  const content = els.noteContentInput.value;
  els.noteSaveStatus.textContent = "Saving...";
  try {
    const data = await api(`/api/notes/${encodeURIComponent(noteId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, content }),
    });
    const idx = state.notesCache.findIndex((n) => n.id === noteId);
    if (idx !== -1) {
      state.notesCache[idx] = data.note;
    }
    els.noteSaveStatus.textContent = "Saved";
    renderNotesList();
  } catch (err) {
    els.noteSaveStatus.textContent = "Save failed";
  }
}

function scheduleNoteAutoSave() {
  if (!state.activeNoteId) return;
  els.noteSaveStatus.textContent = "Saving...";
  if (state.noteSaveTimer) {
    clearTimeout(state.noteSaveTimer);
  }
  state.noteSaveTimer = setTimeout(() => {
    state.noteSaveTimer = null;
    saveActiveNoteNow();
  }, 350);
}

async function flushPendingNoteSave() {
  if (state.noteSaveTimer) {
    clearTimeout(state.noteSaveTimer);
    state.noteSaveTimer = null;
    await saveActiveNoteNow();
  }
}

async function deleteNoteById(noteId) {
  if (state.noteSaveTimer) {
    clearTimeout(state.noteSaveTimer);
    state.noteSaveTimer = null;
  }
  await api(`/api/notes/${encodeURIComponent(noteId)}`, { method: "DELETE" });
  if (state.activeNoteId === noteId) {
    state.activeNoteId = null;
    showChatView();
  }
  await refreshNotes();
}

/* ---------- To-Do List / Task Manager ---------- */
function renderSidebarTodoPreview() {
  const pending = state.todosCache.filter((t) => !t.done);
  els.todoCountBadge.textContent = String(pending.length);
  els.sidebarTodoPreview.innerHTML = "";

  if (!pending.length) {
    els.sidebarTodoPreview.innerHTML = `<div class="empty-hint">No pending tasks</div>`;
    return;
  }

  for (const item of pending.slice(0, 3)) {
    const row = document.createElement("div");
    row.className = "sidebar-todo-row";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = false;
    cb.addEventListener("click", (e) => e.stopPropagation());
    cb.addEventListener("change", async () => {
      await api(`/api/todos/${encodeURIComponent(item.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: true }),
      });
      await refreshTodos();
    });
    row.appendChild(cb);

    const title = document.createElement("span");
    title.className = "sidebar-todo-title";
    title.textContent = item.task;
    row.appendChild(title);

    row.addEventListener("click", async () => {
      await flushPendingNoteSave();
      showTodosView();
      closeMobileSidebar();
    });
    els.sidebarTodoPreview.appendChild(row);
  }

  if (pending.length > 3) {
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "sidebar-todo-more";
    moreBtn.textContent = `+ ${pending.length - 3} more tasks...`;
    moreBtn.addEventListener("click", async () => {
      await flushPendingNoteSave();
      showTodosView();
      closeMobileSidebar();
    });
    els.sidebarTodoPreview.appendChild(moreBtn);
  }
}

function renderTodosBoard() {
  const pending = state.todosCache.filter((t) => !t.done);
  const completed = state.todosCache.filter((t) => t.done);
  els.todosSummaryText.textContent = `${pending.length} pending · ${completed.length} completed`;
  els.todoListContainer.innerHTML = "";

  if (!state.todosCache.length) {
    els.todoListContainer.innerHTML = `<div class="empty-hint">Your to-do list is empty. Add your first task above!</div>`;
    return;
  }

  const buildTodoElement = (item) => {
    const row = document.createElement("div");
    row.className = "todo-item" + (item.done ? " done" : "");

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.className = "todo-checkbox";
    cb.checked = Boolean(item.done);
    cb.ariaLabel = `Mark "${item.task}" complete`;
    cb.addEventListener("change", async () => {
      await api(`/api/todos/${encodeURIComponent(item.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: cb.checked }),
      });
      await refreshTodos();
    });
    row.appendChild(cb);

    const body = document.createElement("div");
    body.className = "todo-body";

    const textEl = document.createElement("span");
    textEl.className = "todo-text";
    textEl.textContent = item.task;
    body.appendChild(textEl);

    if (item.reminder) {
      const remEl = document.createElement("span");
      remEl.className = "todo-reminder";
      remEl.textContent = `Reminder: ${item.reminder}`;
      body.appendChild(remEl);
    }
    row.appendChild(body);

    const actions = document.createElement("div");
    actions.className = "todo-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "tiny-btn";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => {
      const taskInput = document.createElement("input");
      taskInput.type = "text";
      taskInput.className = "todo-edit-input";
      taskInput.value = item.task;

      const remInput = document.createElement("input");
      remInput.type = "text";
      remInput.className = "todo-edit-input";
      remInput.placeholder = "Reminder...";
      remInput.value = item.reminder || "";

      const saveEditBtn = document.createElement("button");
      saveEditBtn.type = "button";
      saveEditBtn.className = "tiny-btn";
      saveEditBtn.textContent = "Save";

      body.innerHTML = "";
      body.appendChild(taskInput);
      body.appendChild(remInput);
      body.appendChild(saveEditBtn);
      taskInput.focus();

      const commitEdit = async () => {
        const newText = taskInput.value.trim();
        const newRem = remInput.value.trim();
        if (newText) {
          await api(`/api/todos/${encodeURIComponent(item.id)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ task: newText, reminder: newRem }),
          });
        }
        await refreshTodos();
      };

      saveEditBtn.addEventListener("click", commitEdit);
      taskInput.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") { ev.preventDefault(); commitEdit(); }
        if (ev.key === "Escape") { renderTodosBoard(); }
      });
      remInput.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") { ev.preventDefault(); commitEdit(); }
        if (ev.key === "Escape") { renderTodosBoard(); }
      });
    });
    actions.appendChild(editBtn);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "tiny-btn danger";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", async () => {
      await api(`/api/todos/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      await refreshTodos();
    });
    actions.appendChild(delBtn);

    row.appendChild(actions);
    return row;
  };

  if (pending.length) {
    const label = document.createElement("div");
    label.className = "todo-group-label";
    label.textContent = `Pending (${pending.length})`;
    els.todoListContainer.appendChild(label);
    pending.forEach((item) => els.todoListContainer.appendChild(buildTodoElement(item)));
  }

  if (completed.length) {
    const label = document.createElement("div");
    label.className = "todo-group-label";
    label.textContent = `Completed (${completed.length})`;
    els.todoListContainer.appendChild(label);
    completed.forEach((item) => els.todoListContainer.appendChild(buildTodoElement(item)));
  }
}

async function refreshTodos() {
  const data = await api("/api/todos");
  state.todosCache = data.todos || [];
  renderSidebarTodoPreview();
  renderTodosBoard();
}

/* ---------- Templates & Composer ---------- */
function closeTemplateSuggestions() {
  els.templateSuggestionsBox.classList.add("hidden");
  els.templateGrid.querySelectorAll(".template-card").forEach((c) => c.classList.remove("selected"));
}

function filterTemplates(ws) {
  closeTemplateSuggestions();
  els.workspacePills.querySelectorAll(".ws-pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.ws === ws);
  });
  els.templateGrid.querySelectorAll(".template-card").forEach((card) => {
    const groups = (card.dataset.ws || "").split(" ");
    const show = ws === "all" ? groups.includes("all") : groups.includes(ws);
    card.classList.toggle("hidden-card", !show);
  });
}

function openTemplateSuggestions(card) {
  const key = card.dataset.template;
  const group = TEMPLATE_SUGGESTIONS[key];
  if (!group) return;

  els.templateGrid.querySelectorAll(".template-card").forEach((c) => {
    c.classList.toggle("selected", c === card);
  });

  els.suggestionsTitle.textContent = group.title;
  els.suggestionsList.innerHTML = "";
  for (const suggestion of group.items) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "suggestion-chip";
    btn.textContent = suggestion;
    btn.addEventListener("click", () => {
      els.messageInput.value = suggestion;
      els.messageInput.style.height = "auto";
      els.messageInput.style.height = Math.min(els.messageInput.scrollHeight, 170) + "px";
      els.messageInput.focus();
    });
    els.suggestionsList.appendChild(btn);
  }

  els.templateSuggestionsBox.classList.remove("hidden");
  els.messageInput.focus();
}

function renderPendingFiles() {
  els.attachmentChips.innerHTML = "";
  state.pendingFiles.forEach((file, idx) => {
    const chip = document.createElement("span");
    chip.className = "attach-chip";
    chip.textContent = file.name;
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "x";
    removeBtn.addEventListener("click", () => {
      state.pendingFiles.splice(idx, 1);
      renderPendingFiles();
    });
    chip.appendChild(removeBtn);
    els.attachmentChips.appendChild(chip);
  });
}

async function sendCurrentMessage() {
  if (state.sending) return;
  const text = els.messageInput.value.trim();
  if (!text && state.pendingFiles.length === 0) return;

  if (!state.sessionId) {
    await createNewChat();
  }

  state.sending = true;
  els.sendBtn.disabled = true;

  const attachmentNames = state.pendingFiles.map((f) => f.name);
  appendMessageBubble({ role: "user", text, attachments: attachmentNames });

  const form = new FormData();
  form.append("session_id", state.sessionId);
  form.append("message", text);
  form.append("mode", "tools");
  form.append("model", state.model);
  for (const f of state.pendingFiles) {
    form.append("files", f);
  }

  els.messageInput.value = "";
  els.messageInput.style.height = "auto";
  state.pendingFiles = [];
  renderPendingFiles();

  const thinkingRow = appendThinkingBubble();

  try {
    const data = await api("/api/chat", { method: "POST", body: form });
    thinkingRow.remove();
    appendMessageBubble(data.reply);
    await Promise.all([refreshSessions(), refreshNotes(), refreshTodos()]);
  } catch (err) {
    thinkingRow.remove();
    appendMessageBubble({ role: "assistant", text: `Error: ${err.message}` }, true);
  } finally {
    state.sending = false;
    els.sendBtn.disabled = false;
    els.messageInput.focus();
  }
}

/* ---------- Event Bindings ---------- */
els.mobileMenuBtn.addEventListener("click", () => {
  els.sidebar.classList.toggle("open");
  els.sidebarBackdrop.classList.toggle("hidden");
});
els.sidebarBackdrop.addEventListener("click", closeMobileSidebar);

els.newChatBtn.addEventListener("click", async () => {
  await createNewChat();
  closeMobileSidebar();
});

els.lightThemeBtn.addEventListener("click", () => applyTheme("light"));
els.darkThemeBtn.addEventListener("click", () => applyTheme("dark"));

els.modelSelect.addEventListener("change", (e) => {
  state.model = e.target.value;
});

els.workspacePills.querySelectorAll(".ws-pill").forEach((btn) => {
  btn.addEventListener("click", () => filterTemplates(btn.dataset.ws));
});

els.chatSearchInput.addEventListener("input", (e) => {
  state.searchQuery = e.target.value;
  renderSessionList();
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    els.chatSearchInput.focus();
  }
});

// Notes bindings
els.openNotesBtn.addEventListener("click", openNotesWorkspace);
els.newNoteBtn.addEventListener("click", createNewNote);
els.newNoteToolbarBtn.addEventListener("click", createNewNote);
els.backToChatFromNotesBtn.addEventListener("click", async () => {
  await flushPendingNoteSave();
  showChatView();
});
els.noteTitleInput.addEventListener("input", scheduleNoteAutoSave);
els.noteContentInput.addEventListener("input", scheduleNoteAutoSave);
els.noteTitleInput.addEventListener("blur", flushPendingNoteSave);
els.noteContentInput.addEventListener("blur", flushPendingNoteSave);
els.copyNoteBtn.addEventListener("click", async () => {
  const full = `${els.noteTitleInput.value}\n\n${els.noteContentInput.value}`.trim();
  await navigator.clipboard.writeText(full);
  els.copyNoteBtn.textContent = "Copied!";
  setTimeout(() => { els.copyNoteBtn.textContent = "Copy Text"; }, 1200);
});
els.deleteNoteBtn.addEventListener("click", async () => {
  if (state.activeNoteId) {
    await deleteNoteById(state.activeNoteId);
  }
});

// To-Do bindings
els.openTodosBtn.addEventListener("click", async () => {
  await flushPendingNoteSave();
  showTodosView();
  closeMobileSidebar();
});
els.addTodoShortcutBtn.addEventListener("click", async () => {
  await flushPendingNoteSave();
  showTodosView();
  els.todoTaskInput.focus();
  closeMobileSidebar();
});
els.backToChatFromTodosBtn.addEventListener("click", showChatView);
els.todoAddForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const task = els.todoTaskInput.value.trim();
  const reminder = els.todoReminderInput.value.trim();
  if (!task) return;
  await api("/api/todos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ task, reminder }),
  });
  els.todoTaskInput.value = "";
  els.todoReminderInput.value = "";
  await refreshTodos();
});

// Templates & Chat bindings
els.closeSuggestionsBtn.addEventListener("click", closeTemplateSuggestions);
els.focusComposerBtn.addEventListener("click", () => els.messageInput.focus());
document.querySelectorAll(".template-card").forEach((card) => {
  card.addEventListener("click", () => openTemplateSuggestions(card));
});

els.attachBtn.addEventListener("click", () => els.fileInput.click());
els.fileInput.addEventListener("change", (e) => {
  state.pendingFiles.push(...Array.from(e.target.files || []));
  els.fileInput.value = "";
  renderPendingFiles();
});

els.messageInput.addEventListener("input", () => {
  els.messageInput.style.height = "auto";
  els.messageInput.style.height = Math.min(els.messageInput.scrollHeight, 170) + "px";
});

els.messageInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendCurrentMessage();
  }
});

els.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  sendCurrentMessage();
});

(async () => {
  applyTheme(localStorage.getItem("naveee_theme") || "light");
  filterTemplates("all");
  await loadConfig();
  await Promise.all([initOrSelectSession(), refreshNotes(), refreshTodos()]);
})();
