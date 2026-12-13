
let movements = [];
let graduationTarget = 1500;
let currentUser = null;

const movementDialog = document.getElementById("movement-dialog");
const goalDialog = document.getElementById("goal-dialog");
const movementForm = document.getElementById("movement-form");

const money = (amount) => new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR"
}).format(amount);

const formatDate = (value) => new Intl.DateTimeFormat("es-ES", {
  day: "2-digit",
  month: "short",
  year: "numeric"
}).format(new Date(`${value}T12:00:00`));

function getTotals() {
  const income = movements
    .filter(m => m.type === "ingreso")
    .reduce((sum, m) => sum + Number(m.amount), 0);

  const expenses = movements
    .filter(m => m.type === "gasto")
    .reduce((sum, m) => sum + Number(m.amount), 0);

  const saved = movements.reduce((sum, m) => sum + Number(m.reserve), 0);

  return { income, expenses, saved, available: income - expenses - saved };
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[char]));
}


function movementHTML(movement) {
  const isIncome = movement.type === "ingreso";
  const sign = isIncome ? "+" : "−";
  const icon = isIncome ? "↗" : "↘";

  return `
    <div class="movement-item">
      <span class="movement-symbol ${movement.type}">${icon}</span>

      <div class="movement-description">
        <b>${escapeHTML(movement.concept)}</b>
        <small>${escapeHTML(movement.category)} · ${formatDate(movement.date)}${movement.reserve ? ` · ${money(movement.reserve)} para graduación` : ""}</small>
      </div>

      <span class="movement-amount ${movement.type}">${sign}${money(movement.amount)}</span>

      <button
        type="button"
        class="delete-movement"
        data-id="${escapeHTML(movement.id)}"
        aria-label="Eliminar movimiento"
        title="Eliminar movimiento"
      >🗑️</button>
    </div>`;
}


function renderMovements() {
  const recent = document.getElementById("recent-movements");
  const all = document.getElementById("all-movements");

  const sorted = [...movements].sort((a, b) =>
    b.date.localeCompare(a.date) || b.createdAt - a.createdAt
  );

  const empty = `
    <div class="empty-state">
      <span>♡</span>
      <b>Aún no hay movimientos</b>
      <p>Cuando añadas un ingreso o un gasto, aparecerá aquí.</p>
    </div>`;

  recent.innerHTML = sorted.length
    ? sorted.slice(0, 5).map(movementHTML).join("")
    : empty;

  const search = (document.getElementById("search-movements")?.value || "").toLowerCase();
  const filter = document.getElementById("filter-type")?.value || "todos";

  const filtered = sorted.filter(m => {
    const matchesText = `${m.concept} ${m.category} ${m.notes || ""}`.toLowerCase().includes(search);
    return matchesText && (filter === "todos" || m.type === filter);
  });

  all.innerHTML = filtered.length
    ? filtered.map(movementHTML).join("")
    : empty;
}


document.addEventListener("click", async (event) => {
  const button = event.target.closest(".delete-movement");

  if (!button) return;

  const movementId = button.dataset.id;

  const confirmDelete = confirm(
    "¿Seguro que quieres eliminar este movimiento?"
  );

  if (!confirmDelete) return;

  button.disabled = true;

  try {
    const { error } = await supabaseClient
      .from("movements")
      .delete()
      .eq("id", movementId)
      .eq("user_id", currentUser.id);

    if (error) throw error;

    await loadUserData();

  } catch (error) {
    alert("No se ha podido eliminar: " + error.message);
    button.disabled = false;
  }
});


function renderDashboard() {
  const totals = getTotals();

  document.getElementById("available-balance").textContent = money(totals.available);
  document.getElementById("total-savings").textContent = money(totals.saved);
  document.getElementById("total-income").textContent = money(totals.income);
  document.getElementById("total-expenses").textContent = money(totals.expenses);

  const percent = graduationTarget > 0
    ? Math.min((totals.saved / graduationTarget) * 100, 100)
    : 0;

  const left = Math.max(graduationTarget - totals.saved, 0);

  document.getElementById("graduation-saved").textContent = money(totals.saved);
  document.getElementById("graduation-target").textContent = money(graduationTarget);
  document.getElementById("graduation-progress").style.width = `${percent}%`;
  document.getElementById("graduation-percent").textContent = `${Math.round(percent)} % conseguido`;
  document.getElementById("graduation-left").textContent =
    left === 0 ? "¡Objetivo conseguido! ♡" : `Faltan ${money(left)}`;

  document.getElementById("goal-page-saved").textContent = money(totals.saved);
  document.getElementById("goal-page-progress").style.width = `${percent}%`;
  document.getElementById("goal-page-percent").textContent = `${Math.round(percent)} % conseguido`;
  document.getElementById("goal-page-target").textContent = `Objetivo: ${money(graduationTarget)}`;

  renderMovements();
}

// ===== CARGAR DATOS DESDE SUPABASE =====

async function loadUserData() {
  const { data: movementData, error: movementError } = await supabaseClient
    .from("movements")
    .select("*")
    .order("date", { ascending: false });

  if (movementError) throw movementError;

  movements = movementData.map(m => ({
    id: m.id,
    type: m.type,
    concept: m.concept,
    amount: Number(m.amount),
    date: m.date,
    category: m.category,
    reserve: Number(m.reserve),
    notes: m.notes,
    createdAt: new Date(m.created_at).getTime()
  }));

  const { data: settings, error: settingsError } = await supabaseClient
    .from("user_settings")
    .select("graduation_target")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (settingsError) throw settingsError;

  if (settings) {
    graduationTarget = Number(settings.graduation_target);
  } else {
    const { error } = await supabaseClient
      .from("user_settings")
      .insert({ user_id: currentUser.id, graduation_target: 1500 });

    if (error) throw error;

    graduationTarget = 1500;
  }

  renderDashboard();
}

// ===== REGISTRAR MOVIMIENTOS EN SUPABASE =====

function openMovement(type = "ingreso") {
  movementForm.reset();
  document.querySelector(`input[name="type"][value="${type}"]`).checked = true;
  document.getElementById("date").value = new Date().toISOString().slice(0, 10);
  document.getElementById("reserve").value = "0";
  document.getElementById("form-error").textContent = "";

  document.body.style.overflow = "hidden";

  movementDialog.showModal();
}

movementDialog.addEventListener("close", () => {
  document.body.style.overflow = "";
});

document.getElementById("open-add").addEventListener("click", () => openMovement());
document.getElementById("open-add-list").addEventListener("click", () => openMovement());
document.getElementById("quick-income").addEventListener("click", () => openMovement("ingreso"));
document.getElementById("quick-expense").addEventListener("click", () => openMovement("gasto"));
document.getElementById("close-dialog").addEventListener("click", () => movementDialog.close());
document.getElementById("cancel-dialog").addEventListener("click", () => movementDialog.close());
document.getElementById("search-movements").addEventListener("input", renderMovements);
document.getElementById("filter-type").addEventListener("change", renderMovements);

movementForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const formData = new FormData(movementForm);
  const type = formData.get("type");
  const amount = Number(formData.get("amount"));
  const reserve = Number(formData.get("reserve") || 0);
  const totals = getTotals();
  const errorElement = document.getElementById("form-error");
  const saveButton = movementForm.querySelector('button[type="submit"]');

  if (!Number.isFinite(amount) || amount <= 0) {
    errorElement.textContent = "Introduce una cantidad válida mayor que cero.";
    return;
  }

  if (!Number.isFinite(reserve) || reserve < 0) {
    errorElement.textContent = "La cantidad reservada no puede ser negativa.";
    return;
  }

  if (type === "gasto" && reserve > 0) {
    errorElement.textContent = "En los gastos deja la cantidad reservada a cero.";
    return;
  }

  if (type === "ingreso" && reserve > amount) {
    errorElement.textContent = "No puedes reservar más dinero del que has ingresado.";
    return;
  }

  if (type === "gasto" && amount > totals.available) {
    errorElement.textContent = "Este gasto supera el dinero disponible.";
    return;
  }

  saveButton.disabled = true;
  errorElement.textContent = "Guardando...";

  try {
    const { error } = await supabaseClient
      .from("movements")
      .insert({
        user_id: currentUser.id,
        type,
        concept: formData.get("concept").trim(),
        amount,
        date: formData.get("date"),
        category: formData.get("category"),
        reserve: type === "ingreso" ? reserve : 0,
        notes: formData.get("notes").trim()
      });

    if (error) throw error;

    await loadUserData();
    movementDialog.close();

  } catch (error) {
    errorElement.textContent = "No se ha podido guardar: " + error.message;
  } finally {
    saveButton.disabled = false;
  }
});

// ===== OBJETIVO DE GRADUACIÓN =====

document.getElementById("edit-goal").addEventListener("click", () => {
  document.getElementById("goal-target-input").value = graduationTarget;
  goalDialog.showModal();
});

document.getElementById("close-goal-dialog").addEventListener("click", () => goalDialog.close());
document.getElementById("cancel-goal").addEventListener("click", () => goalDialog.close());

document.getElementById("goal-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const value = Number(document.getElementById("goal-target-input").value);

  if (!Number.isFinite(value) || value <= 0) return;

  const { error } = await supabaseClient
    .from("user_settings")
    .update({ graduation_target: value })
    .eq("user_id", currentUser.id);

  if (error) {
    alert("No se ha podido guardar el objetivo: " + error.message);
    return;
  }

  graduationTarget = value;
  renderDashboard();
  goalDialog.close();
});

// ===== NAVEGACIÓN =====

document.querySelectorAll(".nav-link").forEach(button => {
  button.addEventListener("click", () => showView(button.dataset.view));
});

document.querySelectorAll("[data-view-link]").forEach(button => {
  button.addEventListener("click", () => showView(button.dataset.viewLink));
});

function showView(name) {
  document.querySelectorAll(".view").forEach(view => view.classList.remove("active"));
  document.getElementById(`view-${name}`).classList.add("active");

  document.querySelectorAll(".nav-link").forEach(button => {
    button.classList.toggle("active", button.dataset.view === name);
  });

  if (name === "movimientos") renderMovements();
}

// ===== FECHA Y CUENTA =====

const today = new Date();

document.getElementById("today-date").textContent =
  new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(today);

const accountInfo = document.querySelector(".sidebar-bottom");
accountInfo.querySelector("strong").textContent = "Mi cuenta";
accountInfo.querySelector("small").textContent = "Cuenta privada";

const logoutButton = document.createElement("button");
logoutButton.type = "button";
logoutButton.className = "text-button";
logoutButton.textContent = "Salir";

logoutButton.addEventListener("click", async () => {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    alert("No se ha podido cerrar sesión: " + error.message);
    return;
  }

  currentUser = null;
  movements = [];
  graduationTarget = 1500;

  showLogin();
});
accountInfo.appendChild(logoutButton);

// ===== AUTENTICACIÓN =====

let isSignUp = false;

const loginScreen = document.getElementById("login-screen");
const appShell = document.querySelector(".app-shell");
const authForm = document.getElementById("auth-form");
const authSwitch = document.getElementById("auth-switch");
const authSubmit = document.getElementById("auth-submit");
const authMessage = document.getElementById("auth-message");

function showLogin() {
  loginScreen.hidden = false;
  appShell.hidden = true;
}

function showApp() {
  loginScreen.hidden = true;
  appShell.hidden = false;
}

authSwitch.addEventListener("click", () => {
  isSignUp = !isSignUp;

  authSubmit.textContent = isSignUp ? "Crear cuenta" : "Iniciar sesión";
  authSwitch.textContent = isSignUp ? "Iniciar sesión" : "Crear cuenta";

  document.getElementById("auth-switch-text").firstChild.textContent =
    isSignUp ? "¿Ya tienes cuenta? " : "¿Aún no tienes cuenta? ";

  authMessage.textContent = "";
});

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;

  authSubmit.disabled = true;
  authMessage.textContent = "Un momento...";

  try {
    if (isSignUp) {
      const { data, error } = await supabaseClient.auth.signUp({ email, password });

      if (error) throw error;

      if (!data.session) {
        authMessage.textContent =
          "¡Cuenta creada! Revisa tu correo para confirmar el registro.";
        return;
      }

      currentUser = data.user;
      await loadUserData();
      showApp();

    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      currentUser = data.user;
      await loadUserData();
      showApp();
    }

  } catch (error) {
    authMessage.textContent = error.message;
  } finally {
    authSubmit.disabled = false;
  }
});

// Comprobar si ya hay una sesión iniciada al abrir la página
async function checkSession() {
  showLogin();

  try {
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) throw error;

    if (data.session) {
      currentUser = data.session.user;
      await loadUserData();
      showApp();
    }
  } catch (error) {
    authMessage.textContent = error.message;
  }
}

checkSession();
