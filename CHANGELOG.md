version: 0.1.35

- O programa tem estado: ativo, concluído ou cancelado (migration 13). Os que já existiam ficam ativos.
- `PATCH /programs/:id {status}` conclui, cancela ou reabre. Concluir ou cancelar tira o programa do foco, e programa fechado só volta ao foco reaberto (409).
- No MCP, `list_programs` traz o estado e `set_program_status` o muda.
