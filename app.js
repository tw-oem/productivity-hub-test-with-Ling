(() => {
  "use strict";

  const STORAGE_KEYS = {
    todos: "todos",
    pomodoro: "pomodoroState",
    notes: "notesMarkdown",
  };

  const POMODORO_MESSAGES = {
    readyWork: "\u6E96\u5099\u958B\u59CB\u5C08\u6CE8\u6642\u6BB5\u3002",
    readyBreak: "\u6E96\u5099\u9032\u5165\u4F11\u606F\u6642\u6BB5\u3002",
    activeWork: "\u5C08\u6CE8\u4E2D\uFF0C\u52A0\u6CB9\uFF01",
    activeBreak: "\u6B63\u5728\u4F11\u606F\uFF0C\u653E\u9B06\u4E00\u4E0B\u3002",
    paused: "\u5DF2\u66AB\u505C\u8A08\u6642\u3002",
    finishedWork: "\u5C08\u6CE8\u6642\u6BB5\u7D50\u675F\uFF0C\u4F11\u606F\u4E00\u4E0B\u5427\uFF01",
    finishedBreak: "\u4F11\u606F\u6642\u9593\u7D50\u675F\uFF0C\u6E96\u5099\u518D\u5C08\u6CE8\u3002",
  };

  const BASE_TITLE = document.title || "Productivity Hub";
  const POMODORO_TITLE_LABELS = { work: "\u5C08\u6CE8", break: "\u4F11\u606F" };

  const MARKDOWN_PLACEHOLDER_HTML = "<p class=\"notes__placeholder\">\u004D\u0061\u0072\u006B\u0064\u006F\u0077\u006E\u0020\u5167\u5BB9\u6703\u5373\u6642\u986F\u793A\u5728\u9019\u88E1\u3002</p>";
  const MARKDOWN_SAVE_DEBOUNCE = 300;

  const state = {
    todos: [],
    pomodoro: {
      mode: "work",
      durations: {
        work: 25 * 60 * 1000,
        break: 5 * 60 * 1000,
      },
      remainingMs: 25 * 60 * 1000,
      isRunning: false,
      lastTick: null,
      timerId: null,
      status: POMODORO_MESSAGES.readyWork,
    },
    notes: {
      saveTimer: null,
    },
  };

  const elements = {
    todo: {
      form: document.querySelector(".todo__form"),
      input: document.getElementById("todo-input"),
      list: document.querySelector(".todo__list"),
      counter: document.querySelector(".todo__counter"),
    },
    pomodoro: {
      container: document.querySelector(".pomodoro-card"),
      modes: Array.from(document.querySelectorAll(".pomodoro__modes .pill")),
      time: document.querySelector(".pomodoro__time"),
      status: document.querySelector(".pomodoro__status"),
      startButton: document.querySelector("[data-control=\"start\"]"),
      pauseButton: document.querySelector("[data-control=\"pause\"]"),
      resetButton: document.querySelector("[data-control=\"reset\"]"),
      timeWrapper: document.querySelector(".pomodoro__display"),
    },
    notes: {
      textarea: document.getElementById("md-input"),
      preview: document.querySelector(".notes__preview"),
    },
  };

  function init() {
    initTodoModule();
    initPomodoroModule();
    initMarkdownModule();
    console.log("Modules ready.");
  }

  function initTodoModule() {
    const { form, list } = elements.todo;

    if (!form || !list) {
      console.warn("Todo module elements missing.");
      return;
    }

    state.todos = loadTodos();
    renderTodos();

    form.addEventListener("submit", handleTodoSubmit);
    list.addEventListener("change", handleTodoListChange);
    list.addEventListener("click", handleTodoListClick);
  }

  function handleTodoSubmit(event) {
    event.preventDefault();
    const { input } = elements.todo;
    if (!input) {
      return;
    }

    const value = input.value.trim();
    if (!value) {
      input.focus();
      return;
    }

    addTodo(value);
    input.value = "";
    input.focus();
  }

  function handleTodoListChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || !target.classList.contains("todo__checkbox")) {
      return;
    }

    const item = target.closest(".todo__item");
    if (!item) {
      return;
    }

    const todoId = item.dataset.id;
    if (!todoId) {
      return;
    }

    toggleTodo(todoId, target.checked);
  }

  function handleTodoListClick(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }

    if (target.classList.contains("todo__remove")) {
      const item = target.closest(".todo__item");
      if (!item) {
        return;
      }

      const todoId = item.dataset.id;
      if (!todoId) {
        return;
      }

      removeTodo(todoId);
    }
  }

  function addTodo(text) {
    const newTodo = {
      id: createId(),
      text,
      done: false,
      createdAt: Date.now(),
    };

    state.todos.unshift(newTodo);
    persistTodos();
    renderTodos();
  }

  function toggleTodo(id, shouldComplete) {
    const todo = state.todos.find((item) => item.id === id);
    if (!todo) {
      return;
    }

    todo.done = typeof shouldComplete === "boolean" ? shouldComplete : !todo.done;
    persistTodos();
    renderTodos();
  }

  function removeTodo(id) {
    const next = state.todos.filter((item) => item.id !== id);
    if (next.length === state.todos.length) {
      return;
    }

    state.todos = next;
    persistTodos();
    renderTodos();
  }

  function renderTodos() {
    const { list } = elements.todo;
    if (!list) {
      return;
    }

    list.innerHTML = "";

    if (!state.todos.length) {
      const empty = document.createElement("li");
      empty.className = "todo__empty";
      empty.textContent = "\u76EE\u524D\u6C92\u6709\u5F85\u8FA6\u4E8B\u9805\uFF0C\u958B\u59CB\u65B0\u589E\u4E00\u9805\u5427\uFF01";
      list.append(empty);
      updateTodoCounter();
      return;
    }

    const fragment = document.createDocumentFragment();

    state.todos.forEach((todo) => {
      fragment.append(createTodoItemElement(todo));
    });

    list.append(fragment);
    updateTodoCounter();
  }

  function createTodoItemElement(todo) {
    const item = document.createElement("li");
    item.className = `todo__item${todo.done ? " todo__item--done" : ""}`;
    item.dataset.id = todo.id;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "todo__checkbox";
    checkbox.checked = todo.done;
    checkbox.setAttribute("aria-label", `\u6A19\u8A18\u300C${todo.text}\u300D\u70BA\u5B8C\u6210`);

    const content = document.createElement("div");
    content.className = "todo__content";

    const text = document.createElement("p");
    text.className = `todo__text${todo.done ? " todo__text--done" : ""}`;
    text.textContent = todo.text;
    content.append(text);

    if (todo.createdAt) {
      const meta = document.createElement("time");
      meta.className = "todo__meta";
      const createdDate = new Date(todo.createdAt);
      meta.dateTime = createdDate.toISOString();
      meta.textContent = createdDate.toLocaleString();
      content.append(meta);
    }

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "todo__remove";
    removeBtn.setAttribute("aria-label", `\u522A\u9664\u300C${todo.text}\u300D`);
    removeBtn.textContent = "\u522A\u9664";

    item.append(checkbox, content, removeBtn);
    return item;
  }

  function updateTodoCounter() {
    const { counter } = elements.todo;
    if (!counter) {
      return;
    }

    const remaining = state.todos.reduce((count, todo) => (todo.done ? count : count + 1), 0);

    if (remaining === 0) {
      counter.innerHTML = "\u5168\u90E8\u5B8C\u6210\u0020\u003C\u0073\u0074\u0072\u006F\u006E\u0067\u003E\uD83C\uDF89\u003C\u002F\u0073\u0074\u0072\u006F\u006E\u0067\u003E";
    } else {
      counter.innerHTML = `\u5269\u9918\u0020\u003C\u0073\u0074\u0072\u006F\u006E\u0067\u003E${remaining}\u003C\u002F\u0073\u0074\u0072\u006F\u006E\u0067\u003E\u0020\u4EF6`;
    }

    counter.setAttribute("data-remaining", String(remaining));
  }

  function loadTodos() {
    try {
      const rawValue = localStorage.getItem(STORAGE_KEYS.todos);
      if (!rawValue) {
        return [];
      }

      const parsed = JSON.parse(rawValue);
      if (!Array.isArray(parsed)) {
        return [];
      }

      return parsed.map(normalizeTodo).filter((item) => item !== null);
    } catch (error) {
      console.warn("Failed to load todos from localStorage:", error);
      return [];
    }
  }

  function normalizeTodo(candidate) {
    if (!candidate || typeof candidate !== "object") {
      return null;
    }

    const text = typeof candidate.text === "string" ? candidate.text.trim() : "";
    if (!text) {
      return null;
    }

    return {
      id: typeof candidate.id === "string" && candidate.id ? candidate.id : createId(),
      text,
      done: Boolean(candidate.done),
      createdAt: typeof candidate.createdAt === "number" ? candidate.createdAt : Date.now(),
    };
  }

  function persistTodos() {
    try {
      localStorage.setItem(STORAGE_KEYS.todos, JSON.stringify(state.todos));
    } catch (error) {
      console.warn("Failed to save todos to localStorage:", error);
    }
  }

  function createId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }

    return `todo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function initPomodoroModule() {
    const { container, time, status, startButton, pauseButton, resetButton } = elements.pomodoro;

    if (!container || !time || !status || !startButton || !pauseButton || !resetButton) {
      console.warn("Pomodoro module elements missing.");
      return;
    }

    const restoredState = loadPomodoroState();
    if (restoredState) {
      state.pomodoro.mode = restoredState.mode;
      state.pomodoro.remainingMs = restoredState.remainingMs;
      state.pomodoro.status = restoredState.wasPaused
        ? POMODORO_MESSAGES.paused
        : getReadyStatus(restoredState.mode);
    } else {
      state.pomodoro.status = getReadyStatus(state.pomodoro.mode);
    }

    updatePomodoroUI();

    elements.pomodoro.modes.forEach((button) => {
      button.addEventListener("click", () => handlePomodoroModeChange(button.dataset.mode));
    });

    startButton.addEventListener("click", startPomodoro);
    pauseButton.addEventListener("click", pausePomodoro);
    resetButton.addEventListener("click", resetPomodoro);
    document.addEventListener("visibilitychange", handlePomodoroVisibilityChange);
    window.addEventListener("beforeunload", handleBeforeUnload);

    if (restoredState && restoredState.shouldComplete) {
      completePomodoroSession();
    } else if (restoredState && restoredState.resumeRunning) {
      startPomodoro();
    } else {
      persistPomodoroState();
    }
  }

  function handleBeforeUnload() {
    persistPomodoroState();
    const { textarea } = elements.notes;
    if (textarea) {
      persistMarkdownNotes(textarea.value);
    }
  }

  function handlePomodoroModeChange(mode) {
    if (!mode || !(mode in state.pomodoro.durations)) {
      return;
    }

    if (mode === state.pomodoro.mode) {
      resetPomodoro();
      return;
    }

    switchPomodoroMode(mode);
  }

  function startPomodoro() {
    if (state.pomodoro.isRunning) {
      return;
    }

    if (state.pomodoro.remainingMs <= 0) {
      state.pomodoro.remainingMs = state.pomodoro.durations[state.pomodoro.mode];
    }

    state.pomodoro.isRunning = true;
    state.pomodoro.lastTick = Date.now();
    state.pomodoro.timerId = window.setInterval(handlePomodoroTick, 1000);
    setPomodoroStatus(getActiveStatus(state.pomodoro.mode));
    updatePomodoroUI();
    persistPomodoroState();
  }

  function pausePomodoro() {
    if (!state.pomodoro.isRunning) {
      return;
    }

    stopPomodoroTimer();
    setPomodoroStatus(POMODORO_MESSAGES.paused);
    updatePomodoroUI();
    persistPomodoroState();
  }

  function resetPomodoro() {
    stopPomodoroTimer();
    state.pomodoro.remainingMs = state.pomodoro.durations[state.pomodoro.mode];
    setPomodoroStatus(getReadyStatus(state.pomodoro.mode));
    updatePomodoroUI();
    persistPomodoroState();
  }

  function switchPomodoroMode(mode, options = {}) {
    const duration = state.pomodoro.durations[mode];
    if (!duration) {
      return;
    }

    stopPomodoroTimer();
    state.pomodoro.mode = mode;
    state.pomodoro.remainingMs = duration;

    setPomodoroStatus(getReadyStatus(mode));
    updatePomodoroUI();
    persistPomodoroState();

    if (options.autoStart) {
      startPomodoro();
    }
  }

  function handlePomodoroTick() {
    const now = Date.now();
    if (!state.pomodoro.lastTick) {
      state.pomodoro.lastTick = now;
      return;
    }

    const elapsed = now - state.pomodoro.lastTick;
    state.pomodoro.lastTick = now;

    state.pomodoro.remainingMs = Math.max(0, state.pomodoro.remainingMs - elapsed);
    updatePomodoroUI();

    if (state.pomodoro.remainingMs <= 0) {
      completePomodoroSession();
      return;
    }

    persistPomodoroState();
  }

  function completePomodoroSession() {
    stopPomodoroTimer();
    state.pomodoro.remainingMs = 0;
    updatePomodoroUI();
    setPomodoroStatus(
      state.pomodoro.mode === "work"
        ? POMODORO_MESSAGES.finishedWork
        : POMODORO_MESSAGES.finishedBreak
    );
    persistPomodoroState();

    const nextMode = state.pomodoro.mode === "work" ? "break" : "work";
    switchPomodoroMode(nextMode, { autoStart: true });
  }

  function stopPomodoroTimer() {
    if (state.pomodoro.timerId !== null) {
      clearInterval(state.pomodoro.timerId);
      state.pomodoro.timerId = null;
    }

    state.pomodoro.isRunning = false;
    state.pomodoro.lastTick = null;
  }

  function updatePomodoroUI() {
    const { time, startButton, pauseButton, resetButton, timeWrapper } = elements.pomodoro;

    if (time) {
      time.textContent = formatTime(state.pomodoro.remainingMs);
      time.classList.toggle("pomodoro__time--running", state.pomodoro.isRunning);
    }

    if (timeWrapper) {
      timeWrapper.classList.toggle("pomodoro__display--running", state.pomodoro.isRunning);
    }

    if (startButton) {
      startButton.disabled = state.pomodoro.isRunning;
    }

    if (pauseButton) {
      pauseButton.disabled = !state.pomodoro.isRunning;
    }

    if (resetButton) {
      const initial = state.pomodoro.durations[state.pomodoro.mode];
      const isDefault = state.pomodoro.remainingMs === initial;
      resetButton.disabled = isDefault && !state.pomodoro.isRunning;
    }

    updatePomodoroModeButtons();
    applyPomodoroStatus();
    updateDocumentTitle();
  }

  function updatePomodoroModeButtons() {
    const { modes } = elements.pomodoro;
    modes.forEach((button) => {
      const isActive = button.dataset.mode === state.pomodoro.mode;
      button.classList.toggle("pill--active", isActive);
      button.setAttribute("aria-selected", String(isActive));
    });
  }

  function setPomodoroStatus(message) {
    state.pomodoro.status = message;
    applyPomodoroStatus();
    updateDocumentTitle();
  }

  function applyPomodoroStatus() {
    const { status } = elements.pomodoro;
    if (!status) {
      return;
    }

    status.textContent = state.pomodoro.status;
    status.classList.toggle("pomodoro__status--active", state.pomodoro.isRunning);
  }

  function handlePomodoroVisibilityChange() {
    if (document.visibilityState === "hidden") {
      persistPomodoroState();
      const { textarea } = elements.notes;
      if (textarea) {
        persistMarkdownNotes(textarea.value);
      }
    }
  }

  function getReadyStatus(mode) {
    return mode === "work" ? POMODORO_MESSAGES.readyWork : POMODORO_MESSAGES.readyBreak;
  }

  function getActiveStatus(mode) {
    return mode === "work" ? POMODORO_MESSAGES.activeWork : POMODORO_MESSAGES.activeBreak;
  }

  function formatTime(milliseconds) {
    const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${padNumber(minutes)}:${padNumber(seconds)}`;
  }

  function padNumber(value) {
    return String(value).padStart(2, "0");
  }

  function loadPomodoroState() {
    try {
      const rawValue = localStorage.getItem(STORAGE_KEYS.pomodoro);
      if (!rawValue) {
        return null;
      }

      const parsed = JSON.parse(rawValue);
      if (!parsed || typeof parsed !== "object") {
        return null;
      }

      const mode = parsed.mode === "break" ? "break" : "work";
      const defaultDuration = state.pomodoro.durations[mode];
      let remaining = typeof parsed.remainingMs === "number" ? parsed.remainingMs : defaultDuration;
      const wasRunning = Boolean(parsed.isRunning);
      const lastTick = typeof parsed.lastTick === "number" ? parsed.lastTick : null;
      let resumeRunning = false;
      let shouldComplete = false;

      if (wasRunning && lastTick) {
        const elapsed = Date.now() - lastTick;
        remaining = Math.max(0, remaining - elapsed);
        shouldComplete = remaining === 0;
        resumeRunning = remaining > 0;
      }

      if (!Number.isFinite(remaining)) {
        remaining = defaultDuration;
      }

      remaining = Math.min(Math.max(remaining, 0), defaultDuration);

      const wasPaused = !wasRunning && remaining > 0 && remaining < defaultDuration;

      return {
        mode,
        remainingMs: remaining,
        resumeRunning,
        shouldComplete,
        wasPaused,
      };
    } catch (error) {
      console.warn("Failed to load pomodoro state:", error);
      return null;
    }
  }

  function persistPomodoroState() {
    try {
      const payload = {
        mode: state.pomodoro.mode,
        remainingMs: state.pomodoro.remainingMs,
        isRunning: state.pomodoro.isRunning,
        lastTick: state.pomodoro.lastTick,
      };
      localStorage.setItem(STORAGE_KEYS.pomodoro, JSON.stringify(payload));
    } catch (error) {
      console.warn("Failed to save pomodoro state:", error);
    }
  }

  function initMarkdownModule() {
    const { textarea, preview } = elements.notes;

    if (!textarea || !preview) {
      console.warn("Markdown module elements missing.");
      return;
    }

    const saved = loadMarkdownNotes();
    textarea.value = saved;
    renderMarkdownPreview(saved);

    textarea.addEventListener("input", handleMarkdownInput);
  }

  function handleMarkdownInput(event) {
    const value = event.target.value;
    renderMarkdownPreview(value);
    scheduleMarkdownPersist(value);
  }

  function scheduleMarkdownPersist(value) {
    if (state.notes.saveTimer !== null) {
      window.clearTimeout(state.notes.saveTimer);
    }

    state.notes.saveTimer = window.setTimeout(() => {
      persistMarkdownNotes(value);
      state.notes.saveTimer = null;
    }, MARKDOWN_SAVE_DEBOUNCE);
  }

  function persistMarkdownNotes(value) {
    try {
      localStorage.setItem(STORAGE_KEYS.notes, value);
    } catch (error) {
      console.warn("Failed to save markdown notes:", error);
    }
  }

  function loadMarkdownNotes() {
    try {
      const value = localStorage.getItem(STORAGE_KEYS.notes);
      return typeof value === "string" ? value : "";
    } catch (error) {
      console.warn("Failed to load markdown notes:", error);
      return "";
    }
  }

  function renderMarkdownPreview(source) {
    const { preview } = elements.notes;
    if (!preview) {
      return;
    }

    if (!source || !source.trim()) {
      preview.innerHTML = MARKDOWN_PLACEHOLDER_HTML;
      return;
    }

    preview.innerHTML = markdownToHtml(source);
  }

  function markdownToHtml(markdown) {
    const normalized = markdown.replace(/\r\n?/g, "\n");
    const lines = normalized.split("\n");

    let inCodeBlock = false;
    let inList = false;
    let codeBuffer = [];
    let paragraphBuffer = [];
    const html = [];

    const flushParagraph = () => {
      if (!paragraphBuffer.length) {
        return;
      }
      const paragraphText = paragraphBuffer.join(" ").trim();
      if (paragraphText) {
        html.push(`<p>${applyInlineFormatting(paragraphText)}</p>`);
      }
      paragraphBuffer = [];
    };

    const closeList = () => {
      if (inList) {
        html.push("</ul>");
        inList = false;
      }
    };

    const flushCodeBlock = () => {
      const content = codeBuffer.join("\n");
      html.push(`<pre><code>${escapeHtml(content)}</code></pre>`);
      codeBuffer = [];
    };

    for (const rawLine of lines) {
      const line = rawLine.replace(/\s+$/g, "");
      const trimmed = line.trim();

      if (trimmed.startsWith("```")) {
        if (inCodeBlock) {
          flushParagraph();
          closeList();
          flushCodeBlock();
        } else {
          flushParagraph();
          closeList();
          codeBuffer = [];
        }
        inCodeBlock = !inCodeBlock;
        continue;
      }

      if (inCodeBlock) {
        codeBuffer.push(rawLine);
        continue;
      }

      if (!trimmed) {
        flushParagraph();
        closeList();
        continue;
      }

      const headingMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
      if (headingMatch) {
        flushParagraph();
        closeList();
        const level = headingMatch[1].length;
        const content = applyInlineFormatting(headingMatch[2].trim());
        html.push(`<h${level}>${content}</h${level}>`);
        continue;
      }

      const listMatch = trimmed.match(/^\-\s+(.*)$/);
      if (listMatch) {
        flushParagraph();
        if (!inList) {
          html.push("<ul>");
          inList = true;
        }
        const content = applyInlineFormatting(listMatch[1].trim());
        html.push(`<li>${content}</li>`);
        continue;
      }

      paragraphBuffer.push(line);
    }

    if (inCodeBlock) {
      flushParagraph();
      closeList();
      flushCodeBlock();
    }

    flushParagraph();
    closeList();

    return html.join("\n");
  }

  function applyInlineFormatting(text) {
    if (!text) {
      return "";
    }

    let formatted = escapeHtml(text);

    formatted = formatted.replace(/`([^`]+)`/g, (_match, code) => `<code>${code}</code>`);
    formatted = formatted.replace(/\*\*(.+?)\*\*/g, (_match, content) => `<strong>${content}</strong>`);
    formatted = formatted.replace(/\*(.+?)\*/g, (_match, content) => `<em>${content}</em>`);
    formatted = formatted.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, label, url) => {
      const safeUrl = sanitizeUrl(url);
      return `<a href="${safeUrl}" target="_blank" rel="noopener">${label}</a>`;
    });

    return formatted;
  }

  function sanitizeUrl(url) {
    const trimmed = url.trim();
    if (!trimmed) {
      return "#";
    }

    const lowered = trimmed.toLowerCase();
    if (lowered.startsWith("javascript:") || lowered.startsWith("data:") || lowered.startsWith("vbscript:")) {
      return "#";
    }

    return trimmed.replace(/"/g, "%22");
  }

  function escapeHtml(text) {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function updateDocumentTitle() {
    if (state.pomodoro.isRunning) {
      const label = POMODORO_TITLE_LABELS[state.pomodoro.mode] || "";
      document.title = `(${formatTime(state.pomodoro.remainingMs)}) ${label} | ${BASE_TITLE}`;
    } else {
      document.title = BASE_TITLE;
    }
  }

  init();
})();






