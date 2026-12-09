# Catraca

MVP de venda de ingressos para eventos pequenos, construído em modo agente a partir do brief em [`proposal.txt`](proposal.txt).

> README em construção — completo ao final das waves.

## Como rodar

Pré-requisitos: Docker (com Compose v2), Git, Node.js LTS (só para os scripts `npm run`).

```sh
npm run up      # sobe Postgres + app, aplica migrações e seed
npm run down    # derruba tudo
npm run gates   # checagem de artefatos + testes automatizados
```
