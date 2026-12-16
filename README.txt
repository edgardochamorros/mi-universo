MI UNIVERSO ERES — PAQUETE INICIAL
================================

Incluye:
- Portada rosa y espacio para cambiar la fotografía.
- Contador desde el 25 de abril de 2026.
- Inicio de sesión / creación de cuenta con Supabase Auth.
- Notas compartidas entre cuentas autenticadas.
- Carga de portada al bucket existente "Imagenes".
- PWA básica (manifest + service worker).

IMPORTANTE ANTES DE PUBLICAR
1. En config.js, pega tu publishable key de Supabase en SUPABASE_ANON_KEY.
   No uses nunca la service_role key.
2. En Supabase > SQL Editor, ejecuta supabase.sql.
3. En Storage, confirma que el bucket se llama exactamente Imagenes y que es público
   para que la portada pueda mostrarse mediante URL pública.
4. Para compartir notas entre ambas cuentas, las dos deben iniciar sesión en el mismo
   proyecto Supabase. Las notas son visibles para usuarios autenticados.
5. Este paquete es una base funcional inicial, no restaura automáticamente recuerdos
   antiguos ni importa archivos de la app anterior.
6. Para instalar como PWA, publicar por HTTPS y abrir la web en Chrome > menú > Añadir
   a pantalla de inicio. El registro del service worker debe añadirse al app.js antes
   de producción si se desea cache offline.

Publicación:
Sube el contenido de esta carpeta a un hosting estático HTTPS compatible.
No publiques contraseñas ni service_role keys.
