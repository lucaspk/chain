import { addHabit, archiveHabit, getAppState, removeHabit, restoreArchivedHabit, toggleHabitPaused, toggleTodayCheckIn, updateHabit } from "./db.js";
import { requestBackgroundSync, startSync, stopSync, syncPendingChanges } from "./firebase-sync.js";
import { observeSession, signInWithGoogle, signOutAccount, readCachedSession, clearCachedSession } from "./firebase-auth.js";

const colorsByIcon = new Map([
  ["💧", "#1E88C8"], ["🏋️", "#E0662B"], ["📚", "#8062D6"], ["🥗", "#1F9D6B"], ["🌙", "#C2528B"],
  ["🚶", "#E0662B"], ["🏃", "#E0662B"], ["🧘", "#8062D6"], ["🚴", "#E0662B"], ["🏊", "#1E88C8"],
  ["⚽", "#E0662B"], ["🧘‍♀️", "#8062D6"], ["✍️", "#8062D6"], ["🧠", "#8062D6"],
  ["🍎", "#1F9D6B"], ["❤️", "#C2528B"], ["🎓", "#8062D6"], ["⭐", "#E0662B"], ["☀️", "#E0662B"],
]);
const iconAliases = new Map([
  ["🥗", "🍎"], ["📖", "📚"], ["🧠", "🎓"], ["💻", "🎓"], ["🎨", "✍️"], ["🚶", "🧘"], ["🏃", "🏋️"],
  ["🚴", "🏋️"], ["🏊", "💧"], ["⚽", "🏋️"], ["🧘‍♀️", "🧘"], ["🍳", "🍎"], ["🌱", "🍎"], ["🧹", "⭐"],
]);
const iconPaths = new Map([
  ["💧", '<path d="M12 3C9 7.2 6 10.2 6 14a6 6 0 0 0 12 0c0-3.8-3-6.8-6-11Z"/>'],
  ["🏋️", '<path d="M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10"/>'],
  ["📚", '<path d="M3 5.5c3.5-1 6.5-.4 9 1.5v13c-2.5-1.9-5.5-2.5-9-1.5v-13ZM21 5.5c-3.5-1-6.5-.4-9 1.5v13c2.5-1.9 5.5-2.5 9-1.5v-13Z"/>'],
  ["🍎", '<path d="M12 7c-1.4-2.3.1-4.6 2.8-5M12 7C9.6 4.8 6.1 6.2 5.3 9.4c-.9 3.5 1.5 10 4.7 10 1 0 1.4-.7 2-.7s1 .7 2 .7c3.2 0 5.6-6.5 4.7-10C17.9 6.2 14.4 4.8 12 7Z"/>'],
  ["🌙", '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/>'],
  ["🧘", '<circle cx="12" cy="5" r="2"/><path d="m8 12 4-3 4 3M4 20l5-5 3 2 3-2 5 5"/>'],
  ["✍️", '<path d="m4 16.5 11.8-11.8a2.1 2.1 0 0 1 3 3L7 19.5 3 21l1-4.5ZM13.5 7.5l3 3"/>'],
  ["🎵", '<path d="M14 4v12.5a3.5 3.5 0 1 1-2-3.2V7l9-2v9.5a3.5 3.5 0 1 1-2-3.2V3l-5 1Z"/>'],
  ["☀️", '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'],
  ["❤️", '<path d="M20.8 8.8c0 5.2-8.8 11-8.8 11s-8.8-5.8-8.8-11a4.5 4.5 0 0 1 8.8-1.3 4.5 4.5 0 0 1 8.8 1.3Z"/>'],
  ["🎓", '<path d="m2 9 10-5 10 5-10 5L2 9ZM6 11v5c3.5 3 8.5 3 12 0v-5M22 9v6"/>'],
  ["⭐", '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>'],
]);
const fallbackIcons = ["💧", "🏋️", "📚", "🥗", "🌙"];
const weekdays = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const monthNames = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const content = document.querySelector("#view-content");
const title = document.querySelector("#page-title");
const subtitle = document.querySelector("#page-subtitle");
const dialog = document.querySelector("#habit-dialog");
const form = document.querySelector("#habit-form");
const toast = document.querySelector("#toast");
const activeViews = { today: "Hoje", history: "Histórico", archive: "Arquivo" };
let currentView = "today";
let toastTimeout;
let editingHabitId = null;
let savingHabit = false;
let renderedDate = null;
let dayRefreshTimeout;
let historyLimit = 30;
let dialogSession = 0;
let authorized = false;
let sessionConfirmed = false;
let sessionRetryNeeded = false;
let logoutRequested = false;
let loginPending = false;
let stopObservingSession;
let authenticationStart;
let openingLocalView;
const expandedHabitIds = new Set();
const pendingHabitIds = new Set();

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateFromKey(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function dateLabel(date, includeWeekday = true) {
  const day = date.getDate();
  const month = monthNames[date.getMonth()];
  return includeWeekday ? `${weekdays[date.getDay()]}, ${day} de ${month}` : `${day} de ${month}`;
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

function iconSvg(icon, className = "") {
  const iconKey = iconAliases.get(icon) ?? icon;
  const path = iconPaths.get(iconKey) ?? iconPaths.get("⭐");
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
}

function daysAgoKey(offset) {
  const date = new Date();
  date.setDate(date.getDate() - offset);
  return localDateKey(date);
}

function completedDatesFor(habitId, checkIns) {
  return new Set(checkIns.filter((item) => item.habitId === habitId).map((item) => item.date));
}

function wasInactiveOn(habit, date) {
  const dayStart = dateFromKey(date);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);
  return (habit.inactivePeriods ?? []).some((period) =>
    (period.start === null || new Date(period.start) < dayEnd)
    && (period.end === null || new Date(period.end) > dayStart));
}

function calculateStreak(habitId, checkIns) {
  const completed = completedDatesFor(habitId, checkIns);
  let cursor = new Date();
  if (!completed.has(localDateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (completed.has(localDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function emptyState(heading, message, button = false) {
  return `
    <div class="empty-state">
      <div class="empty-illustration" aria-hidden="true">✳</div>
      <h2>${heading}</h2>
      <p>${message}</p>
      ${button ? '<button class="button button-primary" data-action="new-habit" type="button">Criar primeiro hábito</button>' : ""}
    </div>`;
}

function renderToday(state) {
  const visibleHabits = state.habits.filter((habit) => !habit.archived);
  if (!visibleHabits.length) {
    content.innerHTML = emptyState("Comece por um hábito", "Adicione seu primeiro hábito.", true);
    return;
  }

  const today = localDateKey();
  const yesterday = daysAgoKey(1);
  const activeHabits = visibleHabits.filter((habit) => !habit.paused);
  const pausedHabits = visibleHabits.filter((habit) => habit.paused);
  const daysToShow = 15;
  const renderHabit = (habit, index) => {
    const color = colorsByIcon.get(habit.icon) ?? colorsByIcon.get(iconAliases.get(habit.icon)) ?? ["#1E88C8", "#E0662B", "#8062D6", "#1F9D6B", "#C2528B"][index % 5];
    const completed = completedDatesFor(habit.id, state.checkIns);
    const streak = calculateStreak(habit.id, state.checkIns);
    const dots = Array.from({ length: daysToShow }, (_, dayOffset) => {
      const date = daysAgoKey(daysToShow - 1 - dayOffset);
      const isToday = date === today;
      const isDone = completed.has(date);
      const connected = dayOffset > 0 && isDone && completed.has(daysAgoKey(daysToShow - dayOffset));
      return `<span class="progress-cell${connected ? " is-connected" : ""}"><span class="progress-dot${isDone ? " is-done" : ""}${isToday ? " is-today" : ""}${habit.paused && isToday && !isDone ? " is-disabled" : ""}" title="${dateLabel(dateFromKey(date))}${isDone ? " · concluído" : ""}" aria-hidden="true"></span></span>`;
    }).join("");
    const icon = habit.icon || fallbackIcons[index % fallbackIcons.length];
    const expanded = expandedHabitIds.has(habit.id);
    const createdDate = localDateKey(new Date(habit.createdAt));
    const yesterdayMissed = createdDate <= yesterday && !wasInactiveOn(habit, yesterday)
      && !completed.has(yesterday) && !completed.has(today) && !habit.paused;
    const details = expanded
      ? `<div class="habit-actions-inline">
          <button class="habit-action-button" data-action="edit" data-habit-id="${escapeHtml(habit.id)}" type="button">Editar</button>
          <button class="habit-action-button" data-action="pause" data-habit-id="${escapeHtml(habit.id)}" type="button">${habit.paused ? "Retomar" : "Pausar"}</button>
          <button class="habit-action-button" data-action="archive" data-habit-id="${escapeHtml(habit.id)}" type="button">Arquivar</button>
        </div>`
      : `<div class="habit-details">
          ${habit.intentions ? `<p class="habit-intention">${escapeHtml(habit.intentions)}</p>` : ""}
          ${habit.description ? `<p class="habit-note">${escapeHtml(habit.description)}</p>` : ""}
          ${yesterdayMissed ? '<p class="habit-message is-warning">Ontem escapou. Hoje não: basta começar.</p>' : ""}
          ${habit.paused ? '<p class="habit-message">Pausado</p>' : ""}
        </div>`;
    return `
      <article class="habit-row${habit.paused ? " is-paused" : ""}" style="--habit-color:${color}">
        <div class="habit-description">
          <span class="habit-symbol">${iconSvg(icon)}</span>
          <div class="habit-copy">
            <button class="habit-name-button" data-action="actions" data-habit-id="${escapeHtml(habit.id)}" type="button" aria-expanded="${expanded}" aria-label="Ações para ${escapeHtml(habit.name)}">
              <span class="habit-name">${escapeHtml(habit.name)}</span>
              <span class="habit-chevron" aria-hidden="true">›</span>
            </button>
            ${details}
          </div>
        </div>
        <div class="progress-track" aria-label="${streak} dias consecutivos">${dots}</div>
        <p class="habit-streak"><strong>${streak}</strong><span>dias</span></p>
        ${habit.paused
          ? '<span class="paused-placeholder" aria-hidden="true"></span>'
          : `<button class="check-button${completed.has(today) ? " is-done" : ""}" data-action="toggle" data-habit-id="${escapeHtml(habit.id)}" type="button" aria-label="${completed.has(today) ? "Desmarcar" : "Marcar"} ${escapeHtml(habit.name)} como concluído hoje" aria-pressed="${completed.has(today)}">${completed.has(today) ? "✓" : ""}</button>`}
      </article>`;
  };
  const activeMarkup = activeHabits.map((habit) => renderHabit(habit, state.habits.indexOf(habit))).join("");
  const pausedMarkup = pausedHabits.map((habit) => renderHabit(habit, state.habits.indexOf(habit))).join("");
  content.innerHTML = `${activeMarkup ? `<div class="habit-list">${activeMarkup}</div>` : ""}
    ${!activeMarkup && pausedMarkup ? '<p class="paused-only-message">Todos os hábitos estão pausados.</p>' : ""}
    ${pausedMarkup ? `<section class="paused-section" aria-label="Hábitos pausados">
      <h2 class="paused-section-title">Pausados</h2>
      <div class="habit-list">${pausedMarkup}</div>
    </section>` : ""}
  `;
}

function renderHistory(state) {
  const byDate = new Map();
  for (const checkIn of state.checkIns) {
    const habit = state.habits.find((item) => item.id === checkIn.habitId);
    if (!habit) continue;
    if (!byDate.has(checkIn.date)) byDate.set(checkIn.date, []);
    byDate.get(checkIn.date).push(habit.name);
  }

  if (!byDate.size) {
    content.innerHTML = emptyState("Sem registros ainda", "Seus hábitos concluídos aparecerão aqui.");
    return;
  }

  const entries = [...byDate.entries()].sort(([a], [b]) => b.localeCompare(a));
  content.innerHTML = `<div class="history-list">${entries.slice(0, historyLimit).map(([date, names]) => `
    <article class="history-day">
      <div>
        <h2 class="history-date">${escapeHtml(dateLabel(dateFromKey(date)))}</h2>
        <p class="history-summary">${names.length} ${names.length === 1 ? "hábito concluído" : "hábitos concluídos"}</p>
      </div>
      <div class="history-items">${names.map((name) => `<span class="history-chip">✓ ${escapeHtml(name)}</span>`).join("")}</div>
    </article>`).join("")}</div>
    ${entries.length > historyLimit ? '<button class="button button-quiet" data-action="history-more" type="button">Mostrar mais dias</button>' : ""}`;
}

function renderArchive(state) {
  const archivedHabits = state.habits.filter((habit) => habit.archived);
  if (!archivedHabits.length) {
    content.innerHTML = emptyState("Arquivo vazio", "Hábitos arquivados aparecerão aqui.");
    return;
  }

  content.innerHTML = `<div class="archive-list">${archivedHabits.map((habit, index) => {
    const icon = habit.icon || fallbackIcons[index % fallbackIcons.length];
    const color = colorsByIcon.get(habit.icon) ?? colorsByIcon.get(iconAliases.get(habit.icon)) ?? "#56645E";
    return `<article class="archive-row" style="--habit-color:${color}">
      <span class="habit-symbol">${iconSvg(icon)}</span>
      <div class="archive-copy">
        <h2>${escapeHtml(habit.name)}</h2>
        ${habit.intentions ? `<p>${escapeHtml(habit.intentions)}</p>` : ""}
        ${habit.description ? `<p>${escapeHtml(habit.description)}</p>` : ""}
      </div>
      <button class="habit-action-button" data-action="restore-one" data-habit-id="${escapeHtml(habit.id)}" type="button">Desarquivar</button>
    </article>`;
  }).join("")}</div>`;
}

async function render() {
  if (!authorized) return;
  const state = await getAppState();
  if (!authorized) return;
  title.textContent = activeViews[currentView];
  subtitle.textContent = currentView === "today"
    ? dateLabel(new Date())
    : "";
  document.querySelectorAll("[data-view]").forEach((button) => {
    const selected = button.dataset.view === currentView;
    button.classList.toggle("is-active", selected);
    if (selected) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (currentView === "today") renderToday(state);
  else if (currentView === "history") renderHistory(state);
  else renderArchive(state);
  renderedDate = localDateKey();
}

function scheduleDayRefresh() {
  window.clearTimeout(dayRefreshTimeout);
  const now = new Date();
  const nextDay = new Date(now);
  nextDay.setHours(24, 0, 0, 0);
  dayRefreshTimeout = window.setTimeout(refreshView, nextDay - now);
}

async function refreshView(force = false) {
  try {
    if (force || renderedDate !== localDateKey()) await render();
  } catch (error) {
    console.error("Não foi possível atualizar o dia.", error);
    showToast("Não foi possível atualizar. Tente novamente.");
  } finally {
    scheduleDayRefresh();
  }
}

window.addEventListener("focus", () => refreshView(true));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") return refreshView(true);
});

function showToast(message) {
  if (!authorized) return;
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => toast.classList.remove("is-visible"), 2700);
}

function openDialog() {
  if (!authorized) return;
  dialogSession += 1;
  form.reset();
  setFormMessage("");
  editingHabitId = null;
  document.querySelector("#dialog-title").textContent = "Novo hábito";
  document.querySelector("#habit-management-actions").hidden = true;
  form.querySelector('[type="submit"]').textContent = "Salvar hábito";
  form.querySelector('input[name="icon"][value="📚"]').checked = true;
  dialog.showModal();
  form.elements.name.focus();
}

function openEditDialog(habit) {
  if (!authorized) return;
  dialogSession += 1;
  setFormMessage("");
  editingHabitId = habit.id;
  form.elements.name.value = habit.name;
  form.elements.intentions.value = habit.intentions ?? "";
  form.elements.description.value = habit.description ?? "";
  const iconValue = iconAliases.get(habit.icon) ?? habit.icon;
  const iconInput = [...form.querySelectorAll('input[name="icon"]')].find((input) => input.value === (iconValue || fallbackIcons[0]));
  (iconInput ?? form.querySelector('input[name="icon"]')).checked = true;
  document.querySelector("#dialog-title").textContent = "Editar hábito";
  document.querySelector("#habit-management-actions").hidden = false;
  document.querySelector("#pause-habit-button").textContent = habit.paused ? "Retomar hábito" : "Pausar hábito";
  form.querySelector('[type="submit"]').textContent = "Salvar alterações";
  dialog.showModal();
}

function setFormMessage(message) {
  const status = document.querySelector("#habit-form-message");
  status.textContent = message;
  status.hidden = !message;
}

function invalidateDialogSession() {
  dialogSession += 1;
  editingHabitId = null;
}

function closeHabitDialog() {
  invalidateDialogSession();
  dialog.close();
}

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => {
    if (!authorized) return;
    currentView = button.dataset.view;
    render();
  });
});

document.querySelector("#new-habit-button").addEventListener("click", openDialog);
document.querySelector("#mobile-new-habit-button").addEventListener("click", openDialog);
document.querySelector("#close-dialog").addEventListener("click", closeHabitDialog);
document.querySelector("#cancel-dialog").addEventListener("click", closeHabitDialog);
dialog.addEventListener("cancel", invalidateDialogSession);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!authorized) return;
  if (savingHabit) return;
  const values = new FormData(form);
  const habit = {
    name: String(values.get("name") ?? "").trim(),
    icon: String(values.get("icon") ?? ""),
    intentions: String(values.get("intentions") ?? "").trim(),
    description: String(values.get("description") ?? "").trim(),
  };
  if (!habit.name) {
    form.elements.name.focus();
    return;
  }
  const wasEditing = Boolean(editingHabitId);
  const habitId = editingHabitId;
  const session = dialogSession;
  const submitButton = form.querySelector('[type="submit"]');
  let persisted = false;
  savingHabit = true;
  submitButton.disabled = true;
  setFormMessage("");
  try {
    if (habitId) await updateHabit(habitId, habit);
    else await addHabit(habit);
    persisted = true;
    requestBackgroundSync();
    if (habitId) expandedHabitIds.delete(habitId);
    if (session === dialogSession) {
      closeHabitDialog();
      currentView = "today";
    }
    await render();
    showToast(wasEditing ? "Hábito atualizado." : "Hábito salvo.");
  } catch (error) {
    console.error("Não foi possível concluir o salvamento e atualizar a tela.", error);
    const message = persisted
      ? `${wasEditing ? "Hábito atualizado" : "Hábito salvo"}, mas não foi possível atualizar a tela. Reabra a aba.`
      : error.code === "HABIT_NOT_FOUND"
        ? error.message
        : "Não foi possível salvar. Tente novamente.";
    if (session === dialogSession) setFormMessage(message);
    showToast(message);
  } finally {
    savingHabit = false;
    submitButton.disabled = false;
  }
});

content.addEventListener("click", async (event) => {
  if (!authorized) return;
  const button = event.target.closest("[data-action]");
  if (!button) return;
  if (button.dataset.action === "new-habit") {
    openDialog();
    return;
  }
  if (button.dataset.action === "history-more") {
    historyLimit += 30;
    await refreshView(true);
    return;
  }
  if (button.dataset.action === "actions") {
    const habitId = button.dataset.habitId;
    if (expandedHabitIds.has(habitId)) expandedHabitIds.delete(habitId);
    else expandedHabitIds.add(habitId);
    await render();
    return;
  }
  const habitId = button.dataset.habitId;
  if (button.dataset.action === "edit") {
    try {
      const state = await getAppState();
      const habit = state.habits.find((item) => item.id === habitId);
      if (habit) openEditDialog(habit);
    } catch (error) {
      console.error("Não foi possível abrir o hábito.", error);
      showToast("Não foi possível abrir. Tente novamente.");
    }
    return;
  }
  if (pendingHabitIds.has(habitId)) return;
  pendingHabitIds.add(habitId);
  button.disabled = true;
  try {
    if (button.dataset.action === "pause") {
      const state = await getAppState();
      const habit = state.habits.find((item) => item.id === habitId);
      if (habit) {
        await toggleHabitPaused(habitId);
        showToast(habit.paused ? "Hábito retomado." : "Hábito pausado.");
      }
    } else if (button.dataset.action === "archive") {
      await archiveHabit(habitId);
      expandedHabitIds.delete(habitId);
      showToast("Hábito arquivado.");
    } else if (button.dataset.action === "restore-one") {
      await restoreArchivedHabit(habitId);
      showToast("Hábito desarquivado.");
    } else if (button.dataset.action === "toggle") {
      if (renderedDate !== localDateKey()) {
        await render();
        showToast("O dia mudou. Confira o hábito e marque novamente.");
        return;
      }
      const completed = await toggleTodayCheckIn(habitId, button.getAttribute("aria-pressed") !== "true");
      showToast(completed ? "Mais um dia concluído!" : "Conclusão de hoje desfeita.");
    }
    requestBackgroundSync();
    await render();
  } catch (error) {
    console.error("Não foi possível atualizar os dados locais.", error);
    showToast("Não foi possível atualizar. Tente novamente.");
  } finally {
    pendingHabitIds.delete(habitId);
    button.disabled = false;
  }
});

document.querySelector("#pause-habit-button").addEventListener("click", async () => {
  if (!authorized) return;
  if (!editingHabitId) return;
  try {
    const state = await getAppState();
    const habit = state.habits.find((item) => item.id === editingHabitId);
    if (!habit) return;
    await toggleHabitPaused(editingHabitId);
    requestBackgroundSync();
    dialog.close();
    editingHabitId = null;
    await render();
    showToast(habit.paused ? "Hábito retomado." : "Hábito pausado.");
  } catch (error) {
    console.error("Não foi possível pausar o hábito.", error);
    showToast("Não foi possível atualizar. Tente novamente.");
  }
});

document.querySelector("#delete-habit-button").addEventListener("click", async () => {
  if (!authorized) return;
  if (!editingHabitId) return;
  try {
    const state = await getAppState();
    const habit = state.habits.find((item) => item.id === editingHabitId);
    if (!habit || !window.confirm(`Excluir o hábito “${habit.name}” e seus check-ins?`)) return;
    await removeHabit(editingHabitId);
    requestBackgroundSync();
    expandedHabitIds.delete(editingHabitId);
    dialog.close();
    editingHabitId = null;
    await render();
    showToast("Hábito excluído.");
  } catch (error) {
    console.error("Não foi possível excluir o hábito.", error);
    showToast("Não foi possível excluir. Tente novamente.");
  }
});

const themeToggle = document.querySelector("#theme-toggle");
const themeIcon = themeToggle.querySelector("span");

function setTheme(dark) {
  document.body.classList.toggle("dark", dark);
  themeToggle.setAttribute("aria-label", dark ? "Ativar tema claro" : "Ativar tema escuro");
  themeToggle.setAttribute("title", dark ? "Ativar tema claro" : "Ativar tema escuro");
  themeToggle.setAttribute("aria-pressed", String(dark));
  themeIcon.textContent = dark ? "☀" : "☾";
  document.querySelector('meta[name="theme-color"]').content = dark ? "#0F1A17" : "#F7F9F8";
}

themeToggle.addEventListener("click", () => {
  const dark = !document.body.classList.contains("dark");
  localStorage.setItem("chain-theme", dark ? "dark" : "light");
  setTheme(dark);
});

setTheme((localStorage.getItem("chain-theme") ?? localStorage.getItem("ritmo-theme")) === "dark");

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Não foi possível registrar o service worker.", error);
    });
  });
}

function lockApp(message = "Entre com sua conta Google para continuar.") {
  authorized = false;
  sessionConfirmed = false;
  sessionRetryNeeded = false;
  clearCachedSession();
  stopSync();
  document.querySelector("#app-shell").hidden = true;
  document.querySelector("#auth-screen").hidden = false;
  document.querySelector("#auth-message").textContent = message;
  document.querySelector("#login-button").hidden = false;
  document.querySelector("#login-button").disabled = loginPending;
  if (dialog.open) closeHabitDialog();
  content.innerHTML = "";
  toast.classList.remove("is-visible");
}

function showAuthError(error) {
  console.error("Não foi possível confirmar o acesso.", error);
  if (authorized && error?.code === "auth/network-request-failed") {
    sessionConfirmed = false;
    sessionRetryNeeded = true;
    stopSync();
    document.querySelector("#sync-status").textContent = "Salvo neste dispositivo. Aguardando conexão para confirmar a sessão.";
    document.querySelector("#sync-retry").hidden = false;
    return;
  }
  const messages = {
    "auth/unauthorized-email": "Conta não autorizada. Entre com a conta Google permitida.",
    "auth/unauthorized-domain": `O domínio ${window.location?.hostname || "deste app"} não está autorizado. Adicione-o no Firebase: Authentication → Configurações → Domínios autorizados.`,
    "auth/popup-blocked": "O navegador bloqueou a janela de login. Permita pop-ups para este site e tente novamente.",
    "auth/popup-closed-by-user": "Login cancelado. Entre com sua conta Google para continuar.",
    "auth/network-request-failed": "Não foi possível conectar ao Google. Confira sua conexão e tente novamente.",
    "auth/operation-not-allowed": "O login com Google precisa estar habilitado no Firebase Authentication.",
  };
  const code = typeof error?.code === "string" && /^auth\/[a-z-]+$/.test(error.code) ? error.code : "";
  const message = messages[code] || `Não foi possível entrar. Tente novamente.${code ? ` (${code})` : ""}`;
  lockApp(message);
}

async function openLocalView() {
  authorized = true;
  document.querySelector("#auth-screen").hidden = true;
  try {
    await render();
  } catch (error) {
    if (!authorized) return;
    console.error("Não foi possível carregar os dados locais.", error);
    content.innerHTML = emptyState("Não foi possível abrir seus hábitos", "Tente novamente.");
  }
  if (authorized) document.querySelector("#app-shell").hidden = false;
}

function startAuthentication() {
  if (stopObservingSession) return Promise.resolve();
  if (authenticationStart) return authenticationStart;
  authenticationStart = observeSession(async (user, message) => {
    if (!user) {
      lockApp(message || undefined);
      return;
    }
    if (logoutRequested) return;
    sessionConfirmed = true;
    sessionRetryNeeded = false;
    if (!authorized) openingLocalView = openLocalView();
    await openingLocalView;
    if (authorized && !logoutRequested) startSync(showSyncStatus);
  }, showAuthError).then(stop => { stopObservingSession = stop; })
    .finally(() => { authenticationStart = null; });
  return authenticationStart;
}

async function showSyncStatus(status) {
  if (!authorized) return;
  const text = document.querySelector("#sync-status");
  const retry = document.querySelector("#sync-retry");
  retry.hidden = status.phase !== "error" && status.phase !== "offline";
  if (status.phase === "synced") {
    text.textContent = "Tudo salvo no Firestore.";
    try { await render(); } catch (error) { console.error("Não foi possível atualizar a tela após sincronizar.", error); }
  } else if (status.phase === "syncing") {
    text.textContent = "Sincronizando com o Firestore…";
  } else if (status.phase === "offline") {
    text.textContent = status.pendingCount
      ? "Salvo neste dispositivo. Aguardando conexão para enviar."
      : "Sem conexão. Usando os dados deste dispositivo.";
  } else {
    text.textContent = status.pendingCount
      ? "Salvo neste dispositivo. Não foi possível enviar ao Firestore."
      : "Não foi possível atualizar os dados do Firestore.";
  }
}

function retrySession() {
  if (!authorized || sessionConfirmed || !sessionRetryNeeded || logoutRequested) return;
  sessionRetryNeeded = false;
  stopObservingSession?.();
  stopObservingSession = null;
  return startAuthentication().catch(showAuthError);
}

window.addEventListener("online", retrySession);
window.addEventListener("focus", retrySession);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") return retrySession();
});

document.querySelector("#sync-retry").addEventListener("click", () => {
  if (!authorized) return;
  if (sessionConfirmed) return syncPendingChanges();
  return retrySession();
});

document.querySelector("#login-button").addEventListener("click", async () => {
  if (loginPending) return;
  loginPending = true;
  document.querySelector("#login-button").disabled = true;
  document.querySelector("#auth-message").textContent = "Aguardando login com Google…";
  try {
    logoutRequested = false;
    await startAuthentication();
    await signInWithGoogle();
  } catch (error) {
    showAuthError(error);
  } finally {
    loginPending = false;
    document.querySelector("#login-button").disabled = false;
  }
});

document.querySelector("#logout-button").addEventListener("click", async () => {
  logoutRequested = true;
  lockApp("Saindo…");
  document.querySelector("#login-button").disabled = true;
  try {
    await signOutAccount();
  } catch (error) {
    console.error("Não foi possível encerrar a sessão.", error);
    lockApp("Não foi possível sair. Confira sua conexão e tente novamente.");
  } finally {
    document.querySelector("#login-button").disabled = false;
  }
});

scheduleDayRefresh();
if (readCachedSession()) {
  document.querySelector("#sync-status").textContent = "Salvo neste dispositivo. Verificando sessão…";
  openingLocalView = openLocalView();
}
startAuthentication().catch(showAuthError);
