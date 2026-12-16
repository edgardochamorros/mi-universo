
/* Mi Universo Eres — app.js corregido */
(() => {
  "use strict";

  const START_DATE = "2026-04-25";
  const BUCKET = "Imagenes";
  const SIGNED_URL_SECONDS = 3600;
  const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
  const $ = (id) => document.getElementById(id);

  const requiredIds = [
    "daysCount", "authMessage", "authPanel", "contentPanel", "coverPhoto",
    "photoPlaceholder", "notesList", "noteMessage", "photoInput", "authForm",
    "email", "password", "signupBtn", "logoutBtn", "noteForm", "noteTitle", "noteBody"
  ];

  const missing = requiredIds.filter((id) => !$(id));

  if (missing.length) {
    console.error("Mi Universo: faltan elementos HTML:", missing);
    const authMessage = $("authMessage");
    if (authMessage) {
      authMessage.textContent =
        `Faltan elementos en index.html: ${missing.join(", ")}`;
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
  let sessionRun = 0;

  function message(id, text) {
    const el = $(id);
    if (el) el.textContent = text || "";
  }

  function showSpaceError(error) {
    console.error(
      "Mi Universo — error consultando couple_members:",
      error
    );

    const code = error?.code ? `${error.code}: ` : "";
    const detail =
      error?.message ||
      error?.details ||
      "Supabase no devolvió detalles.";

    message(
      "noteMessage",
      `No se pudo consultar tu espacio (${code}${detail}).`
    );
  }

  function displayCover(url) {
    if (!url) return;
    $("coverPhoto").src = url;
    $("coverPhoto").hidden = false;
    $("photoPlaceholder").hidden = true;
  }

  async function getMySpace(user) {
    if (!user?.id) {
      return {
        spaceId: null,
        error: new Error("No hay un usuario autenticado.")
      };
    }

    console.log("Usuario autenticado:", user.id);

    const { data, error } = await client
      .from("couple_members")
      .select("space_id")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (error) {
      return { spaceId: null, error };
    }

    console.log("Membresía encontrada:", data);

    if (!data?.space_id) {
      return {
        spaceId: null,
        error: new Error(
          `No se encontró membresía para el usuario ${user.id}.`
        )
      };
    }

    return {
      spaceId: data.space_id,
      error: null
    };
  }
  
  async function getPrivateImageUrl(path) {
    if (!path) return null;

    const { data, error } = await client.storage
      .from(BUCKET)
      .createSignedUrl(path, SIGNED_URL_SECONDS);

    if (error) {
      console.error("Error generando enlace de imagen:", error);
      return null;
    }

    return data?.signedUrl || null;
  }

  async function loadCover() {
    if (!currentSpaceId) return;

    const { data, error } = await client
      .from("couple_spaces")
      .select("cover_path")
      .eq("id", currentSpaceId)
      .maybeSingle();

    if (error) {
      console.error("Error consultando portada:", error);
      return;
    }

    if (!data?.cover_path) {
      $("coverPhoto").hidden = true;
      $("photoPlaceholder").hidden = false;
      return;
    }

    const url = await getPrivateImageUrl(data.cover_path);
    if (url) displayCover(url);
  }

  async function uploadCover(file) {
    if (!currentUser || !currentSpaceId || !file) return;

    if (!file.type.startsWith("image/")) {
      return message("noteMessage", "Elige una imagen.");
    }

    if (file.size > MAX_IMAGE_SIZE) {
      return message(
        "noteMessage",
        "La foto debe pesar menos de 8 MB."
      );
    }

    message("noteMessage", "Subiendo fotografía…");

    const ext = (
      file.name.split(".").pop() || "jpg"
    ).toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";

    const path =
      `couple/${currentUser.id}/cover-${Date.now()}.${ext}`;

    const { error: uploadError } = await client.storage
      .from(BUCKET)
      .upload(path, file, {
        upsert: false,
        contentType: file.type
      });

    if (uploadError) {
      return message(
        "noteMessage",
        `No se pudo subir: ${uploadError.message}`
      );
    }

    const { error: saveError } = await client
      .from("couple_spaces")
      .update({ cover_path: path })
      .eq("id", currentSpaceId);

    if (saveError) {
      return message(
        "noteMessage",
        `No se pudo guardar la portada: ${saveError.message}`
      );
    }

    const url = await getPrivateImageUrl(path);
    if (url) displayCover(url);

    message("noteMessage", "Fotografía actualizada. ❤️");
  }

  async function loadNotes() {
    if (!currentSpaceId) return;

    const { data, error } = await client
      .from("notes")
      .select("id,title,content,created_at")
      .eq("space_id", currentSpaceId)
      .order("created_at", { ascending: false });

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

      article.append(h, p, time);
      $("notesList").append(article);
    }
  }

  function subscribeNotes() {
    if (!currentSpaceId) return;

    if (notesChannel) {
      client.removeChannel(notesChannel);
      notesChannel = null;
    }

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
      .subscribe((status) => {
        console.log("Sincronización de notas:", status);
      });
            }
  
  async function showSession(session) {
    const thisRun = ++sessionRun;

    currentUser = session?.user || null;
    currentSpaceId = null;

    if (notesChannel) {
      await client.removeChannel(notesChannel);
      notesChannel = null;
    }

    if (thisRun !== sessionRun) return;

    $("authPanel").hidden = !!currentUser;
    $("contentPanel").hidden = !currentUser;

    if (!currentUser) {
      $("coverPhoto").hidden = true;
      $("photoPlaceholder").hidden = false;
      $("notesList").replaceChildren();
      message("noteMessage", "");
      return;
    }

    message(
      "noteMessage",
      "Sesión iniciada. Buscando vuestro espacio compartido…"
    );

    const result = await getMySpace(currentUser);

    if (thisRun !== sessionRun) return;

    if (result.error) {
      showSpaceError(result.error);
      return;
    }

    currentSpaceId = result.spaceId;

    console.info(
      "Mi Universo — espacio conectado:",
      currentSpaceId
    );

    await loadCover();

    if (thisRun !== sessionRun) return;

    await loadNotes();

    if (thisRun !== sessionRun) return;

    subscribeNotes();

    message(
      "noteMessage",
      "Conectados a Nuestro Universo ❤️"
    );
  }

  $("photoInput").addEventListener("change", async (e) => {
    await uploadCover(e.target.files?.[0]);
    e.target.value = "";
  });

  $("authForm").addEventListener("submit", async (e) => {
    e.preventDefault();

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
    } else {
      message(
        "authMessage",
        "Inicio de sesión correcto. Cargando vuestro espacio…"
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
          ? "Cuenta creada."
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

  $("noteForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    if (!currentUser || !currentSpaceId) {
      return message(
        "noteMessage",
        "No estás conectado al espacio compartido. Espera a que termine la conexión."
      );
    }

    const title = $("noteTitle").value.trim();
    const content = $("noteBody").value.trim();

    if (!title || !content) {
      return message(
        "noteMessage",
        "Completa el título y la nota."
      );
    }

    message("noteMessage", "Guardando nota…");

    const { error } = await client
      .from("notes")
      .insert({
        space_id: currentSpaceId,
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

    $("noteForm").reset();

    message(
      "noteMessage",
      "¡Nota compartida guardada! 💗"
    );

    await loadNotes();
  });

  // Evita consultas dentro del callback interno de autenticación.
  client.auth.onAuthStateChange((_event, session) => {
    Promise.resolve().then(() => showSession(session));
  });

  client.auth.getSession()
    .then(({ data, error }) => {
      if (error) {
        console.error("Error recuperando sesión:", error);
        message(
          "authMessage",
          `No se pudo recuperar la sesión: ${error.message}`
        );
        return;
      }

      showSession(data.session);
    })
    .catch((error) => {
      console.error("Error inesperado:", error);

      message(
        "authMessage",
        `Error recuperando sesión: ${error.message || error}`
      );
    });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js")
        .catch((error) => {
          console.error("Error Service Worker:", error);
        });
    });
  }
})();

