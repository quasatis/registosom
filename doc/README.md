# Registosom

Plataforma experimental de reconhecimento acústico. A documentação está toda nesta pasta.

- [Como arrancar no Docker Desktop](operacao/docker.md)
- [Decisões em aberto](arquitectura/decisoes-em-aberto.md)
- [Decisões de arquitectura](arquitectura/adr/)
- [Dicionário de dados](dados/dicionario-de-dados.md)
- [Matriz de permissões](seguranca/matriz-de-permissoes.md)
- [Modelo de ameaças](seguranca/modelo-de-ameacas.md)
- [Plano de testes](testes/plano-de-testes.md)
- [Ingestão de dispositivos](fases/ingestao.md) — fase posterior
- [Regras financeiras](fases/financeiro.md) — fase posterior

O portal é `registosom-frontend` (Nuxt 4). O repertório editorial é `registosom-backend` (Strapi 5). O motor acústico não corre dentro do Strapi.
