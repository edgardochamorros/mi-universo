/* Mi Universo Eres — app.js
   Notas y recuerdos compartidos con Supabase.
*/
(() => {
  "use strict";

  const START_DATE = "2026-04-25";
  const BUCKET = "Imagenes";
  const SIGNED_URL_SECONDS = 3600;
  const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

  const $ = (id) => document.getElementById(id);
  const client = (window.supabase?.createClient && window.SUPABASE_URL && window.SUPABASE_ANON_KEY)
    ? window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY)
    : null;

  let currentUser = null;
  let currentSpace = null;
  let coverObjectUrl = null;
  let busy = false;

  const requiredIds = [
    "coverPhoto", "photoPlaceholder", "photoInput", "daysCount",
    "authPanel", "authForm", "email", "password", "signupBtn",
    "authMessage", "contentPanel", "logoutBtn", "noteForm",
    "noteTitle", "noteBody", "noteMessage", "notesList"
  ];

  function message(id, text, isError = false) {
    const el = $(id);
    if (!el) return;
    el.textContent = text || "";
    el.style.color = isError ? "#ff9baf" : "";
  }

  function setBusy(value) {
    busy = value;
    document.querySelectorAll("button").forEach((b) => {
      if (b.dataset.keepEnabled !== "true") b.disabled = value;
    });
  }

  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[ch]);
  }

  function dateOnly(value) {
    if (!value) return "";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("es-CL", {
      day: "2-digit", month: "long", year: "numeric", timeZone: "UTC"
    }).format(d);
  }

  function inputDate(value) {
    if (!value) return new Date().toISOString().slice(0, 10);
    return String(value).slice(0, 10);
  }

  function setVisible(el, visible) {
    if (el) el.hidden = !visible;
  }

  function showAuth(show) {
    setVisible($("authPanel"), show);
    setVisible($("contentPanel"), !show);
  }

  function ensureStyles() {
    if ($("miUniversoDynamicStyles")) return;
    const style = document.createElement("style");
    style.id = "miUniversoDynamicStyles";
    style.textContent = `
      .mu-section{margin:22px 0;padding:18px;border:1px solid rgba(231,170,196,.24);border-radius:20px;background:rgba(255,255,255,.035)}
      .mu-section h2{margin:0 0 14px;color:#f6c7d9}
      .mu-form{display:grid;gap:10px;margin:12px 0 18px}
      .mu-form input,.mu-form textarea,.mu-form button,.mu-card button{font:inherit}
      .mu-form input,.mu-form textarea{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:12px;border:1px solid rgba(230,170,195,.35);background:rgba(0,0,0,.2);color:inherit}
      .mu-form textarea{min-height:92px;resize:vertical}
      .mu-actions{display:flex;gap:8px;flex-wrap:wrap}
      .mu-btn{border:1px solid rgba(236,176,200,.45);border-radius:999px;padding:9px 15px;background:rgba(206,119,158,.16);color:inherit;cursor:pointer}
      .mu-btn.danger{border-color:rgba(255,120,140,.5);background:rgba(255,70,100,.12)}
      .mu-list{display:grid;gap:12px}
      .mu-card{padding:15px;border:1px solid rgba(231,170,196,.2);border-radius:16px;background:rgba(0,0,0,.13);min-width:0}
      .mu-card h3{margin:0 0 6px;color:#f7d4e1;overflow-wrap:anywhere}
      .mu-card p{white-space:pre-wrap;overflow-wrap:anywhere}
      .mu-meta{font-size:.86em;opacity:.72;margin:0 0 8px}
      .mu-memory-img{display:block;width:100%;max-height:360px;object-fit:cover;border-radius:13px;margin:10px 0}
      .mu-empty{opacity:.7;text-align:center;padding:14px}
      .mu-editbox{margin-top:12px;padding-top:12px;border-top:1px solid rgba(231,170,196,.2)}
      .mu-small{font-size:.88em;opacity:.8}
      .mu-hidden{display:none!important}
    `;
    document.head.appendChild(style);
  }

  function ensureMemoriesArea() {
    let section = $("memoriesSection");
    if (section) return section;

    section = document.createElement("section");
    section.id = "memoriesSection";
    section.className = "mu-section";
    section.innerHTML = `
      <h2>Nuestros recuerdos 📸</h2>
      <form id="memoryForm" class="mu-form">
        <input id="memoryTitle" maxlength="120" placeholder="Título del recuerdo" required>
        <input id="memoryDate" type="date" required>
        <textarea id="memoryDescription" maxlength="5000" placeholder="Cuéntennos qué pasó en este momento..."></textarea>
        <label class="mu-small" for="memoryPhoto">Fotografía (máximo 8 MB)</label>
        <input id="memoryPhoto" type="file" accept="image/*">
        <div class="mu-actions">
          <button class="mu-btn" type="submit">Guardar recuerdo ❤️</button>
          <button class="mu-btn mu-hidden" id="cancelMemoryEdit" type="button">Cancelar edición</button>
        </div>
        <p id="memoryMessage" class="mu-small" aria-live="polite"></p>
      </form>
      <div id="memoriesList" class="mu-list"></div>
    `;
    const notes = $("notesList");
    const notesSection = notes?.closest("section") || notes?.parentElement;
    const content = $("contentPanel");
    if (notesSection?.parentElement) notesSection.parentElement.insertBefore(section, notesSection.nextSibling);
    else if (content) content.appendChild(section);
    else document.body.appendChild(section);
    return section;
  }

  function ensureNotesSection() {
    const list = $("notesList");
    if (!list) return;
    const parent = list.closest("section") || list.parentElement;
    if (parent && !parent.classList.contains("mu-section")) parent.classList.add("mu-section");
    const form = $("noteForm");
    if (form && !form.classList.contains("mu-form")) form.classList.add("mu-form");
  }

  async function getSpaceForUser(user) {
    const { data: membership, error: memberError } = await client
      .from("couple_members")
      .select("space_id, role, joined_at")
      .eq("user_id", user.id)
      .order("joined_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (memberError) throw memberError;
    if (!membership?.space_id) {
      throw new Error("Tu cuenta todavía no está vinculada al espacio compartido. Revisa couple_members en Supabase.");
    }

    const { data: space, error: spaceError } = await client
      .from("couple_spaces")
      .select("id, name, cover_path")
      .eq("id", membership.space_id)
      .single();

    if (spaceError) throw spaceError;
    return space;
  }

  async function signedImageUrl(path) {
    if (!path) return "";
    const { data, error } = await client.storage.from(BUCKET)
      .createSignedUrl(path, SIGNED_URL_SECONDS);
    if (error) throw error;
    return data.signedUrl;
  }

  async function loadCover() {
    const img = $("coverPhoto");
    const placeholder = $("photoPlaceholder");
    if (!img || !currentSpace) return;

    if (!currentSpace.cover_path) {
      img.removeAttribute("src");
      setVisible(img, false);
      setVisible(placeholder, true);
      return;
    }

    try {
      const url = await signedImageUrl(currentSpace.cover_path);
      img.src = url;
      setVisible(img, true);
      setVisible(placeholder, false);
    } catch (err) {
      console.error("No se pudo cargar la portada:", err);
      setVisible(img, false);
      setVisible(placeholder, true);
    }
  }

  async function uploadImage(file, folder) {
    if (!file) return null;
    if (!file.type.startsWith("image/")) throw new Error("Selecciona un archivo de imagen.");
    if (file.size > MAX_IMAGE_SIZE) throw new Error("La fotografía supera el límite de 8 MB.");
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `couple/${currentUser.id}/${folder}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const { error } = await client.storage.from(BUCKET).upload(path, file, {
      cacheControl: "3600", upsert: false, contentType: file.type
    });
    if (error) throw error;
    return path;
  }

  async function changeCover(file) {
    if (!file || !currentSpace) return;
    setBusy(true);
    try {
      const path = await uploadImage(file, "covers");
      const { error } = await client.from("couple_spaces")
        .update({ cover_path: path })
        .eq("id", currentSpace.id);
      if (error) throw error;
      currentSpace.cover_path = path;
      await loadCover();
      message("authMessage", "Portada compartida actualizada ❤️");
    } catch (err) {
      console.error(err);
      message("authMessage", err.message || "No se pudo cambiar la portada.", true);
    } finally {
      if ($("photoInput")) $("photoInput").value = "";
      setBusy(false);
    }
  }

  async function loadNotes() {
    const list = $("notesList");
    if (!list || !currentSpace) return;
    list.innerHTML = '<p class="mu-empty">Cargando notas...</p>';

    const { data, error } = await client.from("notes")
      .select("id, space_id, title, content, created_at")
      .eq("space_id", currentSpace.id)
      .order("created_at", { ascending: false });

    if (error) throw error;
    if (!data?.length) {
      list.innerHTML = '<p class="mu-empty">Todavía no hay notas. ¡Escriban la primera! 💌</p>';
      return;
    }

    list.innerHTML = data.map((note) => `
      <article class="mu-card" data-note-id="${escapeHtml(note.id)}">
        <h3>${escapeHtml(note.title || "Sin título")}</h3>
        <p class="mu-meta">${escapeHtml(dateOnly(note.created_at))}</p>
        <p>${escapeHtml(note.content || "")}</p>
        <div class="mu-actions">
          <button class="mu-btn" type="button" data-action="edit-note" data-id="${escapeHtml(note.id)}">✏️ Editar</button>
          <button class="mu-btn danger" type="button" data-action="delete-note" data-id="${escapeHtml(note.id)}">Eliminar</button>
        </div>
        <div class="mu-editbox mu-hidden" id="editNote-${escapeHtml(note.id)}">
                  <input id="editNoteTitle-${escapeHtml(note.id)}" maxlength="120" value="${escapeHtml(note.title || "")}" placeholder="Título">
          <textarea id="editNoteBody-${escapeHtml(note.id)}">${escapeHtml(note.content || "")}</textarea>
          <div class="mu-actions">
            <button class="mu-btn" type="button" data-action="save-note" data-id="${escapeHtml(note.id)}">Guardar cambios</button>
            <button class="mu-btn" type="button" data-action="cancel-note" data-id="${escapeHtml(note.id)}">Cancelar</button>
          </div>
        </div>
      </article>
    `).join("");
  }

  async function saveNote(event) {
    event.preventDefault();
    if (!currentSpace || busy) return;
    const title = $("noteTitle")?.value.trim() || "";
    const content = $("noteBody")?.value.trim() || "";
    if (!title && !content) {
      message("noteMessage", "Escribe un título o contenido para la nota.", true);
      return;
    }

    setBusy(true);
    message("noteMessage", "Guardando...");
    try {
      const { error } = await client.from("notes").insert({
        space_id: currentSpace.id,
        title: title || "Nota sin título",
        content
      });
      if (error) throw error;
      $("noteForm").reset();
      message("noteMessage", "Nota guardada ❤️");
      await loadNotes();
    } catch (err) {
      console.error(err);
      message("noteMessage", err.message || "No se pudo guardar la nota.", true);
    } finally {
      setBusy(false);
    }
  }

  async function loadMemories() {
    const list = $("memoriesList");
    if (!list || !currentSpace) return;
    list.innerHTML = '<p class="mu-empty">Cargando recuerdos...</p>';

    const { data, error } = await client.from("memories")
      .select("id, space_id, title, content, image_url, created_at")
      .eq("space_id", currentSpace.id)
      .order("created_at", { ascending: false });

    if (error) throw error;
    if (!data?.length) {
      list.innerHTML = '<p class="mu-empty">Aquí aparecerán sus fotografías y momentos especiales. ✨</p>';
      return;
    }

    const cards = await Promise.all(data.map(async (memory) => {
      let image = "";
      if (memory.image_url) {
        try { image = await signedImageUrl(memory.image_url); }
        catch (err) { console.warn("No se pudo abrir una foto:", err); }
      }
      return `
        <article class="mu-card" data-memory-id="${escapeHtml(memory.id)}">
          <h3>${escapeHtml(memory.title || "Nuestro recuerdo")}</h3>
          <p class="mu-meta">${escapeHtml(dateOnly(memory.created_at))}</p>
          ${image ? `<img class="mu-memory-img" src="${escapeHtml(image)}" alt="${escapeHtml(memory.title || "Fotografía de recuerdo")}" loading="lazy">` : ""}
          <p>${escapeHtml(memory.content || "")}</p>
          <div class="mu-actions">
            <button class="mu-btn" type="button" data-action="edit-memory" data-id="${escapeHtml(memory.id)}">✏️ Editar</button>
            <button class="mu-btn danger" type="button" data-action="delete-memory" data-id="${escapeHtml(memory.id)}">Eliminar</button>
          </div>
          <div class="mu-editbox mu-hidden" id="editMemory-${escapeHtml(memory.id)}">
            <input id="editMemoryTitle-${escapeHtml(memory.id)}" maxlength="120" value="${escapeHtml(memory.title || "")}" placeholder="Título">
            <input id="editMemoryDate-${escapeHtml(memory.id)}" type="date" value="${escapeHtml(inputDate(memory.created_at))}">
            <textarea id="editMemoryDescription-${escapeHtml(memory.id)}">${escapeHtml(memory.content || "")}</textarea>
            <label class="mu-small">Cambiar fotografía (opcional)</label>
            <input id="editMemoryPhoto-${escapeHtml(memory.id)}" type="file" accept="image/*">
            <div class="mu-actions">
              <button class="mu-btn" type="button" data-action="save-memory" data-id="${escapeHtml(memory.id)}">Guardar cambios</button>
              <button class="mu-btn" type="button" data-action="cancel-memory" data-id="${escapeHtml(memory.id)}">Cancelar</button>
            </div>
          </div>
        </article>
      `;
    }));
    list.innerHTML = cards.join("");
  }

  let editingMemoryId = null;

  function resetMemoryForm() {
    editingMemoryId = null;
    $("memoryForm")?.reset();
    if ($("memoryDate")) $("memoryDate").value = new Date().toISOString().slice(0, 10);
    const submit = $("memoryForm")?.querySelector('button[type="submit"]');
    if (submit) submit.textContent = "Guardar recuerdo ❤️";
    setVisible($("cancelMemoryEdit"), false);
  }

  async function saveMemory(event) {
    event.preventDefault();
    if (!currentSpace || busy) return;

    const title = $("memoryTitle")?.value.trim() || "";
    const content = $("memoryDescription")?.value.trim() || "";
    const date = $("memoryDate")?.value || new Date().toISOString().slice(0, 10);
    const file = $("memoryPhoto")?.files?.[0] || null;

    if (!title) {
      message("memoryMessage", "Escribe un título para el recuerdo.", true);
      return;
    }

    setBusy(true);
    message("memoryMessage", "Guardando recuerdo...");
    try {
      const imagePath = file ? await uploadImage(file, "memories") : null;
      const payload = {
        space_id: currentSpace.id,
        title,
        content,
        created_at: new Date(`${date}T12:00:00.000Z`).toISOString()
      };
      if (imagePath) payload.image_url = imagePath;

      const { error } = await client.from("memories").insert(payload);
      if (error) throw error;

      resetMemoryForm();
      message("memoryMessage", "Recuerdo guardado ❤️");
      await loadMemories();
    } catch (err) {
      console.error(err);
      message("memoryMessage", err.message || "No se pudo guardar el recuerdo.", true);
    } finally {
      setBusy(false);
    }
  }

  async function updateNote(id) {
    const title = $(`editNoteTitle-${id}`)?.value.trim() || "";
    const content = $(`editNoteBody-${id}`)?.value.trim() || "";
    if (!title && !content) return alert("La nota no puede quedar vacía.");
    setBusy(true);
    try {
      const { error } = await client.from("notes")
        .update({ title: title || "Nota sin título", content })
        .eq("id", id).eq("space_id", currentSpace.id);
      if (error) throw error;
      await loadNotes();
    } catch (err) {
      console.error(err);
      alert(err.message || "No se pudo actualizar la nota.");
    } finally { setBusy(false); }
  }

  async function updateMemory(id) {
    const title = $(`editMemoryTitle-${id}`)?.value.trim() || "";
    const content = $(`editMemoryDescription-${id}`)?.value.trim() || "";
    const date = $(`editMemoryDate-${id}`)?.value;
    const file = $(`editMemoryPhoto-${id}`)?.files?.[0] || null;
    if (!title || !date) return alert("Completa el título y la fecha.");
    setBusy(true);
    try {
      const payload = {
        title, content,
        created_at: new Date(`${date}T12:00:00.000Z`).toISOString()
      };
      if (file) payload.image_url = await uploadImage(file, "memories");
      const { error } = await client.from("memories")
        .update(payload).eq("id", id).eq("space_id", currentSpace.id);
      if (error) throw error;
      await loadMemories();
    } catch (err) {
      console.error(err);
      alert(err.message || "No se pudo actualizar el recuerdo.");
    } finally { setBusy(false); }
  }

  async function deleteRecord(table, id, label) {
    if (!confirm(`¿Seguro que quieres eliminar ${label}? Esta acción no se puede deshacer.`)) return;
    setBusy(true);
    try {
      const { error } = await client.from(table).delete()
        .eq("id", id).eq("space_id", currentSpace.id);
      if (error) throw error;
      if (table === "notes") await loadNotes();
      else await loadMemories();
    } catch (err) {
      console.error(err);
      alert(err.message || `No se pudo eliminar ${label}.`);
    } finally { setBusy(false); }
  }

  async function onListClick(event) {
    const button = event.target.closest("button[data-action]");
    if (!button || busy) return;
    const { action, id } = button.dataset;
    if (!id) return;

    if (action === "edit-note") setVisible($(`editNote-${id}`), true);
    if (action === "cancel-note") setVisible($(`editNote-${id}`), false);
    if (action === "save-note") await updateNote(id);
    if (action === "delete-note") await deleteRecord("notes", id, "esta nota");
    if (action === "edit-memory") setVisible($(`editMemory-${id}`), true);
    if (action === "cancel-memory") setVisible($(`editMemory-${id}`), false);
    if (action === "save-memory") await updateMemory(id);
    if (action === "delete-memory") await deleteRecord("memories", id, "este recuerdo");
  }

  async function refreshSharedContent() {
    await loadCover();
    await Promise.all([loadNotes(), loadMemories()]);
  }

  async function handleSession(session) {
    currentUser = session?.user || null;
    if (!currentUser) {
      currentSpace = null;
      showAuth(true);
      if ($("notesList")) $("notesList").innerHTML = "";
      if ($("memoriesList")) $("memoriesList").innerHTML = "";
      return;
    }

    showAuth(false);
    try {
      currentSpace = await getSpaceForUser(currentUser);
      await refreshSharedContent();
    } catch (err) {
      console.error(err);
      const target = $("authMessage") || $("noteMessage");
      if (target) {
        target.textContent = err.message || "No se pudo cargar el espacio compartido.";
        target.style.color = "#ff9baf";
      }
    }
       }
     async function init() {
    ensureStyles();
    ensureNotesSection();
    ensureMemoriesArea();

    const days = Math.max(0, Math.floor((Date.now() - new Date(`${START_DATE}T00:00:00`).getTime()) / 86400000));
    if ($("daysCount")) $("daysCount").textContent = String(days);

    if (!client) {
      message("authMessage", "No se pudo iniciar Supabase. Revisa que config.js y la librería Supabase estén cargados antes de app.js.", true);
      return;
    }
    if (!window.SUPABASE_URL || !window.SUPABASE_ANON_KEY) {
      message("authMessage", "Falta la configuración de Supabase en config.js.", true);
      return;
    }

    $("authForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      message("authMessage", "Ingresando...");
      try {
        const email = $("email")?.value.trim();
        const password = $("password")?.value || "";
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
        await handleSession(data.session);
      } catch (err) {
        message("authMessage", err.message || "No se pudo iniciar sesión.", true);
      } finally { setBusy(false); }
    });

    $("signupBtn")?.addEventListener("click", async () => {
      if (busy) return;
      const email = $("email")?.value.trim();
      const password = $("password")?.value || "";
      if (!email || password.length < 6) {
        message("authMessage", "Ingresa un correo y una contraseña de al menos 6 caracteres.", true);
        return;
      }
      setBusy(true);
      message("authMessage", "Creando cuenta...");
      try {
        const { error } = await client.auth.signUp({ email, password });
        if (error) throw error;
        message("authMessage", "Cuenta creada. Si Supabase solicita confirmación, revisa tu correo. Luego inicia sesión.", false);
      } catch (err) {
        message("authMessage", err.message || "No se pudo crear la cuenta.", true);
      } finally { setBusy(false); }
    });

    $("logoutBtn")?.addEventListener("click", async () => {
      if (busy) return;
      setBusy(true);
      try {
        const { error } = await client.auth.signOut();
        if (error) throw error;
        await handleSession(null);
      } catch (err) { alert(err.message || "No se pudo cerrar sesión."); }
      finally { setBusy(false); }
    });

    $("noteForm")?.addEventListener("submit", saveNote);
    $("notesList")?.addEventListener("click", onListClick);
    $("memoriesList")?.addEventListener("click", onListClick);
    $("memoryForm")?.addEventListener("submit", saveMemory);
    $("cancelMemoryEdit")?.addEventListener("click", resetMemoryForm);
    $("photoInput")?.addEventListener("change", (event) => changeCover(event.target.files?.[0]));

    $("memoryDate").value = new Date().toISOString().slice(0, 10);

    const { data, error } = await client.auth.getSession();
    if (error) {
      message("authMessage", error.message, true);
      return;
    }
    await handleSession(data.session);
    client.auth.onAuthStateChange((_event, session) => {
      // Evita bloquear el callback de Supabase mientras se consultan tablas.
      Promise.resolve().then(() => handleSession(session));
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
