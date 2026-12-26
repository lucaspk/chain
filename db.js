const DATABASE_NAME = "ritmo-local";
const DATABASE_VERSION = 1;
const STATE_KEY = "main";

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("state")) {
        database.createObjectStore("state", { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB indisponível."));
    request.onblocked = () => reject(new Error("A atualização do armazenamento está bloqueada por outra aba."));
  });
}

function emptyState() {
  return { id: STATE_KEY, habits: [], checkIns: [], pendingOperations: [] };
}

export async function getAppState() {
  const database = await openDatabase();
  try {
    const transaction = database.transaction("state", "readonly");
    const request = transaction.objectStore("state").get(STATE_KEY);
    const state = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result ?? emptyState());
      request.onerror = () => reject(request.error ?? new Error("Não foi possível ler o armazenamento local."));
    });
    return state;
  } finally {
    database.close();
  }
}

async function updateAppState(update) {
  const database = await openDatabase();
  try {
    const transaction = database.transaction("state", "readwrite");
    const store = transaction.objectStore("state");
    const request = store.get(STATE_KEY);
    request.onsuccess = () => {
      const state = request.result ?? emptyState();
      update(state);
      store.put(state);
    };
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível salvar no dispositivo."));
      transaction.onabort = () => reject(transaction.error ?? new Error("A gravação local foi cancelada."));
    });
  } finally {
    database.close();
  }
}

function localDateKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function queueOperation(state, type, payload) {
  state.pendingOperations.push({
    id: crypto.randomUUID(),
    type,
    payload: structuredClone(payload),
    createdAt: new Date().toISOString(),
  });
}

export async function addHabit(fields) {
  const habit = {
    id: crypto.randomUUID(),
    name: fields.name.trim(),
    icon: fields.icon,
    intentions: fields.intentions.trim(),
    description: fields.description.trim(),
    paused: false,
    archived: false,
    createdAt: new Date().toISOString(),
  };
  if (!habit.name) throw new Error("O nome do hábito é obrigatório.");
  await updateAppState((state) => {
    state.habits.push(habit);
    queueOperation(state, "habit.create", habit);
  });
}

export async function updateHabit(habitId, fields) {
  let updated = false;
  await updateAppState((state) => {
    const habit = state.habits.find((item) => item.id === habitId);
    if (!habit) return;
    Object.assign(habit, {
      name: fields.name.trim(),
      icon: fields.icon,
      intentions: fields.intentions.trim(),
      description: fields.description.trim(),
    });
    queueOperation(state, "habit.update", { ...habit });
    updated = true;
  });
  if (!updated) {
    const error = new Error("Este hábito foi excluído em outra aba. Seu rascunho foi mantido para você copiar.");
    error.code = "HABIT_NOT_FOUND";
    throw error;
  }
}

function beginInactivePeriod(habit) {
  const periods = habit.inactivePeriods ??= [];
  if (periods.at(-1)?.end === null) return;
  // Older inactive habits have no known start date. Keep that uncertainty.
  const start = habit.paused || habit.archived ? null : new Date().toISOString();
  periods.push({ start, end: null });
}

function endInactivePeriod(habit) {
  beginInactivePeriod(habit);
  habit.inactivePeriods.at(-1).end = new Date().toISOString();
}

export async function toggleHabitPaused(habitId) {
  await updateAppState((state) => {
    const habit = state.habits.find((item) => item.id === habitId);
    if (!habit) return;
    if (habit.paused) endInactivePeriod(habit);
    else beginInactivePeriod(habit);
    habit.paused = !habit.paused;
    queueOperation(state, "habit.update", { ...habit });
  });
}

export async function archiveHabit(habitId) {
  await updateAppState((state) => {
    const habit = state.habits.find((item) => item.id === habitId);
    if (!habit) return;
    beginInactivePeriod(habit);
    habit.archived = true;
    habit.paused = false;
    queueOperation(state, "habit.update", { ...habit });
  });
}

export async function restoreArchivedHabit(habitId) {
  await updateAppState((state) => {
    const habit = state.habits.find((item) => item.id === habitId && item.archived);
    if (!habit) return;
    endInactivePeriod(habit);
    habit.archived = false;
    queueOperation(state, "habit.update", { ...habit });
  });
}

export async function removeHabit(habitId) {
  await updateAppState((state) => {
    const habit = state.habits.find((item) => item.id === habitId);
    if (!habit) return;
    state.habits = state.habits.filter((item) => item.id !== habitId);
    state.checkIns = state.checkIns.filter((item) => item.habitId !== habitId);
    queueOperation(state, "habit.delete", { id: habitId });
  });
}

export async function toggleTodayCheckIn(habitId, desiredCompleted) {
  const date = localDateKey();
  let completed = false;
  await updateAppState((state) => {
    const habit = state.habits.find((item) => item.id === habitId);
    if (!habit || habit.paused || habit.archived) return;
    const exists = state.checkIns.some((item) => item.habitId === habitId && item.date === date);
    completed = desiredCompleted ?? !exists;
    if (completed === exists) return;
    if (!completed) {
      state.checkIns = state.checkIns.filter((item) => !(item.habitId === habitId && item.date === date));
    } else {
      state.checkIns.push({ id: `${habitId}:${date}`, habitId, date, createdAt: new Date().toISOString() });
    }
    queueOperation(state, completed ? "checkIn.create" : "checkIn.delete", { habitId, date });
  });
  return completed;
}
