# Matriz de permissões

Nesta fase só estão activos `administrador`, `gestor_repertorio` e `auditor`. Os outros perfis ficam definidos para as fases seguintes e não têm rotas.

| Perfil | Nesta fase |
| --- | --- |
| Administrador | Utilizadores de portal semeados, cenários, activação de índice, importação, monitorização, relatórios, exportação e avaliação |
| Gestor de repertório | Gravações, autorização, importação, monitorização, relatórios, exportação, limiares e avaliação. Não reactiva índices |
| Operador de monitorização | Sem rotas. Fontes e dispositivos ficam para a fase 2 |
| Analista de utilizações | Sem rotas. A revisão de utilizações fica para a fase 2 |
| Gestor de direitos | Sem rotas |
| Financeiro / aprovador | Sem rotas. Quem prepara um apuramento não poderá aprová-lo |
| Parceiro / titular | Sem rotas |
| Auditor | Leitura e exportação das gravações, fontes, passagens, relatórios, cenários e avaliações da sua organização. Não altera |

Um utilizador só vê a organização da sua filiação. O auditor da organização piloto não vê a organização externa, e o gestor externo não vê o piloto.
