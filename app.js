/* Mi Universo Eres — app.js
   Notas y recuerdos compartidos con Supabase.
*/
(() => {
  "use strict";

  const START_DATE = "2026-04-25";
  const BUCKET = "Imagenes";
  const SIGNED_URL_SECONDS = 3600;
  const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
  const COVER_PREFIX = "[[MI_UNIVERSO_PORTADA]] ";
  let coverSlides = [];
  let coverSlideIndex = 0;
  let coverTimer = null;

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
    if (!el) return;
    el.hidden = !visible;
    el.classList?.toggle("mu-hidden", !visible);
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
      .mu-icon-menu{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:20px 0 26px}
      .mu-icon-card{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-width:0;min-height:150px;padding:16px 8px;border:1px solid #f0bfd3;border-radius:22px;background:linear-gradient(155deg,#fffafd,#fbe5ef);color:#984568;box-shadow:0 9px 24px rgba(163,68,112,.10);cursor:pointer}
      .mu-icon-card .mu-icon-circle{display:grid;place-items:center;width:68px;height:68px;border-radius:50%;background:linear-gradient(145deg,#ffeaf2,#f5c7db);box-shadow:inset 0 0 0 1px #edb5ce,0 5px 15px rgba(180,75,125,.15);font-size:32px}
      .mu-icon-card strong{font-size:13px;text-align:center;line-height:1.2;color:#d83e86}
      .mu-icon-card small{font-size:10px;text-align:center;color:#9c6a81;line-height:1.2}
      .mu-page{margin-top:14px}
      .mu-page-title{margin:16px 0;color:#e83e8c;font-family:"Playfair Display",serif}
      .mu-back-button{display:inline-flex;align-items:center;gap:8px;padding:10px 15px;border:1px solid #edbfd2;border-radius:999px;background:#fff5f9;color:#a34470;font-size:13px}
      @media(max-width:420px){.mu-icon-menu{gap:8px}.mu-icon-card{min-height:130px;padding:12px 5px}.mu-icon-card .mu-icon-circle{width:58px;height:58px;font-size:28px}.mu-icon-card strong{font-size:11px}.mu-icon-card small{font-size:9px}}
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

  function ensureMusicArea() {
    if ($("musicSection")) return;
    const section = document.createElement("section");
    section.id = "musicSection";
    section.className = "mu-section";
    section.innerHTML = `
      <h2>Nuestra música 🎶</h2>
      <p class="mu-small">Guarden las canciones que forman parte de su historia. Pueden pegar enlaces de Spotify, YouTube o YouTube Music.</p>
      <form id="musicForm" class="mu-form">
        <input id="musicTitle" maxlength="120" placeholder="Nombre de la canción" required>
        <input id="musicUrl" type="url" inputmode="url" placeholder="Pega aquí el enlace de la canción" required>
        <div class="mu-actions"><button class="mu-btn" type="submit">💗 Agregar canción</button></div>
        <p id="musicMessage" class="mu-small" aria-live="polite"></p>
      </form>
      <div id="musicList" class="mu-list"><p class="mu-empty">Todavía no agregan canciones.</p></div>
    `;
    const memories = $("memoriesSection");
    if (memories?.parentElement) memories.parentElement.insertBefore(section, memories.nextSibling);
    else $("contentPanel")?.appendChild(section);
  }


  function setupSectionMenu() {
    const content = $("contentPanel");
    if (!content || $("sectionMenu")) return;
    const nav = document.createElement("nav");
    nav.id = "sectionMenu";
    nav.className = "mu-icon-menu";
    nav.setAttribute("aria-label", "Secciones de nuestro universo");
    nav.innerHTML =
      '<button type="button" class="mu-icon-card" data-page="notesPage"><span class="mu-icon-circle">💌</span><strong>Nuestras notas</strong><small>Mensajes y cartas</small></button>' +
      '<button type="button" class="mu-icon-card" data-page="memoriesPage"><span class="mu-icon-circle">📸</span><strong>Nuestros recuerdos</strong><small>Fotos y momentos</small></button>' +
      '<button type="button" class="mu-icon-card" data-page="musicPage"><span class="mu-icon-circle">🎶</span><strong>Nuestra música</strong><small>Canciones especiales</small></button>';
    const welcome = content.querySelector(".welcome-row");
    if (welcome) welcome.insertAdjacentElement("afterend", nav);
    else content.prepend(nav);

    const noteFormPanel = $("noteForm")?.closest(".panel");
    const notesSection = $("notesList")?.closest("section") || $("notesList")?.parentElement;
    const memories = $("memoriesSection");
    const music = $("musicSection");
    const makePage = (id, title) => {
      const page = document.createElement("section");
      page.id = id;
      page.className = "mu-page";
      page.hidden = true;
      page.innerHTML = '<button type="button" class="mu-back-button" data-back>‹ Volver a nuestro universo</button><h2 class="mu-page-title">' + title + '</h2>';
      return page;
    };
    const notesPage = makePage("notesPage", "Nuestras notas 💌");
    if (noteFormPanel) notesPage.appendChild(noteFormPanel);
    if (notesSection) {
      notesSection.id = "notesSection";
      notesSection.classList.add("mu-section");
      notesPage.appendChild(notesSection);
    }
    content.insertBefore(notesPage, nav.nextSibling);
    const memoriesPage = makePage("memoriesPage", "Nuestros recuerdos 📸");
    if (memories) memoriesPage.appendChild(memories);
    content.insertBefore(memoriesPage, notesPage.nextSibling);
    const musicPage = makePage("musicPage", "Nuestra música 🎶");
    if (music) musicPage.appendChild(music);
    content.insertBefore(musicPage, memoriesPage.nextSibling);

    nav.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-page]");
      if (!button) return;
      nav.hidden = true;
      if (welcome) welcome.hidden = true;
      [notesPage, memoriesPage, musicPage].forEach((page) => { page.hidden = page.id !== button.dataset.page; });
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    content.addEventListener("click", (event) => {
      if (!event.target.closest("button[data-back]")) return;
      [notesPage, memoriesPage, musicPage].forEach((page) => { page.hidden = true; });
      nav.hidden = false;
      if (welcome) welcome.hidden = false;
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  const MUSIC_PREFIX = "[[MI_UNIVERSO_CANCION]] ";

  function musicEmbedUrl(raw) {
    try {
      const u = new URL(raw);
      const host = u.hostname.replace(/^www\./, "").toLowerCase();
      if (host === "youtu.be") {
        const id = u.pathname.split("/").filter(Boolean)[0];
        return id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` : "";
      }
      if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
        const id = u.searchParams.get("v");
        if (id) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`;
        const match = u.pathname.match(/^\/(?:embed|shorts)\/([^/?]+)/);
        return match ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(match[1])}` : "";
      }
      if (host === "open.spotify.com") {
        const match = u.pathname.match(/^\/(track|album|playlist|episode|show)\/([^/?]+)/);
        return match ? `https://open.spotify.com/embed/${match[1]}/${encodeURIComponent(match[2])}` : "";
      }
      return "";
    } catch (_) { return ""; }
  }

  async function loadSongs() {
    const list = $("musicList");
    if (!list || !currentSpace) return;
    const { data, error } = await client.from("notes")
      .select("id, title, content, created_at")
      .eq("space_id", currentSpace.id)
      .like("title", MUSIC_PREFIX + "%")
      .order("created_at", { ascending: false });
    if (error) throw error;
    if (!data?.length) {
      list.innerHTML = '<p class="mu-empty">Todavía no agregan canciones. 💗</p>';
      return;
    }
    list.innerHTML = data.map((song) => {
      const title = (song.title || "").slice(MUSIC_PREFIX.length);
      const url = song.content || "";
      const embed = musicEmbedUrl(url);
      return `
        <article class="mu-card">
          <h3>♫ ${escapeHtml(title)}</h3>
          ${embed ? `<iframe class="mu-music-frame" src="${escapeHtml(embed)}" title="${escapeHtml(title)}" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe>` : ""}
          <p class="mu-small"><a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Abrir canción ↗</a></p>
          <div class="mu-actions"><button class="mu-btn danger" type="button" data-action="delete-song" data-id="${escapeHtml(song.id)}">Quitar canción</button></div>
        </article>
      `;
    }).join("");
  }

  async function saveSong(event) {
    event.preventDefault();
    if (!currentSpace || busy) return;
    const title = $("musicTitle")?.value.trim() || "";
    const raw = $("musicUrl")?.value.trim() || "";
    let url;
    try { url = new URL(raw); } catch (_) { message("musicMessage", "Pega un enlace válido.", true); return; }
    const host = url.hostname.replace(/^www\./, "").toLowerCase();
    if (!["open.spotify.com", "youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"].includes(host)) {
      message("musicMessage", "Por ahora acepta enlaces de Spotify, YouTube o YouTube Music.", true);
      return;
    }
    if (!musicEmbedUrl(raw)) {
      message("musicMessage", "No pude reconocer ese enlace. Usa el enlace directo de una canción, álbum o lista.", true);
      return;
    }
    setBusy(true);
    message("musicMessage", "Guardando canción...");
    try {
      const { error } = await client.from("notes").insert({
        space_id: currentSpace.id,
        title: MUSIC_PREFIX + title,
        content: raw
      });
      if (error) throw error;
      $("musicForm").reset();
      message("musicMessage", "Canción agregada a su universo ❤️");
      await loadSongs();
    } catch (err) {
      console.error(err);
      message("musicMessage", err.message || "No se pudo guardar la canción.", true);
    } finally { setBusy(false); }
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

  function renderCoverSlide(index) {
    const img = $("coverPhoto");
    const placeholder = $("photoPlaceholder");
    const dots = $("coverDots");
    if (!img || !coverSlides.length) {
      if (img) { img.removeAttribute("src"); setVisible(img, false); }
      setVisible(placeholder, true);
      if (dots) dots.innerHTML = "";
      return;
    }
    coverSlideIndex = (index + coverSlides.length) % coverSlides.length;
    img.classList.add("cover-fade");
    img.onload = () => img.classList.remove("cover-fade");
    img.src = coverSlides[coverSlideIndex].url;
    setVisible(img, true);
    setVisible(placeholder, false);
    if (dots) dots.innerHTML = coverSlides.map((slide, i) =>
      '<button type="button" class="cover-dot' + (i === coverSlideIndex ? ' active' : '') +
      '" data-cover-index="' + i + '" aria-label="Ver fotografía ' + (i + 1) + '"></button>'
    ).join("");
  }

  async function loadCover() {
    const img = $("coverPhoto");
    const placeholder = $("photoPlaceholder");
    if (!img || !currentSpace) return;
    if (coverTimer) clearInterval(coverTimer);
    coverSlides = [];
    try {
      if (currentSpace.cover_path) {
        coverSlides.push({legacy: true, path: currentSpace.cover_path, url: await signedImageUrl(currentSpace.cover_path)});
      }
      const {data, error} = await client.from("memories")
        .select("id, title, image_url, created_at")
        .eq("space_id", currentSpace.id)
        .like("title", COVER_PREFIX + "%")
        .order("created_at", {ascending:true});
      if (error) throw error;
      for (const photo of (data || [])) {
        if (!photo.image_url || photo.image_url === currentSpace.cover_path) continue;
        try { coverSlides.push({id: photo.id, path: photo.image_url, url: await signedImageUrl(photo.image_url)}); }
        catch (err) { console.warn("No se pudo cargar una foto de portada:", err); }
      }
      renderCoverSlide(0);
      if (coverSlides.length > 1) coverTimer = setInterval(() => renderCoverSlide(coverSlideIndex + 1), 5000);
    } catch (err) {
      console.error("No se pudo cargar el carrusel:", err);
      if (!coverSlides.length) {
        img.removeAttribute("src");
        setVisible(img, false);
        setVisible(placeholder, true);
      }
    }
  }

  async function removeCurrentCoverPhoto() {
    if (!currentSpace || !coverSlides.length || busy) return;
    const selected = coverSlides[coverSlideIndex];
    if (!confirm("¿Quieres quitar esta fotografía de la portada?")) return;
    setBusy(true);
    try {
      if (selected.legacy) {
        const {error} = await client.from("couple_spaces")
          .update({cover_path: null}).eq("id", currentSpace.id);
        if (error) throw error;
        currentSpace.cover_path = null;
      } else {
        const {error} = await client.from("memories").delete()
          .eq("id", selected.id).eq("space_id", currentSpace.id);
        if (error) throw error;
      }
      if (selected.path) {
        const {error: storageError} = await client.storage.from(BUCKET).remove([selected.path]);
        if (storageError) console.warn("No se pudo borrar el archivo de almacenamiento:", storageError);
      }
      await loadCover();
      message("authMessage", "Fotografía quitada de la portada ❤️");
    } catch (err) {
      console.error(err);
      message("authMessage", err.message || "No se pudo quitar la fotografía.", true);
    } finally {
      setBusy(false);
      setVisible($("coverOptionsMenu"), false);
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

  async function changeCover(files) {
    const selected = Array.from(files || []);
    if (!selected.length || !currentSpace || busy) return;
    setBusy(true);
    message("authMessage", "Agregando fotografías a nuestra portada...");
    let added = 0;
    try {
      for (const file of selected) {
        const path = await uploadImage(file, "covers");
        const {error} = await client.from("memories").insert({
          space_id: currentSpace.id,
          title: COVER_PREFIX + file.name.slice(0, 90),
          content: "",
          image_url: path
        });
        if (error) throw error;
        added++;
      }
      await loadCover();
      message("authMessage", added === 1 ? "Fotografía agregada al carrusel ❤️" : added + " fotografías agregadas al carrusel ❤️");
    } catch (err) {
      console.error(err);
      message("authMessage", (added ? "Se agregaron " + added + ". " : "") + (err.message || "No se pudieron agregar todas las fotografías."), true);
      await loadCover();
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
    const visibleNotes = (data || []).filter((note) => !String(note.title || "").startsWith(MUSIC_PREFIX));
    if (!visibleNotes.length) {
      list.innerHTML = '<p class="mu-empty">Todavía no hay notas. ¡Escriban la primera! 💌</p>';
      return;
    }

    list.innerHTML = visibleNotes.map((note) => `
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
    const visibleMemories = (data || []).filter((memory) => !String(memory.title || "").startsWith(COVER_PREFIX));
    if (!visibleMemories.length) {
      list.innerHTML = '<p class="mu-empty">Aquí aparecerán sus fotografías y momentos especiales. ✨</p>';
      return;
    }

    const cards = await Promise.all(visibleMemories.map(async (memory) => {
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
      if (table === "notes") { await loadNotes(); await loadSongs(); }
      else if (table === "memories") await loadMemories();
      else await loadSongs();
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
    if (action === "delete-song") await deleteRecord("notes", id, "esta canción");
  }

  async function refreshSharedContent() {
    await loadCover();
    await Promise.all([loadNotes(), loadMemories(), loadSongs()]);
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
    ensureMusicArea();
    setupSectionMenu();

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
    document.addEventListener("click", onListClick);
    $("memoryForm")?.addEventListener("submit", saveMemory);
    $("musicForm")?.addEventListener("submit", saveSong);
    $("musicList")?.addEventListener("click", onListClick);
    $("cancelMemoryEdit")?.addEventListener("click", resetMemoryForm);
    $("photoInput")?.addEventListener("change", (event) => changeCover(event.target.files));
    $("coverMenuToggle")?.addEventListener("click", () => {
      const opening = $("coverOptionsMenu")?.hidden;
      setVisible($("coverOptionsMenu"), opening);
      $("coverMenuToggle")?.setAttribute("aria-expanded", String(Boolean(opening)));
    });
    $("coverAddPhotos")?.addEventListener("click", () => {
      setVisible($("coverOptionsMenu"), false);
      $("coverMenuToggle")?.setAttribute("aria-expanded", "false");
      $("photoInput")?.click();
    });
    $("coverRemovePhoto")?.addEventListener("click", removeCurrentCoverPhoto);
    document.addEventListener("click", (event) => {
      if (!event.target.closest(".cover-menu-wrap")) {
        setVisible($("coverOptionsMenu"), false);
        $("coverMenuToggle")?.setAttribute("aria-expanded", "false");
      }
    });
    $("coverDots")?.addEventListener("click", (event) => {
      const dot = event.target.closest("[data-cover-index]");
      if (dot) renderCoverSlide(Number(dot.dataset.coverIndex));
    });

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
