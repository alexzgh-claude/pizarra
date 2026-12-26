# Pizarra
1. Pide una clave gratuita en https://www.football-data.org
2. Crea una cuenta en GitHub y un repositorio público. Sube estos archivos.
   Si la carpeta .github no sube, usa "Add file > Create new file" con el nombre .github/workflows/diario.yml y pega su contenido.
3. Settings > Secrets and variables > Actions: crea el secreto FOOTBALL_TOKEN con tu clave.
4. Settings > Pages > Source: GitHub Actions.
5. Actions > Actualizar y publicar > Run workflow.
La web quedará en https://TU_USUARIO.github.io/NOMBRE_REPO y se actualizará cada día.

Dominio propio (opcional, de pago anual): cómpralo y añádelo en Settings > Pages > Custom domain.

Límites: sin córners, tarjetas, tiros ni xG real (requieren una API con más datos). Los parámetros del modelo (90 días, k=5, rho) no están ajustados con datos. Uso personal.
