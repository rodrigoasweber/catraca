# Protocolo do avaliador

Cada avaliação é feita por um **agente de contexto vazio** (subagente novo do Claude Code, sem acesso à conversa do implementador), que recebe apenas: a feature, o commit, este protocolo e o caminho do relatório a criar. O avaliador não altera código nem documentos — só escreve o relatório.

## Procedimento

1. Clonar o repositório no commit indicado numa pasta temporária vazia (clone limpo): `git clone <repo> <tmp> && git -C <tmp> checkout <commit>`.
2. Ler `AGENTS.md`, `docs/PRD.md` (seção da feature) e `docs/features/<feature>/contract.md`.
3. Garantir ambiente limpo: `docker compose -p catraca down -v` (remove containers e volume do projeto), depois `npm run up` **dentro do clone**. Com avaliadores em paralelo, cada um exporta `COMPOSE_PROJECT_NAME=catraca-eval-<f>` e `APP_PORT=<porta>` (e `GATES_PROJECT=gates-eval-<f>` nos gates) e usa essa porta em `$WEB`.
4. Executar **cada item** do contrato, literalmente, por comando ou efeito observável (curl, psql, `npm run gates`). Itens que dependem de tempo do gateway usam os tempos reais.
5. Registrar o veredito de cada item (`APROVADO` / `REPROVADO`) com evidência copiada da saída (status HTTP, trecho do corpo, saída de comando).
6. Ao final: `npm run down` no clone.
7. Escrever o relatório no caminho indicado (arquivo novo; nunca editar relatório existente).

## Modelo do relatório

```markdown
# Avaliação <FNN> — <título> · rodada <NN>

- Data: AAAA-MM-DD HH:MM (fuso)
- Commit avaliado: <sha> (<branch>)
- Ferramenta: Claude Code — subagente avaliador de contexto vazio
- Modelo: <id do modelo>
- Contrato: docs/features/<pasta>/contract.md
- Veredito geral: APROVADO | REPROVADO (n de m itens)

## Vereditos

| Item | Veredito | Evidência (resumo) |
|---|---|---|

## Evidências

### <Item>
```
<comandos e saídas relevantes>
```

## Achados fora do contrato (opcional)
```

Um item reprovado volta ao implementador; após a correção, uma **nova** avaliação gera um **novo** relatório (`…-02.md`). O `project-state.json` aponta sempre para o mais recente.
