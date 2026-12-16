
(() => {
  const START_DATE = "2026-04-25";
  const BUCKET = "Imagenes";
  const SIGNED_URL_SECONDS = 3600;
  const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

  const $ = (id) => document.getElementById(id);

  const start = new Date(`${START_DATE}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const days = Math.max(
    0,
    Math.floor((today - start) / 86400000)
  );

  $("daysCount").textContent = days.toLocaleString("es-CL");

  if (
    !window.supabase ||
    !window.SUPABASE_URL ||
    !window.SUPABASE_ANON_KEY ||
    window.SUPABASE_ANON_KEY.includes("PEGA_AQUI")
  ) {
    $("authMessage").textContent =
      "Falta configurar la clave pública de Supabase en config.js.";
    return;
  }

  const client = window.supabase.createClient(
    window.SUPABASE_URL,
    window.SUPABASE_ANON_KEY
  );

  let currentUser = null;

  function message(id, text) {
    const element = $(id);
    if (element) element.textContent = text || "";
  }

  function displayCover(url) {
    if (!url) return;

    $("coverPhoto").src = url;
    $("coverPhoto").hidden = false;
    $("photoPlaceholder").hidden = true;
  }

  // Genera un enlace temporal para una fotografía privada.
  async function getPrivateImageUrl(path) {
    if (!path) return null;

    const { data, error } = await client.storage
      .from(BUCKET)
      .createSignedUrl(path, SIGNED_URL_SECONDS);

    if (error) {
      console.error("Error generando enlace privado:", error);
      return null;
    }

    return data?.signedUrl || null;
  }

  // Busca el espacio compartido del usuario.
  async function getMySpace() {
    if (!currentUser) return null;

    const { data, error } = await client
      .from("couple_members")
      .select("space_id")
      .eq("user_id", currentUser.id)
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("Error buscando espacio:", error);
      return null;
    }

    return data?.space_id || null;
  }

  // Carga la fotografía del espacio compartido.
  async function loadCover() {
    if (!currentUser) return;

    const spaceId = await getMySpace();

    if (!spaceId) {
      console.error("El usuario no tiene un espacio compartido.");
      return message(
        "noteMessage",
        "No se encontró el espacio compartido."
      );
    }

    const { data, error } = await client
      .from("couple_spaces")
      .select("cover_path")
      .eq("id", spaceId)
      .maybeSingle();

    if (error) {
      console.error("Error consultando portada:", error);
      return message(
        "noteMessage",
        `No se pudo consultar la fotografía: ${error.message}`
      );
    }

    if (!data?.cover_path) {
      $("coverPhoto").hidden = true;
      $("photoPlaceholder").hidden = false;
      return;
    }

    const url = await getPrivateImageUrl(data.cover_path);

    if (url) {
      displayCover(url);
    } else {
      message(
        "noteMessage",
        "No se pudo abrir la fotografía privada."
      );
    }
  }

  // Sube una fotografía al bucket privado.
  async function uploadCover(file) {
    if (!currentUser) {
      return message(
        "authMessage",
        "Inicia sesión antes de cambiar la foto."
      );
    }

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      return message(
        "noteMessage",
        "Elige un archivo de imagen."
      );
    }

    if (file.size > MAX_IMAGE_SIZE) {
      return message(
        "noteMessage",
        "La foto debe pesar menos de 8 MB."
      );
    }

    message("noteMessage", "Buscando espacio compartido…");

    const spaceId = await getMySpace();

    if (!spaceId) {
      return message(
        "noteMessage",
        "No se encontró el espacio compartido."
      );
    }

    message("noteMessage", "Subiendo fotografía…");

    const ext = (
      file.name.split(".").pop() || "jpg"
    ).toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";

    // Se mantiene la ruta compatible con las políticas
    // actuales de Storage.
    const path =
      `couple/${currentUser.id}/cover-${Date.now()}.${ext}`;

    const { error: uploadError } = await client.storage
      .from(BUCKET)
      .upload(path, file, {
        upsert: false,
        contentType: file.type
      });

    if (uploadError) {
      console.error("Error subiendo fotografía:", uploadError);

      return message(
        "noteMessage",
        `No se pudo subir la foto: ${uploadError.message}`
      );
    }

    // Guarda la ruta en el espacio compartido.
    const { error: saveError } = await client
      .from("couple_spaces")
      .update({
        cover_path: path
      })
      .eq("id", spaceId);

    if (saveError) {
      console.error("Error guardando portada:", saveError);

      const { error: removeError } = await client.storage
        .from(BUCKET)
        .remove([path]);

      if (removeError) {
        console.error(
          "No se pudo retirar la fotografía:",
          removeError
        );
      }

      return message(
        "noteMessage",
        `No se pudo guardar la fotografía: ${saveError.message}`
      );
    }

    const url = await getPrivateImageUrl(path);

    if (url) {
      displayCover(url);
      message(
        "noteMessage",
        "¡Fotografía compartida actualizada! ❤️"
      );
    } else {
      message(
        "noteMessage",
        "La foto se guardó, pero no se pudo generar su enlace privado."
      );
    }
  }

  // Carga las notas.
  async function loadNotes() {
    if (!currentUser) return;

    const { data, error } = await client
      .from("notes")
      .select("id,title,body,created_at")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error cargando notas:", error);

      $("notesList").textContent =
        "No se pudieron cargar las notas. Revisa las políticas SQL.";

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
      h.textContent = item.title;

      const p = document.createElement("p");
      p.textContent = item.body;

      const time = document.createElement("time");
      time.textContent = new Date(
        item.created_at
      ).toLocaleString("es-CL");

      article.append(h, p, time);
      $("notesList").append(article);
    }
  }

  // Control de sesión.
  async function showSession(session) {
    currentUser = session?.user || null;

    $("authPanel").hidden = !!currentUser;
    $("contentPanel").hidden = !currentUser;

    if (currentUser) {
      await loadCover();
      await loadNotes();
    } else {
      $("coverPhoto").hidden = true;
      $("photoPlaceholder").hidden = false;
      $("notesList").replaceChildren();
    }
  }

  // Selección de fotografía.
  $("photoInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];

    await uploadCover(file);

    e.target.value = "";
  });

  // Iniciar sesión.
  $("authForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    message("authMessage", "Conectando…");

    const { error } = await client.auth.signInWithPassword({
      email: $("email").value.trim(),
      password: $("password").value
    });

    if (error) {
      message("authMessage", error.message);
    } else {
      message("authMessage", "Sesión iniciada.");
    }
  });

  // Crear cuenta.
  $("signupBtn").addEventListener("click", async () => {
    message("authMessage", "Creando cuenta…");

    const { data, error } = await client.auth.signUp({
      email: $("email").value.trim(),
      password: $("password").value
    });

    if (error) {
      message("authMessage", error.message);
    } else {
      message(
        "authMessage",
        data.session
          ? "Cuenta creada."
          : "Revisa tu correo para confirmar la cuenta."
      );
    }
  });

  // Cerrar sesión.
  $("logoutBtn").addEventListener("click", async () => {
    await client.auth.signOut();
  });

  // Guardar nota.
  $("noteForm").addEventListener("submit", async (e) => {
    e.preventDefault();

    if (!currentUser) return;

    message("noteMessage", "Guardando nota…");

    const { error } = await client.from("notes").insert({
      user_id: currentUser.id,
      title: $("noteTitle").value.trim(),
      body: $("noteBody").value.trim()
    });

    if (error) {
      return message(
        "noteMessage",
        `No se pudo guardar: ${error.message}`
      );
    }

    $("noteForm").reset();

    message("noteMessage", "Nota guardada. 💗");

    await loadNotes();
  });

  // Registrar Service Worker.
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js")
        .catch((error) => {
          console.error("Error Service Worker:", error);
        });
    });
  }

  // Recuperar sesión existente.
  client.auth.getSession().then(({ data, error }) => {
    if (error) {
      console.error("Error recuperando sesión:", error);
      return;
    }

    showSession(data.session);
  });

  // Detectar cambios de sesión.
  client.auth.onAuthStateChange((_event, session) => {
    showSession(session);
  });

})();
        
