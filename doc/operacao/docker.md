# Docker Desktop

MySQL, MinIO, Strapi, a API de domínio e o worker correm no Docker Desktop. O portal Nuxt corre no anfitrião. Na raiz do repositório:

```text
docker compose -f infra/docker-compose.yml up --build
```

Na primeira subida as imagens instalam dependências. O Strapi pode demorar vários minutos até responder. Com a API de domínio saudável em http://127.0.0.1:4000, noutro terminal:

```text
cd registosom-frontend
npm run dev -- --host 127.0.0.1 --port 3000
```

Não é preciso definir `DOMAIN_URL` quando a API está na porta 4000.

- Contentor do Strapi: `registosom-backend`
- Portal: http://127.0.0.1:3000 (use este endereço; `localhost:3000` nesta máquina pode abrir outra aplicação Nuxt)
- Strapi: http://localhost:1338/admin (o contentor escuta 1337; a porta do anfitrião é 1338 porque 1337 já está ocupada por outro projecto)
- API de domínio: http://localhost:4000/health
- MinIO: http://localhost:9001

Contas locais, também listadas em `.env.example`:

- Strapi: `admin@registosom.local` / `AdminPiloto!2026`
- Portal, gestor do piloto: `gestor@registosom.local` / `GestorPiloto!2026`
- Portal, auditor: `auditor@registosom.local` / `AuditorPiloto!2026`
- Portal, outra organização: `externo@registosom.local` / `ExternoPiloto!2026`

O bootstrap cria a organização piloto, a organização externa e a gravação «Amostra piloto», ainda sem autorização. A autorização muda-se no Strapi. O áudio entra pela importação do portal.

Para repetir a avaliação sintética, na página Avaliações use «Correr avaliação sintética».
