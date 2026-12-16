(() => {
  const START_DATE = "2026-04-25";
  const $ = (id) => document.getElementById(id);
  const start = new Date(`${START_DATE}T00:00:00`);
  const today = new Date(); today.setHours(0,0,0,0);
  const days = Math.max(0, Math.floor((today - start) / 86400000));
  $("daysCount").textContent = days.toLocaleString("es-CL");

  if (!window.supabase || !window.SUPABASE_URL || !window.SUPABASE_ANON_KEY ||
      window.SUPABASE_ANON_KEY.includes("PEGA_AQUI")) {
    $("authMessage").textContent = "Falta configurar la clave pública de Supabase en config.js.";
    return;
  }

  const client = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
  let currentUser = null;

  function message(id, text) { $(id).textContent = text || ""; }
  function showSession(session) {
    currentUser = session?.user || null;
    $("authPanel").hidden = !!currentUser;
    $("contentPanel").hidden = !currentUser;
    if (currentUser) loadCover().then(loadNotes);
  }

  async function uploadCover(file) {
    if (!currentUser) return message("authMessage", "Inicia sesión antes de cambiar la foto.");
    if (!file) return;
    if (!file.type.startsWith("image/")) return message("noteMessage", "Elige un archivo de imagen.");
    if (file.size > 8 * 1024 * 1024) return message("noteMessage", "La foto debe pesar menos de 8 MB.");
    message("noteMessage", "Subiendo fotografía…");
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g,"") || "jpg";
    const path = `couple/${currentUser.id}/cover-${Date.now()}.${ext}`;
    const { error: uploadError } = await client.storage.from("Imagenes").upload(path, file, { upsert: true, contentType: file.type });
    if (uploadError) return message("noteMessage", `No se pudo subir la foto: ${uploadError.message}`);
    const { data } = client.storage.from("Imagenes").getPublicUrl(path);
    const { error: saveError } = await client.from("couple_settings").upsert({
      user_id: currentUser.id, cover_path: path, updated_at: new Date().toISOString()
    });
    if (saveError) return message("noteMessage", `La foto se subió, pero no se pudo guardar el ajuste: ${saveError.message}`);
    displayCover(data.publicUrl);
    message("noteMessage", "¡Fotografía actualizada! ❤️");
  }

  function displayCover(url) {
    if (!url) return;
    $("coverPhoto").src = url;
    $("coverPhoto").hidden = false;
    $("photoPlaceholder").hidden = true;
  }

  async function loadCover() {
    const { data, error } = await client.from("couple_settings").select("cover_path").eq("user_id", currentUser.id).maybeSingle();
    if (error || !data?.cover_path) return;
    const { data: publicData } = client.storage.from("Imagenes").getPublicUrl(data.cover_path);
    displayCover(publicData.publicUrl);
  }

  async function loadNotes() {
    const { data, error } = await client.from("notes").select("id,title,body,created_at").order("created_at", {ascending:false});
    if (error) {
      $("notesList").innerHTML = '<p class="muted">No se pudieron cargar las notas. Revisa las políticas SQL.</p>';
      return;
    }
    $("notesList").replaceChildren();
    if (!data?.length) {
      const p = document.createElement("p"); p.className="muted"; p.textContent="Todavía no hay notas. Pueden guardar la primera 💗"; $("notesList").append(p); return;
    }
    for (const item of data) {
      const article=document.createElement("article"); article.className="note";
      const h=document.createElement("h4"); h.textContent=item.title;
      const p=document.createElement("p"); p.textContent=item.body;
      const time=document.createElement("time"); time.textContent=new Date(item.created_at).toLocaleString("es-CL");
      article.append(h,p,time); $("notesList").append(article);
    }
  }

  $("photoInput").addEventListener("change", e => uploadCover(e.target.files?.[0]));
  $("authForm").addEventListener("submit", async e => {
    e.preventDefault(); message("authMessage","Conectando…");
    const { error } = await client.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
    message("authMessage", error ? error.message : "Sesión iniciada.");
  });
  $("signupBtn").addEventListener("click", async () => {
    message("authMessage","Creando cuenta…");
    const { data, error } = await client.auth.signUp({email:$("email").value.trim(),password:$("password").value});
    message("authMessage", error ? error.message : (data.session ? "Cuenta creada." : "Revisa tu correo para confirmar la cuenta."));
  });
  $("logoutBtn").addEventListener("click", async () => { await client.auth.signOut(); });
  $("noteForm").addEventListener("submit", async e => {
    e.preventDefault(); if (!currentUser) return;
    message("noteMessage","Guardando nota…");
    const { error } = await client.from("notes").insert({user_id:currentUser.id,title:$("noteTitle").value.trim(),body:$("noteBody").value.trim()});
    if (error) return message("noteMessage",`No se pudo guardar: ${error.message}`);
    $("noteForm").reset(); message("noteMessage","Nota guardada. 💗"); await loadNotes();
  });
  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(()=>{}));
  client.auth.getSession().then(({data}) => showSession(data.session));
  client.auth.onAuthStateChange((_event, session) => showSession(session));
})();
