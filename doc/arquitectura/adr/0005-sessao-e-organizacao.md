# ADR 0005 — Sessão e organização

O Strapi admin autentica administradores e gestores de repertório. O portal Nuxt autentica utilizadores próprios do domínio. A sessão do portal é um token opaco em cookie httpOnly; o Nuxt acrescenta `Authorization` ao proxy e não entrega o token ao JavaScript da página.

A organização de cada pedido vem da filiação autenticada. Um identificador de organização enviado pelo cliente não é aceite como prova.
