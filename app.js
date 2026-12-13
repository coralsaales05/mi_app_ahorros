let movements = [];
let currentUser = null;

const movementDialog = document.getElementById("movement-dialog");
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


function getAccountTotals(account) {
  const accountMovements = movements.filter(
    m => (m.account || "personal") === account
  );

  const income = accountMovements
    .filter(m => m.type === "ingreso")
    .reduce((sum, m) => sum + Number(m.amount), 0);

  const expenses = accountMovements
    .filter(m => m.type === "gasto")
    .reduce((sum, m) => sum + Number(m.amount), 0);

  return {
    income,
    expenses,
    available: income - expenses
  };
}

function getTotals() {
  const personal = getAccountTotals("personal");
  const beca = getAccountTotals("beca_mec");
  const graduation = getAccountTotals("graduacion");

  return {
    income: personal.income + beca.income + graduation.income,
    expenses: personal.expenses + beca.expenses + graduation.expenses,
    saved: graduation.available,
    available: personal.available + beca.available + graduation.available,
    personal,
    beca,
    graduation
  };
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

  const accountNames = {
    personal: "Cuenta personal",
    beca_mec: "Beca MEC",
    graduacion: "Graduación"
  };

  const accountName = accountNames[movement.account] || "Cuenta personal";

  return `
    <div class="movement-item">
      <span class="movement-symbol ${movement.type}">${icon}</span>

      <div class="movement-description">
        <b>${escapeHTML(movement.concept)}</b>
        <small>
          ${escapeHTML(movement.category)} ·
          ${accountName} ·
          ${formatDate(movement.date)}
        </small>
      </div>

      <span class="movement-amount ${movement.type}">
        ${sign}${money(movement.amount)}
      </span>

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



function renderAccountSections() {
  const accounts = [
    {
      key: "personal",
      totals: getAccountTotals("personal"),
      balanceId: "personal-balance",
      incomeId: "personal-income",
      expensesId: "personal-expenses",
      movementsId: "personal-movements"
    },
    {
      key: "beca_mec",
      totals: getAccountTotals("beca_mec"),
      balanceId: "beca-balance",
      incomeId: "beca-income",
      expensesId: "beca-expenses",
      movementsId: "beca-movements"
    }
  ];

  const empty = `
    <div class="empty-state">
      <span>♡</span>
      <b>Aún no hay movimientos</b>
      <p>Cuando añadas un ingreso o un gasto, aparecerá aquí.</p>
    </div>`;

  accounts.push({
  key: "graduacion",
  totals: getAccountTotals("graduacion"),
  balanceId: "graduacion-balance",
  incomeId: "graduacion-income",
  expensesId: "graduacion-expenses",
  movementsId: "graduacion-movements"
});

  accounts.forEach(account => {
    const totals = account.totals;

    if (account.balanceId) {
      document.getElementById(account.balanceId).textContent = money(totals.available);
      document.getElementById(account.incomeId).textContent = money(totals.income);
      document.getElementById(account.expensesId).textContent = money(totals.expenses);
    }

    if (account.movementsId) {
      const container = document.getElementById(account.movementsId);
      const accountMovements = movements
        .filter(m => (m.account || "personal") === account.key)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

      container.innerHTML = accountMovements.length
        ? accountMovements.map(movementHTML).join("")
        : empty;
    }
  });
}

function renderDashboard() {
  const totals = getTotals();

  document.getElementById("available-balance").textContent = money(totals.available);
  document.getElementById("total-savings").textContent = money(totals.saved);
  document.getElementById("total-income").textContent = money(totals.income);
  document.getElementById("total-expenses").textContent = money(totals.expenses);

  document.getElementById("graduation-saved").textContent = money(totals.saved);

  renderMovements();
  renderAccountSections();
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
  account: m.account || "personal",
  notes: m.notes,
  createdAt: new Date(m.created_at).getTime()
}));

  renderDashboard();
}

// ===== REGISTRAR MOVIMIENTOS EN SUPABASE =====

function openMovement(type = "ingreso") {
  movementForm.reset();

  document.querySelector(`input[name="type"][value="${type}"]`).checked = true;

  document.getElementById("date").value = new Date().toISOString().slice(0, 10);

  const activeView = document.querySelector(".view.active")?.id;

  const accountByView = {
    "view-personal": "personal",
    "view-beca": "beca_mec",
    "view-ahorros": "graduacion"
  };

  document.getElementById("account").value =
    accountByView[activeView] || "personal";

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
  const account = formData.get("account");
  const amount = Number(formData.get("amount"));

  const accountTotals = getAccountTotals(account);

  const errorElement = document.getElementById("form-error");
  const saveButton = movementForm.querySelector('button[type="submit"]');

  if (!Number.isFinite(amount) || amount <= 0) {
    errorElement.textContent = "Introduce una cantidad válida mayor que cero.";
    return;
  }

  if (type === "gasto" && amount > accountTotals.available) {
    errorElement.textContent =
      "Este gasto supera el dinero disponible en esta cuenta.";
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
        account,
        reserve: 0,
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




// ===== NAVEGACIÓN =====

document.querySelectorAll(".nav-link").forEach(button => {
  button.addEventListener("click", () => showView(button.dataset.view));
});

document.querySelectorAll("[data-view-link]").forEach(button => {
  button.addEventListener("click", () => showView(button.dataset.viewLink));
});

function showView(name) {
  document.querySelectorAll(".view").forEach(view => {
    view.classList.remove("active");
  });

  document.getElementById(`view-${name}`).classList.add("active");

  document.querySelectorAll(".nav-link").forEach(button => {
    button.classList.toggle("active", button.dataset.view === name);
  });

  if (name === "movimientos") {
    renderMovements();
  }

  if (name === "personal" || name === "beca" || name === "ahorros") {
    renderAccountSections();
  }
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
