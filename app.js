
/* MI UNIVERSO ERES — APP.JS
   ESPACIO COMPARTIDO, SINCRONIZADO Y EDICIÓN DE NOTAS
*/
(() => {
  "use strict";

  const START_DATE = "2026-04-25";
  const BUCKET = "Imagenes";
  const SIGNED_URL_SECONDS = 3600;
  const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

  const $ = (id) => document.getElementById(id);

  const requiredIds = [
    "daysCount", "authMessage", "authPanel",
    "contentPanel", "coverPhoto", "photoPlaceholder",
    "notesList", "noteMessage", "photoInput",
    "authForm", "email", "password", "signupBtn",
    "logoutBtn", "noteForm", "noteTitle", "noteBody"
  ];

  const missing = requiredIds.filter(id => !$(id));

  if (missing.length) {
    console.error("Faltan elementos HTML:", missing);
    if ($("authMessage")) {
      $("authMessage").textContent =
        `Faltan elementos: ${missing.join(", ")}`;
    }
    return;
  }

  const start = new Date(`${START_DATE}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  $("daysCount").textContent = Math.max(
    0,
    Math.floor((today - start) / 86400000)
  ).toLocaleString("es-CL");

  if (
    !window.supabase ||
    !window.SUPABASE_URL ||
    !window.SUPABASE_ANON_KEY
  ) {
    $("authMessage").textContent =
      "No se pudo cargar Supabase. Revisa config.js.";
    return;
  }

  const client = window.supabase.createClient(
    window.SUPABASE_URL,
    window.SUPABASE_ANON_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    }
  );

  let currentUser = null;
  let currentSpaceId = null;
  let notesChannel = null;
  let spaceChannel = null;
  let sessionRun = 0;
  let coverRun = 0;

  // Identifica la nota que estamos modificando.
  let editingNoteId = null;

  function message(id, text) {
    const el = $(id);
    if (el) el.textContent = text || "";
  }

  function displayCover(url) {
    if (!url) return;

    $("coverPhoto").src = url;
    $("coverPhoto").hidden = false;
    $("photoPlaceholder").hidden = true;
  }

  function hideCover() {
    $("coverPhoto").removeAttribute("src");
    $("coverPhoto").hidden = true;
    $("photoPlaceholder").hidden = false;
  }

  function showSpaceError(error) {
    console.error("Error consultando espacio:", error);

    message(
      "noteMessage",
      `Error del espacio: ${error?.message || "Error desconocido"}`
    );
  }

  async function getMySpace(user) {
    if (!user?.id) {
      return {
        spaceId: null,
        error: new Error("No hay usuario autenticado.")
      };
    }

    const { data, error } = await client
      .from("couple_members")
      .select("space_id")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (error) return { spaceId: null, error };

    if (!data?.space_id) {
      return {
        spaceId: null,
        error: new Error(
          "Este usuario todavía no pertenece a un espacio."
        )
      };
    }

    return { spaceId: data.space_id, error: null };
  }

  async function getPrivateImageUrl(path) {
    if (!path) return null;

    const { data, error } = await client.storage
      .from(BUCKET)
      .createSignedUrl(path, SIGNED_URL_SECONDS);

    if (error) {
      console.error("Error obteniendo imagen:", error);
      return null;
    }

    return data?.signedUrl || null;
  }

  async function loadCover() {
    if (!currentSpaceId) return;

    const run = ++coverRun;
    const expectedSpace = currentSpaceId;

    const { data, error } = await client
      .from("couple_spaces")
      .select("cover_path")
      .eq("id", expectedSpace)
      .maybeSingle();

    if (run !== coverRun || currentSpaceId !== expectedSpace) return;

    if (error) {
      console.error("Error cargando portada:", error);
      return;
    }

    if (!data?.cover_path) {
      hideCover();
      return;
    }

    const url = await getPrivateImageUrl(data.cover_path);

    if (run !== coverRun || currentSpaceId !== expectedSpace) return;

    if (url) displayCover(url);
  }

  async function uploadCover(file) {
    if (!currentUser || !currentSpaceId || !file) return;

    if (!file.type.startsWith("image/")) {
      return message("noteMessage", "Selecciona una imagen.");
    }

    if (file.size > MAX_IMAGE_SIZE) {
      return message(
        "noteMessage",
        "La fotografía debe pesar menos de 8 MB."
      );
    }

    const userAtStart = currentUser.id;
    const spaceAtStart = currentSpaceId;

    message("noteMessage", "Subiendo portada…");

    const ext = (
      file.name.split(".").pop() || "jpg"
    ).toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";

    const path =
      `couple/${userAtStart}/cover-${Date.now()}.${ext}`;

    const { error: uploadError } = await client.storage
      .from(BUCKET)
      .upload(path, file, {
        upsert: false,
        contentType: file.type
      });

    if (uploadError) {
      return message(
        "noteMessage",
        `Error al subir: ${uploadError.message}`
      );
    }

    if (
      currentUser?.id !== userAtStart ||
      currentSpaceId !== spaceAtStart
    ) return;

    const { data: saved, error: saveError } = await client
      .from("couple_spaces")
      .update({ cover_path: path })
      .eq("id", spaceAtStart)
      .select("id,cover_path")
      .maybeSingle();

    if (saveError || !saved) {
      console.error("Error guardando portada:", saveError);

      return message(
        "noteMessage",
        `No se pudo guardar la portada: ${
          saveError?.message || "No se actualizó ningún espacio."
        }`
      );
    }

    await loadCover();
    message("noteMessage", "¡Portada compartida actualizada! ❤️");
  }

  // Prepara el formulario para crear una nota nueva.
  function resetNoteEditor() {
    editingNoteId = null;
    $("noteForm").reset();

    const submit = $("noteForm").querySelector(
      'button[type="submit"]'
    );

    if (submit) submit.textContent = "💗 Guardar nota";

    const heading = $("noteForm").querySelector("h3, h2");

    if (heading) heading.textContent = "Dejar una nota 💌";

    const cancel = $("noteCancelDynamic");
    if (cancel) cancel.hidden = true;
  }

  // Crea el botón para cancelar la edición sin modificar el HTML.
  function prepareNoteEditor() {
    if ($("noteCancelDynamic")) return;

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.id = "noteCancelDynamic";
    cancel.className = "button soft";
    cancel.textContent = "Cancelar edición";
    cancel.hidden = true;

    cancel.addEventListener("click", () => {
      resetNoteEditor();
      message("noteMessage", "Edición cancelada.");
    });

    $("noteForm").append(cancel);
  }

  // Carga las notas y agrega el lápiz de edición a cada una.
  async function loadNotes() {
    if (!currentSpaceId) return;

    const expectedSpace = currentSpaceId;

    const { data, error } = await client
      .from("notes")
      .select("id,title,content,created_at")
      .eq("space_id", expectedSpace)
      .order("created_at", { ascending: false });

    if (currentSpaceId !== expectedSpace) return;

    if (error) {
      console.error("Error cargando notas:", error);
      $("notesList").textContent =
        `No se pudieron cargar las notas: ${error.message}`;
      return;
    }

    $("notesList").replaceChildren();

    if (!data?.length) {
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent =
        "Todavía no hay notas. Pueden guardar la primera 💗";
      $("notesList").append(p);
      return;
    }

    for (const item of data) {
      const article = document.createElement("article");
      article.className = "note";

      const h = document.createElement("h4");
      h.textContent = item.title || "Sin título";

      const p = document.createElement("p");
      p.textContent = item.content || "";

      const time = document.createElement("time");
      time.textContent = item.created_at
        ? new Date(item.created_at).toLocaleString("es-CL")
        : "";

      // Botón lápiz para modificar la nota.
      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "button soft small";
      editButton.textContent = "✏️";
      editButton.title = "Modificar esta nota";
      editButton.setAttribute(
        "aria-label",
        `Editar nota: ${item.title || "Sin título"}`
      );

      editButton.addEventListener("click", () => {
        editingNoteId = item.id;

        $("noteTitle").value = item.title || "";
        $("noteBody").value = item.content || "";

        const submit = $("noteForm").querySelector(
          'button[type="submit"]'
        );

        if (submit) submit.textContent = "💗 Guardar cambios";

        const heading = $("noteForm").querySelector("h3, h2");

        if (heading) heading.textContent = "Modificar nota ✏️";

        $("noteCancelDynamic").hidden = false;

        $("noteTitle").focus();

        message(
          "noteMessage",
          "Modifica tu nota y pulsa Guardar cambios."
        );

        $("noteForm").scrollIntoView({
          behavior: "smooth",
          block: "center"
        });
      });

      const actions = document.createElement("div");
      actions.className = "actions";
      actions.append(editButton);

      article.append(h, p, time, actions);
      $("notesList").append(article);
    }
  }

  function subscribeNotes() {
    if (!currentSpaceId) return;

    notesChannel = client
      .channel(`shared-notes-${currentSpaceId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notes",
          filter: `space_id=eq.${currentSpaceId}`
        },
        () => loadNotes()
      )
      .subscribe(status => {
        console.log("Sincronización notas:", status);
      });
  }

  function subscribeSpace() {
    if (!currentSpaceId) return;

    spaceChannel = client
      .channel(`shared-space-${currentSpaceId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "couple_spaces",
          filter: `id=eq.${currentSpaceId}`
        },
        () => loadCover()
      )
      .subscribe(status => {
        console.log("Sincronización portada:", status);
      });
  }

  async function removeChannels() {
    const channels = [notesChannel, spaceChannel];

    notesChannel = null;
    spaceChannel = null;

    for (const channel of channels) {
      if (channel) await client.removeChannel(channel);
    }
  }

  async function showSession(session) {
    const thisRun = ++sessionRun;

    currentUser = session?.user || null;
    currentSpaceId = null;
    ++coverRun;

    resetNoteEditor();

    await removeChannels();

    if (thisRun !== sessionRun) return;

    $("authPanel").hidden = !!currentUser;
    $("contentPanel").hidden = !currentUser;

    if (!currentUser) {
      hideCover();
      $("notesList").replaceChildren();
      message("noteMessage", "");
      return;
    }

    message("noteMessage", "Conectando con vuestro universo…");

    const result = await getMySpace(currentUser);

    if (thisRun !== sessionRun) return;

    if (result.error) {
      showSpaceError(result.error);
      return;
    }

    currentSpaceId = result.spaceId;

    console.log("Mi Universo conectado:", currentSpaceId);

    await loadCover();

    if (thisRun !== sessionRun) return;

    await loadNotes();

    if (thisRun !== sessionRun) return;

    subscribeNotes();
    subscribeSpace();

    message("noteMessage", "Conectados a Nuestro Universo ❤️");
  }

  $("photoInput").addEventListener("change", async event => {
    try {
      await uploadCover(event.target.files?.[0]);
    } catch (error) {
      console.error(error);
      message("noteMessage", "Error inesperado al subir la portada.");
    }

    event.target.value = "";
  });

  $("authForm").addEventListener("submit", async event => {
    event.preventDefault();

    message("authMessage", "Conectando…");

    const { error } = await client.auth.signInWithPassword({
      email: $("email").value.trim(),
      password: $("password").value
    });

    if (error) {
      message(
        "authMessage",
        `No se pudo iniciar sesión: ${error.message}`
      );
    }
  });

  $("signupBtn").addEventListener("click", async () => {
    message("authMessage", "Creando cuenta…");

    const { data, error } = await client.auth.signUp({
      email: $("email").value.trim(),
      password: $("password").value
    });

    if (error) {
      message("authMessage", `No se pudo crear la cuenta: ${error.message}`);
    } else {
      message(
        "authMessage",
        data.session
          ? "Cuenta creada correctamente."
          : "Revisa tu correo para confirmar la cuenta."
      );
    }
  });

  $("logoutBtn").addEventListener("click", async () => {
    message("noteMessage", "Cerrando sesión…");

    const { error } = await client.auth.signOut();

    if (error) {
      message(
        "noteMessage",
        `No se pudo cerrar sesión: ${error.message}`
      );
    }
  });

  prepareNoteEditor();

  // Guarda una nota nueva o actualiza una existente.
  $("noteForm").addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser || !currentSpaceId) {
      return message(
        "noteMessage",
        "Espera a que se conecte vuestro espacio."
      );
    }

    const title = $("noteTitle").value.trim();
    const content = $("noteBody").value.trim();

    if (!title || !content) {
      return message(
        "noteMessage",
        "Completa el título y el contenido."
      );
    }

    const spaceAtStart = currentSpaceId;
    const noteAtStart = editingNoteId;

    message(
      "noteMessage",
      noteAtStart ? "Actualizando nota…" : "Guardando nota…"
    );

    let error;
    let saved;

    if (noteAtStart) {
      const result = await client
        .from("notes")
        .update({ title, content })
        .eq("id", noteAtStart)
        .eq("space_id", spaceAtStart)
        .select("id")
        .maybeSingle();

      error = result.error;
      saved = result.data;
    } else {
      const result = await client
        .from("notes")
        .insert({
          space_id: spaceAtStart,
          title,
          content
        });

      error = result.error;
    }

    if (error) {
      console.error("Error guardando nota:", error);

      return message(
        "noteMessage",
        `No se pudo guardar: ${error.message}`
      );
    }

    if (currentSpaceId !== spaceAtStart) return;

    if (noteAtStart && !saved) {
      return message(
        "noteMessage",
        "No se pudo actualizar la nota. Revisa los permisos de edición en Supabase."
      );
    }

    resetNoteEditor();

    message(
      "noteMessage",
      noteAtStart
        ? "¡Nota actualizada correctamente! ❤️"
        : "¡Nota compartida guardada! 💗"
    );

    await loadNotes();
  });

  client.auth.onAuthStateChange((_event, session) => {
    Promise.resolve().then(() => showSession(session));
  });

  client.auth.getSession()
    .then(({ data, error }) => {
      if (error) {
        message(
          "authMessage",
          `Error recuperando sesión: ${error.message}`
        );
        return;
      }

      showSession(data.session);
    })
    .catch(error => {
      console.error(error);
      message(
        "authMessage",
        `Error inesperado: ${error.message || error}`
      );
    });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js")
        .catch(error => {
          console.error("Error Service Worker:", error);
        });
    });
  }

})();
niciar sesión: ${error.message}`
      );
    }
  });

  $("signupBtn").addEventListener("click", async () => {
    message("authMessage", "Creando cuenta…");

    const { data, error } = await client.auth.signUp({
      email: $("email").value.trim(),
      password: $("password").value
    });

    if (error) {
      message(
        "authMessage",
        `No se pudo crear la cuenta: ${error.message}`
      );
    } else {
      message(
        "authMessage",
        data.session
          ? "Cuenta creada correctamente."
          : "Revisa tu correo para confirmar la cuenta."
      );
    }
  });

  $("logoutBtn").addEventListener("click", async () => {
    message("noteMessage", "Cerrando sesión…");

    const { error } = await client.auth.signOut();

    if (error) {
      message(
        "noteMessage",
        `No se pudo cerrar sesión: ${error.message}`
      );
    }
  });

  $("noteForm").addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser || !currentSpaceId) {
      return message(
        "noteMessage",
        "Espera a que se conecte vuestro espacio."
      );
    }

    const title = $("noteTitle").value.trim();
    const content = $("noteBody").value.trim();

    if (!title || !content) {
      return message(
        "noteMessage",
        "Completa el título y el contenido."
      );
    }

    const spaceAtStart = currentSpaceId;

    message("noteMessage", "Guardando nota…");

    const { error } = await client
      .from("notes")
      .insert({
        space_id: spaceAtStart,
        title,
        content
      });

    if (error) {
      console.error("Error guardando nota:", error);

      return message(
        "noteMessage",
        `No se pudo guardar: ${error.message}`
      );
    }

    if (currentSpaceId !== spaceAtStart) return;

    $("noteForm").reset();

    message(
      "noteMessage",
      "¡Nota compartida guardada! 💗"
    );

    await loadNotes();
  });

  client.auth.onAuthStateChange((_event, session) => {
    Promise.resolve().then(() => showSession(session));
  });

  client.auth.getSession()
    .then(({ data, error }) => {
      if (error) {
        message(
          "authMessage",
          `Error recuperando sesión: ${error.message}`
        );
        return;
      }

      showSession(data.session);
    })
    .catch(error => {
      console.error(error);
      message(
        "authMessage",
        `Error inesperado: ${error.message || error}`
      );
    });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js")
        .catch(error => {
          console.error("Error Service Worker:", error);
        });
    });
  }

})();
