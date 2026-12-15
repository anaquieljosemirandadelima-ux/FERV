# FERV — Relatório da correção (08/12/2026)

Branch `claude/project-thread-bo8x26` (a partir de `claude/project-thread-i5omkn`, que gerou o APK de teste anterior). A `main` não foi alterada.

## O que eu tinha e o que não tinha

- **Tinha:** código-fonte, HTML aprovado ("App de chat com aba Por perto", 23 telas, enviado em 07/12), o prompt mestre.
- **Não tinha:** o vídeo `screen-20261207-220444.mp4` (não foi enviado ao projeto). As causas abaixo vêm da leitura do código, não da reprodução do vídeo.
- **Não tenho:** aparelho Android físico nem emulador com Google Play. Nada foi testado em celular. Nenhuma métrica de tempo foi medida.

## Bugs corrigidos (causa encontrada no código)

| ID | Sintoma relatado | Causa no código | Correção | Teste |
|---|---|---|---|---|
| B1 | Campo de mensagem some atrás do teclado | `KeyboardAvoidingView` com `behavior` só no iOS. No Android do Expo SDK 58 (edge-to-edge) a janela não encolhe com o teclado ([doc Expo](https://docs.expo.dev/guides/keyboard-handling/)) | `behavior="padding"` no chat, cadastro, editar perfil e em todas as folhas (modal de álbum etc.) | Sem teste em aparelho |
| B2 | Texto no campo, toque em Enviar e nada acontece | `send()` passava por uma trava (`lock`) que a sincronização de fundo segurava (ao abrir, a cada 30 s e a cada aviso do servidor). Toque durante a sincronização era descartado sem aviso | Envio não usa mais a trava: a bolha aparece na hora com relógio, o envio entra na fila do núcleo e, se falhar, mostra o motivo e "tocar para repetir" | Sem teste ponta a ponta |
| B3 | "Abrindo conversa protegida…" e "Sincronizando…" toda vez, header "Conversa" | Cada entrada abria e fechava o banco cifrado e refazia a verificação do aparelho; as mensagens só apareciam depois de várias chamadas ao servidor; qualquer erro de sincronização ou ir para segundo plano apagava a lista; o compositor só aparecia com tudo pronto | Sessão única por conta (`src/lib/chatV3Session.ts`); histórico local aparece antes do servidor; nome e foto vêm do cache da lista; erro de sincronização vira aviso discreto e não apaga nada; compositor aparece na hora | `__tests__/chatV3Session.test.ts` (7 testes) |
| B4 | Álbum: "Ative e verifique este aparelho em uma conversa…" e "Tentar novamente" não resolve | O álbum só olhava se o aparelho já estava ativo; a ativação automática só existia dentro da conversa, e o álbum abria uma segunda instância do banco | Álbum usa a mesma sessão e a mesma ativação automática; se outro celular assumiu a conta, mostra "Usar neste celular" | Mesmo arquivo de teste |
| B5 | Perto: "Aguarde alguns minutos antes de consultar novamente" | O GPS atualiza a cada 60 s e cada atualização refazia a busca; o servidor permite 6 buscas a cada 5 min | Busca só é refeita se o lugar mudar ou a pessoa puxar para atualizar; cache de 3 min por raio; uma consulta por vez; em erro mantém o último resultado | Sem teste novo |
| B6 | Chips de Curtidas cortados | O app tinha 4 chips (2 a mais que o HTML) numa fileira rolável | Duas abas dividindo a largura, como no HTML; Mútuas e Favoritos no menu ⋮ (o HTML tem o botão ⋮) | Sem teste visual |
| B7 | Barra inferior alta, conteúdo aparecendo embaixo | Distância somava 22 + toda a área do sistema; listas não reservavam essa área | Distância `max(22, área + 8)` e listas usam o mesmo cálculo | Sem teste em aparelho |
| B8 | Rascunho perdido ao sair da conversa | Estado zerado a cada abertura | Rascunho guardado por conversa (só em memória) | — |

Também: lista de mensagens agora é virtualizada (FlatList invertida) com botão "ir ao fim"; o sinal de enviada é um tique só (servidor aceitou), sem dois tiques sem recibo real.

## Barra inferior

O HTML aprovado tem 6 ícones na barra (Perto, Conversas, Álbuns, Curtidas, Notificações, Perfil). O app segue isso; não mudei a estrutura.

## Testes executados

- `npx tsc --noEmit`: sem erros.
- `npx jest --runInBand`: 30 suítes, 126 testes, todos passando.
- Lint: o projeto não tem configuração de ESLint e o `expo lint` não consegue baixar a configuração neste ambiente. Não executado.
- APK de teste: gerado pelo workflow `android-apk.yml` nesta branch (link na conversa).

## Status por etapa

| Etapa | Status | Motivo |
|---|---|---|
| 01 Auditoria | NÃO VALIDADA | Causas achadas no código; vídeo e aparelho indisponíveis |
| 02 UI igual ao HTML | NÃO VALIDADA | Curtidas corrigida; sem comparação de telas do app (precisa aparelho) |
| 03 Navegação/teclado | NÃO VALIDADA | Corrigido no código; precisa aparelho |
| 04 Performance | NÃO VALIDADA | Nada medido |
| 05 Chat | NÃO VALIDADA | Precisa 2 aparelhos e 2 contas |
| 06 Firebase/cripto | NÃO VALIDADA | Regras não mudaram; nada novo publicado |
| 07 Anexos/álbum/P2P | NÃO VALIDADA | Álbum corrigido no código; painel de anexos ainda não é o do HTML |
| 08 Perto/curtidas | NÃO VALIDADA | Corrigido no código; precisa aparelho |
| 09 Notificações/perfil | NÃO VALIDADA | Não mexido |
| 10 QA/APK | NÃO VALIDADA | APK de teste gerado; sem instalação testada |

## Pendências conhecidas (não feitas)

- Painel de anexos do HTML (Câmera, Galeria, Álbum, Local com fotos recentes): o componente existe, mas não está ligado ao chat; "Local" e "Álbum" no chat não existem no núcleo.
- Fila de envio sobrevive só enquanto o app está aberto: se o app fechar antes de o núcleo gravar a mensagem, o texto se perde.
- Histórico carrega tudo do banco local de uma vez (sem paginação no banco).
- Status 24h, Quem viu, selfie, modo escuro: telas do HTML ainda não implementadas (já registrado antes).
- Mídia recebida em álbum só aparece depois que a conversa sincroniza.

## Para validar

Instalar o APK de teste em 2 celulares com 2 contas e repetir o vídeo: abrir conversa, digitar com teclado aberto, enviar várias seguidas, sair e voltar, abrir álbum, aplicar filtros 10/25/50 km várias vezes, Curtidas.
